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
// Noise from a table: drawing millions of random numbers per picture would make the tests slow.
const NOISE = (() => { const u = rng(99); return Float32Array.from({ length: 1 << 20 }, () => gauss(u)); })();
/** Extras that a real room has, all off unless asked for: `lamp` [sideways, up, strength] throws shadows, `blur` softens
 *  (pixels), `shift` moves the picture (pixels), `falloff` darkens one side, `tint` colours the light per channel. */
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
    let im = this.base.slice();
    if (this.lamp) for (const d of this.darts) this.shadow(d, im);
    for (const d of this.darts) this.draw(d, im);
    if (this.blur) im = soften(im, W, H, this.blur);
    if (this.shift) im = moveBy(im, W, H, ...this.shift);
    const px = new Uint8ClampedArray(W * H * 4), tint = this.tint ?? [1, 1, 1], fall = this.falloff ?? 0;
    let n = (u() * NOISE.length) | 0;
    for (let i = 0; i < W * H; i++) {
      const l = 255 * this.light * (1 - fall * (i % W) / W);
      for (let c = 0; c < 3; c++) px[i * 4 + c] = im[i * 3 + c] * l * tint[c] + NOISE[n++ & (NOISE.length - 1)] * this.noise;
      px[i * 4 + 3] = 255;
    }
    return { width: W, height: H, px };
  }
  /** A lamp far away: a part of the dart at height z darkens the board a little further along. */
  shadow({ tip, tx = .05, ty = .12, point = 32, barrel = 50 }, im) {
    const [sx, sy, strength] = this.lamp, W = this.width, dark = new Map();
    for (let z = 0; z <= 152; z += .5) {
      const p = this.project(tip.x + (tx + sx) * z, tip.y + (ty + sy) * z, 0), a = this.project(tip.x + (tx + sx) * z + 1, tip.y + (ty + sy) * z, 0);
      const r = (z < point ? 1.15 : z < point + barrel ? 3.4 : z < 115 ? 2.6 : 15) * Math.hypot(a.x - p.x, a.y - p.y), soft = 1 + z * .03, k = strength * (1 - z / 320);
      for (let y = Math.trunc(p.y - r - soft); y <= p.y + r + soft; y++) for (let x = Math.trunc(p.x - r - soft); x <= p.x + r + soft; x++) {
        if (x < 0 || y < 0 || x >= W || y >= this.height) continue;
        const v = k * Math.max(0, Math.min(1, (r + soft / 2 - Math.hypot(x + .5 - p.x, y + .5 - p.y)) / soft)), i = y * W + x;
        if (v > (dark.get(i) ?? 0)) dark.set(i, v);
      }
    }
    for (const [i, v] of dark) for (let c = 0; c < 3; c++) im[i * 3 + c] *= 1 - v;
  }
  draw({ tip, tx = .05, ty = .12, color: col = [.1, .35, .9], point = 32, barrel = 50, metal = [.45, .45, .48], shaft = [.05, .05, .06] }, im) {
    const at = z => [tip.x + tx * z, tip.y + ty * z, z];
    const scale = z => { const a = this.project(0, 0, z), b = this.project(1, 0, z), c = this.project(0, 1, z); return Math.max(Math.hypot(a.x - b.x, a.y - b.y), Math.hypot(a.x - c.x, a.y - c.y)); };
    for (const [z0, z1, r, c] of [[0, point, 1.15, [.68, .68, .7]], [point, point + barrel, 3.4, metal], [point + barrel, 118, 2.6, shaft]])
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
function soften(a, W, H, sigma) {
  const k = [-2, -1, 0, 1, 2].map(x => Math.exp(-x * x / 2 / sigma / sigma)), t = k.reduce((x, y) => x + y), run = (src, step) => {
    const o = src.slice();
    for (let i = step * 2; i < src.length - step * 2; i++) o[i] = (src[i - 2 * step] * k[0] + src[i - step] * k[1] + src[i] * k[2] + src[i + step] * k[3] + src[i + 2 * step] * k[4]) / t;
    return o;
  };
  return run(run(a, 3), W * 3);
}
/** Less than a pixel, as when a dart shakes the board or the phone. */
function moveBy(a, W, H, dx, dy) {
  const o = a.slice(), w = W * 3;
  for (let i = 0; i < a.length - w - 3; i++) o[i] = (a[i] * (1 - dx) + a[i + 3] * dx) * (1 - dy) + (a[i + w] * (1 - dx) + a[i + w + 3] * dx) * dy;
  return o;
}
