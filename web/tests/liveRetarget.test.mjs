import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import {
  createPalmBasis,
  computePalmAlignmentDelta,
  computeTargetBoneQuaternion,
  worldToParentLocalQuaternion,
} from '../src/lib/liveRetarget.js';

const near = (a, b, eps = 1e-6) => Math.abs(a - b) < eps;

test('palm basis is orthonormal and right-handed', () => {
  const basis = createPalmBasis(
    [0, 0, 0], [1, 0, 0], [0.5, 1, 0], [0, 0, 1],
  );
  assert.ok(basis);
  assert.ok(near(basis.x.length(), 1));
  assert.ok(near(basis.y.length(), 1));
  assert.ok(near(basis.z.length(), 1));
  assert.ok(near(basis.x.dot(basis.y), 0));
  assert.ok(near(basis.x.dot(basis.z), 0));
  assert.ok(near(basis.y.dot(basis.z), 0));
  const cross = new THREE.Vector3().crossVectors(basis.x, basis.y);
  assert.ok(cross.distanceTo(basis.z) < 1e-6);
});

test('palm alignment maps GLB rest basis to MediaPipe basis', () => {
  const glb = new THREE.Quaternion();
  const mp = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 2);
  const delta = computePalmAlignmentDelta(mp, glb);
  const result = new THREE.Vector3(1, 0, 0).applyQuaternion(delta);
  assert.ok(result.distanceTo(new THREE.Vector3(0, 1, 0)) < 1e-6);
});

test('bone target quaternion aligns rest segment in parent space', () => {
  const restQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.2);
  const restDir = new THREE.Vector3(0, 1, 0).applyQuaternion(restQ);
  const parentQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), 0.4);
  const targetWorld = new THREE.Vector3(1, 0, 0);
  const targetLocal = targetWorld.clone().applyQuaternion(parentQ.clone().invert());
  const targetQ = computeTargetBoneQuaternion(restQ, restDir, targetWorld, parentQ);
  const actualLocal = new THREE.Vector3(0, 1, 0).applyQuaternion(targetQ);
  assert.ok(actualLocal.distanceTo(targetLocal) < 1e-6);
});

test('world quaternion converts correctly to parent local frame', () => {
  const parent = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.7);
  const world = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.3);
  const local = worldToParentLocalQuaternion(world, parent);
  const rebuilt = parent.clone().multiply(local);
  assert.ok(1 - Math.abs(rebuilt.dot(world)) < 1e-6);
});


test('basis GLB actual uses MCP child joints, not metacarpal origins at the wrist', () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const glbPath = path.resolve(here, '../public/models/hand_anatomical_baked.glb');
  const bytes = fs.readFileSync(glbPath);
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF');
  const jsonLength = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.toString('utf8', 20, 20 + jsonLength).trim());

  const objects = json.nodes.map(node => {
    const object = new THREE.Object3D();
    object.name = node.name || '';
    if (node.translation) object.position.fromArray(node.translation);
    if (node.rotation) object.quaternion.fromArray(node.rotation);
    if (node.scale) object.scale.fromArray(node.scale);
    return object;
  });
  const childNodes = new Set();
  json.nodes.forEach((node, index) => {
    for (const childIndex of node.children || []) {
      objects[index].add(objects[childIndex]);
      childNodes.add(childIndex);
    }
  });
  const scene = new THREE.Scene();
  objects.forEach((object, index) => { if (!childNodes.has(index)) scene.add(object); });
  scene.updateMatrixWorld(true);
  const byName = new Map(objects.map(object => [object.name, object]));
  const basis = createPalmBasis(
    byName.get('radius_ulna').getWorldPosition(new THREE.Vector3()),
    byName.get('index_prox').getWorldPosition(new THREE.Vector3()),
    byName.get('midd_prox').getWorldPosition(new THREE.Vector3()),
    byName.get('pinky_prox').getWorldPosition(new THREE.Vector3()),
  );
  assert.ok(basis, 'basis telapak dari posisi MCP aktual GLB harus valid');
  assert.ok(basis.x.length() > 0.99 && basis.y.length() > 0.99 && basis.z.length() > 0.99);
  assert.ok(Math.abs(basis.x.dot(basis.y)) < 1e-5);
  assert.ok(Math.abs(basis.x.dot(basis.z)) < 1e-5);
  assert.ok(Math.abs(basis.y.dot(basis.z)) < 1e-5);
});
