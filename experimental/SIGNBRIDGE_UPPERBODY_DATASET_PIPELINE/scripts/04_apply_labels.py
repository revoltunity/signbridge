import argparse
from pathlib import Path
import pandas as pd

def main():
    ap=argparse.ArgumentParser(); ap.add_argument("--work",required=True); a=ap.parse_args()
    work=Path(a.work); p=work/"annotation_candidates.csv"
    if not p.exists(): raise SystemExit("annotation_candidates.csv belum ada.")
    df=pd.read_csv(p).fillna("")
    ok=df[(df.sign_label.astype(str).str.strip()!="") &
          (df.verified.astype(str).str.lower().str.strip().isin(["yes","true","1"])) &
          (df.verified_by.astype(str).str.strip()!="")]
    if ok.empty: raise SystemExit("Belum ada label terverifikasi.")
    ok.to_csv(work/"labeled_manifest.csv",index=False,encoding="utf-8-sig")
    print("Foto terverifikasi:",len(ok)," | kelas:",ok.sign_label.nunique())
if __name__=="__main__": main()
