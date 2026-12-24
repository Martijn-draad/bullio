// Renders a dartboard with darts through a pinhole camera. Port of BullioSynthetic.
// A stand-in for camera footage, not proof that recognition works on a real board.
import { ORDER, R, segmentAt, wireDistance, clock } from '../js/core.js';
import { homography, apply } from '../js/vision.js';
export function rng(seed) { let a = seed >>> 0; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const gauss = u => Math.sqrt(-2 * Math.log(Math.max(1e-12, u()))) * Math.cos(2 * Math.PI * u());
function color(p) {
  const r = Math.hypot(p.x, p.y), red = [.72, .12, .13], green = [.06, .42, .22];
  if (r > R.board) return [.42, .4, .38];
  if (r > R.outer && r < R.d1 + 1 && wireDistance(p) < .7) return [.6, .6, .62];
  const s = segmentAt(p);
  if (s === 'Miss') { const w = (clock(p) + 9) % 18; return r >= 190 && r <= 208 && Math.abs(w - 9) < 2.6 ? [.75, .75, .75] : [.07, .07, .07]; }
  if (s === 'Bull') return red;
  if (s === '25') return green;
  const even = ORDER.indexOf(+s.replace(/\D/, '')) % 2 === 0;
  return /[DT]/.test(s) ? (even ? red : green) : even ? [.09, .09, .09] : [.8, .72, .55];
}
export class Scene {
  constructor(o = {}) { Object.assign(this, { width: 720, height: 1280, cam: [550, -200, 1250], roll: 0, focal: 900, light: 1, noise: 3, darts: [] }, o); }
  basis() {
    const norm = v => { const l = Math.hypot(...v); return v.map(x => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const f = norm(this.cam.map(x => -x)), r = norm(cross(f, [0, 1, 0])), d = cross(f, r), c = Math.cos(this.roll * Math.PI / 180), s = Math.sin(this.roll * Math.PI / 180);
    return [r.map((x, i) => x * c + d[i] * s), d.map((x, i) => x * c - r[i] * s), f];
  }
  project(x, y, z) {
    const [r, d, f] = this.B ??= this.basis(), p = [x - this.cam[0], y - this.cam[1], z - this.cam[2]], dot = q => p[0] * q[0] + p[1] * q[1] + p[2] * q[2], k = this.focal / dot(f);
    return { x: this.width / 2 + dot(r) * k, y: this.height / 2 + dot(d) * k };
  }
  render(seed = 1) {
    const { width: W, height: H } = this, u = rng(seed * 7919);
    if (!this.base) {
      this.base = new Float32Array(W * H * 3);
      const cs = [[-200, 200], [200, 200], [200, -200], [-200, -200]], h = homography(cs.map(c => this.project(c[0], c[1], 0)), cs.map(c => ({ x: c[0], y: c[1] })));
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (const [ox, oy] of [[.25, .25], [.75, .25], [.25, .75], [.75, .75]]) {
        const b = apply(h, x + ox, y + oy), c = color({ x: b[0], y: b[1] }), i = (y * W + x) * 3;
        for (let k = 0; k < 3; k++) this.base[i + k] += c[k] / 4;
      }
    }
    const im = this.base.slice();
    for (const d of this.darts) this.draw(d, im);
    const px = new Uint8ClampedArray(W * H * 4);
    for (let i = 0; i < W * H; i++) { for (let c = 0; c < 3; c++) px[i * 4 + c] = im[i * 3 + c] * 255 * this.light + gauss(u) * this.noise; px[i * 4 + 3] = 255; }
    return { width: W, height: H, px };
  }
  draw({ tip, tx = .05, ty = .12, color: col = [.1, .35, .9] }, im) {
    const at = z => [tip.x + tx * z, tip.y + ty * z, z];
    const scale = z => { const a = this.project(0, 0, z), b = this.project(1, 0, z), c = this.project(0, 1, z); return Math.max(Math.hypot(a.x - b.x, a.y - b.y), Math.hypot(a.x - c.x, a.y - c.y)); };
    for (const [z0, z1, r, c] of [[0, 32, 1.15, [.68, .68, .7]], [32, 82, 3.4, [.45, .45, .48]], [82, 118, 2.6, [.05, .05, .06]]])
      for (let z = z0; z <= z1; z += .4) this.disc(this.project(...at(z)), r * scale(z), c, im);
    for (let z = 115; z <= 152; z += .5) {
      const half = 18 * Math.min(1, (z - 110) / 12), p = at(z);
      for (let o = -half; o <= half; o += .5) { this.disc(this.project(p[0] + o, p[1], z), .6, col, im); this.disc(this.project(p[0], p[1] + o, z), .6, col.map(x => x * .7), im); }
    }
  }
  disc(c, r, col, im) {
    for (let y = Math.trunc(c.y - r - 1); y <= c.y + r + 1; y++) for (let x = Math.trunc(c.x - r - 1); x <= c.x + r + 1; x++) {
      if (x < 0 || y < 0 || x >= this.width || y >= this.height) continue;
      const a = Math.max(0, Math.min(1, r + .5 - Math.hypot(x + .5 - c.x, y + .5 - c.y))), i = (y * this.width + x) * 3;
      if (a) for (let k = 0; k < 3; k++) im[i + k] += (col[k] - im[i + k]) * a;
    }
  }
}
