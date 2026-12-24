// node test/accuracy.mjs [visits] [seed]. Run several seeds side by side.
import { segmentAt, polar } from '../js/core.js';
import { Pipeline } from '../js/vision.js';
import { Scene, rng } from './scene.js';
const feed = (p, s, k) => { for (let i = 0; i < k; i++) p.process(s.render(i + 1)); };
// Accuracy over random visits at Full HD, like the Swift benchmark.
const visits = +(process.argv[2] ?? 8), u = rng(+(process.argv[3] ?? 1)), miss = []; let total = 0, right = 0, high = 0, highRight = 0, lost = 0, time = 0, frames = 0;
for (let v = 0; v < visits; v++) {
  const side = u() < .5 ? -1 : 1;
  const s = new Scene({ width: 1080, height: 1920, focal: 1400, cam: [side * (300 + u() * 400), -350 + u() * 450, 1100 + u() * 400], roll: u() * 10 - 5, light: .65 + u() * .4, noise: 2 + u() * 4 });
  const p = new Pipeline();
  feed(p, s, 6); if (!p.cal) { lost++; continue; }
  for (let i = 0; i < 3; i++) {
    const tip = polar(Math.sqrt(u()) * 168, u() * 360);
    s.darts.push({ tip, tx: u() * .3 - .15, ty: u() * .25, color: [u(), u(), u()] });
    const ev = []; for (let k = 0; k < 5; k++) { const f = s.render(k + 1), t = performance.now(); ev.push(...p.process(f)); time += performance.now() - t; frames++; }
    const d = ev.find(e => e.t === 'dart')?.d; total++; if (d?.s !== segmentAt(tip)) miss.push(`${segmentAt(tip)}>${d ? d.s + ' ' + Math.hypot(d.p.x - tip.x, d.p.y - tip.y).toFixed(1) + 'mm ' + d.level : ev.map(e => e.t).join() || 'nothing'}`);
    const good = d?.s === segmentAt(tip); right += good; if (d?.level === 'high') { high++; highRight += good; }
  }
}
console.log(JSON.stringify({ total, right, high, highRight, lost, ms: +(time / frames).toFixed(1), miss }));
