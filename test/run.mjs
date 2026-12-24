import { progress, challengesOf, levelOf } from '../js/progress.js';
// node test/run.mjs
import assert from 'node:assert/strict';
import { Match, statsOf, route, value, isDouble, segmentAt, centerOf, polar } from '../js/core.js';
import { Pipeline, detectBoard, inverse, apply, reading, placement, homography } from '../js/vision.js';
import { BotBrain, botBy, coachAt, firstGoal } from '../js/bots.js';
import { matchTable } from '../js/export.js';
import { Scene, rng } from './scene.js';
let n = 0; const ok = (name, f) => { f(); n++; console.log('ok', name); };
const set = (o = {}) => ({ start: 501, out: 'double', legs: 1, sets: 1, first: 0, ...o });

ok('level, missions and challenges follow from the matches', () => {
  assert.deepEqual(challengesOf('2027-02-01').map(c => c.id), ['win-3', 'play-2', 'doubles-3']); // what the iPhone app gives on that day
  assert.deepEqual([levelOf(149), levelOf(150)].map(l => [l.level, l.into]), [[1, 149], [2, 0]]);
  const e = new Match({ start: 501, out: 'double', legs: 1, sets: 1 }, [{ name: 'You' }, { name: 'Pip', bot: 'pip' }]), throwAll = t => t.split(' ').forEach(s => e.apply({ s }));
  throwAll('T20 T20 T20 1 1 1 T20 T20 T20 1 1 1 T20 T19 D12');
  const m = { id: 'a', at: Date.now(), settings: e.settings, players: e.m.players, winner: e.m.winner, score: [1, 0], stats: [0, 1].map(p => statsOf(e.m, p)) }, p = progress([m]);
  const done = p.achievements.filter(a => a.done).map(a => a.id);
  for (const id of ['first-match', 'first-win', 'first-180', 'checkout-100', 'avg-80', 'leg-18']) assert.ok(done.includes(id), id);
  assert.ok(!done.includes('checkout-170') && !done.includes('all-bots'));
  assert.equal(p.ledger.find(x => x.id === 'match:a:180').xp, 100); assert.equal(new Set(p.ledger.map(x => x.id)).size, p.ledger.length);
  assert.ok(p.rewards.find(r => r.key === 'double').open && !p.rewards.find(r => r.key === 'fisher').open);
  delete m.stats[0].n140; delete m.stats[0].legs; delete m.stats[0].played; delete m.stats[0].bestLeg; assert.ok(progress([m]).level.level > 1); // a match from an older version
});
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
ok('the Coach plays at the average you set', () => {
  for (let goal = 20; goal <= 100; goal += 10) {
    let darts = 0; const legs = goal < 40 ? 400 : 800, brain = new BotBrain(coachAt(goal));
    for (let i = 0; i < legs; i++) { const m = new Match(set(), ['a']); while (!m.finished) m.apply(brain.throwDart(m)); darts += statsOf(m.m, 0).darts; }
    const avg = 501 * 3 * legs / darts; assert(Math.abs(avg - goal) < goal * .07 + 1.2, `${goal}: ${avg}`);
  }
  assert.equal(botBy('own-55').avg, 55); assert.equal(botBy('own-55-doubles-red').id, 'own-55');
  for (const id of ['own-3', 'own-57', 'own-', 'own', 'nobody']) assert.equal(botBy(id), undefined);
  assert.equal(firstGoal(43.2), 50); assert.equal(firstGoal(null), 45); assert.equal(firstGoal(140), 100);
});
ok('matches export as a table', () => {
  const s = { avg: 101, darts: 3, best: 101, n100: 1, n180: 0, outs: 1, chances: 1, bestOut: 101 }, at = +new Date(2026, 0, 5, 12);
  const rows = matchTable([{ at, settings: { start: 101 }, players: [{ name: 'Me' }, { name: '=Big, "Moe"' }], winner: 0, score: [1, 0], stats: [s] }, { at: at + 1, settings: { start: 501 }, players: [{ name: 'Me' }], score: [1], stats: [{ ...s, avg: null }] }]).split('\r\n');
  assert.equal(rows.length, 4); assert.equal(rows[1].slice(0, 32), '2026-01-05,501,"Practice",,,,3,1'); assert.equal(rows[2], `2026-01-05,101,"'=Big, ""Moe""",Won,1-0,101.0,3,101,1,0,1,1,101`);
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
ok('follows the phone until it stands still', () => {
  const p = new Pipeline(); let s;
  for (const x of [0, 150, 300, 450, 600]) { s = new Scene({ cam: [x, -200, 1250] }); p.process(s.render()); }
  feed(p, s, 6); assert.equal(p.status, 'ready');
  s.darts.push({ tip: centerOf('T19') }); assert.deepEqual(feed(p, s).map(e => e.d?.s), ['T19']);
});
ok('a bumped phone keeps the score going', () => {
  const p = new Pipeline(), a = new Scene({ cam: [550, -200, 1250] }); feed(p, a);
  a.darts.push({ tip: centerOf('20') }); assert.deepEqual(feed(p, a).map(e => e.d?.s), ['20']);
  const b = new Scene({ cam: [500, -170, 1230], roll: 2, darts: a.darts }), moved = feed(p, b, 10); assert(moved.some(e => e.t === 'found')); assert(!moved.some(e => e.t === 'dart'), JSON.stringify(moved.map(e => e.d?.s ?? e.t)));
  b.darts.push({ tip: centerOf('T18') }); assert.deepEqual(feed(p, b).map(e => e.d?.s), ['T18']);
  b.darts = []; assert.deepEqual(feed(p, b).map(e => e.t), ['removed']);
  const c = new Scene({ cam: [440, -130, 1210], darts: [{ tip: centerOf('5') }] }); assert.deepEqual(feed(p, c, 10).map(e => e.d?.s ?? e.t), ['found', 'unreadable']);
});
ok('shadows and pulled darts do not count', () => {
  for (const lamp of [[.3, -.6, .5], [-.4, -.4, .5]]) {
    const s = new Scene({ lamp }), p = new Pipeline(); feed(p, s);
    for (const seg of ['T20', '7', 'D13']) { s.darts.push({ tip: centerOf(seg) }); assert.deepEqual(feed(p, s).map(e => e.d?.s), [seg]); }
    while (s.darts.length) { s.darts.shift(); assert.deepEqual(feed(p, s, 6).map(e => e.d?.s ?? e.t), s.darts.length ? [] : ['removed']); }
  }
});
ok('the shadow of a player is not a dart', () => {
  for (const [from, to] of [[.35, 2], [-1, .6]]) {
    const s = new Scene({ light: .7 }), p = new Pipeline(); feed(p, s);
    const f = s.render(3); for (let y = 0; y < f.height; y++) for (let x = 0; x < f.width; x++) if (x / f.width > from && x / f.width < to) for (let c = 0, i = (y * f.width + x) * 4; c < 3; c++) f.px[i + c] *= .6;
    assert.deepEqual(Array.from({ length: 12 }, () => p.process(f)).flat(), []); assert.deepEqual(feed(p, s, 6), []);
    s.darts.push({ tip: centerOf('T20') }); assert.deepEqual(feed(p, s).map(e => e.d?.s), ['T20']);
  }
});
ok('a new visit starts without an empty board in view', () => {
  const s = new Scene(), p = new Pipeline(); feed(p, s);
  for (const seg of ['13', '5', 'T19']) { s.darts.push({ tip: centerOf(seg) }); feed(p, s); }
  s.darts = [{ tip: centerOf('16') }]; assert.deepEqual(feed(p, s, 6).map(e => e.d?.s ?? e.t), ['removed', '16']);
});
ok('advice on where to put the phone', () => {
  for (const [want, o] of [[null, {}], ['side', { cam: [1300, -200, 900] }], ['front', { cam: [30, -60, 1250] }], ['far', { cam: [700, -200, 2600] }], ['cut', { focal: 2800 }]]) {
    const s = new Scene(o), h = homography([0, 90, 180, 270].map(a => polar(170, a)), [0, 90, 180, 270].map(a => { const p = polar(170, a); return s.project(p.x, p.y, 0); }));
    assert.equal(placement({ h, w: s.width, height: s.height }), want);
  }
});
ok('the player can point out the 20', () => {
  const p = new Pipeline(), s = new Scene(); feed(p, s); p.turn(4); feed(p, s);
  s.darts.push({ tip: centerOf('13') }); assert.deepEqual(feed(p, s).map(e => e.d?.s), ['20']);
});

console.log(`${n} tests passed`);
