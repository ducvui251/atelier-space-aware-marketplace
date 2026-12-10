"""The fine-tuned WikiArt art-movement classifier (the thesis' "detail" model).

CLIP ViT-B/16 image tower fine-tuned on WikiArt's 27 movements, with a text-anchored cosine head (class prototypes
started from CLIP's text embeddings of the movement names) and a label-query attention branch over the patch tokens.
Each picture is seen as one global 224 view plus detail crops cut from the picture at twice the resolution; the two
predictions are mixed with a learned weight. Trained in the MCS-net repository (PLAIN_CLS=1 TEXT_INIT=1 LABEL_ATTN=1
VIEWS=detail); best validation epoch 80, 76.51 % top-1 on the validation split.

Only the forward pass is rebuilt here so the service does not depend on the training code. Weights are a safetensors
file (exported by scripts/export_style_model.py); without it the service keeps CLIP zero-shot for movements.
"""
import logging
import os
from typing import List, Optional

import torch
import torch.nn as nn
import torch.nn.functional as F
from PIL import Image

logger = logging.getLogger("style_model")

BACKBONE = "vit_base_patch16_clip_quickgelu_224.openai"
DEFAULT_WEIGHTS = os.path.join(os.path.dirname(__file__), "..", "models", "wikiart-clip-detail.safetensors")
# The data loader normalised with ImageNet statistics; the model re-normalises to CLIP's inside (features.scale/shift).
IMAGENET_MEAN = torch.tensor([0.485, 0.456, 0.406]).view(3, 1, 1)
IMAGENET_STD = torch.tensor([0.229, 0.224, 0.225]).view(3, 1, 1)
# Detail crops are used centre first, then corners, then edges (cells of the 3x3 grid, row-major), as in training.
GRID_ORDER = [4, 0, 2, 6, 8, 1, 3, 5, 7]
MAG = 2


class LabelQueryAttention(nn.Module):
    def __init__(self, patch_dim: int = 768, embed_dim: int = 512, heads: int = 8):
        super().__init__()
        self.patch_proj = nn.Linear(patch_dim, embed_dim, bias=False)
        self.patch_norm = nn.LayerNorm(embed_dim)
        self.query_norm = nn.LayerNorm(embed_dim)
        self.attn = nn.MultiheadAttention(embed_dim, heads, batch_first=True)
        self.ds_embed = nn.Embedding(1, embed_dim)
        self.gate = nn.Parameter(torch.zeros(()))

    def forward(self, patches: torch.Tensor, prototypes: torch.Tensor) -> torch.Tensor:
        keys = self.patch_norm(self.patch_proj(patches))
        queries = F.normalize(prototypes, dim=-1).unsqueeze(0).expand(patches.size(0), -1, -1)
        queries = self.query_norm(queries + self.ds_embed.weight.unsqueeze(0))
        out, _ = self.attn(queries, keys, keys, need_weights=False)
        return out


class DetailStyleNet(nn.Module):
    def __init__(self, num_classes: int = 27):
        super().__init__()
        import timm
        self.backbone = timm.create_model(BACKBONE, pretrained=False, num_classes=512)
        self.register_buffer("scale", torch.ones(1, 3, 1, 1))
        self.register_buffer("shift", torch.zeros(1, 3, 1, 1))
        self.prototypes = nn.Parameter(torch.zeros(num_classes, 512))
        self.log_scale = nn.Parameter(torch.zeros(()))
        self.label_attn = LabelQueryAttention()
        self.view_logit = nn.Parameter(torch.zeros(()))

    def view_logits(self, views: torch.Tensor) -> torch.Tensor:
        """(V, 3, 224, 224) ImageNet-normalised views -> (V, num_classes) logits."""
        tokens = self.backbone.forward_features(views * self.scale + self.shift)
        cls, patches = tokens[:, 0], tokens[:, self.backbone.num_prefix_tokens:]
        s = self.log_scale.exp().clamp(max=100.0)
        w = F.normalize(self.prototypes, dim=-1)
        logits = s * F.normalize(self.backbone.head(cls), dim=-1) @ w.t()
        attended = self.label_attn(patches, self.prototypes)
        return logits + self.label_attn.gate * s * (F.normalize(attended, dim=-1) * w).sum(-1)

    def forward(self, views: torch.Tensor) -> torch.Tensor:
        """View 0 is the global view, the rest detail crops -> fused (num_classes,) logits."""
        per_view = self.view_logits(views)
        if per_view.size(0) == 1:
            return per_view[0]
        w = torch.sigmoid(self.view_logit)
        return w * per_view[0] + (1 - w) * per_view[1:].mean(0)


def _resize_short(image: Image.Image, short: int) -> Image.Image:
    w, h = image.size
    if w <= h:
        return image.resize((short, int(short * h / w)), Image.BILINEAR)
    return image.resize((int(short * w / h), short), Image.BILINEAR)  # torchvision's Resize(int) truncates too


def _center_crop(image: Image.Image, size: int) -> Image.Image:
    w, h = image.size
    left, top = int(round((w - size) / 2.0)), int(round((h - size) / 2.0))
    return image.crop((left, top, left + size, top + size))


def _to_tensor(image: Image.Image) -> torch.Tensor:
    import numpy as np
    array = torch.from_numpy(np.asarray(image, dtype="float32") / 255.0).permute(2, 0, 1)
    return (array - IMAGENET_MEAN) / IMAGENET_STD


def make_views(image: Image.Image, detail_crops: int = 9) -> torch.Tensor:
    """The evaluation views of training: global = short side 256, centre 224; detail = short side 512, centre 448,
    the first `detail_crops` cells of its 3x3 grid of 224 crops. Big files are first shrunk to a 1024 px long side, as
    the training loader did."""
    image = image.convert("RGB")
    if max(image.size) > 1024:
        image = image.copy()
        image.thumbnail((1024, 1024))
    views = [_to_tensor(_center_crop(_resize_short(image, 256), 224))]
    if detail_crops > 0:
        square = _center_crop(_resize_short(image, 256 * MAG), 224 * MAG)
        step = (224 * MAG - 224) / 2
        offsets = [(round(r * step), round(c * step)) for r in range(3) for c in range(3)]
        for cell in GRID_ORDER[:detail_crops]:
            top, left = offsets[cell]
            views.append(_to_tensor(square.crop((left, top, left + 224, top + 224))))
    return torch.stack(views)


def load_state(path: str) -> dict:
    """The exported weights, renamed from the training code's module names to this file's."""
    from safetensors.torch import load_file
    raw = load_file(path, device="cpu")
    renames = {"features.scale": "scale", "features.shift": "shift", "fc.weight": "prototypes", "fc.log_scale": "log_scale"}
    state = {}
    for key, value in raw.items():
        if key.startswith("features.backbone."):
            name = "backbone." + key[len("features.backbone."):]
        else:
            name = renames.get(key, key)
        state[name] = value.float()
    return state


class StyleModel:
    """Loads DetailStyleNet if its weights are present; `probabilities` returns the 27 movement probabilities in the
    order of art_styles.ART_MOVEMENTS (WikiArt's folder order, the order the model was trained with)."""

    def __init__(self, weights_path: Optional[str] = None, detail_crops: Optional[int] = None):
        self.weights_path = os.path.abspath(weights_path or os.environ.get("STYLE_MODEL_PATH", DEFAULT_WEIGHTS))
        self.detail_crops = int(detail_crops if detail_crops is not None else os.environ.get("STYLE_DETAIL_CROPS", 9))
        self.net: Optional[DetailStyleNet] = None
        self.name = "wikiart-clip-vitb16-detail"

    @property
    def is_ready(self) -> bool:
        return self.net is not None

    def load(self) -> bool:
        if os.environ.get("STYLE_MODEL", "detail") == "zero-shot":
            logger.info("STYLE_MODEL=zero-shot: movements scored by CLIP zero-shot.")
            return False
        if not os.path.isfile(self.weights_path):
            logger.warning("Style model weights not found at %s; movements fall back to CLIP zero-shot.", self.weights_path)
            return False
        net = DetailStyleNet()
        missing, unexpected = net.load_state_dict(load_state(self.weights_path), strict=False)
        if missing or unexpected:
            raise ValueError(f"Style model weights do not match: missing {missing[:5]}, unexpected {unexpected[:5]}")
        self.net = net.eval()
        logger.info("Style model loaded from %s (%d detail crops).", self.weights_path, self.detail_crops)
        return True

    @torch.no_grad()
    def probabilities(self, image: Image.Image) -> List[float]:
        if self.net is None:
            raise RuntimeError("Style model is not loaded")
        logits = self.net(make_views(image, self.detail_crops))
        return torch.softmax(logits, dim=-1).tolist()
