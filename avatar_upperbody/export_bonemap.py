#!/usr/bin/env python3
"""Tulis web/public/models/upperbody_boneMap.json (hierarki, deform, pemetaan MediaPipe) dari upperbody_spec.py."""
import json, sys
from pathlib import Path
import numpy as np
import upperbody_spec as S

B = S.build_bones()
out = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parent.parent / 'web' / 'public' / 'models' / 'upperbody_boneMap.json'

def lm(side_idx):  # helper
    return side_idx

chains = {}
for s in S.SIDES:
    pose = {'L': dict(shoulder=11, elbow=13, wrist=15, index=19, pinky=17, thumb=21), 'R': dict(shoulder=12, elbow=14, wrist=16, index=20, pinky=18, thumb=22)}[s]
    chains[f'arm_{s}'] = {
        'source': 'pose',
        'segments': [
            {'bone': f'upper_arm_{s}', 'from': pose['shoulder'], 'to': pose['elbow']},
            {'bone': f'forearm_{s}', 'from': pose['elbow'], 'to': pose['wrist']},
        ],
        'note': 'Pose: arah shoulder->elbow dan elbow->wrist. clavicle mengikuti garis bahu (11-12) secara halus.',
    }
    hand = []
    hand.append({'bone': f'hand_{s}', 'from': 0, 'to': 9, 'orientation': 'palm basis: wrist(0), index MCP(5), middle MCP(9), pinky MCP(17)'})
    hand += [{'bone': f'thumb_{i + 1}_{s}', 'from': i + 1, 'to': i + 2} for i in range(3)]
    for f, base in S.MP_FINGER_BASE.items():
        hand += [{'bone': f'{f}_{i + 1}_{s}', 'from': base + i, 'to': base + i + 1} for i in range(3)]
    chains[f'hand_{s}'] = {'source': 'hand', 'handedness': 'Left' if s == 'L' else 'Right', 'segments': hand}
chains['torso'] = {'source': 'pose', 'segments': [
    {'bone': 'chest', 'from': 'mid(23,24)', 'to': 'mid(11,12)'},
    {'bone': 'head', 'from': 'mid(11,12)', 'to': 'mid(7,8)'}]}

data = {
    'version': 1, 'units': 'meter', 'pose': 'T-pose', 'front': '+Z', 'characterLeft': '+X',
    'boneAxis': 'local +Y = head->tail', 'note': 'MediaPipe pose "left" = karakter kiri = bone *_L (sisi +X).',
    'bones': [{'name': n, 'parent': b['parent'], 'deform': b['deform'], 'role': b['role'], 'mediapipe': b['mp'] or '',
               'head': [round(float(x), 5) for x in b['head']], 'tail': [round(float(x), 5) for x in b['tail']]} for n, b in B.items()],
    'chains': chains,
}
out.write_text(json.dumps(data, indent=1, ensure_ascii=False), encoding='utf-8')
print('tulis', out)
