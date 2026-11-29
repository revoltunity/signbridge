// Loads the real GLB in Node (no DOM/WebGL): textures are stripped, geometry/skeleton are untouched.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const GLB_PATH = path.resolve(here, '../../public/models/hand_anatomical_baked.glb');
export const BONEMAP_PATH = path.resolve(here, '../../public/models/boneMap.json');

export function readGlb(file = GLB_PATH) {
  const b = fs.readFileSync(file);
  let o = 12, json = null, bin = null;
  while (o < b.length) {
    const n = b.readUInt32LE(o), t = b.readUInt32LE(o + 4);
    if (t === 0x4e4f534a) json = JSON.parse(b.toString('utf8', o + 8, o + 8 + n));
    else if (t === 0x004e4942) bin = b.subarray(o + 8, o + 8 + n);
    o += 8 + n;
  }
  return { json, bin };
}

export async function loadRig() {
  const { json, bin } = readGlb();
  delete json.images; delete json.textures; delete json.samplers;
  for (const m of json.materials || []) {
    for (const k of Object.keys(m)) if (/Texture$/.test(k)) delete m[k];
    if (m.pbrMetallicRoughness) for (const k of Object.keys(m.pbrMetallicRoughness)) if (/Texture$/.test(k)) delete m.pbrMetallicRoughness[k];
    if (m.extensions) delete m.extensions;
  }
  json.extensionsUsed = (json.extensionsUsed || []).filter(e => !/texture/i.test(e));
  json.extensionsRequired = (json.extensionsRequired || []).filter(e => !/texture/i.test(e));
  const jsonBuf = Buffer.from(JSON.stringify(json));
  const pad = (4 - (jsonBuf.length % 4)) % 4;
  const jsonPadded = Buffer.concat([jsonBuf, Buffer.alloc(pad, 0x20)]);
  const binPad = (4 - (bin.length % 4)) % 4;
  const binPadded = Buffer.concat([bin, Buffer.alloc(binPad)]);
  const total = 12 + 8 + jsonPadded.length + 8 + binPadded.length;
  const out = Buffer.alloc(total);
  out.writeUInt32LE(0x46546c67, 0); out.writeUInt32LE(2, 4); out.writeUInt32LE(total, 8);
  out.writeUInt32LE(jsonPadded.length, 12); out.writeUInt32LE(0x4e4f534a, 16); jsonPadded.copy(out, 20);
  const o2 = 20 + jsonPadded.length;
  out.writeUInt32LE(binPadded.length, o2); out.writeUInt32LE(0x004e4942, o2 + 4); binPadded.copy(out, o2 + 8);
  const ab = out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength);
  const gltf = await new Promise((res, rej) => new GLTFLoader().parse(ab, '', res, rej));
  const boneMap = JSON.parse(fs.readFileSync(BONEMAP_PATH, 'utf8'));
  gltf.scene.updateMatrixWorld(true);
  return { gltf, scene: gltf.scene, boneMap };
}
