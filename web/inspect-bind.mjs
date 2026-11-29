import fs from "node:fs";

const b = fs.readFileSync("public/models/hand_anatomical_baked.glb");
let o = 12, g, bin;

while (o < b.length) {
  const n = b.readUInt32LE(o), t = b.readUInt32LE(o + 4);
  if (t === 0x4e4f534a) g = JSON.parse(b.toString("utf8", o + 8, o + 8 + n));
  if (t === 0x004e4942) bin = b.subarray(o + 8, o + 8 + n);
  o += 8 + n;
}

const skin = g.skins[0];
const acc = g.accessors[skin.inverseBindMatrices];
const view = g.bufferViews[acc.bufferView];
const start = (view.byteOffset || 0) + (acc.byteOffset || 0);

console.log("JOINT | BIND POSITION");
skin.joints.forEach((nodeIndex, i) => {
  const p = start + i * 64;
  const m = Array.from({length: 16}, (_, j) => bin.readFloatLE(p + j * 4));
  const inv = [
    m[0],m[1],m[2],
    m[4],m[5],m[6],
    m[8],m[9],m[10]
  ];
  const det =
    inv[0]*(inv[4]*inv[8]-inv[5]*inv[7]) -
    inv[1]*(inv[3]*inv[8]-inv[5]*inv[6]) +
    inv[2]*(inv[3]*inv[7]-inv[4]*inv[6]);

  const name = g.nodes[nodeIndex].name;
  console.log(`${name} | ${m[12].toFixed(4)},${m[13].toFixed(4)},${m[14].toFixed(4)} | determinant=${det.toFixed(4)}`);
});
