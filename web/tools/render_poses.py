import json, numpy as np
from PIL import Image, ImageDraw, ImageFont
d = json.load(open('/tmp/poses.json'))
idx = [np.array(i).reshape(-1,3) for i in d['indices']]
SKIN=(224,172,140); NAIL=(250,230,225)
def render(snap, size=300, title=None, tag=None):
    img = Image.new('RGB',(size,size),(236,240,246)); dr = ImageDraw.Draw(img)
    allv = np.concatenate([np.array(m).reshape(-1,3) for m in snap['meshes']])
    c = np.array([-3.0,10.5,0.0]); scale = size/42.0
    light = np.array([0.3,0.5,0.8]); light/=np.linalg.norm(light)
    tris=[]
    for m,(verts,ix) in enumerate(zip(snap['meshes'], idx)):
        v = np.array(verts).reshape(-1,3)
        a,b,cc = v[ix[:,0]],v[ix[:,1]],v[ix[:,2]]
        n = np.cross(b-a,cc-a); ln=np.linalg.norm(n,axis=1,keepdims=True)+1e-9; n/=ln
        # orthographic view from +z
        z = (a[:,2]+b[:,2]+cc[:,2])/3
        for k in range(len(ix)):
            tris.append((z[k], m, a[k], b[k], cc[k], n[k]))
    tris.sort(key=lambda t:t[0])
    for z,m,a,b,cc,n in tris:
        if n[2] < -0.0 and False: continue
        sh = 0.45+0.55*abs(n@light)
        col = np.array(SKIN if m==0 else NAIL)*sh
        pts=[(size/2+(p[0]-c[0])*scale, size*0.5-(p[1]-c[1])*scale) for p in (a,b,cc)]
        dr.polygon(pts, fill=tuple(int(x) for x in col))
    if title: dr.text((6,4), title, fill=(20,30,50))
    if tag: dr.text((6,size-14), tag, fill=(150,30,30) if tag.startswith('LAMA') else (20,100,50))
    return img
S=300
res=d['results']; rows=len(res)
cols=2
# 2 columns: LAMA | BARU, 4 poses per sheet
for sheet in range(0, rows, 4):
    chunk=res[sheet:sheet+4]
    W=Image.new('RGB',(S*2+4, S*len(chunk)+4*(len(chunk)-1)),(255,255,255))
    for r,item in enumerate(chunk):
        W.paste(render(item['old'],S,item['new']['name'],'LAMA (sebelum perbaikan)'),(0,r*(S+4)))
        W.paste(render(item['new'],S,None,'BARU (sesudah perbaikan)'),(S+4,r*(S+4)))
    W.save(f'/home/claude/work/render/sheet_{sheet//4+1}.png')
print('done', rows)
