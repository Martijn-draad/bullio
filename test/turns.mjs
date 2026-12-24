// The camera and the turns: node web/test/turns.mjs
import assert from 'node:assert/strict';
import { Match } from '../js/core.js';

globalThis.document = { createElement: () => ({ addEventListener() {}, setAttribute() {}, style: {}, getContext: () => ({}) }), addEventListener() {} };
globalThis.window = {}; globalThis.Worker = class { postMessage() {} };
const { Session } = await import('../js/session.js'), { camera } = await import('../js/camera.js');

Object.assign(camera, { stream: {}, status: 'ready', stop() {}, keep() {} });
const match = () => {
  const e = new Match({ start: 501, legs: 1, sets: 1, out: 'double' }, [{ name: 'Robin' }, { name: 'Sam' }]);
  const s = new Session(e, { render() {}, save() {}, finish() {}, input: () => 'camera' });
  return { e, s, dart: (...d) => d.forEach(x => s.vision({ t: 'dart', d: { s: x, p: { x: 0, y: 0 } } })), see: t => s.vision({ t }), after: () => { s.stop(); } };
};
let n = 0;
const ok = (name, run) => { const m = match(); run(m); m.after(); n++; };

ok('the next turn starts at once and pulling darts asks nothing', ({ e, s, dart, see }) => {
  dart('20', '20', '20'); assert.deepEqual([e.remaining(0), e.player, s.q], [441, 1, null]);
  see('unreadable'); assert.equal(s.q, null);
  see('removed'); assert.deepEqual([s.q, e.player, e.visit.darts.length], [null, 1, 0]);
  dart('T20'); assert.equal(e.remaining(1), 441);
});
ok('a dart counts even when the pulling was not seen', ({ e, s, dart }) => {
  dart('20', '3', '19', '5'); assert.deepEqual([e.remaining(0), e.remaining(1), s.q], [459, 496, null]);
});
ok('an emptied board ends the turn, one undo returns to it', ({ e, s, dart, see }) => {
  dart('20'); see('removed'); assert.deepEqual([e.player, e.remaining(0), s.q], [1, 481, null]);
  s.undo(); assert.deepEqual([e.player, s.q.n], [0, 2]);
  s.enter('5'); assert.equal(s.q.n, 1); s.enter('1'); assert.deepEqual([e.player, e.remaining(0), s.q], [1, 475, null]);
});
ok('an unreadable dart is only a hint', ({ e, s, dart, see }) => {
  see('unreadable'); assert.equal(s.q.t, 'tap'); dart('20'); assert.deepEqual([e.remaining(0), s.q], [481, null]);
});
// Every line the caller can need was recorded, and every effect the game plays exists.
{
  const { readFileSync } = await import('node:fs'), { unpack } = await import('../js/sound.js'), { route } = await import('../js/core.js');
  const read = f => { const b = readFileSync(new URL(`../sound/${f}.bin`, import.meta.url)); return unpack(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
  const caller = read('caller'), effects = read('effects'), beds = [0, 25, 50, ...Array.from({ length: 20 }, (_, i) => [i + 1, 2 * i + 2, 3 * i + 3]).flat()];
  for (const p of [caller, effects]) for (const [at, size] of Object.values(p.index)) assert(size > 500 && p.start + at + size <= p.data.byteLength);
  const need = new Set(['none', 'need', 'on', 'leg', 'set', 'match', 'next', 'last', 'newset', 'leg2', 'leg3', 'leg4', 'leg5', 'leg6', 'leg7']);
  for (const a of beds) for (const b of beds) for (const c of beds) if (a + b + c) need.add('n' + (a + b + c));
  for (let left = 2; left <= 170; left++) if (route(left, 3, 'single') || route(left, 3, 'double')) need.add('n' + left);
  for (const k of need) assert(caller.index[k], 'caller misses ' + k);
  for (const k of ['dart1', 'dart2', 'dart3', 'dart4', 'treble', 'bull', 'miss', 'start', 'oh', 'bust', 'ton', 'max', 'out', 'win', 'level']) assert(effects.index[k], 'no effect ' + k);
  n++;
}
console.log(`${n} turn and sound tests passed`);
process.exit(0);
