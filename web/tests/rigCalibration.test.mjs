import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  buildBoneParentMap,
  inspectRig,
  getCalibrationStatus,
  weightedCentroidDirection,
} from '../src/lib/rigCalibration.js';

const root = new THREE.Bone(); root.name = 'radius_ulna';
const meta = new THREE.Bone(); meta.name = 'index_meta'; meta.position.set(0, 2, 0);
const prox = new THREE.Bone(); prox.name = 'index_prox'; prox.position.set(0, 3, 0);
root.add(meta); meta.add(prox);
const scene = new THREE.Group(); scene.add(root);
const names = ['radius_ulna','thumb_trapez','thumb_meta','thumb_prox','thumb_dist','index_meta','index_prox','index_midd','index_dist','midd_meta','midd_prox','midd_midd','midd_dist','ring_meta','ring_prox','ring_midd','ring_dist','pinky_meta','pinky_prox','pinky_midd','pinky_dist'];
const extraBones = names.filter(name => ![root.name, meta.name, prox.name].includes(name)).map(name => { const b = new THREE.Bone(); b.name = name; scene.add(b); return b; });
const indexDist = extraBones.find(b => b.name === 'index_dist');

// Mock a nail mesh whose three vertices are fully weighted to index_dist.
const nailGeometry = new THREE.BufferGeometry();
nailGeometry.setAttribute('position', new THREE.Float32BufferAttribute([
  0.1, 1, 0, 0.1, 2, 0, 0.1, 3, 0,
], 3));
nailGeometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute([
  0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
], 4));
nailGeometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute([
  1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0,
], 4));
const nails = new THREE.SkinnedMesh(nailGeometry, new THREE.MeshBasicMaterial());
nails.name = 'Nails';
scene.add(nails);
scene.updateMatrixWorld(true);
const skeleton = new THREE.Skeleton([indexDist], [new THREE.Matrix4().copy(indexDist.matrixWorld).invert()]);
nails.bind(skeleton, nails.matrixWorld);

const boneMap = { model: 'mock.glb', bones: names.map((joint, i) => ({ joint, finger: 'mock', segment: i, from: 0, to: i === 0 ? null : 1 })) };

const parentMap = buildBoneParentMap([root, meta, prox, ...extraBones]);
assert.deepEqual(parentMap.radius_ulna, { parent: null, children: ['index_meta'] });
assert.deepEqual(parentMap.index_meta, { parent: 'radius_ulna', children: ['index_prox'] });
assert.deepEqual(parentMap.index_prox, { parent: 'index_meta', children: [] });

const report = inspectRig(scene, boneMap);
assert.equal(report.detectedJointCount, 21);
assert.equal(report.allExpectedJointsDetected, true);
const indexMeta = report.joints.find(joint => joint.name === 'index_meta');
assert.equal(indexMeta.parent, 'radius_ulna');
assert.equal(indexMeta.localPosition[1], 2);
const indexMetaSegment = report.mappedSegments.find(segment => segment.joint === 'index_meta');
assert.deepEqual(indexMetaSegment.directionInParentSpace, [0, 1, 0]);
assert.equal(indexMetaSegment.directionSource, 'actual child offset: index_prox');
assert.deepEqual(indexMetaSegment.restDirectionInJointLocal, [0, 1, 0]);
assert.equal(report.mappedSegments[0].directionInParentSpace, null);
assert.equal(report.mappedSegments[0].restDirectionInJointLocal, null);
assert.match(report.mappedSegments[0].directionSource, /root joint/);

const indexDistSegment = report.mappedSegments.find(segment => segment.joint === 'index_dist');
assert.ok(indexDistSegment.restDirectionInJointLocal);
assert.ok(Math.abs(indexDistSegment.restDirectionInJointLocal[0] - 0.1 / Math.sqrt(0.1 ** 2 + 2 ** 2)) < 1e-6);
assert.ok(indexDistSegment.terminalGeometrySampleCount > 0);
assert.match(indexDistSegment.restDirectionSource, /Nails skin-weighted vertices/);

assert.deepEqual(
  weightedCentroidDirection([{ point: [0, 1, 0], weight: 1 }, { point: [0, 3, 0], weight: 1 }]),
  [0, 1, 0],
);
assert.equal(weightedCentroidDirection([]), null);
assert.equal(report.mediapipeToGlb.status, 'uncalibrated');
assert.equal(getCalibrationStatus(report).coordinateMappingReady, false);
assert.throws(() => inspectRig({}, boneMap), /THREE.Object3D/);
assert.throws(() => inspectRig(scene, {}), /boneMap.bones/);
console.log('rigCalibration.test: OK');
