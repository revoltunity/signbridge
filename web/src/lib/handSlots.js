import * as THREE from 'three';
import {
  landmarksToAvatarSpace, mirrorPoints, reflectAcrossPalm, estimateShapeFromCurl, HandShapeTracker,
} from './handAvatarRig.js';

/**
 * Two-avatar layout. Slot "right" = avatar showing a right-hand SHAPE (screen-left in the mirrored selfie
 * view, i.e. the user's real left hand). Slot "left" = left-hand shape; that avatar is the same right-hand
 * GLB displayed through a horizontal flip, so it receives x-mirrored points (right-shape in model space).
 * Each slot always gets points whose shape matches the (right-hand) model.
 */
const CURL_THRESHOLD = 0.55;
const tracker = new HandShapeTracker();
let cache = { key: null, value: { right: null, left: null, count: 0 } };

function prepare(hand, mirrorView) {
  let pts = landmarksToAvatarSpace(hand.landmarks);
  if (!pts) return null;
  if (mirrorView) pts = mirrorPoints(pts);
  const labelRight = hand.handedness !== 'Left';
  const labelShape = mirrorView ? !labelRight : labelRight;
  const curl = estimateShapeFromCurl(pts);
  return { pts, labelShape, curl, wristX: pts[0].x, score: hand.score ?? 0 };
}

function toModelSpace(prepared, shapeIsRight, slotIsRight) {
  let pts = prepared.pts;
  if (shapeIsRight !== slotIsRight) pts = reflectAcrossPalm(pts); // conflicting labels: force the slot's shape
  return slotIsRight ? pts : mirrorPoints(pts);
}

export function getHandSlots(frame, mirrorView = true) {
  if (!frame) { tracker.reset(); return { right: null, left: null, count: 0 }; }
  const key = `${frame.timestampMs}|${mirrorView}`;
  if (cache.key === key) return cache.value;

  const hands = (frame.worldHands ?? [])
    .filter(h => Array.isArray(h.landmarks) && h.landmarks.length >= 21)
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
    .slice(0, 2)
    .map(h => prepare(h, mirrorView))
    .filter(Boolean);

  const value = { right: null, left: null, count: hands.length };
  if (hands.length === 1) {
    const [h] = hands;
    const shapeRight = tracker.update(h.labelShape, h.curl);
    if (shapeRight) value.right = toModelSpace(h, shapeRight, true);
    else value.left = toModelSpace(h, shapeRight, false);
  } else if (hands.length === 2) {
    tracker.reset();
    const shapes = hands.map(h => (Math.abs(h.curl) >= CURL_THRESHOLD ? h.curl > 0 : h.labelShape));
    let rightIdx, leftIdx;
    if (shapes[0] !== shapes[1]) { rightIdx = shapes[0] ? 0 : 1; leftIdx = 1 - rightIdx; }
    else { rightIdx = hands[0].wristX <= hands[1].wristX ? 0 : 1; leftIdx = 1 - rightIdx; } // same labels: by screen position
    value.right = toModelSpace(hands[rightIdx], shapes[rightIdx], true);
    value.left = toModelSpace(hands[leftIdx], shapes[leftIdx], false);
  } else {
    tracker.reset();
  }
  cache = { key, value };
  return value;
}

export function resetHandSlots() { tracker.reset(); cache = { key: null, value: { right: null, left: null, count: 0 } }; }
