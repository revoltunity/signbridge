import fs from "node:fs";
const b = fs.readFileSync("public/models/hand_anatomical_baked.glb");
let o = 12, g;
while (o < b.length) {
  const n = b.readUInt32LE(o), t = b.readUInt32LE(o+4);
  if (t === 0x4e4f534a) g = JSON.parse(b.toString("utf8",o+8,o+8+n));
  o += 8+n;
}
const nodes=g.nodes, parent=new Map();
nodes.forEach((n,i)=>(n.children||[]).forEach(c=>parent.set(c,i)));
const I=()=>[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
function mul(a,b){
 const r=Array(16).fill(0);
 for(let c=0;c<4;c++)for(let y=0;y<4;y++)
 for(let k=0;k<4;k++)r[c*4+y]+=a[k*4+y]*b[c*4+k];
 return r;
}
function local(n){
 if(n.matrix)return n.matrix;
 const [x,y,z,w]=n.rotation||[0,0,0,1];
 const [sx,sy,sz]=n.scale||[1,1,1], [tx,ty,tz]=n.translation||[0,0,0];
 return [
 (1-2*(y*y+z*z))*sx,2*(x*y+w*z)*sx,2*(x*z-w*y)*sx,0,
 2*(x*y-w*z)*sy,(1-2*(x*x+z*z))*sy,2*(y*z+w*x)*sy,0,
 2*(x*z+w*y)*sz,2*(y*z-w*x)*sz,(1-2*(x*x+y*y))*sz,0,
 tx,ty,tz,1
 ];
}
const cache=new Map();
function world(i){
 if(cache.has(i))return cache.get(i);
 const p=parent.get(i), m=p===undefined?local(nodes[i]):mul(world(p),local(nodes[i]));
 cache.set(i,m);return m;
}
const f=a=>a.map(v=>Number(v.toFixed(4))).join(",");
console.log("JOINT | WORLD POSITION | WORLD X | WORLD Y | WORLD Z");
for(const s of g.skins)for(const i of s.joints){
 const m=world(i);
 console.log(`${nodes[i].name} | ${f([m[12],m[13],m[14]])} | ${f([m[0],m[1],m[2]])} | ${f([m[4],m[5],m[6]])} | ${f([m[8],m[9],m[10]])}`);
}

