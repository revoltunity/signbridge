import argparse
from pathlib import Path
import pandas as pd, numpy as np
from sklearn.impute import SimpleImputer
from sklearn.preprocessing import StandardScaler
from sklearn.decomposition import PCA
from sklearn.cluster import MiniBatchKMeans

def main():
    ap=argparse.ArgumentParser(); ap.add_argument("--work",required=True); ap.add_argument("--clusters",type=int,default=0)
    a=ap.parse_args(); work=Path(a.work); df=pd.read_csv(work/"landmarks_raw.csv")
    cols=[c for c in df.columns if c.startswith("f")]
    X=df[cols].replace("",np.nan).astype(float).to_numpy()
    keep=np.isfinite(X).any(axis=0); X=X[:,keep]
    if X.shape[1]==0: raise SystemExit("Tidak ada landmark terdeteksi.")
    X=SimpleImputer(strategy="median").fit_transform(X)
    X=StandardScaler().fit_transform(X)
    X=PCA(n_components=min(32,X.shape[0]-1,X.shape[1]),random_state=42).fit_transform(X)
    k=a.clusters if a.clusters>1 else max(2,min(40,int(np.sqrt(len(df)/2))))
    k=min(k,max(2,len(df)-1))
    labels=MiniBatchKMeans(n_clusters=k,random_state=42,batch_size=1024,n_init=3).fit_predict(X)
    df["cluster_id"]=labels; df["sign_label"]=""; df["verified"]="no"; df["verified_by"]=""
    df.to_csv(work/"annotation_candidates.csv",index=False,encoding="utf-8-sig")
    print(f"{len(df)} foto dikelompokkan menjadi {k} cluster kandidat. Cluster bukan label SIBI.")
if __name__=="__main__": main()
