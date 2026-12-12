"""Choose which paintings hang in which slot. Frames crop to fill, so shape fit comes first."""
import struct


def image_size(data: bytes) -> tuple[int, int]:
    """Pixel size from a PNG or JPEG header."""
    if data.startswith(b"\x89PNG"):
        return struct.unpack(">II", data[16:24])
    position = 2
    while data[:2] == b"\xff\xd8" and position + 9 <= len(data):
        marker = data[position + 1]
        if 0xC0 <= marker <= 0xCF and marker not in (0xC4, 0xC8, 0xCC):
            height, width = struct.unpack(">HH", data[position + 5:position + 9])
            return width, height
        position += 2 + struct.unpack(">H", data[position + 2:position + 4])[0]
    raise ValueError("not a PNG or JPEG header")


def crop_loss(width: float, height: float, slot: dict) -> float:
    picture, frame = width / height, slot["width"] / slot["height"]
    return 1 - min(picture, frame) / max(picture, frame)


def assign(candidates: list[dict], slots: list[dict], max_loss: float = 0.15) -> list[str]:
    """One distinct work per slot (bipartite matching). Earlier candidates are preferred."""
    options = [sorted((c for c in range(len(candidates))
                       if crop_loss(candidates[c]["widthPx"], candidates[c]["heightPx"], slot) <= max_loss),
                      key=lambda c: (c, crop_loss(candidates[c]["widthPx"], candidates[c]["heightPx"], slot)))
               for slot in slots]
    holder: dict[int, int] = {}  # candidate -> slot

    def place(slot: int, seen: set) -> bool:
        free = [c for c in options[slot] if c not in holder]
        if free:
            holder[free[0]] = slot
            return True
        for c in options[slot]:
            if c not in seen:
                seen.add(c)
                if place(holder[c], seen):
                    holder[c] = slot
                    return True
        return False

    unfilled = [i for i in range(len(slots)) if not place(i, set())]
    if unfilled:
        raise ValueError(f"no suitable painting for slots {unfilled}")
    by_slot = {slot: candidates[c]["id"] for c, slot in holder.items()}
    return [by_slot[i] for i in range(len(slots))]
