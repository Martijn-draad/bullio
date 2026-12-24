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
console.log(`${n} turn tests passed`);
process.exit(0);
