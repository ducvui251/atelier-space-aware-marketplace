"""Artwork types (how a work is made) and how their scores are ranked. Names are technique styles the web app offers."""
from typing import Any, Dict, List, Sequence

# (name shown in the web app, description CLIP compares the picture with). The web app's catch-all "Painting" is left out:
# it describes most pictures, so suggesting it would tell the artist nothing.
TECHNIQUES = [
    ("Oil Painting", "an oil painting on canvas with thick brushstrokes"),
    ("Ink Painting", "an ink wash painting with black ink on paper"),
    ("Tempera", "a tempera painting on a wooden panel"),
    ("Watercolor", "a watercolor painting on paper with soft translucent washes"),
    ("Gouache", "a gouache painting with flat opaque matte colors"),
    ("Mixed Media", "a mixed media artwork with collage and several materials"),
    ("Fresco", "a fresco painted on a plaster wall"),
    ("Enamel", "an enamel artwork with glossy fired glass colors on metal"),
    ("Drawing", "a pencil or charcoal drawing"),
    ("Print", "a print such as a woodcut, etching or lithograph"),
    ("Photography", "a photograph taken with a camera"),
]


def rank_techniques(probabilities: Sequence[float], top_k: int = 3) -> List[Dict[str, Any]]:
    """The `top_k` most likely artwork types, best first. `probabilities` follows the order of TECHNIQUES."""
    if len(probabilities) != len(TECHNIQUES):
        raise ValueError(f"Expected {len(TECHNIQUES)} probabilities, got {len(probabilities)}")
    scored = [{"technique": name, "confidence": round(float(p), 4)} for (name, _), p in zip(TECHNIQUES, probabilities)]
    return sorted(scored, key=lambda item: item["confidence"], reverse=True)[:top_k]
