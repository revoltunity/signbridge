import argparse, pandas as pd
from pathlib import Path
p=argparse.ArgumentParser()
p.add_argument("--input", required=True); p.add_argument("--out", required=True)
a=p.parse_args()
df=pd.read_csv(a.input)
df["sign_label"]=""
df["verified"]="no"
df["verified_by"]=""
df.to_csv(a.out,index=False,encoding="utf-8-sig")
print("Template anotasi:",a.out,"baris:",len(df))
