#!/usr/bin/env python3
"""Bangun signbridge_upperbody.glb TANPA Blender dari upperbody_spec.py (numpy saja).

Pakai:  python3 build_glb.py [output.glb]
Hasilnya setara dengan blender/build_upperbody.py (nama bone, hierarki, T-pose, skin weights sama persis);
berguna untuk CI, verifikasi di Three.js, dan bila Blender tidak terpasang.
"""
import json, struct, sys
from pathlib import Path
import numpy as np
import upperbody_spec as S


def mat_to_quat(R):
    t = np.trace(R)
    if t > 0:
        s = math = np.sqrt(t + 1.0) * 2
        q = [(R[2, 1] - R[1, 2]) / s, (R[0, 2] - R[2, 0]) / s, (R[1, 0] - R[0, 1]) / s, 0.25 * s]
    elif R[0, 0] > R[1, 1] and R[0, 0] > R[2, 2]:
        s = np.sqrt(1.0 + R[0, 0] - R[1, 1] - R[2, 2]) * 2
        q = [0.25 * s, (R[0, 1] + R[1, 0]) / s, (R[0, 2] + R[2, 0]) / s, (R[2, 1] - R[1, 2]) / s]
    elif R[1, 1] > R[2, 2]:
        s = np.sqrt(1.0 + R[1, 1] - R[0, 0] - R[2, 2]) * 2
        q = [(R[0, 1] + R[1, 0]) / s, 0.25 * s, (R[1, 2] + R[2, 1]) / s, (R[0, 2] - R[2, 0]) / s]
    else:
        s = np.sqrt(1.0 + R[2, 2] - R[0, 0] - R[1, 1]) * 2
        q = [(R[0, 2] + R[2, 0]) / s, (R[1, 2] + R[2, 1]) / s, 0.25 * s, (R[1, 0] - R[0, 1]) / s]
    q = np.array(q)
    return (q / np.linalg.norm(q)).tolist()


def build(out_path):
    B = S.build_bones()
    names = list(B)
    mesh = S.build_mesh()
    V, F = mesh['V'].astype(np.float32), mesh['F']
    J, W = S.top4(mesh['weights'], {n: i for i, n in enumerate(names)})
    N = S.vertex_normals(V.astype(float), F).astype(np.float32)

    # node 0 = Armature, 1..n = bone, n+1 = Body
    nodes = [{'name': 'Armature', 'children': [1]}]
    world = {}
    for n in names:
        b = B[n]
        Rw = S.bone_frame(b)
        M = np.eye(4); M[:3, :3] = Rw; M[:3, 3] = b['head']
        world[n] = M
    idx = {n: i + 1 for i, n in enumerate(names)}
    children = {n: [] for n in names}
    for n in names:
        if B[n]['parent']:
            children[B[n]['parent']].append(idx[n])
    for n in names:
        b = B[n]
        Pw = world[b['parent']] if b['parent'] else np.eye(4)
        L = np.linalg.inv(Pw) @ world[n]
        node = {'name': n, 'translation': [float(x) for x in L[:3, 3]], 'rotation': mat_to_quat(L[:3, :3]),
                'extras': {'deform': b['deform'], 'role': b['role'], 'mediapipe': b['mp'] or ''}}
        if children[n]:
            node['children'] = children[n]
        nodes.append(node)
    nodes.append({'name': 'Body', 'mesh': 0, 'skin': 0})

    ibm = np.array([np.linalg.inv(world[n]).T.astype(np.float32) for n in names])   # glTF: kolom-mayor
    blobs, views, accs = [], [], []

    def add(data, target=None, **acc):
        raw = data.tobytes()
        pad = (-sum(len(b) for b in blobs)) % 4
        if pad: blobs.append(b'\0' * pad)
        off = sum(len(b) for b in blobs)
        blobs.append(raw)
        v = {'buffer': 0, 'byteOffset': off, 'byteLength': len(raw)}
        if target: v['target'] = target
        views.append(v)
        acc['bufferView'] = len(views) - 1
        accs.append(acc)
        return len(accs) - 1

    a_pos = add(V, 34962, componentType=5126, count=len(V), type='VEC3', min=V.min(0).tolist(), max=V.max(0).tolist())
    a_nor = add(N, 34962, componentType=5126, count=len(N), type='VEC3')
    a_jnt = add(J.astype(np.uint8), 34962, componentType=5121, count=len(J), type='VEC4')
    a_wgt = add(W.astype(np.float32), 34962, componentType=5126, count=len(W), type='VEC4')
    a_idx = add(F.astype(np.uint16).reshape(-1), 34963, componentType=5123, count=F.size, type='SCALAR')
    a_ibm = add(ibm, None, componentType=5126, count=len(names), type='MAT4')

    gltf = {
        'asset': {'version': '2.0', 'generator': 'SignBridge upperbody build_glb.py',
                  'extras': {'units': 'meter', 'pose': 'T-pose', 'front': '+Z', 'characterLeft': '+X', 'boneAxis': '+Y local = head->tail'}},
        'scene': 0, 'scenes': [{'name': 'Scene', 'nodes': [0, len(nodes) - 1]}],
        'nodes': nodes,
        'meshes': [{'name': 'Body', 'primitives': [{'attributes': {'POSITION': a_pos, 'NORMAL': a_nor, 'JOINTS_0': a_jnt, 'WEIGHTS_0': a_wgt}, 'indices': a_idx, 'material': 0}]}],
        'materials': [{'name': 'Skin', 'pbrMetallicRoughness': {'baseColorFactor': [*mesh['color'], 1.0], 'metallicFactor': 0.0, 'roughnessFactor': 0.75}}],
        'skins': [{'name': 'Armature', 'joints': [idx[n] for n in names], 'skeleton': 1, 'inverseBindMatrices': a_ibm}],
        'accessors': accs, 'bufferViews': views,
    }
    bin_data = b''.join(blobs)
    bin_data += b'\0' * ((-len(bin_data)) % 4)
    gltf['buffers'] = [{'byteLength': len(bin_data)}]
    js = json.dumps(gltf, separators=(',', ':')).encode()
    js += b' ' * ((-len(js)) % 4)
    total = 12 + 8 + len(js) + 8 + len(bin_data)
    with open(out_path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, total))
        f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js)
        f.write(struct.pack('<II', len(bin_data), 0x004E4942)); f.write(bin_data)
    return dict(bones=len(names), deform=sum(B[n]['deform'] for n in names), vertices=len(V), triangles=len(F), bytes=total)


if __name__ == '__main__':
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent / 'web' / 'public' / 'models' / 'signbridge_upperbody.glb'
    out.parent.mkdir(parents=True, exist_ok=True)
    print(out, build(out))
