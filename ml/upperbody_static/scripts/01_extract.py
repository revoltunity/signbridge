import argparse, csv, hashlib, urllib.request
from pathlib import Path
import numpy as np
import cv2
import mediapipe as mp
from mediapipe.tasks import python
from mediapipe.tasks.python import vision

POSE_URL = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task"
HAND_URL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task"
EXT = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}

def get_model(path, url):
    path.parent.mkdir(parents=True, exist_ok=True)
    if not path.exists():
        print("Mengunduh", path.name, flush=True)
        urllib.request.urlretrieve(url, path)
    return path

def sha(path):
    h = hashlib.sha256()
    with path.open("rb") as f:
        for b in iter(lambda: f.read(1024*1024), b""):
            h.update(b)
    return h.hexdigest()

def flatten_pose(result):
    out = np.zeros((33, 4), np.float32)
    if result.pose_landmarks:
        for i, p in enumerate(result.pose_landmarks[0]):
            out[i] = [p.x, p.y, p.z, getattr(p, "visibility", 0.0)]
    return out

def flatten_hands(result):
    out = np.zeros((2, 21, 3), np.float32)
    handed = ["", ""]
    if result.hand_landmarks:
        pairs = []
        for i, hand in enumerate(result.hand_landmarks[:2]):
            # Normalisasi urutan berdasarkan posisi x per wrist agar konsisten dengan foto.
            pts = np.array([[p.x, p.y, p.z] for p in hand], np.float32)
            label = ""
            if result.handedness and i < len(result.handedness):
                cats = result.handedness[i]
                if cats: label = cats[0].category_name
            pairs.append((float(pts[0,0]), pts, label))
        pairs.sort(key=lambda x: x[0])
        for i, (_, pts, label) in enumerate(pairs):
            out[i] = pts
            handed[i] = label
    return out, handed, min(len(result.hand_landmarks or []), 2)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True)
    ap.add_argument("--out", default="results/landmarks.csv")
    ap.add_argument("--max-side", type=int, default=1280)
    ap.add_argument("--limit", type=int, default=0, help="0=semua foto; gunakan 100 untuk uji awal")
    args = ap.parse_args()
    data = Path(args.data).resolve()
    if not data.is_dir(): raise SystemExit(f"Folder tidak ditemukan: {data}")
    imgs = [(d.name, p) for d in sorted(data.iterdir()) if d.is_dir()
            for p in sorted(d.rglob("*")) if p.is_file() and p.suffix.lower() in EXT]
    if args.limit: imgs = imgs[:args.limit]
    if not imgs: raise SystemExit("Tidak ada gambar di subfolder kelas.")
    here = Path(__file__).resolve().parents[1]
    pose_path = get_model(here/"models"/"pose_landmarker_full.task", POSE_URL)
    hand_path = get_model(here/"models"/"hand_landmarker.task", HAND_URL)
    po = vision.PoseLandmarkerOptions(base_options=python.BaseOptions(model_asset_path=str(pose_path)),
        running_mode=vision.RunningMode.IMAGE, num_poses=1,
        min_pose_detection_confidence=0.15, min_pose_presence_confidence=0.15)
    ho = vision.HandLandmarkerOptions(base_options=python.BaseOptions(model_asset_path=str(hand_path)),
        running_mode=vision.RunningMode.IMAGE, num_hands=2,
        min_hand_detection_confidence=0.25, min_hand_presence_confidence=0.25)
    out = Path(args.out); out.parent.mkdir(parents=True, exist_ok=True)
    fields = ["path","class_name","sha256","group_id","pose_detected","hands_detected"] + \
             [f"pose_{i}_{k}" for i in range(33) for k in ("x","y","z","visibility")] + \
             [f"hand_{h}_{i}_{k}" for h in range(2) for i in range(21) for k in ("x","y","z")]
    with pose_path.open("rb") as _p, hand_path.open("rb") as _h, \
         vision.PoseLandmarker.create_from_options(po) as pose_det, \
         vision.HandLandmarker.create_from_options(ho) as hand_det, \
         out.open("w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=fields); w.writeheader()
        for n, (cls, path) in enumerate(imgs, 1):
            try:
                im = cv2.imread(str(path))
                if im is None: raise ValueError("gagal membaca gambar")
                h, ww = im.shape[:2]
                scale = min(1.0, args.max_side/max(h,ww))
                if scale < 1: im = cv2.resize(im, (int(ww*scale), int(h*scale)))
                rgb = cv2.cvtColor(im, cv2.COLOR_BGR2RGB)
                image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
                pr = pose_det.detect(image); hr = hand_det.detect(image)
                P = flatten_pose(pr); H, handed, nh = flatten_hands(hr)
                digest = sha(path)
                row = {"path": str(path), "class_name": cls, "sha256": digest,
                       "group_id": digest, "pose_detected": int(bool(pr.pose_landmarks)),
                       "hands_detected": nh}
                row.update({f"pose_{i}_{k}": float(P[i,j]) for i in range(33) for j,k in enumerate(("x","y","z","visibility"))})
                row.update({f"hand_{a}_{i}_{k}": float(H[a,i,j]) for a in range(2) for i in range(21) for j,k in enumerate(("x","y","z"))})
                w.writerow(row)
            except Exception as e:
                print(f"GAGAL {path}: {e}")
            if n % 100 == 0 or n == len(imgs): print(f"{n}/{len(imgs)}", flush=True)
    print("Selesai:", out)

if __name__ == "__main__": main()

