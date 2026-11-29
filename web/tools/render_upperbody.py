import json, sys, numpy as np
from PIL import Image, ImageDraw
d = json.load(open('/tmp/ub.json')); idx = np.array(d['idx']).reshape(-1, 3)
def view(v, mode, size, c, sc):
    img = Image.new('RGB', (size[0], size[1]), (236, 240, 246)); dr = ImageDraw.Draw(img)
    a, b, cc = v[idx[:, 0]], v[idx[:, 1]], v[idx[:, 2]]
    n = np.cross(b - a, cc - a); n /= (np.linalg.norm(n, axis=1, keepdims=True) + 1e-9)
    light = np.array([0.35, 0.5, 0.8]); light /= np.linalg.norm(light)
    if mode == 'front':   # penonton di +Z melihat ke -Z
        P = lambda p: ((p[0] - c[0]) * sc + size[0] / 2, size[1] / 2 - (p[1] - c[1]) * sc); depth = lambda t: t[:, 2]
    else:                 # dari +X (sisi kiri karakter)
        P = lambda p: ((-(p[2] - c[2])) * sc + size[0] / 2, size[1] / 2 - (p[1] - c[1]) * sc); depth = lambda t: t[:, 0]
    z = depth((a + b + cc) / 3); order = np.argsort(z)
    for k in order:
        sh = 0.45 + 0.55 * abs(n[k] @ light)
        dr.polygon([P(a[k]), P(b[k]), P(cc[k])], fill=tuple(int(x) for x in np.array((222, 170, 140)) * sh))
    return img
poses = d['poses']; cols = 3; W, H = 330, 330
rows = (len(poses) + cols - 1) // cols
sheet = Image.new('RGB', (cols * W * 2, rows * H), (255, 255, 255))
for i, p in enumerate(poses):
    v = np.array(p['v']).reshape(-1, 3)
    c = np.array([0, 1.30, 0.1]); sc = 150
    for j, mode in enumerate(('front', 'side')):
        im = view(v, mode, (W, H), c, sc)
        ImageDraw.Draw(im).text((6, 4), f"{p['name']} [{ 'depan' if mode=='front' else 'samping'}]", fill=(20, 30, 50))
        sheet.paste(im, ((i % cols) * W * 2 + j * W, (i // cols) * H))
sheet.save(sys.argv[1] if len(sys.argv) > 1 else '/tmp/ub.png'); print('ok')

# close-up tangan
sheet2 = Image.new('RGB', (len(poses) * 0 + 4 * 330, 330 * 3), (255, 255, 255))
cells = []
for p in poses:
    v = np.array(p['v']).reshape(-1, 3)
    for side in ('L', 'R'):
        c = np.array(p['hands'][side]) + np.array([0.0, 0.0, 0.0])
        im = view(v, 'front', (330, 330), c, 1100); ImageDraw.Draw(im).text((6, 4), f"{p['name'][:34]} tangan {side}", fill=(20, 30, 50)); cells.append(im)
cols2 = 4; rows2 = (len(cells) + cols2 - 1) // cols2
sheet2 = Image.new('RGB', (cols2 * 330, rows2 * 330), (255, 255, 255))
for i, im in enumerate(cells): sheet2.paste(im, ((i % cols2) * 330, (i // cols2) * 330))
sheet2.save((sys.argv[1] if len(sys.argv) > 1 else '/tmp/ub.png').replace('.png', '_tangan.png')); print('ok2')
