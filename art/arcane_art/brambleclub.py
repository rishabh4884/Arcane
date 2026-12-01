"""Separate Gorrik's painted bramble club and articulate the knuckles of his right hand.

The sculpt is baked open, so the fingers and the underside of the handle both
receive paint. Work on the resulting glTF without resampling its texture atlas.
"""
import json
import struct
from pathlib import Path

import numpy as np


def rig_club(file):
    path = Path(file)
    raw = path.read_bytes()
    header_size = struct.unpack_from('<I', raw, 12)[0]
    gltf = json.loads(raw[20:20 + header_size])
    buf = bytearray(raw[28 + header_size:])
    nodes, meshes, views, accessors = (gltf[k] for k in ('nodes', 'meshes', 'bufferViews', 'accessors'))
    if any(node.get('name') == 'BrambleClub' for node in nodes):
        return
    primitive = meshes[0]['primitives'][0]
    attrs = primitive['attributes']
    dtypes = {5121: 'u1', 5123: '<u2', 5125: '<u4', 5126: '<f4'}
    sizes = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}

    def read(key):
        a = accessors[key]
        view = views[a['bufferView']]
        dim = sizes[a['type']]
        return np.frombuffer(buf, dtypes[a['componentType']], a['count'] * dim,
                             view.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(-1, dim).copy()

    def store(data, type_, component=5126, target=None, bounds=False):
        buf.extend(bytes((-len(buf)) % 4))
        block = np.ascontiguousarray(data, dtype=dtypes[component]).tobytes()
        view = dict(buffer=0, byteOffset=len(buf), byteLength=len(block))
        buf.extend(block)
        if target:
            view['target'] = target
        views.append(view)
        a = dict(bufferView=len(views)-1, componentType=component, count=len(data), type=type_)
        if bounds:
            a.update(min=data.min(0).tolist(), max=data.max(0).tolist())
        accessors.append(a)
        return len(accessors)-1

    def replace(key, values):
        a = accessors[key]
        view = views[a['bufferView']]
        start = view.get('byteOffset', 0) + a.get('byteOffset', 0)
        block = np.ascontiguousarray(values, dtype=dtypes[a['componentType']]).tobytes()
        if 'byteStride' in view or len(block) > view['byteLength'] - a.get('byteOffset', 0):
            raise ValueError('Cannot update a strided or undersized view')
        buf[start:start+len(block)] = block
        a['count'] = len(values)
        if 'min' in a:
            a.update(min=values.min(0).reshape(-1).tolist(), max=values.max(0).reshape(-1).tolist())

    pos = read(attrs['POSITION'])
    indices = read(primitive['indices']).reshape(-1, 3)
    # UV seams split vertices in the exported file. Weld positions for island
    # detection only, keeping the original per-corner UVs and normals to draw.
    welded, weld = np.unique(pos, axis=0, return_inverse=True)
    parent = list(range(len(welded)))

    def root(k):
        while parent[k] != k:
            parent[k] = parent[parent[k]]
            k = parent[k]
        return k

    for a, b, c in weld[indices]:
        x = root(a)
        parent[root(b)] = x
        parent[root(c)] = x
    by_island = {}
    for i in range(len(welded)):
        by_island.setdefault(root(i), []).append(i)
    club_islands = set()
    for island, ids in by_island.items():
        points = welded[ids]
        lo, hi = points.min(0), points.max(0)
        if hi[0] < -.62 and hi[1] < 1.39 and hi[2] > .68:
            club_islands.add(island)
        elif len(ids) <= 8 and hi[0] < -.80 and .35 < lo[2] and hi[1] < 1.37:
            # Small detached bark flakes at the handle lie on the swept shaft.
            base = np.array([-.85, 1.32, .38])
            shaft = np.array([-.13, -1., 1.07])
            p = points.mean(0)-base
            u = np.clip(p@shaft/(shaft@shaft), 0, 1)
            if np.linalg.norm(p-u*shaft) < .058 and lo[1] > 1.255:
                club_islands.add(island)
    is_club = np.array([root(i) in club_islands for i in weld])
    club_faces = is_club[indices[:, 0]]
    if not 1000 < club_faces.sum() < len(indices)*.25 or not np.all(is_club[indices] == club_faces[:, None]):
        raise ValueError('Check the club islands on the new sculpt')
    replace(primitive['indices'], indices[~club_faces].reshape(-1, 1))
    ids, small = np.unique(indices[club_faces], return_inverse=True)
    grip = np.array([-.85, 1.32, .38]) + .14 * np.array([-.13, -1, 1.07])
    z = np.array([-.13, -1., 1.07]); z /= np.linalg.norm(z)
    x = np.cross([0, 1, 0], z); x /= np.linalg.norm(x)
    basis = np.column_stack((x, np.cross(z, x), z))
    prop = {}
    for attr, width in [('POSITION', 'VEC3'), ('NORMAL', 'VEC3'), ('TEXCOORD_0', 'VEC2'), ('TANGENT', 'VEC4')]:
        if attr not in attrs:
            continue
        values = read(attrs[attr])[ids]
        if attr == 'POSITION':
            values = (values-grip) @ basis
        elif attr != 'TEXCOORD_0':
            values[:, :3] = values[:, :3] @ basis
        prop[attr] = store(values, width, target=34962, bounds=attr=='POSITION')
    meshes.append(dict(name='Bramble club', primitives=[dict(attributes=prop,
        indices=store(small.flatten(), 'SCALAR', 5123, 34963), material=primitive['material'])]))

    skin = gltf['skins'][0]
    bind = [m.reshape(4,4).T for m in read(skin['inverseBindMatrices'])]
    right = next(i for i,n in enumerate(skin['joints']) if nodes[n]['name']=='handR')
    hand_node = skin['joints'][right]
    joints, weights = read(attrs['JOINTS_0']), read(attrs['WEIGHTS_0'])
    belongs = ((joints==right)*weights).sum(1) > .49

    def joint(name, parent_index, start):
        node = len(nodes)
        # New control frames are parallel to the palm's bind frame. The runtime
        # restores identity joint axes, while the exported armature keeps its roll.
        parent_bind = bind[parent_index]
        local = (parent_bind @ np.r_[start, 1])[:3]
        nodes.append(dict(name=name, translation=local.tolist()))
        nodes[skin['joints'][parent_index]].setdefault('children', []).append(node)
        inv = parent_bind.copy()
        inv[:3,3] = -inv[:3,:3] @ start
        bind.append(inv); skin['joints'].append(node)
        return len(bind)-1

    down = np.array([-.09, -.90, .35]); down /= np.linalg.norm(down)
    across = np.array([0., .35, .94]); across -= down*(across@down); across /= np.linalg.norm(across)
    knuckles = np.array([-.825,1.23,.42]) + down*.16
    reach = (pos-knuckles)@down
    lane = (pos-knuckles)@across
    fingers = [(.070,1.),(.024,1.08),(-.024,1.),(-.068,.82)]
    which = np.argmin(np.abs(lane[:,None]-np.array([f[0] for f in fingers])), axis=1)
    for i,(offset,length) in enumerate(fingers):
        base = knuckles + across*offset
        kn = joint(f'grip{i}R', right, base)
        mid = joint(f'curl{i}R', kn, base+down*.085*length+np.array([.012,0,0]))
        sel = belongs & ~is_club & (which==i) & (reach>-.018)
        u = np.clip((reach[sel]+.018)/.047,0,1)
        v = np.clip((reach[sel]-.057*length)/(.056*length),0,1)
        joints[sel] = [right,kn,mid,0]
        weights[sel] = np.column_stack((1-u,u*(1-v),u*v,np.zeros(len(u))))
    thumb_base = knuckles - down*.09 + across*.075 + [.025, 0, 0]
    thumb_axis = (across*.5 + down*.6 + [.4, 0, 0])
    thumb_axis /= np.linalg.norm(thumb_axis)
    thumb = joint('thumbGripR', right, thumb_base)
    along = (pos-thumb_base)@thumb_axis
    distance = np.linalg.norm(pos-thumb_base-along[:,None]*thumb_axis, axis=1)
    sel = belongs & ~is_club & (lane>.074) & (along>0) & (distance<.050)
    weight = np.clip(along[sel]/.038, 0, 1)*np.clip((.05-distance[sel])/.019,0,1)
    joints[sel] = [right,thumb,0,0]
    weights[sel] = np.column_stack((1-weight,weight,np.zeros((len(weight),2))))
    replace(attrs['JOINTS_0'], joints)
    replace(attrs['WEIGHTS_0'], weights)
    skin['inverseBindMatrices'] = store(np.array([m.T.flatten() for m in bind]), 'MAT4')

    # A real attachment in the source scene as well as in the game's rebuilt skeleton.
    theta = -.35
    grip_frame = np.eye(4)
    grip_frame[:3,:3] = [[1,0,0],[0,np.cos(theta),-np.sin(theta)],[0,np.sin(theta),np.cos(theta)]]
    grip_frame[:3,3] = [-.777,1.015,.52]
    nodes[hand_node].setdefault('children',[]).append(len(nodes))
    nodes.append(dict(name='BrambleClub', mesh=len(meshes)-1,matrix=(bind[right]@grip_frame).T.flatten().tolist()))
    buf.extend(bytes((-len(buf))%4)); gltf['buffers'][0]['byteLength'] = len(buf)
    data = json.dumps(gltf,separators=(',',':')).encode()
    data += b' '*((-len(data))%4)
    path.write_bytes(struct.pack('<4sII',b'glTF',2,28+len(data)+len(buf)) +
                     struct.pack('<I4s',len(data),b'JSON')+data+struct.pack('<I4s',len(buf),b'BIN\0')+buf)


def editable_scene(glb, output):
    """In Blender: -b --factory-startup -P this_file -- gorrik.glb gorrik.blend."""
    import bpy
    from mathutils import Euler, Quaternion, Vector
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(Path(glb).resolve()))
    arm = next(o for o in bpy.context.scene.objects if o.type == 'ARMATURE')
    # The game's axes are world-aligned at bind. Express the grip about those
    # axes in the imported bone's own bind frame, including the Blender roll.
    def pose(name, angles):
        bone = arm.pose.bones[name]
        rotation = (arm.matrix_world @ bone.bone.matrix_local).to_quaternion()
        q = Euler(angles, 'YXZ').to_quaternion()
        to_blender = Quaternion((1,0,0), np.pi/2)
        bone.rotation_quaternion = rotation.inverted() @ to_blender @ q @ to_blender.inverted() @ rotation
        bone.keyframe_insert(data_path='rotation_quaternion',frame=16)
        bone.rotation_quaternion.identity()
        bone.keyframe_insert(data_path='rotation_quaternion',frame=1)
    hinge = Vector((0,.36,.93)).normalized()
    for i in range(4):
        pose(f'grip{i}R', hinge*(.72+.06*i))
        pose(f'curl{i}R', hinge*1.18)
    pose('thumbGripR', (.46,-.32,.22))
    arm.animation_data.action.name = 'Open palm to working grip'
    scene = bpy.context.scene
    scene.frame_end=16
    scene.frame_set(16)
    for area in bpy.context.screen.areas:
        if area.type == 'VIEW_3D':
            space=area.spaces.active
            space.shading.color_type='TEXTURE'
            space.overlay.show_overlays=False
            space.region_3d.view_distance=5.4
            space.region_3d.view_location=(0,0,1.42)
            space.region_3d.view_rotation=Euler((1.48,0,-.44)).to_quaternion()
    bpy.ops.file.pack_all()
    bpy.context.preferences.filepaths.save_version=0
    bpy.ops.wm.save_as_mainfile(filepath=str(Path(output).resolve()),compress=True)


if __name__ == '__main__':
    import sys
    editable_scene(*sys.argv[sys.argv.index('--')+1:])
