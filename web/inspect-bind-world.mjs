import fs from "node:fs";

const b = fs.readFileSync("public/models/hand_anatomical_baked.glb");
let o=12,g,bin;
while(o<b.length){
  const n=b.readUInt32LE(o),t=b.readUInt32LE(o+4);
  if(t===0x4e4f534a)g=JSON.parse(b.toString("utf8",o+8,o+8+n));
  if(t===0x004e4942)bin=b.subarray(o+8,o+8+n);
  o+=8+n;
}

function invert(m){
  const a=Array.from({length:4},(_,r)=>
    [...Array.from({length:4},(_,c)=>m[c*4+r]),...(Array.from({length:4},(_,c)=>r===c?1:0))]
  );
  for(let i=0;i<4;i++){
    let p=i;
    for(let r=i+1;r<4;r++)if(Math.abs(a[r][i])>Math.abs(a[p][i]))p=r;
    [a[i],a[p]]=[a[p],a[i]];
    const d=a[i][i];
    if(Math.abs(d)<1e-10)throw Error("Matriks singular");
    for(let c=0;c<8;c++)a[i][c]/=d;
    for(let r=0;r<4;r++)if(r!==i){
      const f=a[r][i];
      for(let c=0;c<8;c++)a[r][c]-=f*a[i][c];
    }
  }
  return Array.from({length:16},(_,i)=>a[i%4][4+Math.floor(i/4)]);
}

const skin=g.skins[0],ac=g.accessors[skin.inverseBindMatrices];
const bv=g.bufferViews[ac.bufferView],start=(bv.byteOffset||0)+(ac.byteOffset||0);

console.log("JOINT | BIND POSITION | BIND Y AXIS");
skin.joints.forEach((ni,i)=>{
  const p=start+i*64;
  const ib=Array.from({length:16},(_,j)=>bin.readFloatLE(p+j*4));
  const m=invert(ib);
  const f=a=>a.map(v=>v.toFixed(3)).join(",");
  console.log(`${g.nodes[ni].name} | ${f([m[12],m[13],m[14]])} | ${f([m[4],m[5],m[6]])}`);
});
