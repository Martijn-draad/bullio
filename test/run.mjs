// node test/run.mjs
import assert from 'node:assert/strict';
import { Match, route, value, isDouble, segmentAt, centerOf, polar } from '../js/core.js';
import { Pipeline, detectBoard, inverse, apply, reading } from '../js/vision.js';
import { Scene, rng } from './scene.js';
let n = 0; const ok = (name, f) => { f(); n++; console.log('ok', name); };
const set = (o = {}) => ({ start: 501, out: 'double', legs: 1, sets: 1, first: 0, ...o });

ok('checkouts', () => {
  assert.deepEqual(route(170), ['T20', 'T20', 'Bull']); assert.deepEqual(route(40), ['D20']);
  for (const s of [169, 168, 166, 165, 163, 162, 159, 1]) assert.equal(route(s), null);
  for (let s = 2; s <= 170; s++) { const r = route(s); if (r) { assert.equal(r.reduce((t, x) => t + value(x), 0), s); assert(isDouble(r.at(-1))); } }
});
ok('rules', () => {
  const m = new Match(set({ start: 101, legs: 3 }), ['a', 'b']), d = (...s) => s.flatMap(x => m.apply({ s: x }));
  d('T20', '1', 'Miss'); assert.equal(m.remaining(0), 40); assert.equal(m.player, 1);
  d('20', '20', '20'); d('20', '19'); assert.equal(m.remaining(0), 40); assert.equal(m.player, 1); // 1 left is a bust
  m.undo(); assert.equal(m.remaining(0), 20); assert.equal(m.player, 0);
  assert(d('D10').some(e => e.t === 'leg')); assert.equal(m.legsWon(0), 1); assert.equal(m.player, 1);
  m.undo(); assert.equal(m.legsWon(0), 0); assert.equal(m.remaining(0), 20);
  m.replace(0, { s: 'D20' }); assert.equal(m.legsWon(0), 1);
});
ok('sets', () => {
  const m = new Match(set({ start: 40, legs: 1, sets: 3 }), ['a', 'b']);
  m.apply({ s: 'D20' }); assert(!m.finished); assert.equal(m.setsWon(0), 1); assert.equal(m.player, 1);
  for (let i = 0; i < 3; i++) m.apply({ s: 'Miss' }); m.apply({ s: 'D20' }); assert.equal(m.m.winner, 0);
});
ok('board found within 2 mm', () => {
  for (const [x, y, light] of [[-700, 100, 1], [420, -340, .7], [0, -100, 1], [600, -200, .8]]) {
    const s = new Scene({ cam: [x, y, 1250], roll: 4, light }), c = detectBoard(s.render());
    assert(c, `no board at ${x},${y}`);
    for (const r of [103, 166]) for (let a = 0; a < 360; a += 24) { const b = polar(r, a), p = s.project(b.x, b.y, 0), q = apply(inverse(c.h), p.x, p.y); assert(Math.hypot(q[0] - b.x, q[1] - b.y) < 2); }
  }
});
ok('no board in noise', () => { const u = rng(3); assert.equal(detectBoard({ width: 360, height: 640, px: Uint8ClampedArray.from({ length: 360 * 640 * 4 }, () => u() * 255) }), null); });
ok('confidence drops near wires', () => { assert.equal(reading({ x: 0, y: 103 }, 1).level, 'high'); const w = reading(polar(134, 9.05), 1); assert.notEqual(w.level, 'high'); assert(w.alternatives.includes('20')); });
const feed = (p, s, k = 5) => Array.from({ length: k }, (_, i) => p.process(s.render(i + 1))).flat();
ok('full visit, no double counting, darts removed', () => {
  const s = new Scene(), p = new Pipeline();
  assert(feed(p, s).some(e => e.t === 'found'));
  for (const seg of ['20', 'T19', '13']) { s.darts.push({ tip: centerOf(seg) }); assert.deepEqual(feed(p, s).map(e => e.d?.s), [seg]); }
  assert.equal(feed(p, s, 6).length, 0); s.darts = []; assert.deepEqual(feed(p, s).map(e => e.t), ['removed']);
});
ok('light change and hand are not darts', () => {
  const s = new Scene(), p = new Pipeline(); feed(p, s);
  const f = s.render(); for (let y = 400; y < 900; y++) for (let x = 200; x < 600; x++) f.px.set([200, 150, 120], (y * 720 + x) * 4);
  assert.equal(Array.from({ length: 6 }, () => p.process(f)).flat().length, 0); assert.equal(p.status, 'moving');
  s.light = .85; assert(!feed(p, s, 8).some(e => e.t === 'dart'));
});

console.log(`${n} tests passed`);
