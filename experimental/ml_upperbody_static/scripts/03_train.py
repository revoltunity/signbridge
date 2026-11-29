import argparse, json
from pathlib import Path
import numpy as np, pandas as pd, joblib
from sklearn.model_selection import GroupShuffleSplit
from sklearn.pipeline import make_pipeline
from sklearn.impute import SimpleImputer
from sklearn.preprocessing import StandardScaler, LabelEncoder
from sklearn.neural_network import MLPClassifier
from sklearn.metrics import classification_report, accuracy_score

p=argparse.ArgumentParser()
p.add_argument("--input",required=True); p.add_argument("--out",required=True)
a=p.parse_args()
df=pd.read_csv(a.input)
df["sign_label"]=df["sign_label"].fillna("").astype(str).str.strip()
df["verified"]=df["verified"].fillna("").astype(str).str.lower().str.strip()
df=df[(df.sign_label!="") & (df.verified=="yes")].copy()
if len(df)<30: raise SystemExit("Data terverifikasi kurang dari 30 baris; jangan training dulu.")
if df.sign_label.nunique()<2: raise SystemExit("Minimal dua kelas label diperlukan.")
feature_cols=[c for c in df.columns if c.startswith("pose_") or c.startswith("hand_")]
X=df[feature_cols].replace([np.inf,-np.inf],np.nan).to_numpy(np.float32)
le=LabelEncoder(); y=le.fit_transform(df.sign_label)
groups=df.group_id.astype(str).to_numpy()
split=GroupShuffleSplit(n_splits=1,test_size=0.2,random_state=42)
tr,te=next(split.split(X,y,groups))
if len(set(y[tr]))<2: raise SystemExit("Split train hanya memiliki satu kelas; periksa jumlah grup per kelas.")
model=make_pipeline(SimpleImputer(strategy="constant",fill_value=0),StandardScaler(),
                    MLPClassifier(hidden_layer_sizes=(256,128),alpha=0.001,max_iter=400,early_stopping=True,random_state=42))
model.fit(X[tr],y[tr]); pred=model.predict(X[te])
acc=accuracy_score(y[te],pred)
out=Path(a.out); out.parent.mkdir(parents=True,exist_ok=True)
joblib.dump({"model":model,"label_encoder":le,"feature_columns":feature_cols},out)
report={"accuracy_group_holdout":acc,"classes":le.classes_.tolist(),"train_rows":len(tr),"test_rows":len(te),
        "classification_report":classification_report(y[te],pred,target_names=le.classes_,output_dict=True,zero_division=0),
        "warning":"Group ID saat ini berbasis SHA256 file identik; belum mewakili sesi pengambilan."}
out.with_suffix(".report.json").write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding="utf-8")
print("Akurasi holdout:",round(acc,4)); print("Model eksperimen:",out); print("Laporan:",out.with_suffix(".report.json"))
