"""Remove the original artwork and presentation effects; retain the gallery shell.

Run: python scripts/clean-richards-gallery.py path/to/downloaded-original.glb
The downloaded GLB stays untouched. Assertions also verify the cleaned asset.
"""
import json
import struct
import sys
from pathlib import Path

folder = Path(__file__).resolve().parents[1] / "apps/web-gateway/public/pre-made-models"
source = Path(sys.argv[1])
target = folder / "richards-gallery-clean.glb"
data = source.read_bytes()
assert data[:4] == b"glTF"
json_size = struct.unpack_from("<I", data, 12)[0]
doc = json.loads(data[20:20 + json_size])
binary = data[28 + json_size:]
assert not doc.get("skins")
assert not any("sparse" in accessor for accessor in doc["accessors"])

artwork = {
    "Loveknot_Manual_Bake", "boat_manual_bake", "end_frame_manual_bake",
    "seal_manual_bake", "propinquity_early_manual_bake", "london_eye_manual_bake",
    "simon_manual_bake", "weebo_manual_bake", "jag_manual_bake", "jake_manua_bake",
    "scarlett_manual_bake", "eddie_manuel_bake", "holly_manual_bake",
    "squirrel_manual_bake", "tess_manual_bake", "tiggy_manual_bake",
    "aston_manual_bake", "propinquity_manual_bake",
}
effects = {
    "XXX_DO_NOT_RENDER", "lens_flare", "Material_49", "corridor_volume",
    "dream_catcher", "light_beam", "projection_1", "projection_2", "material",
    "butterfly-baked",
}
removed = {i for i, material in enumerate(doc["materials"])
           if material.get("name") in artwork | effects}
assert len({doc["materials"][i]["name"] for i in removed} & artwork) == len(artwork)

mesh_map = {}
meshes = []
for i, mesh in enumerate(doc["meshes"]):
    mesh["primitives"] = [p for p in mesh["primitives"] if p.get("material") not in removed]
    if mesh["primitives"]:
        mesh_map[i] = len(meshes)
        meshes.append(mesh)
for node in doc["nodes"]:
    if "mesh" in node:
        mesh = node.pop("mesh")
        if mesh in mesh_map:
            node["mesh"] = mesh_map[mesh]
doc["meshes"] = meshes
doc.pop("animations", None)

def compact(key, indices):
    indices = sorted(set(indices))
    mapping = {old: new for new, old in enumerate(indices)}
    doc[key] = [doc[key][i] for i in indices]
    return mapping

primitives = [p for mesh in meshes for p in mesh["primitives"]]
materials = compact("materials", (p["material"] for p in primitives))
for p in primitives:
    p["material"] = materials[p["material"]]
# The wall atlases include baked pictures/shadows; use clean, lit plaster instead.
for material in doc["materials"]:
    if material.get("name") in {"Walls", "Walls_a", "Material_3993"}:
        material.pop("extensions", None)
        material["pbrMetallicRoughness"] = {
            "baseColorFactor": [0.92, 0.91, 0.88, 1],
            "metallicFactor": 0,
            "roughnessFactor": 0.9,
        }
accessors = compact("accessors", [i for p in primitives for i in p["attributes"].values()]
                    + [p["indices"] for p in primitives if "indices" in p]
                    + [i for p in primitives for t in p.get("targets", []) for i in t.values()])
for p in primitives:
    p["attributes"] = {key: accessors[i] for key, i in p["attributes"].items()}
    if "indices" in p:
        p["indices"] = accessors[p["indices"]]
    for morph in p.get("targets", []):
        for key, i in morph.items():
            morph[key] = accessors[i]

def texture_infos(value):
    if isinstance(value, dict):
        for key, child in value.items():
            if key.endswith("Texture") and isinstance(child, dict) and "index" in child:
                yield child
            else:
                yield from texture_infos(child)

infos = [info for material in doc["materials"] for info in texture_infos(material)]
textures = compact("textures", (info["index"] for info in infos))
for info in infos:
    info["index"] = textures[info["index"]]
images = compact("images", (texture["source"] for texture in doc["textures"]))
for texture in doc["textures"]:
    texture["source"] = images[texture["source"]]
views = compact("bufferViews", [a["bufferView"] for a in doc["accessors"]]
                + [image["bufferView"] for image in doc["images"]])
for item in doc["accessors"] + doc["images"]:
    item["bufferView"] = views[item["bufferView"]]
packed = bytearray()
for view in doc["bufferViews"]:
    packed.extend(b"\0" * (-len(packed) % 4))
    offset = view.get("byteOffset", 0)
    content = binary[offset:offset + view["byteLength"]]
    assert len(content) == view["byteLength"]
    view.update(buffer=0, byteOffset=len(packed))
    packed.extend(content)
doc["buffers"] = [{"byteLength": len(packed)}]
doc["asset"]["copyright"] = "Richard's Art Gallery by shinymagic, CC BY 4.0; artwork removed for Atelier."
assert not any(m.get("name") in artwork | effects for m in doc["materials"])
assert {"Walls", "Walls_a", "Material_3993"} <= {m.get("name") for m in doc["materials"]}
assert all("baseColorTexture" not in m["pbrMetallicRoughness"]
           for m in doc["materials"] if m.get("name") in {"Walls", "Walls_a", "Material_3993"})
assert all(node.get("mesh", 0) < len(meshes) for node in doc["nodes"])
encoded = json.dumps(doc, separators=(",", ":")).encode()
encoded += b" " * (-len(encoded) % 4)
packed.extend(b"\0" * (-len(packed) % 4))
result = (struct.pack("<4sII", b"glTF", 2, 28 + len(encoded) + len(packed))
          + struct.pack("<I4s", len(encoded), b"JSON") + encoded
          + struct.pack("<I4s", len(packed), b"BIN\0") + packed)
target.write_bytes(result)
assert struct.unpack_from("<I", result, 8)[0] == target.stat().st_size
print(f"Cleaned gallery: {len(meshes)} meshes, {len(result) / 1_000_000:.1f} MB ({len(data) / 1_000_000:.1f} MB original)")
