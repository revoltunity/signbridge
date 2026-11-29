import fs from "node:fs";

const file = process.argv[2];
if (!file || !fs.existsSync(file)) throw new Error("File GLB tidak ditemukan: " + file);

const b = fs.readFileSync(file);
if (b.readUInt32LE(0) !== 0x46546c67) throw new Error("Bukan GLB");

let o = 12, g;
while (o < b.length) {
  const len = b.readUInt32LE(o), type = b.readUInt32LE(o + 4);
  if (type === 0x4e4f534a) g = JSON.parse(b.toString("utf8", o + 8, o + 8 + len));
  o += 8 + len;
}

const nodes = g.nodes || [];
const parent = new Map();
nodes.forEach((n, i) => (n.children || []).forEach(c => parent.set(c, i)));
const fmt = v => v.map(x => Number(x.toFixed(4)));
const qrotate = (v, q) => {
  const [x,y,z,w] = q, [a,b,c] = v;
  const ix=w*a+y*c-z*b, iy=w*b+z*a-x*c, iz=w*c+x*b-y*a, iw=-x*a-y*b-z*c;
  return [
    ix*w-iw*x-iy*z+iz*y,
    iy*w-iw*y-iz*x+ix*z,
    iz*w-iw*z-ix*y+iy*x
  ];
};
function info(i, depth = 0) {
  const n = nodes[i], q = n.rotation || [0,0,0,1];
  const t = n.translation || [0,0,0];
  const axes = [[1,0,0],[0,1,0],[0,0,1]].map(v => fmt(qrotate(v,q)));
  console.log(`${" ".repeat(depth*2)}${n.name || "node"+i} | pos=${fmt(t)} | rot=${fmt(q)} | X=${axes[0]} Y=${axes[1]} Z=${axes[2]}`);
  (n.children || []).forEach(c => info(c, depth+1));
}
console.log("NODES:", nodes.length, "SKINS:", (g.skins || []).length);
console.log("JOINTS:", (g.skins || []).map(s => s.joints.map(i => nodes[i]?.name)));
console.log("=== HIERARKI DAN SUMBU LOKAL ===");
nodes.map((n,i) => i).filter(i => !parent.has(i)).forEach(i => info(i));
