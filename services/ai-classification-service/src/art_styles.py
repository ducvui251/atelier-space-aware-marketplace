"""The 27 WikiArt art movements and how their scores are ranked.

Kept apart from the model so a classifier trained on WikiArt can replace CLIP's zero-shot scoring (see
ArtClassifier.classify_style) without changing the API. Names are the art movements the web app offers.
"""
from typing import Any, Dict, List, Sequence

# (name shown in the web app, description CLIP compares the picture with); one per WikiArt style.
ART_MOVEMENTS = [
    ("Abstract Expressionism", "a painting in the Abstract Expressionism style"),
    ("Action Painting", "a painting in the Action Painting style"),
    ("Analytical Cubism", "a painting in the Analytical Cubism style"),
    ("Art Nouveau", "a painting in the Art Nouveau style"),
    ("Baroque", "a painting in the Baroque style"),
    ("Color Field Painting", "a painting in the Color Field Painting style"),
    ("Contemporary Realism", "a painting in the Contemporary Realism style"),
    ("Cubism", "a painting in the Cubism style"),
    ("Early Renaissance", "a painting in the Early Renaissance style"),
    ("Expressionism", "a painting in the Expressionism style"),
    ("Fauvism", "a painting in the Fauvism style"),
    ("High Renaissance", "a painting in the High Renaissance style"),
    ("Impressionism", "a painting in the Impressionism style"),
    ("Mannerism", "a painting in the Mannerism (Late Renaissance) style"),
    ("Minimalism", "a painting in the Minimalism style"),
    ("Naive Art", "a painting in the Naive Art (Primitivism) style"),
    ("New Realism", "a painting in the New Realism style"),
    ("Northern Renaissance", "a painting in the Northern Renaissance style"),
    ("Pointillism", "a painting in the Pointillism style"),
    ("Pop Art", "a painting in the Pop Art style"),
    ("Post-Impressionism", "a painting in the Post-Impressionism style"),
    ("Realism", "a painting in the Realism style"),
    ("Rococo", "a painting in the Rococo style"),
    ("Romanticism", "a painting in the Romanticism style"),
    ("Symbolism", "a painting in the Symbolism style"),
    ("Synthetic Cubism", "a painting in the Synthetic Cubism style"),
    ("Ukiyo-e", "a painting in the Japanese Ukiyo-e style"),
]


def rank_movements(probabilities: Sequence[float], top_k: int = 3) -> List[Dict[str, Any]]:
    """The `top_k` most likely movements, best first. `probabilities` follows the order of ART_MOVEMENTS."""
    if len(probabilities) != len(ART_MOVEMENTS):
        raise ValueError(f"Expected {len(ART_MOVEMENTS)} probabilities, got {len(probabilities)}")
    scored = [{"style": name, "confidence": round(float(p), 4)} for (name, _), p in zip(ART_MOVEMENTS, probabilities)]
    return sorted(scored, key=lambda item: item["confidence"], reverse=True)[:top_k]
