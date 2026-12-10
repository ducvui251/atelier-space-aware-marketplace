import io
import os
import logging
from typing import List, Dict, Any, Optional
import requests
from PIL import Image
import torch

from .art_styles import ART_MOVEMENTS, rank_movements
from .genres import GENRES, rank_genres
from .techniques import TECHNIQUES, rank_techniques
from .style_model import StyleModel

logger = logging.getLogger("classifier")

# Curated list of art movements / categories
DEFAULT_ART_STYLES = [
    "Impressionism",
    "Post-Impressionism",
    "Baroque",
    "Renaissance",
    "Realism",
    "Romanticism",
    "Abstract",
    "Cubism",
    "Expressionism",
    "Surrealism",
    "Japanese Art",
    "Minimalism",
    "Contemporary",
    "Art Nouveau",
    "Pop Art"
]

STYLE_PROMPTS = [
    f"a painting in {style} style" for style in DEFAULT_ART_STYLES
]

# Neutral, varied descriptions an image is compared against when the caller gives no distractor prompts.
GENERIC_PROMPTS = [
    "a photo of a cat", "a city street at night", "a portrait of a woman", "a landscape with mountains and a lake",
    "an abstract painting with geometric shapes", "a bowl of fruit on a table", "a futuristic robot", "a dragon flying over a castle",
    "a still life with flowers in a vase", "a sunset over the ocean", "a crowded market scene", "a close-up of a human face",
    "a forest in autumn", "a spaceship in outer space", "a watercolor of a boat on a river", "a black and white sketch of a horse",
    "a portrait of an old man", "a modern building with glass windows", "a field of sunflowers", "a snowy village in winter",
    "a plate of food on a wooden table", "a warrior holding a sword", "a child playing in a garden", "an underwater scene with fish",
]


class ArtClassifier:
    def __init__(self, model_name: str = "openai/clip-vit-base-patch32"):
        self.model_name = model_name
        self.device = "cuda" if torch.cuda.is_available() else ("mps" if torch.backends.mps.is_available() else "cpu")
        self.model = None
        self.processor = None
        self.is_ready = False
        self.styles = DEFAULT_ART_STYLES
        self.text_prompts = STYLE_PROMPTS
        self.text_features = None
        self.movement_features = None
        self.genre_features = None
        self.technique_features = None
        # Fine-tuned WikiArt movement classifier; when its weights are missing movements use CLIP zero-shot.
        self.style_model = StyleModel()

    def load_model(self):
        """Initializes the CLIP model and pre-computes text embeddings for fast classification."""
        try:
            from transformers import CLIPProcessor, CLIPModel
            logger.info(f"Loading vision-language model: {self.model_name} on {self.device}...")
            self.model = CLIPModel.from_pretrained(self.model_name).to(self.device)
            self.processor = CLIPProcessor.from_pretrained(self.model_name)
            self.model.eval()

            # Precompute text embeddings for all art style prompts
            with torch.no_grad():
                text_inputs = self.processor(
                    text=self.text_prompts,
                    return_tensors="pt",
                    padding=True
                ).to(self.device)
                text_features = self.model.get_text_features(**text_inputs)
                self.text_features = text_features / text_features.norm(dim=-1, keepdim=True)

            with torch.no_grad():
                movement_inputs = self.processor(text=[prompt for _, prompt in ART_MOVEMENTS], return_tensors="pt", padding=True).to(self.device)
                movement_features = self.model.get_text_features(**movement_inputs)
                self.movement_features = movement_features / movement_features.norm(dim=-1, keepdim=True)

            with torch.no_grad():
                genre_inputs = self.processor(text=[prompt for _, prompt in GENRES], return_tensors="pt", padding=True).to(self.device)
                genre_features = self.model.get_text_features(**genre_inputs)
                self.genre_features = genre_features / genre_features.norm(dim=-1, keepdim=True)
                technique_inputs = self.processor(text=[prompt for _, prompt in TECHNIQUES], return_tensors="pt", padding=True).to(self.device)
                technique_features = self.model.get_text_features(**technique_inputs)
                self.technique_features = technique_features / technique_features.norm(dim=-1, keepdim=True)

            self.is_ready = True
            logger.info("AI Art Classifier model loaded and ready.")
        except Exception as e:
            logger.error(f"Failed to load CLIP model: {e}")
            self.is_ready = False
            raise e
        try:
            self.style_model.load()
        except Exception as e:
            # A broken weights file must not take the zero-shot classifier down with it.
            logger.error(f"Failed to load the style model, using CLIP zero-shot for movements: {e}")
            self.style_model.net = None

    def prompt_match(self, image: Image.Image, prompt: str, distractors: Optional[List[str]] = None) -> Dict[str, float]:
        """How well `prompt` describes `image`, as a rank among other descriptions.

        Raw CLIP similarity is small and uncalibrated (about 0.2-0.35 even for a good caption), so the score is
        relative: the share of distractor descriptions the artist's prompt out-scores for this image. An unrelated
        prompt lands near 0.5 (a coin flip against the distractors), a prompt that really describes the image near 1.
        It shows the prompt DESCRIBES the picture, not that it GENERATED it; anyone can caption a stolen image.
        """
        if not self.is_ready:
            raise RuntimeError("CLIP model is not loaded")
        extras = [text for text in (distractors or []) if text.strip() and text.strip() != prompt.strip()]
        others = list(GENERIC_PROMPTS) + extras[:40]
        with torch.no_grad():
            image_inputs = self.processor(images=image.convert("RGB"), return_tensors="pt").to(self.device)
            image_features = self.model.get_image_features(**image_inputs)
            image_features = image_features / image_features.norm(dim=-1, keepdim=True)
            # CLIP's text tower reads at most 77 tokens; truncate long prompts instead of failing.
            text_inputs = self.processor(text=[prompt] + others, return_tensors="pt", padding=True, truncation=True, max_length=77).to(self.device)
            text_features = self.model.get_text_features(**text_inputs)
            text_features = text_features / text_features.norm(dim=-1, keepdim=True)
            similarities = (image_features @ text_features.T)[0]
        prompt_similarity = float(similarities[0])
        beaten = sum(1 for value in similarities[1:].tolist() if prompt_similarity > value)
        return {"similarity": round(prompt_similarity, 4), "score": round(beaten / len(others), 4)}

    def classify_style(self, image: Image.Image, top_k: int = 3) -> Dict[str, Any]:
        """WikiArt movement, genre and artwork type. Movements come from the fine-tuned detail model when it is loaded,
        otherwise from CLIP zero-shot; genre and type are always CLIP zero-shot. Confidences are softmax shares among
        the labels of one kind, not a measured accuracy."""
        if not self.is_ready:
            raise RuntimeError("CLIP model is not loaded")
        with torch.no_grad():
            image_inputs = self.processor(images=image.convert("RGB"), return_tensors="pt").to(self.device)
            image_features = self.model.get_image_features(**image_inputs)
            image_features = image_features / image_features.norm(dim=-1, keepdim=True)
            if self.style_model.is_ready:
                probabilities = self.style_model.probabilities(image)
            else:
                probabilities = torch.softmax((image_features @ self.movement_features.T)[0] * 100.0, dim=-1).tolist()
        genre_probabilities = torch.softmax((image_features @ self.genre_features.T)[0] * 100.0, dim=-1).tolist()
        technique_probabilities = torch.softmax((image_features @ self.technique_features.T)[0] * 100.0, dim=-1).tolist()
        return {
            "styles": rank_movements(probabilities, top_k),
            "genres": rank_genres(genre_probabilities, top_k),
            "techniques": rank_techniques(technique_probabilities, top_k),
            "model": self.model_name,
            "styleModel": self.style_model.name if self.style_model.is_ready else "clip-zero-shot",
        }

    def embed(self, image: Image.Image) -> Dict[str, Any]:
        """The picture as a unit-length CLIP vector: the dot product of two says how alike they look."""
        if not self.is_ready:
            raise RuntimeError("CLIP model is not loaded")
        with torch.no_grad():
            image_inputs = self.processor(images=image.convert("RGB"), return_tensors="pt").to(self.device)
            features = self.model.get_image_features(**image_inputs)
            features = features / features.norm(dim=-1, keepdim=True)
        return {"embedding": [round(value, 6) for value in features[0].tolist()], "model": self.model_name}

    def extract_dominant_colors(self, image: Image.Image, num_colors: int = 4) -> List[str]:
        """Extract dominant colors as hex codes from the image."""
        try:
            # Resize image to speed up processing
            small_img = image.convert("RGB").resize((120, 120))
            # Quantize to reduce number of colors
            quantized = small_img.quantize(colors=num_colors, method=Image.Quantize.MEDIANCUT)
            palette = quantized.getpalette()[:num_colors * 3]
            
            colors = []
            for i in range(num_colors):
                r = palette[i * 3]
                g = palette[i * 3 + 1]
                b = palette[i * 3 + 2]
                hex_color = f"#{r:02x}{g:02x}{b:02x}"
                colors.append(hex_color)
            return colors
        except Exception as e:
            logger.warning(f"Failed to extract dominant colors: {e}")
            return ["#2a2a2a", "#8c8c8c", "#e0e0e0"]

    def load_image_from_source(self, image_source: str) -> Image.Image:
        """Loads a PIL image from an HTTP URL or local filesystem path."""
        if image_source.startswith("/img/"):
            local_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../../apps/web-gateway/public", image_source.lstrip("/")))
            scratch_path = os.path.abspath(os.path.join(
                os.path.expanduser("~"),
                ".gemini/antigravity-ide/brain/45c8cd9c-f1cb-496f-a335-c4ab0b204bf0/scratch/Atelier-database/public",
                image_source.lstrip("/")
            ))
            if os.path.exists(local_path):
                image_source = local_path
            elif os.path.exists(scratch_path):
                image_source = scratch_path
            else:
                image_source = f"http://localhost:3000{image_source}"

        if image_source.startswith("http://") or image_source.startswith("https://"):
            headers = {
                "User-Agent": "Mozilla/5.0 (compatible; AtelierClassifier/1.0; +http://localhost)"
            }
            resp = requests.get(image_source, headers=headers, timeout=15)
            resp.raise_for_status()
            image = Image.open(io.BytesIO(resp.content))
        elif os.path.exists(image_source):
            image = Image.open(image_source)
        else:
            raise ValueError(f"Image source not found or invalid: {image_source}")

        return image.convert("RGB")

    def classify(self, image: Image.Image, top_k: int = 3) -> Dict[str, Any]:
        """Classifies the given image against art styles and returns predictions."""
        if not self.is_ready or self.model is None or self.processor is None:
            raise RuntimeError("Model is not initialized.")

        # Extract dominant colors
        dominant_colors = self.extract_dominant_colors(image)

        # Process image with CLIP
        with torch.no_grad():
            image_inputs = self.processor(images=image, return_tensors="pt").to(self.device)
            image_features = self.model.get_image_features(**image_inputs)
            image_features = image_features / image_features.norm(dim=-1, keepdim=True)

            # Cosine similarity between image and precomputed text prompts
            similarity = (image_features @ self.text_features.T).squeeze(0)
            probs = torch.softmax(similarity * 100.0, dim=-1).cpu().numpy()

        # Build results
        scored_styles = [
            {"style": self.styles[i], "confidence": round(float(probs[i]), 4)}
            for i in range(len(self.styles))
        ]
        # Sort descending by confidence
        scored_styles.sort(key=lambda x: x["confidence"], reverse=True)

        primary_style = scored_styles[0]["style"]
        top_styles = scored_styles[:top_k]

        # Orientation detection
        w, h = image.size
        ratio = w / h
        if 0.9 <= ratio <= 1.1:
            orientation = "square"
        elif ratio > 1.1:
            orientation = "landscape"
        else:
            orientation = "portrait"

        return {
            "primaryStyle": primary_style,
            "topStyles": top_styles,
            "detectedStyles": [s["style"] for s in top_styles if s["confidence"] >= 0.10] or [primary_style],
            "dominantColors": dominant_colors,
            "orientation": orientation,
            "width": w,
            "height": h
        }

classifier_instance = ArtClassifier()
