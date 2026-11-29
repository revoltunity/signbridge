"""Turunkan pose isyarat per kata dari landmarks.npz (foto nyata) -> web/public/models/sign_poses.json.

Tidak ada pose yang dikarang: setiap kata memakai medoid sampel nyata (dirata-ratakan dengan k tetangga terdekat).
Sudut pandang = foto (orang di depan penanda isyarat). Koordinat keluaran = ruang avatar Three.js (x kanan, y atas,
z ke penonton): (x, -y, -z) dari piksel MediaPipe. Foto diasumsikan TIDAK dicerminkan (jika dicerminkan, ubah MIRRORED_PHOTOS).

Kiri/kanan fisik tangan penanda tidak tercatat di dataset. Dua tangan: tangan kiri-gambar = tangan KANAN penanda
(sudut pandang penonton). Satu tangan: voting 3 sinyal (pengklasifikasi bentuk tangan yang dilatih dari pasangan 2-tangan,
arah tekukan jari, posisi di gambar) lalu dikoreksi bukti tekukan jari yang kuat.
"""
import json, sys, collections
from pathlib import Path
import numpy as np
from sklearn.linear_model import LogisticRegression

MIRRORED_PHOTOS = False
K_AVG = 12
# Koreksi dari hasil uji avatar (pengguna): kata-kata ini harus tampil dengan DUA tangan. Mayoritas foto dataset terbaca
# 1 tangan (tangan yang menumpuk/berdekatan sering gagal dideteksi MediaPipe), sehingga suara mayoritas salah. Untuk kata
# ini pose diturunkan hanya dari foto yang BENAR-BENAR terdeteksi dua tangan (data nyata, bukan karangan).
TWO_HAND_REQUIRED = {'jalan', 'nama', 'selamat', 'tolong'}
# Isyarat satu tangan SIBI dikerjakan tangan kanan (dominan). Voting sisi pada foto lemah (keyakinan 0.5) dan menghasilkan
# tangan kiri untuk 'siapa'; bila hasilnya kiri, pose dicerminkan ke tangan kanan.
# Hanya kata yang sudah dicocokkan dengan SIBI web Kementerian yang ditulis ke sign_poses.json.
VERIFIED_WORDS = {'kamu', 'kasih', 'makan', 'mari', 'rumah', 'saya', 'sedang', 'siapa', 'terima'}
RIGHT_HAND_SINGLE = {'kasih', 'makan', 'siapa'}
# Kata yang bentuk/gerakannya belum dibandingkan dengan video referensi SIBI resmi.
NEEDS_REFERENCE = set()   # tidak ada: seluruh kata yang disimpan sudah diverifikasi pengguna
HERE = Path(__file__).resolve().parent
OUT = HERE.parent.parent / 'web' / 'public' / 'models' / 'sign_poses.json'

d = np.load(HERE / 'landmarks.npz', allow_pickle=True)
L = d['L'].astype(np.float64); N = d['n']; CLS = d['cls']; NAMES = [str(c) for c in d['class_names']]
if MIRRORED_PHOTOS: L[..., 0] *= -1
u = lambda v: v / (np.linalg.norm(v) + 1e-12)
conv = lambda h: np.stack([h[:, 0], -h[:, 1], -h[:, 2]], 1)

def palm_local(h):
    x = u(h[5] - h[17]); y = h[9] - h[0]; s = np.linalg.norm(y); y = u(y - x * (y @ x)); z = np.cross(x, y)
    return ((h - h[0]) @ np.stack([x, y, z], 1)) / s

def curl_evidence(h):
    """>0: sama chirality dengan GLB (secara fisik tangan KIRI). Hanya tekukan jari."""
    x = u(h[5] - h[17]); y = h[9] - h[0]; y = u(y - x * (y @ x)); z = np.cross(x, y); s = w = 0
    for mcp, pip, dip, tip in [(5, 6, 7, 8), (9, 10, 11, 12), (13, 14, 15, 16), (17, 18, 19, 20)]:
        m = u(h[mcp] - h[0]); a = u(h[pip] - h[mcp]); b = u(h[dip] - h[pip]); c = u(h[tip] - h[dip])
        for p, q in [(m, a), (a, b), (b, c)]:
            ang = np.arccos(np.clip(p @ q, -1, 1)); s += -((q - p) @ z) * ang; w += ang
    return s / (w + 1e-9)

def strong_curl(h):
    """Setara estimateShapeFromCurl (JS): hanya sendi yang menekuk >40 derajat. >0 = chirality GLB (tangan KIRI)."""
    x = u(h[5] - h[17]); y = h[9] - h[0]; y = u(y - x * (y @ x)); z = np.cross(x, y); s = w = 0.0
    for mcp, pip, dip, tip in [(5, 6, 7, 8), (9, 10, 11, 12), (13, 14, 15, 16), (17, 18, 19, 20)]:
        m = u(h[mcp] - h[0]); a = u(h[pip] - h[mcp]); b = u(h[dip] - h[pip]); c = u(h[tip] - h[dip])
        for p_, q in [(m, a), (a, b), (b, c)]:
            ang = np.arccos(np.clip(p_ @ q, -1, 1))
            if ang < np.radians(40): continue
            side = (q - p_) @ z
            if abs(side) < 1e-6: continue
            s += -np.sign(side) * ang; w += ang
    return (s / w * min(1.0, w / np.radians(160))) if w > 0 else 0.0

# ---- pengklasifikasi bentuk tangan dari pasangan 2-tangan (label dari posisi: kiri-gambar = tangan kanan penanda)
X, Y = [], []
for i in np.where(N == 2)[0]:
    hs = sorted([conv(L[i, k]) for k in range(2)], key=lambda h: h[0, 0])
    X += [palm_local(hs[0]).ravel(), palm_local(hs[1]).ravel()]; Y += [0, 1]
clf = LogisticRegression(C=0.5, max_iter=3000).fit(np.array(X), np.array(Y))   # 1 = tangan KIRI (chirality GLB)
cx = np.median([(L[i, 0, 0, 0] + L[i, 1, 0, 0]) / 2 for i in np.where(N == 2)[0]])

def feat(h):
    s = np.linalg.norm(h[9] - h[0]); return ((h - h[0]) / s).ravel(), s

def medoid_average(F, k):
    D = np.linalg.norm(F[:, None, :] - F[None, :, :], axis=2)
    med = int(np.argmin(np.median(D, axis=1)))
    near = np.argsort(D[med])[:k]
    return med, near, float(np.median(D[med][near]))

words = {}
report = []
for c in NAMES:
    idx = np.where(CLS == c)[0]
    n1 = [i for i in idx if N[i] == 1]; n2 = [i for i in idx if N[i] == 2]
    frac2 = len(n2) / max(1, len(n1) + len(n2))
    forced_two = c.lower() in TWO_HAND_REQUIRED and len(n2) >= 1
    two = frac2 >= 0.5 or forced_two
    entry = {'word': c, 'hands': [], 'meta': {}}
    if two:
        F, S, W = [], [], []
        for i in n2:
            hs = sorted([conv(L[i, k]) for k in range(2)], key=lambda h: h[0, 0])
            fa, sa = feat(hs[0]); fb, sb = feat(hs[1]); sm = (sa + sb) / 2
            off = (hs[1][0] - hs[0][0]) / sm; off[2] = 0
            F.append(np.concatenate([fa, fb, off * 3])); S.append((sa, sb)); W.append((hs[0], hs[1], off))
        F = np.array(F); med, near, disp = medoid_average(F, K_AVG)
        for slot, side_guess in ((0, 'right'), (1, 'left')):
            pts = np.mean([feat(W[j][slot])[0].reshape(21, 3) for j in near], axis=0)
            entry['hands'].append({'side': side_guess, 'points': pts})
        e_r, e_l = strong_curl(entry['hands'][0]['points']), strong_curl(entry['hands'][1]['points'])
        # tangan kanan penanda (kiri-gambar) seharusnya TIDAK berchirality GLB (e<=0), tangan kiri harus e>=0
        swapped = e_r > 0.55 and e_l < -0.55
        if swapped:
            entry['hands'][0]['side'], entry['hands'][1]['side'] = 'left', 'right'
        off = np.mean([W[j][2] for j in near], axis=0)
        entry['hands'][0]['wrist'] = [-off[0] / 2, -off[1] / 2, 0.0]
        entry['hands'][1]['wrist'] = [off[0] / 2, off[1] / 2, 0.0]
        entry['meta'] = {'handsInSigns': 2, 'samplesUsed': len(n2), 'averagedOver': int(len(near)), 'dispersion': disp,
                         'shapeBasis': 'posisi gambar (kiri-gambar = tangan kanan penanda)', 'shapeConfidence': 0.9, 'swappedByCurl': bool(swapped)}
        if forced_two: entry['meta']['forcedTwoHands'] = True
    else:
        hs = [conv(L[i, 0]) for i in n1]
        p = clf.predict_proba(np.array([palm_local(h).ravel() for h in hs]))[:, 1]
        ev = np.array([curl_evidence(h) for h in hs]); wx = np.array([L[i, 0, 0, 0] for i in n1])
        votes = 2 * np.sign(np.mean(p > 0.5) - 0.5) + np.sign(np.median(ev)) + np.sign(np.mean(wx > cx) - 0.5)
        left = votes > 0          # True = tangan KIRI (chirality GLB)
        conf = abs(votes) / 4
        keep = [j for j in range(len(hs)) if (p[j] > 0.5) == left] or list(range(len(hs)))
        F = np.array([feat(hs[j])[0] for j in keep]); med, near, disp = medoid_average(F, K_AVG)
        pts = np.mean([F[j].reshape(21, 3) for j in near], axis=0)
        e = strong_curl(pts)
        override = False
        if abs(e) > 0.55 and (e > 0) != left:
            left = e > 0; override = True
        entry['hands'].append({'side': 'left' if left else 'right', 'points': pts, 'wrist': [0.0, 0.0, 0.0]})
        entry['meta'] = {'handsInSigns': 1, 'samplesUsed': len(keep), 'averagedOver': int(len(near)), 'dispersion': disp,
                         'shapeBasis': f'voting clf/tekukan/posisi{" + koreksi tekukan kuat" if override else ""}',
                         'shapeConfidence': float(conf)}
    if not two and c.lower() in RIGHT_HAND_SINGLE and entry['hands'][0]['side'] == 'left':
        h0 = entry['hands'][0]; h0['points'] = h0['points'] * np.array([-1.0, 1.0, 1.0]); h0['side'] = 'right'
        entry['meta']['mirroredToRight'] = True
    if c.lower() in NEEDS_REFERENCE: entry['meta']['needsReference'] = True
    # koreksi akhir untuk 2 tangan: bukti tekukan KUAT yang bertentangan dengan sisi hasil posisi -> tukar sisi
    entry['meta']['handFractionTwo'] = float(frac2)
    if c.lower() not in VERIFIED_WORDS: continue
    entry['meta']['verifiedSibi'] = True
    words[c.lower()] = entry
    report.append((c, entry['meta']['handsInSigns'], round(frac2, 2), [h['side'] for h in entry['hands']],
                   round(entry['meta']['dispersion'], 2), round(entry['meta']['shapeConfidence'], 2)))

def ser(o):
    if isinstance(o, np.ndarray): return np.round(o, 4).tolist()
    raise TypeError
OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(json.dumps({'version': 1, 'source': 'ml/landmark_mlp/landmarks.npz (foto dataset SignBridge)', 'view': 'penonton di depan penanda; foto tidak dicerminkan',
                           'units': 'wrist-relative, 1 = jarak wrist->MCP jari tengah', 'words': words}, default=ser), encoding='utf-8')
print(f'tulis {OUT} ({OUT.stat().st_size/1024:.0f} KB)')
for r in report: print(r)
