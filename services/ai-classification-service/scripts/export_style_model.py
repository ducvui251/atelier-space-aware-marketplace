"""Turn a training checkpoint of the MCS-net repository into the service's weights file.

    python scripts/export_style_model.py <model.ckpt> [models/wikiart-clip-detail.safetensors]

Keeps the model weights only (no optimizer state) in float16, which halves the file (about 175 MB); the service
converts them back to float32 when it loads them. features.proj is the same layer as features.backbone.head and is
dropped.
"""
import sys

import torch
from safetensors.torch import save_file


def main(src: str, dst: str) -> None:
    checkpoint = torch.load(src, map_location="cpu", weights_only=False)
    state = checkpoint["state_dict"]
    out = {}
    for key, value in state.items():
        if key.startswith("features.proj."):
            continue
        value = value.detach().clone().contiguous()
        out[key] = value.half() if value.is_floating_point() and value.dim() > 0 else value.float()
    logs = checkpoint.get("logs", {})
    meta = {"epoch": str(logs.get("epoch")), "val_top1": str(list(logs.get("val_topk_accuracy", []))[:1])}
    save_file(out, dst, metadata=meta)
    print(f"{len(out)} tensors -> {dst} {meta}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else "models/wikiart-clip-detail.safetensors")
