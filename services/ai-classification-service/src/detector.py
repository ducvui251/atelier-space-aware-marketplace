"""Open-source "is this image AI-generated?" detector.

A Community Forensics classifier, with optional Hugging Face image-classification model overrides.
Detectors like this are unreliable on
generators they were not trained on and after compression, so the score is only ever a signal: the platform labels
a work from it but an admin, not this score, has the last word (see docs in the plan).
"""
import logging
import os
from typing import Any, Callable, Dict, List, Optional

from PIL import Image

logger = logging.getLogger("detector")

DEFAULT_DETECTOR_MODEL = "Organika/sdxl-detector"
COMMUNITY_FORENSICS_MODEL = "OwensLab/commfor-model-384"


def load_community_forensics(model_name: str) -> Callable[[Image.Image], float]:
    """Load the authors' ViT architecture and evaluation preprocessing on CPU."""
    import timm
    import torch
    from huggingface_hub import hf_hub_download
    from safetensors.torch import load_file
    from torchvision import transforms

    model = timm.create_model("vit_small_patch16_384.augreg_in21k_ft_in1k", pretrained=False, num_classes=1)
    weights = load_file(hf_hub_download(repo_id=model_name, filename="model.safetensors"), device="cpu")
    # The authors' wrapper stores the timm backbone under `vit`.
    model.load_state_dict({key.removeprefix("vit."): value for key, value in weights.items()}, strict=True)
    model.eval()
    preprocess = transforms.Compose([
        transforms.Resize(440), transforms.CenterCrop(384), transforms.ToTensor(),
        transforms.Normalize(mean=[0.485, 0.456, 0.406], std=[0.229, 0.224, 0.225]),
    ])

    def predict(image: Image.Image) -> float:
        with torch.inference_mode():
            return float(torch.sigmoid(model(preprocess(image.convert("RGB")).unsqueeze(0))).item())

    return predict

# Label names different detector models use for "this is AI" / "this is a real image".
AI_LABELS = ("artificial", "ai", "fake", "generated", "synthetic", "ai-generated", "sdxl")
HUMAN_LABELS = ("human", "real", "authentic", "natural", "not_ai")


def ai_probability_from_scores(scores: List[Dict[str, Any]]) -> float:
    """Collapse a classification result `[{label, score}, ...]` to P(AI-generated) in [0, 1].

    Uses the AI-side label when the model has one, otherwise 1 - P(human-side label), and raises when neither
    can be recognised so a model swap with unexpected labels fails loudly instead of returning a wrong number.
    """
    by_label = {str(item["label"]).strip().lower(): float(item["score"]) for item in scores}
    for name in AI_LABELS:
        if name in by_label:
            return max(0.0, min(1.0, by_label[name]))
    for name in HUMAN_LABELS:
        if name in by_label:
            return max(0.0, min(1.0, 1.0 - by_label[name]))
    raise ValueError(f"Unrecognised detector labels: {sorted(by_label)}")


class AiImageDetector:
    def __init__(self, model_name: Optional[str] = None, pipeline_factory: Optional[Callable[..., Any]] = None):
        self.model_name = model_name or os.getenv("AI_DETECTOR_MODEL", DEFAULT_DETECTOR_MODEL)
        self._pipeline_factory = pipeline_factory
        self._pipeline: Any = None
        self._predict: Any = None
        self.is_ready = False

    def load_model(self) -> None:
        try:
            if self.model_name == COMMUNITY_FORENSICS_MODEL and self._pipeline_factory is None:
                self._predict = load_community_forensics(self.model_name)
                self.is_ready = True
                return
            factory = self._pipeline_factory
            if factory is None:
                from transformers import pipeline as hf_pipeline  # imported lazily: heavy, and tests inject a fake

                factory = hf_pipeline
            logger.info("Loading AI-image detector: %s", self.model_name)
            self._pipeline = factory("image-classification", model=self.model_name)
            self.is_ready = True
        except Exception:
            self.is_ready = False
            raise

    def detect(self, image: Image.Image) -> Dict[str, Any]:
        if not self.is_ready:
            raise RuntimeError("Detector model is not loaded")
        if self._predict is not None:
            probability = self._predict(image)
        else:
            scores = self._pipeline(image.convert("RGB"), top_k=None)
            probability = ai_probability_from_scores(scores)
        return {
            "aiProbability": round(probability, 4),
            "label": "ai" if probability >= 0.5 else "human",
            "model": self.model_name,
        }


detector_instance = AiImageDetector()
