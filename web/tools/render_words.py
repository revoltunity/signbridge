import json, sys, numpy as np
from PIL import Image, ImageDraw
d=json.load(open('/tmp/words.json'))
SKIN=(224,172,140); NAIL=(250,236,230)
def render(item,size=240):
    img=Image.new('RGB',(size,size),(236,240,246)); dr=ImageDraw.Draw(img)
    mesh=[np.array(m).reshape(-1,3) for m in item['new']['meshes']]
    allv=np.concatenate(mesh); c=(allv.min(0)+allv.max(0))/2
    span=max(allv[:,0].max()-allv[:,0].min(), allv[:,1].max()-allv[:,1].min())*1.1
    sc=size/max(span,20)
    light=np.array([0.3,0.5,0.8]); light/=np.linalg.norm(light)
    tris=[]
    for m,(v,ix) in enumerate(zip(mesh,item['idx'])):
        ix=np.array(ix).reshape(-1,3); a,b,cc=v[ix[:,0]],v[ix[:,1]],v[ix[:,2]]
        n=np.cross(b-a,cc-a); n/= (np.linalg.norm(n,axis=1,keepdims=True)+1e-9)
        z=(a[:,2]+b[:,2]+cc[:,2])/3 + (0.05 if m==1 else 0)
        for k in range(len(ix)): tris.append((z[k],m,a[k],b[k],cc[k],n[k]))
    tris.sort(key=lambda t:t[0])
    for z,m,a,b,cc,n in tris:
        sh=0.45+0.55*abs(n@light); col=tuple(int(x) for x in np.array(SKIN if m==0 else NAIL)*sh)
        dr.polygon([(size/2+(p[0]-c[0])*sc, size/2-(p[1]-c[1])*sc) for p in (a,b,cc)], fill=col)
    dr.text((6,4), item['new']['name'].upper()+'  '+'+'.join(item['hands']), fill=(20,30,50))
    return img
cols=5; rows=(len(d)+cols-1)//cols; S=240
W=Image.new('RGB',(cols*S,rows*S),(255,255,255))
for i,it in enumerate(d): W.paste(render(it,S),((i%cols)*S,(i//cols)*S))
W.save('/home/claude/work/render/words.png'); print('ok')
