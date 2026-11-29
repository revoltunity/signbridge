"""SignBridge upper-body avatar: SATU sumber kebenaran untuk skeleton, mesh, dan skin weights.

Dipakai oleh:
  - blender/build_upperbody.py  (membangun .blend + .glb di Blender)
  - build_glb.py                (membangun GLB yang sama tanpa Blender, untuk verifikasi dan CI)

Koordinat di file ini = glTF / Three.js: +Y atas, +Z depan (karakter menghadap +Z), satuan meter.
Sisi _L = sisi KIRI karakter = +X (terlihat di sebelah kanan layar oleh penonton di depan karakter).
Konvensi bone (sama dengan hasil ekspor Blender): sumbu +Y lokal bone = arah head -> tail (menuju child).
Hanya numpy yang dibutuhkan (numpy tersedia di Python bawaan Blender).
"""
import math
import numpy as np

SIDES = ('L', 'R')
SX = {'L': 1.0, 'R': -1.0}
FINGERS = ('index', 'middle', 'ring', 'pinky')

# ------------------------------------------------------------------ geometri tangan (tangan KIRI, sumbu lengan = +X)
WRIST_X, ARM_Y = 0.75, 1.445
# offset MCP relatif pergelangan: (x ke luar, z ke depan) ; panjang ruas (prox, mid, dist, ujung)
FINGER_DEF = {
    'index':  dict(mx=0.092, mz=0.030,  seg=(0.040, 0.023, 0.019, 0.016), r=0.0102),
    'middle': dict(mx=0.095, mz=0.010,  seg=(0.044, 0.027, 0.021, 0.016), r=0.0106),
    'ring':   dict(mx=0.090, mz=-0.010, seg=(0.040, 0.025, 0.020, 0.015), r=0.0098),
    'pinky':  dict(mx=0.081, mz=-0.029, seg=(0.032, 0.018, 0.017, 0.013), r=0.0086),
}
THUMB_CMC = np.array([0.020, -0.004, 0.024])           # relatif pergelangan
THUMB_DIR = np.array([0.65, -0.05, 0.76]); THUMB_DIR = THUMB_DIR / np.linalg.norm(THUMB_DIR)
THUMB_SEG = (0.042, 0.033, 0.027, 0.022)               # metacarpal, proximal, distal, ujung
THUMB_R = 0.0122


def _mirror(v, side):
    return np.array([v[0] * SX[side], v[1], v[2]])


def _hand_points(side):
    """Posisi world semua joint tangan (head tiap bone + titik ujung), T-pose, telapak ke bawah, jempol ke depan."""
    wrist = _mirror((WRIST_X, ARM_Y, 0.0), side)
    pts = {'wrist': wrist}
    for f, d in FINGER_DEF.items():
        mcp = wrist + _mirror((d['mx'], 0.0, d['mz']), side)
        pos = [mcp]
        for length in d['seg']:
            pos.append(pos[-1] + _mirror((length, 0.0, 0.0), side))
        pts[f] = pos                                       # [MCP, PIP, DIP, TIP_START(end head), TIP_END]
    cmc = wrist + _mirror(THUMB_CMC, side)
    tdir = _mirror(THUMB_DIR, side)
    tp = [cmc]
    for length in THUMB_SEG:
        tp.append(tp[-1] + tdir * length)
    pts['thumb'] = tp
    return pts


# ------------------------------------------------------------------ skeleton
def build_bones():
    """Return ordered dict name -> bone dict(parent, head, tail, deform, mp, role). Urutan = parent sebelum child."""
    B = {}

    def add(name, parent, head, tail, deform=True, mp=None, role=''):
        B[name] = dict(name=name, parent=parent, head=np.array(head, float), tail=np.array(tail, float),
                       deform=deform, mp=mp, role=role)

    add('root', None, (0, 0, 0), (0, 0.98, 0), deform=False, role='root (kontrol, tanpa mesh)')
    add('hips', 'root', (0, 0.98, 0), (0, 1.05, 0), mp='pose:23,24 (titik tengah pinggul)', role='panggul')
    add('spine', 'hips', (0, 1.05, 0), (0, 1.22, 0), role='tulang belakang bawah')
    add('chest', 'spine', (0, 1.22, 0), (0, 1.46, 0), mp='pose:11,12 (garis bahu)', role='dada / torso atas')
    add('neck', 'chest', (0, 1.46, 0), (0, 1.54, 0), role='leher')
    add('head', 'neck', (0, 1.54, 0), (0, 1.76, 0), mp='pose:0,7,8 (hidung, telinga)', role='kepala')
    add('head_end', 'head', (0, 1.76, 0), (0, 1.80, 0), deform=False, role='penanda ujung kepala')

    for s in SIDES:
        sx = SX[s]
        sh = np.array([0.19 * sx, ARM_Y, 0.0])
        el = np.array([0.49 * sx, ARM_Y, 0.0])
        wr = np.array([WRIST_X * sx, ARM_Y, 0.0])
        add(f'clavicle_{s}', 'chest', (0.025 * sx, 1.425, 0.0), sh, role='tulang selangka / bahu')
        add(f'upper_arm_{s}', f'clavicle_{s}', sh, el, mp=f'pose:{11 if s == "L" else 12} (shoulder)', role='lengan atas')
        add(f'forearm_{s}', f'upper_arm_{s}', el, wr, mp=f'pose:{13 if s == "L" else 14} (elbow)', role='lengan bawah')
        hp = _hand_points(s)
        # tulang telapak sejajar sumbu lengan (T-pose simetris); kepala jari ada di baris MCP
        add(f'hand_{s}', f'forearm_{s}', wr, wr + np.array([0.095 * sx, 0.0, 0.0]), mp=f'pose:{15 if s == "L" else 16} (wrist) + hand:0', role='telapak tangan (orientasi tangan)')
        tp = hp['thumb']
        for i, nm in enumerate(('thumb_1', 'thumb_2', 'thumb_3')):
            add(f'{nm}_{s}', f'hand_{s}' if i == 0 else f'thumb_{i}_{s}', tp[i], tp[i + 1],
                mp=f'hand:{i + 1}', role=('metacarpal' if i == 0 else 'proximal' if i == 1 else 'distal') + ' ibu jari')
        add(f'thumb_end_{s}', f'thumb_3_{s}', tp[3], tp[4], deform=False, mp='hand:4', role='ujung ibu jari')
        for f in FINGERS:
            fp = hp[f]
            for i, nm in enumerate((f'{f}_1', f'{f}_2', f'{f}_3')):
                add(f'{nm}_{s}', f'hand_{s}' if i == 0 else f'{f}_{i}_{s}', fp[i], fp[i + 1],
                    mp=f'hand:{MP_FINGER_BASE[f] + i}', role=('proximal', 'middle', 'distal')[i] + f' {f}')
            add(f'{f}_end_{s}', f'{f}_3_{s}', fp[3], fp[4], deform=False, mp=f'hand:{MP_FINGER_BASE[f] + 3}', role=f'ujung {f}')
    return B


MP_FINGER_BASE = {'index': 5, 'middle': 9, 'ring': 13, 'pinky': 17}


def bone_frame(bone):
    """Matriks rotasi world 3x3 (kolom X,Y,Z). Y = head->tail. Z = referensi depan (sisi R dicerminkan agar simetris)."""
    y = bone['tail'] - bone['head']
    y = y / np.linalg.norm(y)
    ref = np.array([0.0, 0.0, -1.0 if bone['name'].endswith('_R') else 1.0])
    z = ref - y * (ref @ y)
    if np.linalg.norm(z) < 1e-6:
        z = np.array([1.0, 0.0, 0.0])
    z = z / np.linalg.norm(z)
    x = np.cross(y, z)
    return np.stack([x, y, z], axis=1)


# ------------------------------------------------------------------ mesh
def _smooth(t):
    t = np.clip(t, 0.0, 1.0)
    return t * t * (3 - 2 * t)


class Part:
    def __init__(self, name):
        self.name, self.v, self.f = name, [], []

    def add_ring_loft(self, centers, ru, rv, ref, sides=12, caps=('round', 'round'), cap_rings=3, flat_ref=None):
        """Loft elips. centers: (n,3); ru/rv: radius sepanjang u/v (n,). ref: vektor acuan untuk sumbu u."""
        centers = np.asarray(centers, float)
        n = len(centers)
        rings = []
        for i in range(n):
            t = centers[min(i + 1, n - 1)] - centers[max(i - 1, 0)]
            t = t / np.linalg.norm(t)
            u = ref - t * (ref @ t)
            u = u / np.linalg.norm(u)
            v = np.cross(t, u)
            rings.append((centers[i], t, u, v, ru[i], rv[i]))
        pre, post = [], []
        # tutup membulat: tambah ring mengecil di ujung
        def cap(ring, direction):
            c, t, u, v, a, b = ring
            out = []
            for k in range(1, cap_rings + 1):
                phi = (k / (cap_rings + 0.55)) * math.pi / 2
                out.append((c + direction * t * (max(a, b) * math.sin(phi)), t, u, v, a * math.cos(phi), b * math.cos(phi)))
            return out
        if caps[0] == 'round':
            pre = cap(rings[0], -1.0)[::-1]
        if caps[1] == 'round':
            post = cap(rings[-1], +1.0)
        allr = pre + rings + post
        base = len(self.v)
        th = np.linspace(0, 2 * math.pi, sides, endpoint=False)
        for (c, t, u, v, a, b) in allr:
            for ang in th:
                self.v.append(c + a * math.cos(ang) * u + b * math.sin(ang) * v)
        for i in range(len(allr) - 1):
            for j in range(sides):
                a0, a1 = base + i * sides + j, base + i * sides + (j + 1) % sides
                b0, b1 = base + (i + 1) * sides + j, base + (i + 1) * sides + (j + 1) % sides
                self.f += [(a0, b0, a1), (a1, b0, b1)]
        # tutup datar / titik puncak
        def fan(ring_index, flip):
            c = allr[ring_index][0]
            ci = len(self.v); self.v.append(np.array(c, float))
            for j in range(sides):
                p0, p1 = base + ring_index * sides + j, base + ring_index * sides + (j + 1) % sides
                self.f.append((ci, p1, p0) if flip else (ci, p0, p1))
        fan(0, False)            # winding dikoreksi oleh orient_outward()
        fan(len(allr) - 1, True)
        return self

    def add_ellipsoid(self, center, radii, nu=14, nv=10):
        base = len(self.v)
        center = np.asarray(center, float)
        for iv in range(nv + 1):
            phi = math.pi * iv / nv
            for iu in range(nu):
                th = 2 * math.pi * iu / nu
                self.v.append(center + np.array([radii[0] * math.sin(phi) * math.cos(th), radii[1] * math.cos(phi), radii[2] * math.sin(phi) * math.sin(th)]))
        for iv in range(nv):
            for iu in range(nu):
                a, b = base + iv * nu + iu, base + iv * nu + (iu + 1) % nu
                c, d = base + (iv + 1) * nu + iu, base + (iv + 1) * nu + (iu + 1) % nu
                self.f += [(a, c, b), (b, c, d)]
        return self

    def arrays(self):
        return np.array(self.v, float), np.array(self.f, int)


def orient_outward(V, F):
    """Pastikan winding menghadap keluar per pulau (komponen terhubung) memakai volume bertanda."""
    parent = list(range(len(V)))
    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]; x = parent[x]
        return x
    for a, b, c in F:
        for p, q in ((a, b), (b, c)):
            parent[find(p)] = find(q)
    comp = {}
    for i, f in enumerate(F):
        comp.setdefault(find(f[0]), []).append(i)
    F = F.copy()
    for idx in comp.values():
        vol = 0.0
        for i in idx:
            a, b, c = V[F[i]]
            vol += np.dot(a, np.cross(b, c)) / 6.0
        if vol < 0:
            for i in idx:
                F[i] = F[i][[0, 2, 1]]
    return F


# ------------------------------------------------------------------ skin weights
def partition(a, joints):
    """Partition of unity along an axis. joints = [(position, halfwidth), ...] -> weights len(joints)+1."""
    c = [float(_smooth((a - p) / (2 * h) + 0.5)) for p, h in joints]
    w = [1.0 - c[0]]
    for k in range(len(c) - 1):
        w.append(max(0.0, c[k] - c[k + 1]))
    w.append(c[-1])
    # kalau zona tumpang tindih
    s = sum(w)
    return [x / s for x in w]


def _combine(bones, weights):
    out = {}
    for b, w in zip(bones, weights):
        if w > 1e-5:
            out[b] = out.get(b, 0.0) + w
    return out


def build_mesh():
    """Return dict(V (n,3), F (m,3), weights: list[dict bone->w]) untuk seluruh karakter."""
    parts = []   # (Part, weight_fn)
    skin = (0.86, 0.66, 0.53)

    # ---- torso
    torso = Part('torso')
    ys = [0.86, 0.98, 1.08, 1.18, 1.28, 1.38, 1.46, 1.50]
    rx = [0.148, 0.150, 0.130, 0.140, 0.165, 0.185, 0.150, 0.075]
    rz = [0.098, 0.100, 0.088, 0.098, 0.108, 0.108, 0.085, 0.055]
    torso.add_ring_loft([(0, y, 0) for y in ys], rx, rz, np.array([1.0, 0, 0]), sides=16, caps=('flat', 'round'), cap_rings=2)

    def w_torso(p):
        w = _combine(['hips', 'spine', 'chest', 'neck'], partition(p[1], [(1.05, 0.07), (1.22, 0.07), (1.46, 0.05)]))
        f = float(_smooth((abs(p[0]) - 0.11) / 0.08) * _smooth((p[1] - 1.28) / 0.09)) * 0.85
        if f > 0:
            clav = 'clavicle_L' if p[0] >= 0 else 'clavicle_R'
            w = {b: v * (1 - f) for b, v in w.items()}
            w[clav] = w.get(clav, 0.0) + f
        return w
    parts.append((torso, w_torso))

    # ---- leher + kepala
    neck = Part('neck')
    neck.add_ring_loft([(0, y, 0) for y in (1.42, 1.48, 1.54, 1.60)], [0.050] * 4, [0.050, 0.048, 0.046, 0.046], np.array([1.0, 0, 0]), sides=12, caps=('flat', 'flat'))
    parts.append((neck, lambda p: _combine(['chest', 'neck', 'head'], partition(p[1], [(1.46, 0.05), (1.54, 0.05)]))))

    head = Part('head')
    head.add_ellipsoid((0, 1.655, 0.008), (0.083, 0.108, 0.094), nu=16, nv=12)
    nose = Part('nose'); nose.add_ellipsoid((0, 1.635, 0.098), (0.014, 0.020, 0.020), nu=8, nv=6)
    jaw = Part('jaw'); jaw.add_ellipsoid((0, 1.590, 0.030), (0.062, 0.045, 0.070), nu=12, nv=8)
    for pt in (head, nose, jaw):
        parts.append((pt, lambda p: _combine(['neck', 'head'], partition(p[1], [(1.555, 0.045)]))))

    for s in SIDES:
        sx = SX[s]
        ball = Part('shoulder_' + s)
        ball.add_ellipsoid((0.19 * sx, ARM_Y, 0), (0.052, 0.054, 0.052), nu=12, nv=8)
        def w_ball(p, sx=sx, s=s):
            a = abs(p[0])
            return _combine(['chest', f'clavicle_{s}', f'upper_arm_{s}'], partition(a, [(0.14, 0.05), (0.19, 0.04)]))
        parts.append((ball, w_ball))

        # ---- lengan + telapak: satu loft kontinu sepanjang sumbu X
        xs = [0.17, 0.28, 0.40, 0.49, 0.60, 0.70, 0.75, 0.80, 0.842]
        ru = [0.050, 0.043, 0.038, 0.036, 0.033, 0.029, 0.027, 0.038, 0.042]   # lebar (arah z)
        rv = [0.050, 0.043, 0.038, 0.036, 0.032, 0.026, 0.022, 0.019, 0.017]   # tebal (arah y)
        cz = [0, 0, 0, 0, 0, 0, 0, 0.003, 0.004]
        arm = Part('arm_' + s)
        arm.add_ring_loft([(x * sx, ARM_Y, z) for x, z in zip(xs, cz)], ru, rv, np.array([0, 0, 1.0]), sides=12, caps=('round', 'flat'), cap_rings=2)
        def w_arm(p, s=s):
            a = abs(p[0])
            return _combine([f'upper_arm_{s}', f'forearm_{s}', f'hand_{s}'], partition(a, [(0.49, 0.07), (0.75, 0.10)]))
        parts.append((arm, w_arm))

        hp = _hand_points(s)
        # ---- jari
        for f, d in FINGER_DEF.items():
            pts = hp[f]
            dirv = np.array([sx, 0, 0])
            start = pts[0] - dirv * 0.012
            centers = [start, pts[0], (pts[0] + pts[1]) / 2, pts[1], (pts[1] + pts[2]) / 2, pts[2], (pts[2] + pts[3]) / 2, pts[3], pts[4]]
            r0 = d['r']
            radii = [r0 * 1.0, r0 * 1.0, r0 * 0.96, r0 * 0.92, r0 * 0.88, r0 * 0.85, r0 * 0.82, r0 * 0.78, r0 * 0.70]
            fing = Part(f'{f}_{s}')
            fing.add_ring_loft(centers, radii, radii, np.array([0, 0, 1.0]), sides=8, caps=('flat', 'round'), cap_rings=2)
            def w_f(p, f=f, s=s, pts=pts, sx=sx):
                a = (p[0] - pts[0][0]) * sx
                l1, l2 = FINGER_DEF[f]['seg'][0], FINGER_DEF[f]['seg'][1]
                return _combine([f'hand_{s}', f'{f}_1_{s}', f'{f}_2_{s}', f'{f}_3_{s}'], partition(a, [(0.0, 0.012), (l1, 0.007), (l1 + l2, 0.006)]))
            parts.append((fing, w_f))
        # ---- pangkal ibu jari (thenar) : massa telapak di sisi jempol, ikut telapak + metacarpal jempol
        hp0 = _hand_points(s)
        thenar = Part('thenar_' + s)
        thenar.add_ellipsoid(hp0['wrist'] + _mirror((0.040, -0.002, 0.026), s), (0.030, 0.015, 0.020), nu=10, nv=7)
        def w_then(p, s=s, hp0=hp0):
            a = (abs(p[0]) - abs(hp0['wrist'][0]))
            return _combine([f'hand_{s}', f'thumb_1_{s}'], partition(a, [(0.030, 0.03)]))
        parts.append((thenar, w_then))
        # ---- ibu jari
        tp, tdir = hp['thumb'], _mirror(THUMB_DIR, s)
        t_centers = [tp[0] - tdir * 0.014, tp[0], (tp[0] + tp[1]) / 2, tp[1], (tp[1] + tp[2]) / 2, tp[2], (tp[2] + tp[3]) / 2, tp[3], tp[4]]
        t_r = [THUMB_R * k for k in (1.05, 1.1, 1.05, 0.95, 0.9, 0.85, 0.82, 0.78, 0.7)]
        thumb = Part('thumb_' + s)
        thumb.add_ring_loft(t_centers, t_r, t_r, np.array([0, 1.0, 0]), sides=8, caps=('flat', 'round'), cap_rings=2)
        def w_th(p, s=s, tp=tp, tdir=tdir):
            a = float((p - tp[0]) @ tdir)
            return _combine([f'hand_{s}', f'thumb_1_{s}', f'thumb_2_{s}', f'thumb_3_{s}'], partition(a, [(0.0, 0.014), (THUMB_SEG[0], 0.008), (THUMB_SEG[0] + THUMB_SEG[1], 0.007)]))
        parts.append((thumb, w_th))

    Vs, Fs, Ws, off = [], [], [], 0
    for part, wfn in parts:
        V, F = part.arrays()
        F = orient_outward(V, F)
        Vs.append(V); Fs.append(F + off); off += len(V)
        Ws += [wfn(v) for v in V]
    return dict(V=np.concatenate(Vs), F=np.concatenate(Fs), weights=Ws, color=skin)


def top4(weights, bone_index):
    """-> joints (n,4) int, weights (n,4) float, jumlah 1, maksimum 4 pengaruh."""
    n = len(weights)
    J = np.zeros((n, 4), np.int64); W = np.zeros((n, 4))
    for i, w in enumerate(weights):
        items = sorted(w.items(), key=lambda kv: -kv[1])[:4]
        tot = sum(v for _, v in items)
        for k, (b, v) in enumerate(items):
            J[i, k] = bone_index[b]; W[i, k] = v / tot
    return J, W


def vertex_normals(V, F):
    N = np.zeros_like(V)
    tri = V[F]
    fn = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
    for k in range(3):
        np.add.at(N, F[:, k], fn)
    ln = np.linalg.norm(N, axis=1, keepdims=True)
    return N / np.maximum(ln, 1e-12)


def deform_bone_names(bones):
    return [n for n, b in bones.items() if b['deform']]
