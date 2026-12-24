// node test/accuracy.mjs [visits] [seed] [easy|real] [vision file]. `accuracy-all.sh` runs several seeds side by side.
// CAM=x,y,z puts the phone in one place, in millimetres from the bull.
// easy: clean pictures, as before. real: shadows, soft focus, other darts, nudged darts, small shakes, changing light.
import { segmentAt, polar } from '../js/core.js';
import { Scene, rng } from './scene.js';
const [, , a1, a2, a3, a4] = process.argv, visits = +(a1 ?? 8), seed = +(a2 ?? 1), real = a3 === 'real';
const { Pipeline } = await import(a4 ?? '../js/vision.js');
const u = rng(seed), span = (a, b) => a + u() * (b - a), miss = [], errs = [], along = [], off = []; let total = 0, right = 0, high = 0, highRight = 0, lost = 0, extra = 0, none = 0, time = 0, frames = 0;
/** Two pictures with other noise, shown in turn: enough to test stillness. */
const show = (p, s, k) => { const two = [s.render(1 + (u() * 1e6 | 0)), s.render(2 + (u() * 1e6 | 0))], ev = []; for (let i = 0; i < k; i++) { const t = performance.now(); ev.push(...p.process(two[i % 2])); time += performance.now() - t; frames++; } return ev; };
for (let v = 0; v < visits; v++) {
  const side = u() < .5 ? -1 : 1;
  const s = new Scene({ width: 1080, height: 1920, focal: 1400, cam: [side * span(300, 700), span(-350, 100), span(1100, 1500)], roll: span(-5, 5), light: span(.65, 1.05), noise: span(2, 6) });
  if (process.env.CAM) { const [x, y, z] = process.env.CAM.split(',').map(Number); s.cam = [side * x, y, z]; }
  let dart = () => ({ tx: span(-.15, .15), ty: span(0, .25), color: [u(), u(), u()] });
  if (real) {
    Object.assign(s, { lamp: [span(-.5, .5), span(-.9, -.15), span(.25, .65)], blur: span(.4, 1.1), falloff: span(0, .35), tint: [1, span(.85, 1), span(.65, 1)] });
    const grey = span(.12, .75), warm = span(0, .12), set = { point: span(26, 38), barrel: span(42, 54), metal: [grey + warm, grey + warm / 2, grey], shaft: u() < .5 ? [.05, .05, .06] : [u(), u(), u()], color: [u(), u(), u()] };
    dart = () => ({ ...set, tx: span(-.15, .15), ty: span(0, .25) });
  }
  const p = new Pipeline();
  show(p, s, 6); if (!p.cal) { lost++; continue; }
  // Players aim: darts of one visit often land close together.
  const aim = polar(span(60, 110), u() * 360);
  for (let i = 0; i < 3; i++) {
    let tip = polar(Math.sqrt(u()) * 168, u() * 360);
    if (real && u() < .5) { const q = polar(Math.abs(span(0, 45)), u() * 360); tip = { x: aim.x + q.x, y: aim.y + q.y }; }
    if (real) {
      s.shift = [u() * .5, u() * .5]; s.light *= span(.97, 1.03);
      for (const d of s.darts) if (u() < .3) { d.tx += span(-.015, .015); d.ty += span(-.015, .015); }
    }
    s.darts.push({ tip, ...dart() });
    const ev = show(p, s, 5), ds = ev.filter(e => e.t === 'dart').map(e => e.d), d = ds.sort((a, b) => Math.hypot(a.p.x - tip.x, a.p.y - tip.y) - Math.hypot(b.p.x - tip.x, b.p.y - tip.y))[0], want = segmentAt(tip), good = d?.s === want;
    total++; right += good; extra += Math.max(0, ds.length - 1); none += !d;
    if (d) errs.push(Math.hypot(d.p.x - tip.x, d.p.y - tip.y));
    // Along the dart: positive when the tip was read too far towards the flight.
    if (d) { const l = Object.assign({ tx: 0, ty: 0 }, s.darts.at(-1)), k = 145 / (s.cam[2] - 145), x = (tip.x - s.cam[0]) * k + l.tx * 145 * (1 + k), y = (tip.y - s.cam[1]) * k + l.ty * 145 * (1 + k), n = Math.hypot(x, y); along.push(((d.p.x - tip.x) * x + (d.p.y - tip.y) * y) / n); off.push(Math.abs((d.p.x - tip.x) * y - (d.p.y - tip.y) * x) / n); }
    if (!good) miss.push(`${seed}.${v}.${i} ${want}>${d ? d.s + ' ' + errs.at(-1).toFixed(1) + 'mm ' + d.level : ev.map(e => e.t).join() || 'nothing'}`);
    if (d?.level === 'high') { high++; highRight += good; }
  }
}
errs.sort((a, b) => a - b);
console.log(JSON.stringify({ total, right, high, highRight, lost, extra, none, median: +errs[errs.length >> 1]?.toFixed(2), far: errs.filter(e => e > 5).length, along, off, ms: +(time / frames).toFixed(1), miss }));
