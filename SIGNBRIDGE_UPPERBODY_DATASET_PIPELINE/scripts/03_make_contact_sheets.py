import argparse, math
from pathlib import Path
import pandas as pd
from PIL import Image,ImageDraw

def main():
    ap=argparse.ArgumentParser(); ap.add_argument("--work",required=True); ap.add_argument("--images-per-sheet",type=int,default=60)
    a=ap.parse_args(); work=Path(a.work); df=pd.read_csv(work/"annotation_candidates.csv")
    out=work/"contact_sheets"; out.mkdir(exist_ok=True)
    for cid,g in df.groupby("cluster_id"):
        rows=g.to_dict("records")
        for part in range(math.ceil(len(rows)/a.images_per_sheet)):
            subset=rows[part*a.images_per_sheet:(part+1)*a.images_per_sheet]
            cw,ch=180,210; cols=6
            sheet=Image.new("RGB",(cols*cw,math.ceil(len(subset)/cols)*ch),"white"); draw=ImageDraw.Draw(sheet)
            for i,r in enumerate(subset):
                x,y=(i%cols)*cw,(i//cols)*ch
                try:
                    im=Image.open(r["image_path"]).convert("RGB"); im.thumbnail((170,170))
                    sheet.paste(im,(x+(170-im.width)//2+5,y+3))
                    draw.text((x+3,y+176),Path(r["image_path"]).name[:24],fill="black")
                except Exception: draw.text((x+3,y+80),"GAGAL",fill="red")
            sheet.save(out/f"cluster_{int(cid):03d}_{part+1:03d}.jpg",quality=88)
    print("Contact sheets:",out)
if __name__=="__main__": main()
