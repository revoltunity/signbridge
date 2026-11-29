import argparse, csv, hashlib, json
from pathlib import Path
import cv2, mediapipe as mp
import numpy as np
from tqdm import tqdm

EXTS={".jpg",".jpeg",".png",".bmp",".webp"}
def flat(lms,n,d):
    a=np.full((n,d),np.nan,np.float32)
    if lms:
        for i,p in enumerate(lms.landmark[:n]):
            vals=[p.x,p.y,p.z]+([getattr(p,"visibility",1.0)] if d==4 else [])
            a[i]=vals[:d]
    return a.ravel()

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument("--input",required=True); ap.add_argument("--output",required=True)
    ap.add_argument("--max-side",type=int,default=1600); ap.add_argument("--limit",type=int,default=0)
    args=ap.parse_args(); src=Path(args.input); out=Path(args.output); out.mkdir(parents=True,exist_ok=True)
    if not src.is_dir(): raise SystemExit(f"Folder tidak ditemukan: {src}")
    paths=sorted(p for p in src.rglob("*") if p.is_file() and p.suffix.lower() in EXTS)
    if args.limit: paths=paths[:args.limit]
    if not paths: raise SystemExit("Tidak ada foto yang didukung.")
    mp_pose,mp_hands=mp.solutions.pose,mp.solutions.hands
    rows=[]; errors=[]
    with mp_pose.Pose(static_image_mode=True,model_complexity=1,min_detection_confidence=.5) as pose, \
         mp_hands.Hands(static_image_mode=True,max_num_hands=2,model_complexity=1,min_detection_confidence=.5) as hands:
        for path in tqdm(paths,desc="Landmark"):
            try:
                im=cv2.imread(str(path))
                if im is None: raise ValueError("Gagal membaca gambar")
                h,w=im.shape[:2]; scale=min(1,args.max_side/max(h,w))
                if scale<1: im=cv2.resize(im,(int(w*scale),int(h*scale)))
                rgb=cv2.cvtColor(im,cv2.COLOR_BGR2RGB)
                pr=pose.process(rgb); hr=hands.process(rgb)
                left=np.full(63,np.nan,np.float32); right=left.copy(); hand_labels=[]
                if hr.multi_hand_landmarks:
                    for i,lm in enumerate(hr.multi_hand_landmarks):
                        label="Unknown"
                        if hr.multi_handedness and i<len(hr.multi_handedness):
                            label=hr.multi_handedness[i].classification[0].label
                        hand_labels.append(label)
                        if label=="Left": left=flat(lm,21,3)
                        elif label=="Right": right=flat(lm,21,3)
                feat=np.concatenate([flat(pr.pose_landmarks,33,4),left,right])
                row={"image_path":str(path),"relative_path":str(path.relative_to(src)),
                     "sha256":hashlib.sha256(path.read_bytes()).hexdigest(),
                     "pose_detected":bool(pr.pose_landmarks),"hands_detected":len(hand_labels),
                     "hand_labels":";".join(hand_labels)}
                row.update({f"f{i:03d}":float(v) if np.isfinite(v) else "" for i,v in enumerate(feat)})
                rows.append(row)
            except Exception as e: errors.append({"path":str(path),"error":str(e)})
    if rows:
        with (out/"landmarks_raw.csv").open("w",newline="",encoding="utf-8-sig") as f:
            wr=csv.DictWriter(f,fieldnames=list(rows[0])); wr.writeheader(); wr.writerows(rows)
    (out/"extraction_errors.json").write_text(json.dumps(errors,ensure_ascii=False,indent=2),encoding="utf-8")
    report={"found":len(paths),"processed":len(rows),"errors":len(errors),"feature_dimensions":256}
    (out/"extraction_report.json").write_text(json.dumps(report,indent=2),encoding="utf-8")
    print(json.dumps(report,indent=2))
if __name__=="__main__": main()
