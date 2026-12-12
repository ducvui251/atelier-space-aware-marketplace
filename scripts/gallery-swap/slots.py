"""Slot definitions, read from the contracts source so there is no second copy to drift."""
import json
import math
from pathlib import Path

ROOMS = ("vr-gallery-japanese-garden", "vr-gallery-product-painting", "vr-gallery-house-baked")

_CONTRACTS = Path(__file__).resolve().parents[2] / "packages" / "contracts" / "src"
_SOURCES = ("new-gallery-artwork-slots.ts", "gallery-artwork-slots.ts")


def load_slots(room: str) -> list[dict]:
    """The room's slots in index order: one JSON object per line under `"<room>": [`."""
    for name in _SOURCES:
        lines = iter((_CONTRACTS / name).read_text(encoding="utf-8").splitlines())
        if not any(line.strip() == f'"{room}": [' for line in lines):
            continue
        slots = []
        for line in lines:  # continues after the header line
            text = line.strip()
            if text.startswith("]"):
                break
            if text.startswith("{"):
                slots.append(json.loads(text.rstrip(",")))
        return slots
    raise ValueError(f"No slots defined for room {room}")


def wall_id(room: str, index: int) -> str:
    return f"premade-{room}-{index}"


def slot_transform(slot: dict) -> dict:
    """Python twin of gallerySlotTransform; the server rejects anything more than 0.001 off."""
    center, normal = slot["center"], slot["normal"]
    rotation = slot.get("rotation") or (0, math.degrees(math.atan2(normal[0], normal[1])), 0)
    return {
        "positionX": center[0] + normal[0] * 0.015,
        "positionY": center[1],
        "positionZ": center[2] + normal[1] * 0.015,
        "rotationX": rotation[0],
        "rotationY": rotation[1],
        "rotationZ": rotation[2],
        "scale": 1,
    }
