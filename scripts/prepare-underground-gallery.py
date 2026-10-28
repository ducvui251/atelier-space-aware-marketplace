"""Convert the Underground FBX to a self-contained GLB; keep furniture and frames.

Usage: blender --background --factory-startup --python prepare-underground-gallery.py
       -- <input.fbx> <textures-folder> <output.glb>
Packed images are retained when their historical source path is unavailable.
"""
import bpy
import os
import sys

source, textures, output = sys.argv[sys.argv.index('--')+1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=os.path.abspath(source))
for image in bpy.data.images:
    candidate = os.path.join(textures, os.path.basename(image.filepath.replace('\\','/')))
    if os.path.isfile(candidate):
        image.filepath = os.path.abspath(candidate)
        image.reload()
    if not image.packed_file and not os.path.isfile(bpy.path.abspath(image.filepath)):
        raise RuntimeError(f'Missing texture: {image.filepath}')
for obj in list(bpy.context.scene.objects):
    if obj.type in {'CAMERA','LIGHT'}:
        bpy.data.objects.remove(obj,do_unlink=True)
bpy.ops.export_scene.gltf(filepath=os.path.abspath(output),export_format='GLB',export_cameras=False,export_lights=False)
