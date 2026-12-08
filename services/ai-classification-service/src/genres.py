"""The 10 WikiArt genres (what a picture shows) and how their scores are ranked. Names are subjects the web app offers."""
from typing import Any, Dict, List, Sequence

# (name shown in the web app, description CLIP compares the picture with); one per WikiArt genre.
GENRES = [
    ("Abstract", "an abstract painting"),
    ("Cityscape", "a cityscape painting of buildings and streets"),
    ("Genre Scene", "a genre painting of people in everyday life"),
    ("Illustration", "an illustration"),
    ("Landscape", "a landscape painting"),
    ("Nude", "a nude painting"),
    ("Portrait", "a portrait painting"),
    ("Religious", "a religious painting"),
    ("Sketch", "a sketch or study drawing"),
    ("Still Life", "a still life painting"),
]


def rank_genres(probabilities: Sequence[float], top_k: int = 3) -> List[Dict[str, Any]]:
    """The `top_k` most likely genres, best first. `probabilities` follows the order of GENRES."""
    if len(probabilities) != len(GENRES):
        raise ValueError(f"Expected {len(GENRES)} probabilities, got {len(probabilities)}")
    scored = [{"genre": name, "confidence": round(float(p), 4)} for (name, _), p in zip(GENRES, probabilities)]
    return sorted(scored, key=lambda item: item["confidence"], reverse=True)[:top_k]
