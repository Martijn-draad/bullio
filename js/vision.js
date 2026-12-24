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
/** How a typical dart at `tip` stretches from point to flight in the flattened view, in mm. */
function apparentDart(c, tip, length = 145) {
  if (c.cam === undefined) c.cam = cameraPosition(c);
  if (!c.cam || c.cam.z <= length + 50) return null;
  const k = length / (c.cam.z - length);
  return { x: (tip.x - c.cam.x) * k, y: (tip.y - c.cam.y) * k + length * .1 * (1 + k) };
}

// MARK: Board detection
/** 1 for ring red, -1 for ring green, 0 for anything else. */
function ringColor(f, x, y) {
  if (!(x >= 0 && y >= 0 && x < f.width && y < f.height)) return 0;
  const i = (y * f.width + x) * 4, r = f.px[i], g = f.px[i + 1], b = f.px[i + 2];
  if (r > 55 && r * 10 > Math.max(g, b) * 16) return 1;
  if (g > 40 && g * 10 > r * 14 && g * 10 > b * 11) return -1;
  return 0;
}
function samples(on, off, per) {
  const o = [];
  for (let w = 0; w < 20; w++) for (const d of per) {
    for (const r of on) { const p = polar(r, w * 18 + d); o.push(p.x, p.y, w % 2 ? -1 : 1); }
    for (const r of off) { const p = polar(r, w * 18 + d); o.push(p.x, p.y, 0); }
  }
  return Float64Array.from(o);
}
const COARSE = samples([103, 166], [92, 114, 155, 178], [-5, 0, 5]);
const FINE = samples([100.3, 103, 105.7, 163.3, 166, 168.7], [96.5, 109.5, 159.5, 172.5], [-8.2, -4, 0, 4, 8.2]);
/** Compares the picture with where red, green and neutral areas should be. 1 is perfect. */
function patternScore(f, h, S) {
  let sum = 0, n = 0;
  for (let i = 0; i < S.length; i += 3) {
    const x = S[i], y = S[i + 1], want = S[i + 2], w = h[6] * x + h[7] * y + h[8];
    const c = ringColor(f, Math.trunc((h[0] * x + h[1] * y + h[2]) / w), Math.trunc((h[3] * x + h[4] * y + h[5]) / w));
    if (want) { sum += c * want; n++; } else if (c) sum--;
  }
  return sum / n;
}
export const boardQuality = (c, f) => patternScore(f, c.h, FINE);

function refine(f, start) {
  let pts = HANDLES.map(p => { const q = apply(start, p.x, p.y); return { x: q[0], y: q[1] }; });
  let h = start, best = patternScore(f, start, FINE);
  const size = Math.abs(pts[1].x - pts[3].x);
  for (const div of [40, 80, 160, 320, 640]) {
    const step = size / div;
    for (let round = 0; round < 6; round++) {
      let improved = false;
      for (let target = 0; target < 5; target++) for (const [dx, dy] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
        const trial = pts.map((p, i) => target === 4 || target === i ? { x: p.x + dx, y: p.y + dy } : p);
        const t = homography(HANDLES, trial);
        if (!t) continue;
        const s = patternScore(f, t, FINE);
        if (s > best + 1e-9) { best = s; pts = trial; h = t; improved = true; }
      }
      if (!improved) break;
    }
  }
  return [best, h];
}
/** Improves a hand-placed calibration, but only when the rings clearly agree. */
export function refineManual(c, f) {
  const [score, h] = refine(f, c.h);
  return { ...c, h: score > .45 ? h : c.h, quality: Math.max(0, score) };
}

/** Connected pixels with a reach of two, which bridges the wires. Clears the mask. */
function components(mask, w, h, min) {
  const out = [], stack = [];
  for (let s = 0; s < mask.length; s++) {
    if (!mask[s]) continue;
    const pixels = []; let x0 = w, x1 = 0, y0 = h, y1 = 0;
    mask[s] = 0; stack.push(s);
    while (stack.length) {
      const i = stack.pop(), x = i % w, y = (i / w) | 0;
      pixels.push(i);
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let ny = Math.max(0, y - 2), ye = Math.min(h - 1, y + 2); ny <= ye; ny++)
        for (let nx = Math.max(0, x - 2), xe = Math.min(w - 1, x + 2); nx <= xe; nx++) { const j = ny * w + nx; if (mask[j]) { mask[j] = 0; stack.push(j); } }
    }
    if (pixels.length >= min) out.push({ pixels, extent: Math.min(x1 - x0, y1 - y0) });
  }
  return out;
}

function ellipseTransform(e, p) {
  if (!(e.a > 0 && e.a * e.c - e.b * e.b > 0)) return null;
  const l11 = Math.sqrt(e.a), l21 = e.b / l11, l22 = Math.sqrt(e.c - l21 * l21);
  const affine = [1 / l11, -l21 / (l11 * l22), e.cx, 0, 1 / l22, e.cy, 0, 0, 1], inv = inverse(affine);
  if (!inv) return null;
  const q = apply(inv, p[0], p[1]), r2 = q[0] * q[0] + q[1] * q[1];
  if (!(r2 < .09)) return null;
  if (r2 <= 1e-10) return affine;
  // A projective map that keeps the unit circle but moves its centre to q.
  const g = 1 / Math.sqrt(1 - r2), k = (g - 1) / r2;
  return mul(affine, [1 + k * q[0] * q[0], k * q[0] * q[1], g * q[0], k * q[0] * q[1], 1 + k * q[1] * q[1], g * q[1], g * q[0], g * q[1], g]);
}
function fitEllipse(pixels, w) {
  let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1;
  for (const i of pixels) { const x = i % w, y = (i / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, rim = new Array(180).fill(null);
  for (const i of pixels) {
    const dx = i % w - mx, dy = ((i / w) | 0) - my, r = dx * dx + dy * dy, k = Math.min(179, Math.floor((Math.atan2(dy, dx) + Math.PI) / (2 * Math.PI) * 180));
    if (!rim[k] || r > rim[k][2]) rim[k] = [dx, dy, r];
  }
  let use = rim.filter(Boolean), result = null;
  if (use.length <= 100) return null;
  const scale = Math.max(1, Math.sqrt(Math.max(...use.map(p => p[2]))));
  for (let round = 0; round < 4; round++) {
    const m = Array.from({ length: 5 }, () => new Array(5).fill(0)), v = new Array(5).fill(0);
    for (const p of use) {
      const x = p[0] / scale, y = p[1] / scale, row = [x * x, x * y, y * y, x, y];
      for (let i = 0; i < 5; i++) { for (let j = 0; j < 5; j++) m[i][j] += row[i] * row[j]; v[i] += row[i]; }
    }
    const s = solve(m, v);
    if (!s) return null;
    const [A, B, C, D, E] = s, det = 4 * A * C - B * B;
    if (!(det > 1e-9)) return null;
    const ex = (B * E - 2 * C * D) / det, ey = (B * D - 2 * A * E) / det, k = 1 + A * ex * ex + B * ex * ey + C * ey * ey;
    if (!(k > 0 && A > 0)) return null;
    const s2 = scale * scale, e = result = { cx: mx + ex * scale, cy: my + ey * scale, a: A / k / s2, b: B / 2 / k / s2, c: C / k / s2 };
    const kept = use.filter(p => { const x = p[0] + mx - e.cx, y = p[1] + my - e.cy; return Math.abs(Math.sqrt(e.a * x * x + 2 * e.b * x * y + e.c * y * y) - 1) < .05; });
    if (kept.length === use.length || kept.length < 90) break;
    use = kept;
  }
  return result;
}
function bullCenter(mask, w, h, e) {
  const inside = (cx, cy, limit) => {
    const reach = Math.floor(Math.max(1 / Math.sqrt(e.a), 1 / Math.sqrt(e.c)) * limit * 1.4) + 1, X = Math.trunc(cx), Y = Math.trunc(cy);
    let sx = 0, sy = 0, n = 0;
    for (let y = Math.max(0, Y - reach); y <= Math.min(h - 1, Y + reach); y++) for (let x = Math.max(0, X - reach); x <= Math.min(w - 1, X + reach); x++) {
      if (!mask[y * w + x]) continue;
      const dx = x - cx, dy = y - cy;
      if (Math.sqrt(e.a * dx * dx + 2 * e.b * dx * dy + e.c * dy * dy) < limit) { sx += x; sy += y; n++; }
    }
    return n < 3 ? null : [sx / n, sy / n];
  };
  if (!(e.cx > 0 && e.cy > 0 && e.cx < w && e.cy < h)) return null;
  const q = inside(e.cx, e.cy, .35);
  return q && inside(q[0], q[1], .16);
}

/** Finds a standard board by its red and green rings, with the 20 within 18° of the top. */
export function detectBoard(f) {
  const step = Math.max(1, Math.floor(Math.min(f.width, f.height) / 300)), w = Math.floor(f.width / step), h = Math.floor(f.height / step);
  if (w <= 40 || h <= 40) return null;
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) mask[y * w + x] = ringColor(f, x * step, y * step) ? 1 : 0;
  let best = null;
  const up = [step, 0, step / 2, 0, step, step / 2, 0, 0, 1], r = R.d1;
  for (const ring of components(mask.slice(), w, h, 21).sort((a, b) => b.extent - a.extent).slice(0, 4)) {
    if (ring.extent <= Math.min(w, h) / 6) continue;
    const e = fitEllipse(ring.pixels, w);
    if (!e) continue;
    const bull = bullCenter(mask, w, h, e) ?? [e.cx, e.cy];
    let winner = null;
    // A dart in the bull or a stray pixel can shift the centre, so try several estimates.
    for (const center of [bull, [e.cx, e.cy], [(bull[0] + e.cx) / 2, (bull[1] + e.cy) / 2]]) {
      if (winner && winner[0] > .8) break;
      const t = ellipseTransform(e, center);
      if (!t) continue;
      const base = mul(up, t);
      let cand = null;
      for (let i = 0; i < 720; i++) {
        const a = i * Math.PI / 360, c = Math.cos(a) / r, s = Math.sin(a) / r;
        const hm = mul(base, [c, s, 0, s, -c, 0, 0, 0, 1]), o = apply(hm, 0, 0), top = apply(hm, 0, r);
        if (!(Math.abs(Math.atan2(top[0] - o[0], o[1] - top[1])) * 180 / Math.PI <= 19)) continue;
        const score = patternScore(f, hm, COARSE);
        if (!cand || score > cand[0]) cand = [score, hm];
      }
      if (!cand || cand[0] <= .25) continue;
      const res = refine(f, cand[1]);
      if (!winner || res[0] > winner[0]) winner = res;
    }
    if (winner && winner[0] > .45 && (!best || winner[0] > best.quality)) best = { h: winner[1], w: f.width, height: f.height, quality: winner[0], manual: false };
  }
  return best;
}

// MARK: Flattened view of the board face, in luminance
const PPM = 1.5, RADIUS = 185, N = RADIUS * 2 * PPM;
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
    const out = new Float32Array(N * N), px = f.px, row = f.width * 4;
    const L = i => .299 * px[i] + .587 * px[i + 1] + .114 * px[i + 2];
    for (let k = 0; k < I.length; k++) {
      const x = X[k] | 0, y = Y[k] | 0, fx = X[k] - x, fy = Y[k] - y, i = y * row + x * 4;
      out[I[k]] = (L(i) * (1 - fx) + L(i + 4) * fx) * (1 - fy) + (L(i + row) * (1 - fx) + L(i + row + 4) * fx) * fy;
    }
    return out;
  };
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

function difference(a, b) {
  const ratios = [];
  for (let i = 0; i < a.length; i += 97) if (a[i] > 25 && b[i] > 5) ratios.push(b[i] / a[i]);
  ratios.sort((x, y) => x - y);
  const gain = ratios.length ? Math.min(1.6, Math.max(.6, ratios[ratios.length >> 1])) : 1;
  const r = new Float32Array(a.length);
  for (let i = 0; i < r.length; i++) r[i] = Math.abs(b[i] - a[i] * gain);
  const o = r.slice();
  for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
    const i = y * N + x;
    o[i] = (4 * r[i] + 2 * (r[i - 1] + r[i + 1] + r[i - N] + r[i + N]) + r[i - N - 1] + r[i - N + 1] + r[i + N - 1] + r[i + N + 1]) / 16;
  }
  return o;
}
function blob(pixels) { let x = 0, y = 0; for (const i of pixels) { x += i % N; y += (i / N) | 0; } return { pixels, cx: x / pixels.length, cy: y / pixels.length }; }

/** Compares the board before and after. Returns {t:'none'|'unreadable'|'obstructed'} or {t:'darts', darts}. */
export function boardChange(before, after, c) {
  const diff = difference(before, after), sample = [];
  for (let i = 0; i < diff.length; i += 53) if (diff[i] > 0) sample.push(diff[i]);
  sample.sort((a, b) => a - b);
  const threshold = Math.min(26, Math.max(11, 6 + 5 * (sample.length ? sample[sample.length >> 1] : 1)));
  const mask = new Uint8Array(diff.length); let changed = 0;
  for (let i = 0; i < diff.length; i++) if (diff[i] > threshold) { mask[i] = 1; changed++; }
  if (changed / (N * N * Math.PI / 4) > .16) return { t: 'obstructed' };
  // Dark barrels vanish against black beds, so one dart often shows up as several pieces.
  const pieces = components(mask, N, N, 10).map(b => blob(b.pixels)).sort((a, b) => b.pixels.length - a.pixels.length);
  const largest = pieces[0]?.pixels.length ?? 0, darts = [];
  if (largest < 140) return { t: 'none' };
  let debris = false;
  while (pieces.length && pieces[0].pixels.length >= Math.max(140, Math.floor(largest / 4)) && darts.length < 3) {
    let group = pieces.shift(), i;
    while ((i = pieces.findIndex(p => belongs(p, group, c))) >= 0) group = blob(group.pixels.concat(pieces.splice(i, 1)[0].pixels));
    const d = readDart(group.pixels, diff, threshold, pieces.reduce((t, p) => t + p.pixels.length, 0), c);
    if (d) darts.push(d); else debris = true;
  }
  return darts.length ? { t: 'darts', darts } : { t: debris ? 'unreadable' : 'none' };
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
function readDart(pixels, diff, threshold, clutter, c) {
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
  // Fit the line on the front part only, where flights cannot pull it aside.
  const front = vote < 0 ? -hi : lo, nose = [];
  for (let i = 0; i < count; i++) if (px[i] * ux + py[i] * uy < front + length * .55) nose.push(i);
  let nx = 0, ny = 0, a = 0, b = 0, d = 0;
  for (const i of nose) { nx += px[i]; ny += py[i]; }
  nx /= nose.length; ny /= nose.length;
  for (const i of nose) { const x = px[i] - nx, y = py[i] - ny; a += x * x; b += x * y; d += y * y; }
  const na = .5 * Math.atan2(2 * b, a - d);
  let vx = Math.cos(na), vy = Math.sin(na);
  if (vx * ux + vy * uy < 0) { vx = -vx; vy = -vy; }
  if (vx * ux + vy * uy < .8) { vx = ux; vy = uy; }
  // Walk forward along the line. The steel point is thin, so accept a weaker signal here.
  let s = Infinity, gap = 0, run = 0;
  for (const i of nose) s = Math.min(s, (px[i] - nx) * vx + (py[i] - ny) * vy);
  let reach = s;
  while (gap < 16) {
    s -= .5;
    const x = mx + nx + s * vx, y = my + ny + s * vy;
    let peak = 0;
    for (const o of [-1, 0, 1]) { const q = diff[Math.round(y + o * vx) * N + Math.round(x - o * vy)]; if (q > peak) peak = q; }
    run = peak > threshold * .6 ? run + 1 : 0;
    if (run >= 3) { reach = s; gap = 0; } else gap += .5;
  }
  const p = toBoard(mx + nx + (reach + 2.6) * vx, my + ny + (reach + 2.6) * vy);
  if (!(Math.hypot(p.x, p.y) < RADIUS)) return null;
  let shape = 1;
  if (elongation < 2.2) shape *= .45; else if (elongation < 3.2) shape *= .8;
  if (Math.abs(vote) < .12) shape *= .45; else if (Math.abs(vote) < .3) shape *= .85;
  if (widthVote * leanVote < 0 && Math.min(Math.abs(widthVote), Math.abs(leanVote)) > .15) shape *= .6;
  if (length / PPM > 230) shape *= .5;
  // Much shorter than a dart can look from here: part of it, maybe the tip, is hidden.
  const ex = apparentDart(c, p);
  if (ex) {
    const visible = (hi - lo + Math.max(0, lo - reach)) / PPM, expected = Math.hypot(ex.x, ex.y);
    if (visible < expected * .5) shape *= .4; else if (visible < expected * .68) shape *= .7;
  }
  if (clutter > .6 * count) shape *= .7;
  return reading(p, shape);
}

/** Turns camera frames into events. Knows nothing about the match. */
export class Pipeline {
  constructor() { this.forget(); }
  use(c) { this.cal = c; this.rectify = rectifier(c); this.restart(); }
  /** Compares from the current board on. The board must be empty; it is 'settling' until that picture is taken. */
  restart() { this.empty = this.reference = this.previous = this.ignoring = null; this.still = this.blocked = this.since = this.darts = 0; this.status = 'settling'; }
  retry() { this.ignoring = null; this.still = 0; }
  forget() { this.cal = this.rectify = null; this.restart(); this.status = 'searching'; }

  process(f) {
    const c = this.cal;
    if (!c || c.w !== f.width || c.height !== f.height) {
      const found = detectBoard(f);
      if (!found) { this.status = 'searching'; return []; }
      this.use(found);
      return [{ t: 'found', cal: found }];
    }
    const view = this.rectify(f), last = this.previous;
    this.previous = view;
    if (!last) return [];
    if (moved(last, view)) { this.still = 0; this.status = this.reference ? 'moving' : 'settling'; return []; }
    if (++this.still < 3) return [];
    if (!this.reference) { this.reference = this.empty = view; this.status = 'ready'; return []; }
    if (this.ignoring && boardChange(this.ignoring, view, c).t === 'none') { this.status = 'ready'; return []; }
    const change = boardChange(this.reference, view, c);
    if (change.t !== 'none' && this.removed(view)) return this.clear(view);
    if (change.t !== 'obstructed') { this.blocked = 0; this.status = 'ready'; }
    switch (change.t) {
      case 'none': this.ignoring = null; this.blend(view); return this.check(f);
      case 'darts': this.reference = view; this.ignoring = null; this.darts += change.darts.length; return change.darts.map(d => ({ t: 'dart', d }));
      case 'unreadable': this.ignoring = view; return [{ t: 'unreadable' }];
    }
    this.status = 'moving';
    // Still blocked after about three seconds: this is a new scene, not a hand.
    if (++this.blocked <= 30) return [];
    if (c.manual || boardQuality(c, f) > .4) return this.clear(view);
    return this.lose();
  }
  removed(view) { return (this.darts > 0 || this.ignoring) && this.empty && boardChange(this.empty, view, this.cal).t === 'none'; }
  clear(view) { this.empty = this.reference = view; this.ignoring = null; this.darts = this.blocked = 0; this.status = 'ready'; return [{ t: 'removed' }]; }
  lose() { this.forget(); this.status = 'lost'; return [{ t: 'lost' }]; }
  /** Follows slow light changes. */
  blend(view) {
    const r = this.reference.slice();
    for (let i = 0; i < r.length; i++) r[i] += (view[i] - r[i]) * .05;
    this.reference = r;
    if (!this.darts) this.empty = r;
  }
  check(f) {
    if (++this.since < 50 || this.cal.manual || this.darts) return [];
    this.since = 0;
    return boardQuality(this.cal, f) < this.cal.quality * .5 ? this.lose() : [];
  }
}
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
