// node test/detect.mjs [boards per situation] [seed] [detector file]. How often is the board found by itself, and how precisely?
// Harder than scene.js: steep angles, coloured light, faded rings, glare, surrounds and clutter.
import { ORDER, R, segmentAt, wireDistance, clock, polar } from '../js/core.js';
import { Scene, rng } from './scene.js';
import { homography, inverse, apply } from '../js/vision.js';
const { detectBoard } = await import(process.argv[4] ?? '../js/vision.js');
const N = +(process.argv[2] ?? 8), seed = +(process.argv[3] ?? 1);

export function picture(o) {
  const { u, W = 1080, H = 1920 } = o, az = o.az * Math.PI / 180, el = o.el * Math.PI / 180, D = o.dist;
  const s = new Scene({ width: W, height: H, focal: o.focal ?? 1400, cam: [D * Math.sin(az) * Math.cos(el), -D * Math.sin(el), D * Math.cos(az) * Math.cos(el)], roll: o.roll });
  const aim = [(u() - .5) * W * .25, (u() - .5) * H * .25], cs = [[-200, 200], [200, 200], [200, -200], [-200, -200]];
  const at = (x, y) => { const p = s.project(x, y, 0); return { x: p.x + aim[0], y: p.y + aim[1] }; };
  const h = homography(cs.map(c => at(...c)), cs.map(c => ({ x: c[0], y: c[1] }))), px = new Float32Array(W * H * 3);
  const red = o.red ?? [.72, .12, .13], green = o.green ?? [.06, .42, .22], cream = o.cream ?? [.8, .72, .55], black = o.black ?? [.09, .09, .09], wire = o.wire ?? .7;
  const blocks = o.clutter ? Array.from({ length: 14 }, () => ({ x: u() * W, y: u() * H, w: 40 + u() * 260, h: 40 + u() * 260, c: [u(), u(), u()] })) : [];
  const color = (x, y, b) => {
    const r = Math.hypot(b.x, b.y);
    if (r > 226) {
      if (o.surround && r < 345) return o.surround;
      for (const q of blocks) if (Math.abs(x - q.x) < q.w / 2 && Math.abs(y - q.y) < q.h / 2) return q.c;
      return o.wall ?? [.5, .47, .44];
    }
    if (r > R.outer && r < R.d1 + 1 && wireDistance(b) < wire) return [.62, .62, .64];
    const g = segmentAt(b);
    if (g === 'Miss') { const w = (clock(b) + 9) % 18; return r >= 186 && r <= 212 && Math.abs(w - 9) < 3 && (r * 7 | 0) % 3 ? [.8, .8, .8] : [.07, .07, .07]; }
    if (g === 'Bull') return red;
    if (g === '25') return green;
    const even = ORDER.indexOf(+g.replace(/\D/, '')) % 2 === 0;
    return /[DT]/.test(g) ? (even ? red : green) : even ? black : cream;
  };
  const w3 = (x, y) => h[6] * x + h[7] * y + h[8], front = Math.sign(w3(at(0, 0).x, at(0, 0).y));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 3, near = w3(x, y) * front > 0;
    for (const [ox, oy] of [[.3, .3], [.7, .7]]) { const b = near ? apply(h, x + ox, y + oy) : [1e4, 1e4], c = color(x, y, { x: b[0], y: b[1] }); for (let k = 0; k < 3; k++) px[i + k] += c[k] / 2; }
  }
  // Darts left in the board and people's shadows are drawn as simple shapes.
  for (let d = 0; d < (o.darts ?? 0); d++) {
    const t = polar(Math.sqrt(u()) * 165, u() * 360), a = at(t.x, t.y), len = 60 + u() * 90, dir = -Math.PI / 2 + (u() - .5) * 1.6, col = [u(), u(), u()];
    for (let q = 0; q < len; q += .5) { const wide = q > len * .7 ? 13 : 4; for (let v = -wide; v <= wide; v += .7) { const x = a.x + Math.cos(dir) * q - Math.sin(dir) * v | 0, y = a.y + Math.sin(dir) * q + Math.cos(dir) * v | 0; if (x >= 0 && y >= 0 && x < W && y < H) for (let k = 0; k < 3; k++) px[(y * W + x) * 3 + k] = col[k] * .8; } }
  }
  const c0 = at(0, 0), shine = o.glare ? [at((u() - .5) * 260, (u() - .5) * 260), 50 + u() * 70] : null, tilt = u() * 6.28;
  const out = new Uint8ClampedArray(W * H * 4), B = o.blur ?? 0;
  const gauss = () => Math.sqrt(-2 * Math.log(Math.max(1e-12, u()))) * Math.cos(2 * Math.PI * u());
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const v = [0, 0, 0]; let n = 0;
    for (const [dx, dy] of B ? [[0, 0], [B, 0], [-B, 0], [0, B], [0, -B], [B, B], [-B, -B], [B, -B], [-B, B]] : [[0, 0]]) { const X = Math.max(0, Math.min(W - 1, x + dx)), Y = Math.max(0, Math.min(H - 1, y + dy)), i = (Y * W + X) * 3; for (let k = 0; k < 3; k++) v[k] += px[i + k]; n++; }
    const shade = (o.light ?? 1) * (1 + (o.gradient ?? 0) * Math.max(-1, Math.min(1, ((x - c0.x) * Math.cos(tilt) + (y - c0.y) * Math.sin(tilt)) / 350)));
    const g = shine ? Math.exp(-(((x - shine[0].x) ** 2 + (y - shine[0].y) ** 2) / shine[1] ** 2)) * o.glare : 0, m = (v[0] + v[1] + v[2]) / 3 / n, i = (y * W + x) * 4, sat = o.sat ?? 1;
    for (let k = 0; k < 3; k++) { const lin = ((m + (v[k] / n - m) * sat) * shade * (o.cast?.[k] ?? 1) + g + (o.haze ?? 0)); out[i + k] = lin * 255 + gauss() * (o.noise ?? 4); }
    out[i + 3] = 255;
  }
  return { frame: { width: W, height: H, px: out }, at };
}
const base = u => ({ u, az: (u() < .5 ? -1 : 1) * (10 + u() * 25), el: u() * 20 - 5, dist: 1100 + u() * 500, roll: u() * 10 - 5 });
const steep = (u, a, b) => ({ ...base(u), az: (u() < .5 ? -1 : 1) * (a + u() * (b - a)), el: u() * 30 - 5 });
export const SITUATIONS = {
  normal: base,
  'angle 35-50': u => steep(u, 35, 50),
  'angle 50-62': u => steep(u, 50, 62),
  'from below': u => ({ ...base(u), el: 25 + u() * 25 }),
  'tilted phone': u => ({ ...base(u), roll: (u() < .5 ? -1 : 1) * (8 + u() * 7) }),
  'warm light': u => ({ ...base(u), cast: [1.12, .86, .55], light: .9 }),
  'cold light': u => ({ ...base(u), cast: [.82, 1, 1.18] }),
  'faded rings': u => ({ ...base(u), sat: .5, haze: .06 }),
  dark: u => ({ ...base(u), light: .33, noise: 8 }),
  'side light': u => ({ ...base(u), gradient: .65, light: .9 }),
  glare: u => ({ ...base(u), glare: .75 }),
  'red surround': u => ({ ...base(u), surround: [.7, .1, .1] }),
  'green surround': u => ({ ...base(u), surround: [.08, .4, .2] }),
  'far away': u => ({ ...base(u), dist: 2300 + u() * 500 }),
  'close by': u => ({ ...base(u), dist: 720 + u() * 120 }),
  'darts in board': u => ({ ...base(u), darts: 5 }),
  clutter: u => ({ ...base(u), clutter: true }),
  'thick wires': u => ({ ...base(u), wire: 1.6, blur: 2 }),
  'all at once': u => ({ ...steep(u, 30, 50), cast: [1.1, .88, .62], sat: .7, gradient: .4, glare: .4, clutter: true, darts: 2, blur: 1, light: .7, noise: 6 }),
};
if (process.argv[1].endsWith('detect.mjs')) {
  let all = 0, ok = 0; const only = process.env.ONLY?.split(',');
  for (const [name, make] of Object.entries(SITUATIONS)) {
    if (only && !only.includes(name)) continue;
    let good = 0, wrong = 0, time = 0, err = [];
    for (let i = 0; i < N; i++) {
      const o = make(rng(seed * 1000 + i * 17 + name.length)), { frame, at } = picture(o), t = performance.now(), c = detectBoard(frame); time += performance.now() - t;
      if (!c) continue;
      const back = inverse(c.h); let e = 0;
      for (let a = 0; a < 360; a += 45) { const p = polar(166, a), q = at(p.x, p.y), b = apply(back, q.x, q.y); e = Math.max(e, Math.hypot(b[0] - p.x, b[1] - p.y)); }
      err.push(e); if (e < 5) good++; else wrong++;
    }
    all += N; ok += good; err.sort((a, b) => a - b);
    console.log(`${name.padEnd(18)} ${good}/${N}  wrong ${wrong}  median error ${(err[err.length >> 1] ?? NaN).toFixed(1)}mm  ${(time / N).toFixed(0)}ms`);
  }
  console.log(`TOTAL ${ok}/${all}`);
}
