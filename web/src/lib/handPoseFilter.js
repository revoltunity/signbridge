import * as THREE from 'three';

/** One Euro filter (Casiez et al.) for a Vector3 stream; adaptive: smooth when still, responsive when fast. */
class OneEuroVec3 {
  constructor({ minCutoff = 1.6, beta = 14, dCutoff = 1.0 } = {}) {
    this.minCutoff = minCutoff; this.beta = beta; this.dCutoff = dCutoff;
    this.x = null; this.dx = new THREE.Vector3(); this.t = null;
  }
  static alpha(cutoff, dt) { const tau = 1 / (2 * Math.PI * cutoff); return 1 / (1 + tau / dt); }
  filter(value, t) {
    if (this.x === null || this.t === null || t <= this.t) {
      if (this.x === null) { this.x = value.clone(); this.t = t; }
      return this.x.clone();
    }
    const dt = Math.min(Math.max(t - this.t, 1e-3), 0.25);
    const rawD = value.clone().sub(this.x).divideScalar(dt);
    this.dx.lerp(rawD, OneEuroVec3.alpha(this.dCutoff, dt));
    const cutoff = this.minCutoff + this.beta * this.dx.length();
    this.x.lerp(value, OneEuroVec3.alpha(cutoff, dt));
    this.t = t;
    return this.x.clone();
  }
}

/**
 * Filters the 21 avatar-space landmarks. `push` is called once per NEW detection frame;
 * `step` runs every render frame and eases the displayed pose toward the filtered target so
 * motion stays fluid between (slower) detection frames.
 */
export class HandPoseFilter {
  constructor(options = {}) {
    this.options = options; this.follow = options.follow ?? 28;
    this.reset();
  }
  reset() {
    this.filters = Array.from({ length: 21 }, () => new OneEuroVec3(this.options));
    this.target = null; this.display = null;
  }
  push(points, tSeconds) {
    this.target = points.map((p, i) => this.filters[i].filter(p, tSeconds));
    if (!this.display) this.display = this.target.map(p => p.clone());
  }
  step(dt) {
    if (!this.target || !this.display) return null;
    const a = 1 - Math.exp(-this.follow * Math.min(Math.max(dt, 0), 0.1));
    for (let i = 0; i < 21; i++) this.display[i].lerp(this.target[i], a);
    return this.display;
  }
}
