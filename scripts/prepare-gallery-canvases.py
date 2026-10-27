"""Project reviewed canvas outlines onto source models, preserving frames and furniture.

Run in background Blender with --factory-startup. Source assets are read-only.
The JSON review file records pixel outlines against matching inspection cameras.
"""
import bpy
import json
import os
import sys
from itertools import combinations
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

arguments = sys.argv[sys.argv.index('--') + 1:]
review_path, views_folder, source_folder, output_path = arguments
with open(review_path, encoding='utf-8') as handle:
    review = json.load(handle)
results = []
source_clouds = {}
for filename, annotations in review.items():
    if not annotations:
        continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(source_folder, filename))
    with open(os.path.join(views_folder, filename + '.json')) as handle:
        cameras = {camera['id']: camera for camera in json.load(handle)}
    dependency_graph = bpy.context.evaluated_depsgraph_get()
    mesh_objects=[obj for obj in bpy.context.scene.objects if obj.type=='MESH']
    vertex_count=sum(len(obj.data.vertices) for obj in mesh_objects)
    stride=max(1,vertex_count//12000)
    cloud=[]
    for obj in mesh_objects:
        for vertex in list(obj.data.vertices)[::stride]:
            point=obj.matrix_world@vertex.co
            cloud.append([point.x,point.z,-point.y])
    source_clouds[filename]=np.array(cloud)
    panels = []
    for index, annotation in enumerate(annotations):
        camera = cameras[filename + '--' + annotation['view']]
        matrix = Matrix(camera['cameraMatrix'])
        origin = matrix.translation
        width, height = camera['resolution']
        def direction(pixel):
            x = (pixel[0] / width - .5) * camera['sensorWidth'] / camera['lens']
            y = (.5 - pixel[1] / height) * camera['sensorWidth'] / camera['lens'] * height / width
            return (matrix.to_3x3() @ Vector((x, y, -1))).normalized()
        polygon = annotation.get('polygon')
        if polygon is None:
            x1,y1,x2,y2 = annotation.get('rect', annotation.get('ellipse'))
            if 'ellipse' in annotation:
                polygon = [[(x1+x2)/2+(x2-x1)/2*np.cos(a), (y1+y2)/2+(y2-y1)/2*np.sin(a)] for a in np.linspace(0,2*np.pi,32,endpoint=False)]
            else: polygon = [[x1,y1],[x2,y1],[x2,y2],[x1,y2]]
        min_x, max_x = min(p[0] for p in polygon), max(p[0] for p in polygon)
        min_y, max_y = min(p[1] for p in polygon), max(p[1] for p in polygon)
        samples = annotation.get('samples', [[min_x+(max_x-min_x)*x, min_y+(max_y-min_y)*y] for x in [.25,.5,.75] for y in [.25,.5,.75]])
        hits = []
        for sample in samples:
            hit, location, normal, face, obj, _ = bpy.context.scene.ray_cast(dependency_graph, origin, direction(sample))
            if not hit:
                continue
            hits.append(location)
        if len(hits)<3:
            raise RuntimeError(f'{filename} canvas {index}: fewer than three surface samples')
        array = np.array([list(hit) for hit in hits])
        if len(hits)>3:
            best_mask=np.ones(len(hits),dtype=bool)
            best_count=0
            for triple in combinations(range(len(hits)),3):
                a,b,c=array[list(triple)]
                candidate=np.cross(b-a,c-a)
                if np.linalg.norm(candidate)<1e-8:continue
                candidate/=np.linalg.norm(candidate)
                mask=np.abs((array-a)@candidate)<.015
                if mask.sum()>best_count:
                    best_mask,best_count=mask,int(mask.sum())
            if best_count<max(3,len(hits)*.6):
                raise RuntimeError(f'{filename} canvas {index}: no reliable canvas plane')
            array=array[best_mask]
            hits=[Vector(point) for point in array]
        centroid = array.mean(axis=0)
        _, singular, vectors = np.linalg.svd(array-centroid)
        normal = Vector(vectors[-1]).normalized()
        if normal.length < .5:
            raise RuntimeError(f'{filename} canvas {index}: degenerate plane')
        if normal.dot(origin-hits[0]) < 0:
            normal.negate()
        surface_point = Vector(centroid)
        deviation = max((hit-surface_point).dot(normal) for hit in hits)
        if deviation > .08:
            raise RuntimeError(f'{filename} canvas {index}: samples cross an object/frame ({deviation:.3f}m)')
        plane_point = surface_point + normal * (deviation+annotation.get('offset', .02))
        vertices = []
        for pixel in polygon:
            ray = direction(pixel)
            denominator = ray.dot(normal)
            if abs(denominator) < .05:
                raise RuntimeError(f'{filename} canvas {index}: grazing projection')
            distance = (plane_point-origin).dot(normal)/denominator
            if distance < 0 or distance > 100:
                raise RuntimeError(f'{filename} canvas {index}: invalid projection distance')
            point = origin+ray*distance
            # Blender Z-up to glTF Y-up, in world coordinates.
            vertices.append([point.x, point.z, -point.y])
        panels.append({'name': f'NeutralCanvas_{index+1:03}', 'positions': vertices, 'normal': [normal.x, normal.z, -normal.y], 'reviewView': annotation['view'], **({'transfer':annotation['transfer'],'transferObject':annotation.get('transferObject')} if 'transfer' in annotation else {})})
    transfers = {}
    for panel in panels:
        if 'transfer' in panel:
            source_file, source_index = panel['transfer']
            transfers.setdefault(source_file, []).append((source_index,panel))
    for source_file, anchors in transfers.items():
        source_group = next(item for item in results if item['file']==source_file)
        source_points = np.array([point for source_index, panel in anchors for point in source_group['panels'][source_index]['positions']])
        target_points = np.array([point for source_index, panel in anchors for point in panel['positions']])
        source_mean,target_mean=source_points.mean(axis=0),target_points.mean(axis=0)
        a,b=source_points-source_mean,target_points-target_mean
        u,s,vt=np.linalg.svd(a.T@b)
        correction=np.eye(3);correction[2,2]=np.sign(np.linalg.det(u@vt))
        rotation=u@correction@vt
        scale=np.sum(s*np.diag(correction))/np.sum(a*a)
        translation=target_mean-scale*source_mean@rotation
        residual=np.linalg.norm(scale*source_points@rotation+translation-target_points,axis=1)
        print(f'ALIGNMENT {source_file}: scale={scale:.6f} rms={np.sqrt(np.mean(residual**2)):.4f}m max={max(residual):.4f}m',flush=True)
        if max(residual)>.08:
            raise RuntimeError(f'Room transfer is not accurate enough: {source_file}')
        target_object_name=next((panel.get('transferObject') for _,panel in anchors if panel.get('transferObject')),None)
        if target_object_name:
            obj=bpy.data.objects[target_object_name]
            points=[]
            for vertex in obj.data.vertices:
                point=obj.matrix_world@vertex.co
                points.append(Vector((point.x,point.z,-point.y)))
            tree=BVHTree.FromPolygons(points,[list(p.vertices) for p in obj.data.polygons])
            cloud=source_clouds[source_file]
            for iteration in range(20):
                moved=scale*cloud@rotation+translation
                pairs=[tree.find_nearest(Vector(point)) for point in moved]
                distances=np.array([pair[3] if pair[0] is not None else 1000 for pair in pairs])
                mask=distances<min(.12,float(np.quantile(distances,.8)))
                a=cloud[mask];b=np.array([list(pair[0]) for pair,keep in zip(pairs,mask) if keep])
                source_mean,target_mean=a.mean(axis=0),b.mean(axis=0)
                a,b=a-source_mean,b-target_mean
                u,s,vt=np.linalg.svd(a.T@b)
                correction=np.eye(3);correction[2,2]=np.sign(np.linalg.det(u@vt))
                rotation=u@correction@vt
                scale=np.sum(s*np.diag(correction))/np.sum(a*a)
                translation=target_mean-scale*source_mean@rotation
            print(f'GEOMETRY_ALIGNMENT {source_file}: median={np.median(distances):.4f}m p80={np.quantile(distances,.8):.4f}m',flush=True)
            if np.quantile(distances,.8)>.035:
                raise RuntimeError(f'Geometry alignment needs manual review: {source_file}')
        anchored={index for index,panel in anchors}
        for index,panel in enumerate(source_group['panels']):
            if index in anchored:continue
            vertices=(scale*np.array(panel['positions'])@rotation+translation).tolist()
            transformed_normal=(np.array(panel['normal'])@rotation).tolist()
            panels.append({'name':f'NeutralCanvas_{len(panels)+1:03}','positions':vertices,'normal':transformed_normal,'reviewView':f'transferred:{source_file}:{index}'})
    results.append({'file': filename, 'panels': panels})
    print(f'PROJECTED {filename}: {len(panels)} canvases', flush=True)
with open(output_path, 'w', encoding='utf-8') as handle:
    json.dump(results, handle, indent=2)
