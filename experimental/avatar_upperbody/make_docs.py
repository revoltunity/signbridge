#!/usr/bin/env python3
"""Hasilkan docs/BONE_HIERARCHY.md dari upperbody_spec.py (agar dokumentasi tidak bisa menyimpang dari model)."""
from pathlib import Path
import upperbody_spec as S

B = S.build_bones()
kids = {n: [] for n in B}
for n, b in B.items():
    if b['parent']: kids[b['parent']].append(n)
lines = ['# Hierarki bone — SignBridge Upper Body', '',
         f'Total **{len(B)} bone** ({sum(b["deform"] for b in B.values())} deform, {sum(not b["deform"] for b in B.values())} non-deform: root + penanda ujung).',
         'Dihasilkan otomatis oleh `make_docs.py` dari `upperbody_spec.py`.', '',
         '## Konvensi', '',
         '- Satuan meter. Y atas, **karakter menghadap +Z**. Sisi `_L` = sisi kiri karakter = **+X** (di kanan layar bagi penonton di depan karakter).',
         '- Sumbu **+Y lokal bone = arah head → tail** (menuju child). Ini sama dengan hasil ekspor Blender.',
         '- Rest pose = **T-pose**: lengan horizontal, telapak ke bawah, jempol ke depan (+Z).',
         '- Sumbu lokal bone T-pose sisi L: `Y` sepanjang tulang, `Z` = depan, `X` = bawah (arah telapak). Sisi R dicerminkan (`Z` = belakang) sehingga rotasi lokal yang sama menghasilkan gerak cermin **dengan aturan**: quaternion lokal `(x,y,z,w)` sisi L menjadi `(-x,-y,z,w)` untuk sisi R. Contoh: kurl jari = putar −Z lokal pada kedua sisi.', '',
         '## Pohon', '', '```']
def tree(n, depth=0):
    b = B[n]
    mark = '' if b['deform'] else '  (non-deform)'
    lines.append('  ' * depth + ('└ ' if depth else '') + n + mark)
    for c in kids[n]: tree(c, depth + 1)
tree('root')
lines += ['```', '', '## Tabel bone', '', '| Bone | Parent | Deform | Head (x,y,z) m | Panjang (m) | Peran | MediaPipe |', '|---|---|---|---|---|---|---|']
for n, b in B.items():
    ln = float(((b['tail'] - b['head']) ** 2).sum() ** 0.5)
    lines.append(f"| `{n}` | {('`'+b['parent']+'`') if b['parent'] else '—'} | {'ya' if b['deform'] else 'tidak'} | {b['head'][0]:.3f}, {b['head'][1]:.3f}, {b['head'][2]:.3f} | {ln:.3f} | {b['role']} | {b['mp'] or ''} |")
lines += ['', '## Catatan desain', '',
          '- **hand_{L,R}** = tulang telapak/pergelangan. Orientasi tangan MediaPipe (basis telapak) menggerakkan bone ini; twist pronasi/supinasi ditampung bobot kulit forearm→hand (zona transisi 20 cm) agar pergelangan tidak "memeras".',
          '- **Jari**: `{finger}_1` = proksimal (sendi MCP), `_2` = tengah (PIP), `_3` = distal (DIP), `{finger}_end` = penanda ujung (non-deform, memberi arah ruas distal). Ibu jari: `thumb_1` = metakarpal (CMC), `thumb_2` = proksimal, `thumb_3` = distal. Setiap jari 3 bone independen.',
          '- Tidak ada bone metakarpal terpisah untuk jari: telapak adalah satu bone kaku (sama dengan model landmark MediaPipe).',
          '- `root` bukan deform; gunakan untuk memindahkan karakter. `head_end` dan `*_end_*` hanya penanda arah.', '']
out = Path(__file__).resolve().parent / 'docs' / 'BONE_HIERARCHY.md'
out.parent.mkdir(exist_ok=True); out.write_text('\n'.join(lines), encoding='utf-8'); print('tulis', out)
