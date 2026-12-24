// Board and dart recognition. Port of BullioVision; frames are RGBA: {width, height, px}.
import { ORDER, R, polar, segmentAt, value, wireDistance } from './core.js';

// MARK: Geometry (row-major 3x3 transforms)
const mul = (a, b) => { const o = new Array(9).fill(0); for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) o[r * 3 + c] += a[r * 3 + k] * b[k * 3 + c]; return o; };
export const apply = (m, x, y) => { const w = m[6] * x + m[7] * y + m[8]; return [(m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w]; };
export function inverse(a) {
  const c0 = a[4] * a[8] - a[5] * a[7], c1 = a[5] * a[6] - a[3] * a[8], c2 = a[3] * a[7] - a[4] * a[6];
  const det = a[0] * c0 + a[1] * c1 + a[2] * c2;
  if (!(Math.abs(det) > 1e-14)) return null;
  return [c0, a[2] * a[7] - a[1] * a[8], a[1] * a[5] - a[2] * a[4], c1, a[0] * a[8] - a[2] * a[6], a[2] * a[3] - a[0] * a[5], c2, a[1] * a[6] - a[0] * a[7], a[0] * a[4] - a[1] * a[3]].map(v => v / det);
}
function solve(a, b) {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(a[r][i]) > Math.abs(a[p][i])) p = r;
    if (!(Math.abs(a[p][i]) > 1e-12)) return null;
    [a[i], a[p]] = [a[p], a[i]]; [b[i], b[p]] = [b[p], b[i]];
    for (let r = i + 1; r < n; r++) { const f = a[r][i] / a[i][i]; if (f) { for (let c = i; c < n; c++) a[r][c] -= f * a[i][c]; b[r] -= f * b[i]; } }
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let c = i + 1; c < n; c++) s -= a[i][c] * x[c]; x[i] = s / a[i][i]; }
  return x;
}
export function homography(s, d) {
  const a = [], b = [];
  for (let i = 0; i < 4; i++) {
    a.push([s[i].x, s[i].y, 1, 0, 0, 0, -d[i].x * s[i].x, -d[i].x * s[i].y]); b.push(d[i].x);
    a.push([0, 0, 0, s[i].x, s[i].y, 1, -d[i].y * s[i].x, -d[i].y * s[i].y]); b.push(d[i].y);
  }
  const h = solve(a, b);
  return h && [...h, 1];
}

/** Handles sit on the outer double wire at 12, 3, 6 and 9 o'clock. */
export const HANDLES = [0, 90, 180, 270].map(a => polar(R.d1, a));
// A calibration is {h, w, height, quality, manual}; h maps board millimetres to pixels.
export function fromHandles(pts, w, height) {
  const h = homography(HANDLES, pts);
  return h && inverse(h) ? { h, w, height, quality: 0, manual: true } : null;
}
function cameraPosition(c) {
  const cx = c.w / 2, cy = c.height / 2, h = c.h;
  const a = [h[0] - cx * h[6], h[3] - cy * h[6], h[6]], b = [h[1] - cx * h[7], h[4] - cy * h[7], h[7]], t = [h[2] - cx * h[8], h[5] - cy * h[8], h[8]];
  const nominal = .8 * Math.max(c.w, c.height), den = a[2] * b[2];
  let f = nominal;
  if (Math.abs(den) > 1e-12) { const q = Math.sqrt(-(a[0] * b[0] + a[1] * b[1]) / den); if (q / nominal >= .5 && q / nominal <= 2.5) f = q; }
  const r1 = [a[0] / f, a[1] / f, a[2]], r2 = [b[0] / f, b[1] / f, b[2]], tt = [t[0] / f, t[1] / f, t[2]];
  const dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2], n1 = dot(r1, r1), n2 = dot(r2, r2);
  if (!(n1 > 0 && n2 > 0)) return null;
  const s = Math.sqrt(n1 * n2), r3 = [r1[1] * r2[2] - r1[2] * r2[1], r1[2] * r2[0] - r1[0] * r2[2], r1[0] * r2[1] - r1[1] * r2[0]];
  const z = Math.abs(dot(r3, tt)) / (s * Math.sqrt(s));
  return z > 200 ? { x: -dot(r1, tt) / n1, y: -dot(r2, tt) / n2, z } : null;
}
/** What keeps the phone from reading darts well where it stands: 'cut', 'far', 'side', 'front', or null when it stands well.
 *  The limits come from test/accuracy-all.sh with CAM: steeper than about 48 degrees or smaller than this, more darts go wrong. */
export function placement(c) {
  const at = (r, a) => { const p = polar(r, a); return apply(c.h, p.x, p.y); }, o = apply(c.h, 0, 0);
  let size = 0;
  for (let a = 0; a < 360; a += 30) {
    const [x, y] = at(185, a), [u, v] = at(R.d1, a);
    if (!(x > 2 && y > 2 && x < c.w - 2 && y < c.height - 2)) return 'cut';
    size += Math.hypot(u - o[0], v - o[1]) / 12;
  }
  const cam = cameraPosition(c), off = cam ? Math.atan2(Math.hypot(cam.x, cam.y), cam.z) * 180 / Math.PI : 20;
  return off > 48 ? 'side' : size / R.d1 < .55 ? 'far' : off < 8 ? 'front' : null;
}
/** How a typical dart at `tip` stretches from point to flight in the flattened view, in mm. */
function apparentDart(c, tip, length = 145) {
  if (c.cam === undefined) c.cam = cameraPosition(c);
  if (!c.cam || c.cam.z <= length + 50) return null;
  const k = length / (c.cam.z - length);
  return { x: (tip.x - c.cam.x) * k, y: (tip.y - c.cam.y) * k + length * .1 * (1 + k) };
}

// MARK: Board detection
// Light differs per room, so nothing here relies on fixed colours. Everything works on one plane
// with red minus green, and compares the rings with each other and with what is next to them.

/** Red minus green, about -0.6 to 0.6, plus brightness; averaged over small squares. */
function planes(f, target = 540) {
  const step = Math.max(1, Math.round(Math.min(f.width, f.height) / target)), w = Math.floor(f.width / step), h = Math.floor(f.height / step), o = new Float32Array(w * h), l = new Float32Array(w * h), px = f.px;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let r = 0, g = 0, b = 0;
    for (let v = 0; v < step; v++) for (let u = 0, i = ((y * step + v) * f.width + x * step) * 4; u < step; u++, i += 4) { r += px[i]; g += px[i + 1]; b += px[i + 2]; }
    const n = step * step;
    o[y * w + x] = (r - g) / (r + g + b + 40 * n); l[y * w + x] = (r + g + b) / (3 * n);
  }
  return { o, l, w, h, step };
}
/** Reads a plane at full size pixel coordinates, between pixels. NaN outside the picture. */
function read(P, plane, X, Y) {
  const x = X / P.step - .5, y = Y / P.step - .5;
  if (!(x >= 0 && y >= 0 && x < P.w - 1 && y < P.h - 1)) return NaN;
  const i = x | 0, j = y | 0, u = x - i, v = y - j, k = j * P.w + i;
  return (plane[k] * (1 - u) + plane[k + 1] * u) * (1 - v) + (plane[k + P.w] * (1 - u) + plane[k + P.w + 1] * u) * v;
}
const ON = [], OFF = [];
for (let w = 0; w < 20; w++) for (const d of [-7, -3.5, 0, 3.5, 7]) {
  for (const r of [100.6, 103, 105.4, 163.6, 166, 168.4]) { const p = polar(r, w * 18 + d); ON.push([p.x, p.y, w % 2 ? -1 : 1]); }
  for (const r of [95.5, 110.5, 158.5, 173.5]) { const p = polar(r, w * 18 + d); OFF.push([p.x, p.y]); }
}
const vals = new Float64Array(ON.length);
/** How well the rings fit: 1 is perfect, about 0 is no board. The colours are measured on the spot. */
function patternScore(P, m) {
  const at = (x, y) => { const w = m[6] * x + m[7] * y + m[8]; return read(P, P.o, (m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w); };
  let red = 0, green = 0, nr = 0, ng = 0;
  for (let i = 0; i < ON.length; i++) { const s = ON[i], v = vals[i] = at(s[0], s[1]); if (v !== v) continue; if (s[2] > 0) { red += v; nr++; } else { green += v; ng++; } }
  if (nr + ng < ON.length * .6 || !nr || !ng) return 0;
  red /= nr; green /= ng;
  const mid = (red + green) / 2, half = Math.max(.035, (red - green) / 2);
  let sum = 0, off = 0, no = 0;
  for (let i = 0; i < ON.length; i++) { const v = vals[i]; if (v === v) sum += Math.max(-1, Math.min(1, (v - mid) / half * ON[i][2])); }
  for (const s of OFF) { const v = at(s[0], s[1]); if (v === v) { off += Math.max(0, Math.min(1, Math.abs(v - mid) / half) - .35); no++; } }
  // Parts outside the picture count as half wrong, so a cut-off board never beats a whole one.
  return (sum / (nr + ng) - .8 * off / Math.max(1, no)) * (.5 + .5 * (nr + ng) / ON.length);
}
export const boardQuality = (c, f) => patternScore(planes(f), c.h);

// Pairs of points on both sides of a colour edge: ring borders, and red next to green.
const EDGES = [];
for (let w = 0; w < 20; w++) {
  const k = w % 2 ? -1 : 1;
  for (const d of [-7, -4.2, -1.4, 1.4, 4.2, 7]) for (const [i, o] of [[100.5, 97.5], [105.9, 108.9], [163.5, 160.5], [168.5, 171.5]]) { const a = polar(i, w * 18 + d), b = polar(o, w * 18 + d); EDGES.push([a.x, a.y, b.x, b.y, k]); }
  for (const r of [101, 103.2, 105.4, 164, 166, 168]) { const d = 1.6 / r * 180 / Math.PI, a = polar(r, w * 18 + 9 - d), b = polar(r, w * 18 + 9 + d); EDGES.push([a.x, a.y, b.x, b.y, k]); }
}
/** Sharp measure for the last millimetre: the colour change right at the wires. */
function edgeScore(P, m) {
  const at = (x, y) => { const w = m[6] * x + m[7] * y + m[8]; return read(P, P.o, (m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w); };
  let sum = 0, n = 0;
  for (const e of EDGES) { const v = (at(e[0], e[1]) - at(e[2], e[3])) * e[4]; if (v === v) { sum += Math.max(-.3, Math.min(.5, v)); n++; } }
  return n < EDGES.length * .6 ? 0 : sum / n;
}
// Single handles, everything, and neighbours or opposites together.
const MOVES = [[0], [1], [2], [3], [0, 1, 2, 3], [0, 1], [1, 2], [2, 3], [3, 0], [0, 2], [1, 3]];
function refine(P, start, first = 40, measure = patternScore, last = 1280) {
  let pts = HANDLES.map(p => { const q = apply(start, p.x, p.y); return { x: q[0], y: q[1] }; });
  let h = start, best = measure(P, start);
  const size = Math.max(Math.hypot(pts[1].x - pts[3].x, pts[1].y - pts[3].y), Math.hypot(pts[0].x - pts[2].x, pts[0].y - pts[2].y));
  for (let div = first; div <= last; div *= 2) {
    const step = size / div;
    for (let round = 0; round < 6; round++) {
      let improved = false;
      for (const move of MOVES) for (const [dx, dy] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
        const trial = pts.map((p, i) => move.includes(i) ? { x: p.x + dx, y: p.y + dy } : p);
        const t = homography(HANDLES, trial);
        if (!t) continue;
        const s = measure(P, t);
        if (s > best + 1e-9) { best = s; pts = trial; h = t; improved = true; }
      }
      if (!improved) break;
    }
  }
  return [best, h];
}

/** Connected pixels; the reach bridges the wires. Clears the mask. */
function components(mask, w, h, min, reach = 2) {
  const out = [], stack = [];
  for (let s = 0; s < mask.length; s++) {
    if (!mask[s]) continue;
    const pixels = []; let x0 = w, x1 = 0, y0 = h, y1 = 0;
    mask[s] = 0; stack.push(s);
    while (stack.length) {
      const i = stack.pop(), x = i % w, y = (i / w) | 0;
      pixels.push(i);
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let ny = Math.max(0, y - reach), ye = Math.min(h - 1, y + reach); ny <= ye; ny++)
        for (let nx = Math.max(0, x - reach), xe = Math.min(w - 1, x + reach); nx <= xe; nx++) { const j = ny * w + nx; if (mask[j]) { mask[j] = 0; stack.push(j); } }
    }
    if (pixels.length >= min) out.push({ pixels, extent: Math.min(x1 - x0, y1 - y0) });
  }
  return out;
}

/** Maps the unit circle onto an ellipse, with q (inside the circle) as the true centre. */
function circleMap(e, q) {
  const l11 = Math.sqrt(e.a), l21 = e.b / l11, l22 = Math.sqrt(e.c - l21 * l21);
  const affine = [1 / l11, -l21 / (l11 * l22), e.cx, 0, 1 / l22, e.cy, 0, 0, 1], r2 = q[0] * q[0] + q[1] * q[1];
  if (r2 <= 1e-10) return affine;
  const g = 1 / Math.sqrt(1 - r2), k = (g - 1) / r2;
  return mul(affine, [1 + k * q[0] * q[0], k * q[0] * q[1], g * q[0], k * q[0] * q[1], 1 + k * q[1] * q[1], g * q[1], g * q[0], g * q[1], g]);
}
function fitEllipse(pixels, w) {
  let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
  for (const i of pixels) { const x = i % w, y = (i / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, sx = Math.max(1, (x1 - x0) / 2), sy = Math.max(1, (y1 - y0) / 2), rim = new Array(180).fill(null);
  // The outermost pixel in every direction. Stretched to a circle first, so narrow ellipses are covered evenly.
  for (const i of pixels) {
    const dx = (i % w - mx) / sx, dy = (((i / w) | 0) - my) / sy, r = dx * dx + dy * dy, k = Math.min(179, Math.floor((Math.atan2(dy, dx) + Math.PI) / (2 * Math.PI) * 180));
    if (!rim[k] || r > rim[k][2]) rim[k] = [dx, dy, r];
  }
  let use = rim.filter(Boolean), result = null;
  if (use.length <= 90) return null;
  for (let round = 0; round < 6; round++) {
    const m = Array.from({ length: 5 }, () => new Array(5).fill(0)), v = new Array(5).fill(0);
    for (const [x, y] of use) { const row = [x * x, x * y, y * y, x, y]; for (let i = 0; i < 5; i++) { for (let j = 0; j < 5; j++) m[i][j] += row[i] * row[j]; v[i] += row[i]; } }
    const s = solve(m, v);
    if (!s) return null;
    const [A, B, C, D, E] = s, det = 4 * A * C - B * B;
    if (!(det > 1e-9)) return null;
    const ex = (B * E - 2 * C * D) / det, ey = (B * D - 2 * A * E) / det, k = 1 + A * ex * ex + B * ex * ey + C * ey * ey;
    if (!(k > 0 && A > 0)) return null;
    const a = A / k, b = B / 2 / k, c = C / k;
    result = { cx: mx + ex * sx, cy: my + ey * sy, a: a / sx / sx, b: b / sx / sy, c: c / sy / sy };
    const off = p => Math.abs(Math.sqrt(a * (p[0] - ex) ** 2 + 2 * b * (p[0] - ex) * (p[1] - ey) + c * (p[1] - ey) ** 2) - 1), limit = round < 2 ? .12 : .05;
    const kept = rim.filter(p => p && off(p) < limit);
    if (kept.length < 80) break;
    if (round > 2 && kept.length === use.length) break;
    use = kept;
  }
  return result.a > 0 && result.a * result.c - result.b * result.b > 0 ? result : null;
}

const TURN = Array.from({ length: 200 }, (_, i) => { const a = i * Math.PI / 100; return [Math.cos(a), Math.sin(a), Math.cos(10 * a), Math.sin(10 * a)]; });
/** Red and green alternate ten times around. Returns how strongly that shows, and how far it is turned. */
function rhythm(P, m) {
  let re = 0, im = 0, total = 0;
  for (const r of [166 / 170, 103 / 170]) {
    let a = 0, b = 0, sum = 0, sq = 0, n = 0;
    for (const t of TURN) {
      const x = t[0] * r, y = t[1] * r, w = m[6] * x + m[7] * y + m[8], v = read(P, P.o, (m[0] * x + m[1] * y + m[2]) / w, (m[3] * x + m[4] * y + m[5]) / w);
      if (v !== v) continue;
      a += v * t[2]; b += v * t[3]; sum += v; sq += v * v; n++;
    }
    if (n < 120) return [0, 0];
    const spread = Math.sqrt(Math.max(1e-6, sq / n - (sum / n) ** 2) + 4e-4);
    re += a / n / spread; im += b / n / spread; total++;
  }
  return [Math.hypot(re, im) / total / .64, Math.atan2(im, re) / 10];
}

// One or two digits per number, clockwise from the 20. The 11 is narrow.
const WIDE = ORDER.map(n => n === 11 ? 0 : n > 9 ? 1 : -1);
/** Looks at how wide the numbers around the board are, for a board turned by `turn` beds. 1 is a perfect match. */
function numberScores(P, m) {
  const ink = [];
  for (const [r0, r1] of [[182, 200], [188, 208], [194, 216]]) {
    const row = [];
    for (let w = 0; w < 20; w++) {
      let wide = 0, seen = 0; const cols = [];
      for (let d = -8; d <= 8; d += 1) {
        let hi = -1;
        for (let r = r0; r <= r1; r += 3) { const p = polar(r, w * 18 + d), v = read(P, P.l, ...apply(m, p.x, p.y)); if (v === v) { hi = Math.max(hi, v); } }
        cols.push(hi);
      }
      const ok = cols.filter(v => v >= 0);
      if (ok.length > 10) { const s = ok.slice().sort((a, b) => a - b), lo = s[1], top = s[s.length - 2]; seen = top - lo; for (let i = 0; i < cols.length; i++) if (cols[i] > lo + seen * .5) wide++; }
      row.push(seen > 12 ? wide : NaN);
    }
    ink.push(row);
  }
  const best = new Array(20).fill(0);
  for (const row of ink) {
    const ok = row.filter(v => v === v);
    if (ok.length < 14) continue;
    const mean = ok.reduce((a, b) => a + b) / ok.length, sd = Math.sqrt(ok.reduce((a, b) => a + (b - mean) ** 2, 0) / ok.length) + .5;
    for (let t = 0; t < 20; t += 2) { let s = 0, n = 0; for (let w = 0; w < 20; w++) { const v = row[(w + t) % 20]; if (v === v) { s += (v - mean) / sd * WIDE[w]; n++; } } best[t] = Math.max(best[t], s / n); }
  }
  return best;
}
const turned = (m, beds) => { const a = beds * Math.PI / 10, c = Math.cos(a), s = Math.sin(a); return mul(m, [c, s, 0, -s, c, 0, 0, 0, 1]); };
/** Where the 20 is in the picture, seen from the bull. */
const twentyOf = h => { const a = apply(h, 0, 0), b = apply(h, 0, 170); return Math.atan2(b[0] - a[0], a[1] - b[1]); };
/** The colours repeat every two beds. The numbers tell where the 20 is; without readable numbers it is the one nearest the top.
    A known direction, from the player or from a moment ago, always wins. */
function upright(P, m, known) {
  if (known != null) {
    const off = h => { const d = twentyOf(h) - known; return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))); };
    return Array.from({ length: 10 }, (_, i) => turned(m, i * 2)).reduce((a, b) => off(b) < off(a) ? b : a);
  }
  const n = numberScores(P, m), o = apply(m, 0, 0); let best = null;
  const list = [];
  for (let t = 0; t < 20; t += 2) {
    const h = turned(m, t), top = apply(h, 0, 170), lean = Math.abs(Math.atan2(top[0] - o[0], o[1] - top[1])) * 180 / Math.PI;
    list.push({ h, lean, n: n[t] });
  }
  const near = list.reduce((a, b) => b.lean < a.lean ? b : a), read = list.slice().sort((a, b) => b.n - a.n);
  best = near;
  const lead = read[0].n - read[1].n, need = read[0].lean < 45 ? [.35, .1] : [.5, .2];
  if (read[0] !== near && read[0].n > need[0] && lead > need[1] && read[0].n - near.n > .25) best = read[0];
  return best.h;
}

/** Tries one ellipse as the outer edge of the doubles. */
function tryEllipse(P, e) {
  const s = P.step, E = { cx: (e.cx + .5) * s, cy: (e.cy + .5) * s, a: e.a / s / s, b: e.b / s / s, c: e.c / s / s };
  // The angle moves the true centre away from the middle of the ellipse, so look for the best place.
  let q = [0, 0], top = rhythm(P, circleMap(E, q));
  for (const d of [.08, .04, .02, .01]) for (let round = 0; round < 4; round++) {
    let moved = false; const from = q;
    for (const [dx, dy] of [[d, 0], [-d, 0], [0, d], [0, -d], [d, d], [d, -d], [-d, d], [-d, -d]]) {
      const t = [from[0] + dx, from[1] + dy];
      if (Math.hypot(t[0], t[1]) > .4) continue;
      const v = rhythm(P, circleMap(E, t));
      if (v[0] > top[0]) { top = v; q = t; moved = true; }
    }
    if (!moved) break;
  }
  if (top[0] < .4) return null;
  // Board millimetres, y up, with a red bed in the middle of the first one.
  const a = top[1], c = Math.cos(a) / 170, n = Math.sin(a) / 170;
  // x = right of the 20, y = towards the 20; the picture has y down.
  return refine(P, mul(circleMap(E, q), [-n, c, 0, c, n, 0, 0, 0, 1]), 80);
}

function boxMean(o, w, h, r) {
  const I = new Float64Array((w + 1) * (h + 1)), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) { s += o[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + s; } }
  for (let y = 0; y < h; y++) { const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1); for (let x = 0; x < w; x++) { const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1); out[y * w + x] = (I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0)); } }
  return out;
}
const sharpen = (f, h) => refine(planes(f, 1080), h, 160, edgeScore, 2560)[1];
export const FOUND = .5;
/** Finds a standard board by its red and green rings, in any light and turned any way. */
export function detectBoard(f, twenty = null) {
  if (Math.min(f.width, f.height) < 80) return null;
  const P = planes(f), { o, w, h } = P, small = Math.min(w, h), mask = new Uint8Array(w * h), tried = [];
  let best = null;
  // From strict to sensitive: a colour that stands out from the wide or the close surroundings.
  for (const [size, limit, reach] of [[3, .16, 3], [14, .1, 3], [30, .1, 2], [14, .055, 3], [30, .05, 2]]) {
    const mean = boxMean(o, w, h, Math.round(small / size));
    for (let i = 0; i < mask.length; i++) mask[i] = Math.abs(o[i] - mean[i]) > limit ? 1 : 0;
    for (const ring of components(mask, w, h, 60, reach).sort((a, b) => b.extent - a.extent).slice(0, 6)) {
      if (ring.extent < small / 12) continue;
      const e = fitEllipse(ring.pixels, w);
      if (!e) continue;
      // The found ring can also be the trebles.
      for (const k of [1, 107.4 / 170]) {
        const t = { ...e, a: e.a * k * k, b: e.b * k * k, c: e.c * k * k }, size = 1 / Math.sqrt(t.a);
        if (tried.some(p => Math.hypot(p.cx - t.cx, p.cy - t.cy) < size * .02 && Math.abs(p.size - size) < size * .02)) continue;
        tried.push({ cx: t.cx, cy: t.cy, size });
        const r = tryEllipse(P, t);
        if (r && (!best || r[0] > best[0])) best = r;
        if (best && best[0] > .8) break;
      }
      if (best && best[0] > .8) break;
    }
    if (best && best[0] > .65) break;
  }
  if (!best || best[0] < FOUND) return null;
  // Last touch at full detail, where a millimetre counts.
  const m = sharpen(f, best[1]);
  return { h: upright(P, m, twenty), w: f.width, height: f.height, quality: patternScore(P, m), manual: false };
}
/** Improves a hand-placed calibration, but only when the rings clearly agree. Rough placing is enough. */
export function refineManual(c, f) {
  const own = detectBoard(f, twentyOf(c.h));
  if (own) { const p = apply(own.h, 0, 0), q = apply(c.h, 0, 0), e = apply(own.h, 170, 0); if (Math.hypot(p[0] - q[0], p[1] - q[1]) < Math.hypot(p[0] - e[0], p[1] - e[1]) * .5) return own; }
  const [score, h] = refine(planes(f), c.h, 20);
  return { ...c, h: score > .45 ? sharpen(f, h) : c.h, quality: Math.max(0, score) };
}

// MARK: Flattened view of the board face: four planes behind each other, luminance first, then red, green and blue
const PPM = 1.5, RADIUS = 185, N = RADIUS * 2 * PPM, A = N * N;
const toBoard = (x, y) => ({ x: (x + .5) / PPM - RADIUS, y: RADIUS - (y + .5) / PPM });
function rectifier(c) {
  const idx = [], xs = [], ys = [];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const b = toBoard(x, y);
    if (Math.hypot(b.x, b.y) >= RADIUS) continue;
    const p = apply(c.h, b.x, b.y);
    if (p[0] >= 1 && p[1] >= 1 && p[0] < c.w - 2 && p[1] < c.height - 2) { idx.push(y * N + x); xs.push(p[0] - .5); ys.push(p[1] - .5); }
  }
  const I = Int32Array.from(idx), X = Float32Array.from(xs), Y = Float32Array.from(ys);
  return f => {
    const out = new Float32Array(A * 4), px = f.px, row = f.width * 4;
    for (let k = 0; k < I.length; k++) {
      const x = X[k] | 0, y = Y[k] | 0, fx = X[k] - x, fy = Y[k] - y, i = y * row + x * 4, j = i + row, o = I[k];
      const a = (1 - fx) * (1 - fy), b = fx * (1 - fy), c = (1 - fx) * fy, d = fx * fy;
      const r = px[i] * a + px[i + 4] * b + px[j] * c + px[j + 4] * d, g = px[i + 1] * a + px[i + 5] * b + px[j + 1] * c + px[j + 5] * d, l = px[i + 2] * a + px[i + 6] * b + px[j + 2] * c + px[j + 6] * d;
      out[o] = .299 * r + .587 * g + .114 * l; out[o + A] = r; out[o + 2 * A] = g; out[o + 3 * A] = l;
    }
    return out;
  };
}

/** Lays a new picture exactly over an earlier flattened view, so only real changes differ afterwards. */
function register(f, h, view) {
  const pts = [], px = f.px, light = k => .299 * px[k] + .587 * px[k + 1] + .114 * px[k + 2];
  for (let y = 3; y < N - 3; y += 6) for (let x = 3; x < N - 3; x += 6) { const b = toBoard(x, y); if (Math.hypot(b.x, b.y) < 176) pts.push([b.x, b.y, view[y * N + x]]); }
  const look = (m, p) => {
    const q = apply(m, p[0], p[1]), x = q[0] - .5, y = q[1] - .5;
    if (!(x >= 0 && y >= 0 && x < f.width - 2 && y < f.height - 2)) return NaN;
    const a = x | 0, b = y | 0, u = x - a, v = y - b, i = (b * f.width + a) * 4, j = i + f.width * 4;
    return (light(i) * (1 - u) + light(i + 4) * u) * (1 - v) + (light(j) * (1 - u) + light(j + 4) * u) * v;
  };
  const all = pts.map(p => look(h, p) / Math.max(8, p[2])).filter(v => v === v).sort((a, b) => a - b), gain = all[all.length >> 1] || 1;
  const measure = (_, m) => { let s = 0, n = 0; for (const p of pts) { const v = look(m, p); if (v === v) { s += Math.min(30, Math.abs(v - p[2] * gain)); n++; } } return n ? -s / n : -99; };
  return refine(null, h, 160, measure, 2560)[1];
}

// MARK: Darts
function erf(x) { // Abramowitz-Stegun 7.1.26
  const t = 1 / (1 + .3275911 * Math.abs(x)), y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - .284496736) * t + .254829592) * t * Math.exp(-x * x);
  return x < 0 ? -y : y;
}
const TIP_ERROR = 1.6;
export function reading(p, shape) {
  const s = segmentAt(p), same = .5 * (1 + erf(wireDistance(p) / TIP_ERROR / Math.SQRT2)), weights = {};
  for (let r = 1; r <= 3; r++) for (let a = 0; a < 360; a += 30) {
    const o = polar(r * TIP_ERROR, a), q = segmentAt({ x: p.x + o.x, y: p.y + o.y });
    weights[q] = (weights[q] || 0) + Math.exp(-r * r / 2);
  }
  const confidence = Math.max(0, Math.min(1, shape * same));
  return { p, s, confidence, level: confidence >= .75 ? 'high' : confidence >= .4 ? 'medium' : 'low',
    alternatives: Object.entries(weights).filter(e => e[0] !== s).sort((a, b) => b[1] - a[1] || value(b[0]) - value(a[0])).slice(0, 3).map(e => e[0]) };
}

/** A dart that lands shakes the board and the phone a little. Moves the picture before onto the one after,
 *  so the wires fall on top of each other again. */
function align(a, b) {
  let out = a;
  const lit = boxMean(b.subarray(0, A), N, N, 12); // a shadow across the board is not a shift, so brightness is compared per place
  for (let round = 0; round < 2; round++) {
    const m = Array.from({ length: 6 }, () => new Float64Array(7)), own = boxMean(out.subarray(0, A), N, N, 12);
    for (let y = 3; y < N - 3; y += 2) for (let x = 3; x < N - 3; x += 2) {
      const i = y * N + x, gx = (out[i + 1] - out[i - 1]) / 2, gy = (out[i + N] - out[i - N]) / 2;
      if (gx * gx + gy * gy < 36 || !out[i - 3 * N] || !out[i + 3 * N] || !out[i - 3] || !out[i + 3]) continue;
      const d = b[i] * own[i] / Math.max(1, lit[i]) - out[i];
      if (Math.abs(d) > 45) continue; // a dart, not a shift
      const u = x / N - .5, v = y / N - .5, r = [gx, gx * u, gx * v, gy, gy * u, gy * v];
      for (let j = 0; j < 6; j++) { for (let k = j; k < 6; k++) m[j][k] += r[j] * r[k]; m[j][6] += r[j] * d; }
    }
    for (let j = 0; j < 6; j++) { for (let k = 0; k < j; k++) m[j][k] = m[k][j]; m[j][j] += 1; }
    const s = gauss6(m);
    if (!s || s.some(v => !(Math.abs(v) < 4))) return out;
    if (Math.max(Math.abs(s[0]), Math.abs(s[3])) + (Math.abs(s[1]) + Math.abs(s[2]) + Math.abs(s[4]) + Math.abs(s[5])) / 2 < .04) return out;
    const from = a === out ? a : out, w = new Float32Array(from.length);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = x / N - .5, v = y / N - .5, X = x + s[0] + s[1] * u + s[2] * v, Y = y + s[3] + s[4] * u + s[5] * v, i = y * N + x;
      if (!(X >= 0 && Y >= 0 && X < N - 1 && Y < N - 1) || !from[i]) { for (let c = 0; c < from.length; c += A) w[i + c] = from[i + c]; continue; }
      const p = X | 0, q = Y | 0, fx = X - p, fy = Y - q, k = q * N + p;
      const edge = !from[k] || !from[k + 1] || !from[k + N] || !from[k + N + 1];
      for (let c = 0; c < from.length; c += A) { const o = k + c; w[i + c] = edge ? from[i + c] : (from[o] * (1 - fx) + from[o + 1] * fx) * (1 - fy) + (from[o + N] * (1 - fx) + from[o + N + 1] * fx) * fy; }
    }
    out = w;
  }
  return out;
}
function gauss6(m) {
  for (let i = 0; i < 6; i++) {
    let p = i; for (let r = i + 1; r < 6; r++) if (Math.abs(m[r][i]) > Math.abs(m[p][i])) p = r;
    [m[i], m[p]] = [m[p], m[i]];
    if (Math.abs(m[i][i]) < 1e-9) return null;
    for (let r = 0; r < 6; r++) if (r !== i) { const k = m[r][i] / m[i][i]; for (let c = i; c < 7; c++) m[r][c] -= k * m[i][c]; }
  }
  return m.map((r, i) => r[6] / r[i]);
}
/** How much brighter one plane became. The median ignores darts and hands. */
function medianRatio(a, b, plane) {
  const ratios = [];
  for (let i = plane, end = plane + A; i < end; i += 97) if (a[i] > 25 && b[i] > 5) ratios.push(b[i] / a[i]);
  ratios.sort((x, y) => x - y);
  if (!ratios.length) return 1;
  return Math.min(1.6, Math.max(.6, ratios[ratios.length >> 1]));
}
const smooth = (r, o) => {
  for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
    const i = y * N + x;
    o[i] = (4 * r[i] + 2 * (r[i - 1] + r[i + 1] + r[i - N] + r[i + N]) + r[i - N - 1] + r[i - N + 1] + r[i + N - 1] + r[i + N + 1]) / 16;
  }
  return o;
};
/** How much every spot changed. A shadow makes all colours darker by the same share, so it hardly counts:
 *  what stays is how much the colour itself differs. `plain` counts shadows as well. */
function difference(a, b, plain = false) {
  const planes = a.length === A ? [0] : [A, 2 * A, 3 * A], raw = new Float32Array(A), d = planes.map(p => {
    const g = medianRatio(a, b, p);
    for (let i = 0; i < A; i++) raw[i] = b[i + p] - a[i + p] * g;
    return smooth(raw, new Float32Array(A));
  });
  if (planes.length === 1) return d[0].map(Math.abs);
  const [dr, dg, db] = d, out = new Float32Array(A), gr = medianRatio(a, b, A), gg = medianRatio(a, b, 2 * A), gb = medianRatio(a, b, 3 * A);
  // Somebody's shadow over most of the board makes the rest look brighter. More evenly brighter places than a dart can cover: that is light.
  let even = 0;
  const light = new Float32Array(A);
  for (let i = 0; i < A; i++) {
    if (!a[i]) continue;
    const x = dr[i], y = dg[i], z = db[i], full = out[i] = Math.max(Math.abs(.299 * x + .587 * y + .114 * z), .75 * Math.max(Math.abs(x), Math.abs(y), Math.abs(z)));
    const r = a[i + A] * gr, g = a[i + 2 * A] * gg, l = a[i + 3 * A] * gb, k = 1 + (x * r + y * g + z * l) / (r * r + g * g + l * l + 1);
    if (plain || k < .2 || k > 2) continue;
    const rest = Math.max(Math.abs(x - (k - 1) * r), Math.abs(y - (k - 1) * g), Math.abs(z - (k - 1) * l)), t = Math.min(1, (k - .2) / .12);
    if (k < 1) out[i] = full * (1 - t) + Math.min(full, rest) * t;
    else { light[i] = Math.min(full, rest) + 1e-3; if (full > 5 && rest < .4 * full) even++; }
  }
  if (even > .025 * A) for (let i = 0; i < A; i++) if (light[i]) out[i] = light[i];
  return out;
}
const thresholdOf = diff => {
  const sample = [];
  for (let i = 0; i < diff.length; i += 53) if (diff[i] > 0) sample.push(diff[i]);
  sample.sort((a, b) => a - b);
  return Math.min(26, Math.max(11, 6 + 5 * (sample.length ? sample[sample.length >> 1] : 1)));
};
const WIDER = 5;
/** Where darts already are: everything that differs from the empty board, a little wider. */
export function occupied(empty, view) {
  const diff = difference(align(empty, view), view), t = thresholdOf(diff), m = new Uint8Array(A);
  for (let y = WIDER; y < N - WIDER; y++) for (let x = WIDER; x < N - WIDER; x++) if (diff[y * N + x] > t) for (let v = -WIDER; v <= WIDER; v++) m.fill(1, (y + v) * N + x - WIDER, (y + v) * N + x + WIDER + 1);
  return { m, empty, view };
}
function blob(pixels) { let x = 0, y = 0; for (const i of pixels) { x += i % N; y += (i / N) | 0; } return { pixels, cx: x / pixels.length, cy: y / pixels.length }; }

/** Every dart that was in the board is gone, although the board isn't empty: a new visit has started. */
export function replaced(known, view) {
  const old = known.all ??= difference(align(known.empty, known.view), known.view, true), t = thresholdOf(old);
  known.spots ??= components(old.map(v => +(v > t)), N, N, 140);
  if (!known.spots.length) return false;
  const same = difference(align(known.view, view), view, true);
  return known.spots.every(({ pixels }) => { let was = 0, moved = 0; for (const i of pixels) { was += old[i]; moved += same[i]; } return moved > .5 * was; });
}
/** Compares the board before and after. Returns {t:'none'|'unreadable'|'obstructed'|'nudged'} or {t:'darts', darts}.
 *  `known`: where darts already are. A dart that is pushed aside or falls out is not a new one. */
export function boardChange(before, after, c, known = null) {
  const diff = difference(align(before, after), after), threshold = thresholdOf(diff);
  const mask = new Uint8Array(diff.length); let changed = 0;
  for (let i = 0; i < diff.length; i++) if (diff[i] > threshold) { mask[i] = 1; changed++; }
  if (changed / (N * N * Math.PI / 4) > .16) return { t: 'obstructed' };
  // Dark barrels vanish against black beds, so one dart often shows up as several pieces.
  const all = components(mask, N, N, 10).map(b => blob(b.pixels)).sort((a, b) => b.pixels.length - a.pixels.length);
  // What happens on top of a dart that was there already is that dart moving, when something else changed as well.
  const inside = p => { let n = 0; for (const i of p.pixels) n += known.m[i]; return n > .8 * p.pixels.length; };
  let pieces = known ? all.filter(p => !inside(p)) : all;
  const darts = [];
  // A new dart right in front of another one hardly shows outside it, but always a little. One that only moved does not.
  if (known && (pieces[0]?.pixels.length ?? 0) < 140) { let n = 0; for (const p of all) for (const i of p.pixels) n += !known.m[i]; if (n >= 60) pieces = all; }
  if ((all[0]?.pixels.length ?? 0) < 140) return { t: 'none' };
  const largest = pieces[0]?.pixels.length ?? 0;
  let debris = false, pulled = false, bare = null;
  if (largest < 140) return { t: 'nudged' };
  while (pieces.length && pieces[0].pixels.length >= Math.max(140, Math.floor(largest / 4)) && darts.length < 3) {
    let group = pieces.shift(), i;
    while ((i = pieces.findIndex(p => belongs(p, group, c))) >= 0) group = blob(group.pixels.concat(pieces.splice(i, 1)[0].pixels));
    // Where a dart was and the empty board shows again, it was pulled out.
    if (known) {
      const old = known.all ??= difference(align(known.empty, known.view), known.view, true), now = bare ??= difference(align(known.empty, after), after, true); let was = 0, is = 0;
      for (const i of group.pixels) { was += old[i]; is += now[i]; }
      if (was > threshold * group.pixels.length * .6 && is < .5 * was) { pulled = true; continue; }
    }
    const d = readDart(group.pixels, diff, threshold, pieces.reduce((t, p) => t + p.pixels.length, 0), c, known);
    if (!d) { debris = true; continue; }
    // Two points on one spot at the same moment: one dart, seen in two parts.
    const twin = darts.findIndex(o => Math.hypot(o.p.x - d.p.x, o.p.y - d.p.y) < 12);
    if (twin < 0) darts.push(d); else if (d.confidence > darts[twin].confidence) darts[twin] = d;
  }
  return darts.length ? { t: 'darts', darts } : { t: debris ? 'unreadable' : pulled ? 'nudged' : 'none' };
}
function belongs(p, g, c) {
  const dx = p.cx - g.cx, dy = p.cy - g.cy, mm = Math.hypot(dx, dy) / PPM;
  if (mm >= 150) return false;
  const e = apparentDart(c, toBoard(g.cx, g.cy));
  if (!e) return mm < 25;
  const size = Math.hypot(e.x, e.y);
  if (mm >= Math.max(30, size * 1.15)) return false;
  if (mm < 14) return true;
  return Math.abs(dx * -e.y - dy * e.x) / Math.max(1, size) / PPM < 6 + mm * (size < 40 ? .9 : .42);
}
/** Searches the straight line that a whole dart makes: point, barrel and stem stand out from what is beside them.
 *  Adds up the signal along the line, so a faint steel point counts even when single pixels drown in the noise.
 *  (ux, uy) points from tip to flight. */
function axis(diff, mx, my, ux, uy, spread, tipward, tailward, noise, known, cam, flight) {
  const floor = 1.2 + .3 * noise;
  const at = (x, y) => { const X = Math.round(x), Y = Math.round(y); return X >= 0 && Y >= 0 && X < N && Y < N ? diff[Y * N + X] * (known && known.m[Y * N + X] ? .6 : 1) : 0; };
  const run = (px, py, vx, vy, steps, sign, step = 1, want = null, skip = 0) => {
    let sum = 0, best = want === null ? 0 : -1e9, end = 0;
    for (let k = 0; k < steps; k += step) {
      const x = px + sign * k * vx, y = py + sign * k * vy;
      if (k < skip) continue;
      const mid = (at(x, y) * 2 + at(x - vy, y + vx) + at(x + vy, y - vx)) / 4, side = (at(x - vy * 9, y + vx * 9) + at(x + vy * 9, y - vx * 9)) / 2;
      sum += (Math.max(-3, Math.min(7, mid - .8 * side)) - floor) * step;
      const score = want === null ? sum : sum - 40 * ((k - want) / 30) ** 2;
      if (score > best) { best = score; end = k; }
    }
    return [best, end];
  };
  // The flight shows where the back of the dart is. A dart is about 15 cm, so that tells roughly where its point must be.
  const expected = (px, py, vx, vy, tail) => {
    if (!cam) return null;
    const q = toBoard(px + tail * vx, py + tail * vy), k = 1 - 150 / cam.z;
    if (Math.hypot(q.x, q.y) > 176) return null;
    const x = (cam.x + (q.x - cam.x) * k + RADIUS) * PPM, y = (RADIUS - (cam.y + (q.y - cam.y) * k - 15)) * PPM;
    return Math.max(0, (px - x) * vx + (py - y) * vy);
  };
  let top = { score: -1e9 };
  const look = (a0, o0, da, na, d0, no, step) => {
    for (let i = -na; i <= na; i++) for (let j = -no; j <= no; j++) {
      const a = a0 + i * da, o = o0 + j * d0, vx = ux * Math.cos(a) - uy * Math.sin(a), vy = ux * Math.sin(a) + uy * Math.cos(a), px = mx - vy * o, py = my + vx * o;
      const [b, tail] = run(px, py, vx, vy, tailward, 1, step), want = expected(px, py, vx, vy, tail), [t, reach] = run(px, py, vx, vy, tipward, -1, step, want);
      // The fins of the flight are straight lines as well, in other directions. So the line must run through the middle of
      // the flight, and what lies outside the flight decides which way it goes.
      let fit = 0;
      if (flight) {
        const fx = flight.x - px, fy = flight.y - py, away = Math.abs(fy * vx - fx * vy), skip = flight.r - (fx * vx + fy * vy);
        fit = 3 * run(px, py, vx, vy, tipward, -1, step, null, skip)[0] - 6 * Math.max(0, away - 5);
      }
      const sum = t + b + fit - 40 * (a / spread) ** 2;
      if (sum > top.score) top = { score: sum, a, o, vx, vy, px, py, reach, tail, want };
    }
  };
  look(0, 0, .05, Math.ceil(spread / .05), 2, 8, 2);
  look(top.a, top.o, .0125, 4, .5, 4, 1);
  // Then exactly over the thin front part, between pixels.
  const fine = (x, y) => {
    if (!(x >= 0 && y >= 0 && x < N - 1 && y < N - 1)) return 0;
    const X = x | 0, Y = y | 0, u = x - X, v = y - Y, i = Y * N + X;
    return Math.min(30, diff[i]) * (1 - u) * (1 - v) + Math.min(30, diff[i + 1]) * u * (1 - v) + Math.min(30, diff[i + N]) * (1 - u) * v + Math.min(30, diff[i + N + 1]) * u * v;
  };
  for (let round = 0; round < 2; round++) {
    const { px, py, vx, vy, reach } = top, tx = px - reach * vx, ty = py - reach * vy, back = Math.min(60, reach + top.tail);
    let best = -1, a = 0, b = 0;
    for (let i = -8; i <= 8; i++) for (let j = -8; j <= 8; j++) {
      const o0 = i * .5, o1 = j * .5; let sum = 0;
      for (let k = 1; k < back; k += 1.5) {
        const o = o0 + (o1 - o0) * k / back, x = tx + k * vx - vy * o, y = ty + k * vy + vx * o;
        sum += 2 * fine(x, y) + fine(x - vy * 1.2, y + vx * 1.2) + fine(x + vy * 1.2, y - vx * 1.2) - 2 * (fine(x - vy * 6, y + vx * 6) + fine(x + vy * 6, y - vx * 6)) * .5;
      }
      sum -= (Math.abs(i) + Math.abs(j)) * .01;
      if (sum > best) { best = sum; a = o0; b = o1; }
    }
    const x0 = tx - vy * a, y0 = ty + vx * a, x1 = tx + back * vx - vy * b, y1 = ty + back * vy + vx * b, l = Math.hypot(x1 - x0, y1 - y0);
    top.vx = (x1 - x0) / l; top.vy = (y1 - y0) / l; top.px = x0 + reach * top.vx; top.py = y0 + reach * top.vy;
    // Where along this line does the point end? Starts in the middle of the dart, so nothing behind it matters.
    let s = 0, high = -1e9;
    for (let k = 0; k < tipward; k += .5) {
      const x = top.px - k * top.vx, y = top.py - k * top.vy, side = (fine(x - top.vy * 7, y + top.vx * 7) + fine(x + top.vy * 7, y - top.vx * 7)) / 2;
      s += Math.max(-4, Math.min(10, (2 * fine(x, y) + fine(x - top.vy, y + top.vx) + fine(x + top.vy, y - top.vx)) / 4 - .8 * side)) - 1.2 - .5 * noise;
      const v = s - (top.want === null ? 0 : 20 * ((k - top.want) / 30) ** 2);
      if (v > high) { high = v; top.reach = k; }
    }
  }
  return top;
}
const BEYOND = 3.5; // blur makes a point look this much longer, in pixels of the flattened view
/** The middle of the flight: the place where the changed pixels lie closest together. Null when no part is that wide. */
function flightOf(pixels) {
  const r = 21, cell = new Map(), key = (x, y) => y * 1000 + x;
  for (const i of pixels) { const k = key((i % N) / 6 | 0, (i / N | 0) / 6 | 0); cell.set(k, (cell.get(k) ?? 0) + 1); }
  let top = 0, x = 0, y = 0;
  for (const k of cell.keys()) {
    const cx = k % 1000, cy = k / 1000 | 0; let n = 0;
    for (let v = -4; v <= 4; v++) for (let u = -4; u <= 4; u++) if (u * u + v * v <= 18) n += cell.get(key(cx + u, cy + v)) ?? 0;
    if (n > top) { top = n; x = cx * 6 + 3; y = cy * 6 + 3; }
  }
  let n = 0;
  for (let round = 0; round < 4; round++) {
    let sx = 0, sy = 0; n = 0;
    for (const i of pixels) { const px = i % N, py = i / N | 0; if ((px - x) ** 2 + (py - y) ** 2 < r * r) { sx += px; sy += py; n++; } }
    if (!n) return null;
    x = sx / n; y = sy / n;
  }
  return n > .3 * Math.PI * r * r ? { x, y, r: 28 } : null;
}
function readDart(pixels, diff, threshold, clutter, c, known) {
  const count = pixels.length, { cx: mx, cy: my } = blob(pixels);
  const px = pixels.map(i => i % N - mx), py = pixels.map(i => ((i / N) | 0) - my);
  let xx = 0, xy = 0, yy = 0;
  for (let i = 0; i < count; i++) { xx += px[i] * px[i]; xy += px[i] * py[i]; yy += py[i] * py[i]; }
  const angle = .5 * Math.atan2(2 * xy, xx - yy);
  let ux = Math.cos(angle), uy = Math.sin(angle), lo = Infinity, hi = -Infinity, wide = 0;
  const along = px.map((x, i) => x * ux + py[i] * uy), across = px.map((x, i) => Math.abs(-x * uy + py[i] * ux));
  for (let i = 0; i < count; i++) { lo = Math.min(lo, along[i]); hi = Math.max(hi, along[i]); wide += across[i]; }
  const length = hi - lo, elongation = length / Math.max(1, 4 * wide / count);
  if (length / PPM <= 12) return null;
  // Evidence 1: flights are wider than the point.
  const width = (a, b) => { let s = 0, n = 0; for (let i = 0; i < count; i++) if (along[i] >= a && along[i] <= b) { s += across[i]; n++; } return n ? s / n : 0; };
  const wLo = width(lo, lo + length * .3), wHi = width(hi - length * .3, hi), widthVote = (wHi - wLo) / Math.max(.5, wHi + wLo);
  // Evidence 2: a dart leans away from the point in front of the camera.
  let leanVote = 0;
  const e = apparentDart(c, toBoard(mx, my));
  if (e) { const size = Math.hypot(e.x, e.y); if (size > 1) leanVote = (e.x * ux - e.y * uy) / size * Math.min(1, size / 45); }
  const vote = widthVote + 2 * leanVote;
  if (vote < 0) { ux = -ux; uy = -uy; } // now +u points from tip to flight
  // The camera's place tells which way a dart must lean here. It may hang a little to every side.
  const size = e ? Math.hypot(e.x, e.y) : 0;
  let gx = ux, gy = uy, spread = .35;
  if (size > 30) { const ex = e.x / size, ey = -e.y / size; if (ex * ux + ey * uy < .97 || length < size * PPM * .6) { gx = ex; gy = ey; } spread = Math.atan2(26, size) + .08; }
  const far = Math.max(length, size * PPM) + 25;
  const line = axis(diff, mx, my, gx, gy, spread, far, far, (threshold - 6) / 5, known, c.cam, flightOf(pixels));
  if (line.score < 60) return null;
  const p = toBoard(line.px - (line.reach - BEYOND) * line.vx, line.py - (line.reach - BEYOND) * line.vy);
  if (!(Math.hypot(p.x, p.y) < RADIUS)) return null;
  let shape = 1;
  if (elongation < 2.2) shape *= .45; else if (elongation < 3.2) shape *= .8;
  if (Math.abs(vote) < .12) shape *= .45; else if (Math.abs(vote) < .3) shape *= .85;
  if (widthVote * leanVote < 0 && Math.min(Math.abs(widthVote), Math.abs(leanVote)) > .15) shape *= .6;
  if (length / PPM > 230) shape *= .5;
  // Much shorter than a dart can look from here: part of it, maybe the tip, is hidden.
  const ex = apparentDart(c, p);
  if (ex) {
    const visible = (line.reach + line.tail) / PPM, expected = Math.hypot(ex.x, ex.y);
    if (visible < expected * .5) shape *= .4; else if (visible < expected * .68) shape *= .7;
  }
  if (clutter > .6 * count) shape *= .7;
  return reading(p, shape);
}

/** From another place the thin wires never look exactly the same. Softened, an unchanged board does. */
const looksSame = (a, b, c) => boardChange(boxMean(a, N, N, 3), boxMean(b, N, N, 3), c).t === 'none';

/** Turns camera frames into events. Knows nothing about the match. */
export class Pipeline {
  constructor() { this.anew(); }
  /** The player pointed out the 20, this many beds clockwise from where we thought. */
  turn(beds) { if (!this.cal) return null; const h = turned(this.cal.h, beds); this.twenty = twentyOf(h); this.use({ ...this.cal, h, cam: undefined }); return this.cal; }
  /** Forgets everything, also what the player pointed out. */
  anew() { this.twenty = null; this.forget(); }
  use(c) { this.cal = c; this.rectify = rectifier(c); this.restart(); }
  /** Compares from the current board on. The board must be empty; it is 'settling' until that picture is taken. */
  restart() { this.empty = this.reference = this.previous = this.ignoring = null; this.still = this.blocked = this.since = this.darts = 0; this.shaken = this.fresh = this.shifted = false; this.status = 'settling'; }
  /** The unreadable dart was entered by hand: go on from the picture with that dart in it. */
  keep() { if (this.ignoring) { this.reference = this.ignoring; this.ignoring = null; this.darts++; } }
  forget() { this.cal = this.rectify = null; this.restart(); this.status = 'searching'; }

  process(f) {
    const c = this.cal;
    if (!c || c.w !== f.width || c.height !== f.height) {
      const found = detectBoard(f, this.twenty);
      if (!found) { this.status = 'searching'; return []; }
      this.use(found);
      return [{ t: 'found', cal: found }];
    }
    // Until the first empty picture is taken the phone may still be moving into place.
    if (!this.reference) { const e = this.follow(f); if (e) return e; }
    const last = this.previous; let view = this.rectify(f);
    this.previous = view;
    if (!last) return [];
    if (moved(last, view)) { this.still = 0; this.shaken = true; this.status = this.reference ? 'moving' : 'settling'; return []; }
    // Averaged over the still pictures the noise drops, and the thin steel point stands out.
    this.calm = mix(this.still ? this.calm : last, view, 1 / Math.min(12, ++this.still + 1));
    if (this.still < 3) return [];
    // Nothing moves: after the first good look, looking again now and then is enough.
    if (this.reference && this.still > 6 && this.still % 5) return [];
    view = this.calm;
    if (!this.reference) { this.reference = this.empty = view; this.status = 'ready'; return []; }
    if (!this.fresh && this.ignoring && boardChange(this.ignoring, view, c).t === 'none') { this.status = 'ready'; return []; }
    // Everything looks a little different from the new place, so go on from this picture.
    if (this.fresh) {
      this.fresh = false; this.status = 'ready';
      const known = this.darts > 0;
      if (known ? this.removed(view) : looksSame(this.empty, view, c)) return known ? this.clear(view) : (this.empty = this.reference = view, this.shifted = false, []);
      this.reference = view;
      if (known) return [];
      this.darts = 1; // a dart landed while the picture shifted: ask for it
      return [{ t: 'unreadable' }];
    }
    if (this.darts && !this.shifted && this.taken?.of !== this.reference) this.taken = Object.assign(occupied(this.empty, this.reference), { of: this.reference });
    const change = boardChange(this.reference, view, c, this.darts && !this.shifted ? this.taken : null);
    if (this.shaken && change.t !== 'none') { this.shaken = false; const e = this.follow(f); if (e) return e; }
    if (change.t !== 'none' && this.removed(view)) return this.clear(view);
    if (change.t !== 'none' && change.t !== 'obstructed' && this.darts && !this.shifted && replaced(this.taken, view)) {
      const empty = this.empty, fresh = boardChange(empty, view, c);
      if (fresh.t === 'darts') { const e = this.clear(empty); this.reference = view; this.darts = fresh.darts.length; return [...e, ...fresh.darts.map(d => ({ t: 'dart', d }))]; }
    }
    if (change.t !== 'obstructed') { this.blocked = 0; this.status = 'ready'; }
    switch (change.t) {
      case 'none': this.ignoring = null; this.blend(view); return this.check(f);
      case 'darts': this.reference = view; this.ignoring = null; this.darts += change.darts.length; return change.darts.map(d => ({ t: 'dart', d }));
      case 'nudged': this.reference = view; this.ignoring = null; return [];
      case 'unreadable': this.ignoring = view; return [{ t: 'unreadable' }];
    }
    this.status = 'moving';
    // Still blocked after about three seconds: this is a new scene, not a hand.
    if (++this.blocked <= 30) return [];
    if (c.manual || boardQuality(c, f) > .4) return this.clear(view);
    return this.lose();
  }
  /** Finds the board again when the phone or the board shifted. What was seen before stays valid, as it is kept in board millimetres. */
  follow(f) {
    const c = this.cal;
    if (c.quality < FOUND) return null; // placed by hand on a board we can't recognise
    const q = boardQuality(c, f);
    if (q > c.quality * .8) return null;
    const d = detectBoard(f, twentyOf(c.h));
    if (d && d.quality > Math.max(q + .1, c.quality * .75)) {
      if (this.reference) { d.h = register(f, d.h, this.empty); this.fresh = this.shifted = true; }
      this.cal = d; this.rectify = rectifier(d); this.previous = this.ignoring = null; this.still = this.blocked = 0;
      return [{ t: 'found', cal: d }];
    }
    return this.reference || q > c.quality * .5 ? null : this.lose('searching');
  }
  removed(view) {
    if (!(this.darts > 0 || this.ignoring) || !this.empty) return false;
    if (boardChange(this.empty, view, this.cal).t === 'none') return true;
    return this.shifted && looksSame(this.empty, view, this.cal);
  }
  clear(view) { this.empty = this.reference = view; this.ignoring = null; this.shifted = false; this.darts = this.blocked = 0; this.status = 'ready'; return [{ t: 'removed' }]; }
  lose(status = 'lost') { this.forget(); this.status = status; return [{ t: 'lost' }]; }
  /** Follows slow light changes. A shadow that will leave again stays out of it. */
  blend(view) {
    const r = this.reference.slice(), g = medianRatio(r, view, 0);
    for (let i = 0; i < A; i++) if (Math.abs(view[i] - r[i] * g) < 10) for (let j = i; j < r.length; j += A) r[j] += (view[j] - r[j]) * .05;
    if (this.taken?.of === this.reference) this.taken.of = r;
    this.reference = r;
    if (!this.darts) this.empty = r;
  }
  check(f) {
    if (++this.since < 50 || this.cal.quality < FOUND) return [];
    this.since = 0;
    const e = this.follow(f);
    if (e || this.darts) return e ?? [];
    return boardQuality(this.cal, f) < this.cal.quality * .5 ? this.lose() : [];
  }
}
function mix(a, b, share) { const o = new Float32Array(a.length); for (let i = 0; i < o.length; i++) o[i] = a[i] + (b[i] - a[i]) * share; return o; }
/** Compares 3x3 averages instead of single pixels, so sensor noise in dim rooms is not seen as movement. */
function moved(a, b) {
  let n = 0, total = 0;
  for (let y = 1; y < N - 1; y += 3) for (let x = 1; x < N - 1; x += 3) {
    const i = y * N + x;
    let d = 0;
    for (let j = i - N; j <= i + N; j += N) d += b[j - 1] - a[j - 1] + b[j] - a[j] + b[j + 1] - a[j + 1];
    total++; if (Math.abs(d) > 9 * 16) n++;
  }
  return n / total > .0012;
}
