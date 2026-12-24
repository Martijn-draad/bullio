// Board geometry, x01 rules and checkouts. Port of BullioCore.
// A segment is its label: "20", "D20", "T20", "25", "Bull" or "Miss".
export const ORDER = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
export const R = { bull: 6.35, outer: 15.9, t0: 99, t1: 107, d0: 162, d1: 170, board: 225.5 };
const EDGES = [R.bull, R.outer, R.t0, R.t1, R.d0, R.d1];
const RAD = Math.PI / 180;

export const polar = (r, deg) => ({ x: Math.sin(deg * RAD) * r, y: Math.cos(deg * RAD) * r });
export const clock = p => { const a = Math.atan2(p.x, p.y) / RAD; return a < 0 ? a + 360 : a; };
export function segmentAt(p) {
  const r = Math.hypot(p.x, p.y);
  if (r <= R.bull) return 'Bull';
  if (r <= R.outer) return '25';
  if (r > R.d1) return 'Miss';
  const n = ORDER[Math.floor((clock(p) + 9) / 18) % 20];
  return (r > R.d0 ? 'D' : r > R.t0 && r <= R.t1 ? 'T' : '') + n;
}
export const numberOf = s => s === 'Bull' ? 25 : s === 'Miss' ? 0 : +s.replace(/\D/g, '');
export const value = s => s === 'Bull' ? 50 : s === 'Miss' ? 0 : numberOf(s) * (s[0] === 'D' ? 2 : s[0] === 'T' ? 3 : 1);
export const isDouble = s => s === 'Bull' || s[0] === 'D';
export const spoken = s => s === 'Bull' ? 'Bullseye' : s === '25' ? 'Outer bull' : s === 'Miss' ? 'Miss'
  : (s[0] === 'D' ? 'Double ' : s[0] === 'T' ? 'Treble ' : 'Single ') + numberOf(s);
export function centerOf(s) {
  if (s === 'Bull' || s === '25') return { x: 0, y: 0 };
  if (s === 'Miss') return { x: 0, y: 200 };
  return polar(s[0] === 'D' ? 166 : s[0] === 'T' ? 103 : 134, ORDER.indexOf(numberOf(s)) * 18);
}
export function wireDistance(p) {
  const r = Math.hypot(p.x, p.y);
  let best = Math.min(...EDGES.map(e => Math.abs(e - r)));
  if (r > R.outer && r <= R.d1) {
    const w = (clock(p) + 9) % 18;
    best = Math.min(best, r * Math.sin(Math.min(w, 18 - w) * RAD));
  }
  return best;
}

// MARK: Checkouts. Routes are searched, so they are always legal; weights encode preference.
const DOUBLE_COST = { 20: 0, 16: .2, 18: .9, 12: 1, 10: 1.1, 8: .9, 4: 1.4, 6: 1.5, 14: 1.5, 2: 2, 11: 2.2, 19: 2.4, 17: 2.4, 13: 2.4, 15: 2.4, 9: 2.4, 7: 2.6, 5: 2.6, 3: 3, 1: 3.4 };
const TREBLE_COST = { 20: 1, 19: 1.2, 18: 1.5, 17: 1.7, 16: 2, 15: 2.2, 14: 2.4, 13: 2.6, 12: 2.7, 11: 2.8, 10: 2.8, 9: 3, 8: 3, 7: 3 };
const down = Array.from({ length: 20 }, (_, i) => 20 - i);
const SETUP = [...down.map(n => ['' + n, .6 + (n >= 15 ? 0 : .25)]), ...down.map(n => ['T' + n, TREBLE_COST[n] ?? 3.6]), ['25', 2.6], ['Bull', 4.2]];
const SINGLE_OUT = [...SETUP, ...down.slice().reverse().map(n => ['D' + n, 3.2])];
const TABLE = {};
for (const rule of ['double', 'single']) {
  const targets = rule === 'double' ? SETUP : SINGLE_OUT;
  let prev = {};
  for (let darts = 1; darts <= 3; darts++) {
    const level = { ...prev };
    for (let score = 1; score <= 180; score++) {
      if (darts === 1) {
        if (rule === 'double') {
          if (score === 50) level[score] = { s: ['Bull'], c: 5 };
          else if (score % 2 === 0 && score <= 40) level[score] = { s: ['D' + score / 2], c: DOUBLE_COST[score / 2] };
        } else {
          for (const [s, c] of targets) if (value(s) === score && !(level[score]?.c <= c)) level[score] = { s: [s], c };
        }
        continue;
      }
      if (level[score]) continue; // fewest darts first
      let best;
      for (const [s, c] of targets) {
        const rest = prev[score - value(s)];
        if (rest && (!best || c + rest.c < best.c)) best = { s: [s, ...rest.s], c: c + rest.c };
      }
      if (best) level[score] = best;
    }
    TABLE[rule + darts] = level;
    prev = level;
  }
}
export const route = (score, darts = 3, rule = 'double') => TABLE[rule + darts]?.[score]?.s ?? null;
export const isOnDouble = s => s === 50 || (s % 2 === 0 && s >= 2 && s <= 40);

// MARK: Match
export const sum = v => v.darts.reduce((t, d) => t + value(d.s), 0);
export const left = v => v.bust ? v.start : v.start - sum(v);
export const complete = v => !!(v.bust || v.out || v.darts.length === 3);
export const scored = v => v.bust ? 0 : sum(v);
export const counted = v => v.bust ? 3 : v.darts.length;
export const legsToWin = s => Math.floor(s.legs / 2) + 1;
export const setsToWin = s => Math.floor(s.sets / 2) + 1;

/** The only place where a score changes. Takes darts from any source. */
export class Match {
  /** settings: {start, out:'double'|'single', legs, sets, first:0|1|'random'} */
  constructor(settings, players) {
    const first = players.length === 1 ? 0 : settings.first === 'random' ? +(Math.random() < .5) : settings.first ?? 0;
    this.m = { id: globalThis.crypto.randomUUID(), settings, players, first, at: Date.now(), legs: [], winner: null };
    this.m.legs.push(this.newLeg(0, 0, first));
  }
  static from(m) { const o = Object.create(Match.prototype); o.m = m; return o; }
  newLeg(set, leg, starter) { return { set, leg, starter, winner: null, visits: [{ player: starter, start: this.m.settings.start, darts: [] }] }; }

  get settings() { return this.m.settings; }
  get leg() { return this.m.legs.at(-1); }
  get visit() { return this.leg.visits.at(-1); }
  get player() { return this.visit.player; }
  get finished() { return this.m.winner !== null; }
  get dartsLeft() { return complete(this.visit) ? 0 : 3 - this.visit.darts.length; }
  remaining(p) { const v = this.leg.visits.findLast(v => v.player === p); return v ? left(v) : this.settings.start; }
  legsWon(p) { return this.m.legs.filter(l => l.set === this.leg.set && l.winner === p).length; }
  setsWon(p) {
    const n = {};
    for (const l of this.m.legs) if (l.winner === p) n[l.set] = (n[l.set] || 0) + 1;
    return Object.values(n).filter(x => x >= legsToWin(this.settings)).length;
  }
  route(p) { return this.finished ? null : route(this.remaining(p), p === this.player ? this.dartsLeft : 3, this.settings.out); }
  isMatchLeg(p) { return this.legsWon(p) === legsToWin(this.settings) - 1 && this.setsWon(p) === setsToWin(this.settings) - 1; }

  /** Returns events: {t:'dart'|'bust'|'missedDouble'|'visit'|'checkout'|'leg'|'set'|'match', p, n?} */
  apply(dart) {
    if (this.finished) return [];
    const v = this.visit, p = v.player, before = left(v), dbl = this.settings.out === 'double', ev = [{ t: 'dart', p }];
    v.darts.push(dart);
    const after = before - value(dart.s);
    if (after === 0 && (!dbl || isDouble(dart.s))) v.out = true;
    else if (after <= 0 || (dbl && after === 1)) { v.bust = true; ev.push({ t: 'bust', p }); }
    if (dbl && isOnDouble(before) && before <= 40 && !v.out) ev.push({ t: 'missedDouble', p });
    if (!complete(v)) return ev;
    ev.push({ t: 'visit', p, n: scored(v) });
    if (v.out) {
      this.leg.winner = p;
      ev.push({ t: 'checkout', p, n: v.start });
      return ev.concat(this.finishLeg(p));
    }
    const next = (p + 1) % this.m.players.length;
    this.leg.visits.push({ player: next, start: this.remaining(next), darts: [] });
    return ev;
  }
  finishLeg(p) {
    const ev = [{ t: 'leg', p }], l = this.leg, wonSet = this.legsWon(p) >= legsToWin(this.settings);
    if (wonSet && this.settings.sets > 1) ev.push({ t: 'set', p });
    if (wonSet && this.setsWon(p) >= setsToWin(this.settings)) {
      this.m.winner = p; this.m.end = Date.now();
      ev.push({ t: 'match', p });
      return ev;
    }
    const set = l.set + (wonSet ? 1 : 0), leg = wonSet ? 0 : l.leg + 1;
    this.m.legs.push(this.newLeg(set, leg, (this.m.first + set + leg) % this.m.players.length));
    return ev;
  }
  get canUndo() { return this.m.legs.some(l => l.visits.some(v => v.darts.length)); }
  undo() {
    if (!this.canUndo) return null;
    this.m.winner = null; delete this.m.end;
    if (!this.visit.darts.length) {
      this.leg.visits.pop();
      if (!this.leg.visits.length) this.m.legs.pop();
    }
    const v = this.visit, d = v.darts.pop();
    delete v.bust; delete v.out; this.leg.winner = null;
    return d;
  }
  get lastThrown() {
    for (const l of this.m.legs.slice().reverse()) { const v = l.visits.findLast(v => v.darts.length); if (v) return v; }
    return null;
  }
  /** Replaces a dart of the last thrown visit and replays the rest of that visit. */
  replace(i, dart) {
    const n = this.lastThrown?.darts.length ?? 0, removed = [];
    if (i >= n) return [];
    while (removed.length < n - i) removed.unshift(this.undo());
    removed[0] = dart;
    const p = this.player;
    let ev = [];
    for (const d of removed) if (!this.finished && this.player === p && (!ev.length || this.visit.darts.length)) ev = ev.concat(this.apply(d));
    return ev;
  }
}

export function statsOf(m, p) {
  const visits = m.legs.flatMap(l => l.visits).filter(v => v.player === p && v.darts.length);
  const points = visits.reduce((t, v) => t + scored(v), 0), darts = visits.reduce((t, v) => t + counted(v), 0);
  const won = m.legs.filter(l => l.winner === p), mine = l => l.visits.filter(v => v.player === p).reduce((t, v) => t + counted(v), 0), thrown = visits.flatMap(v => v.darts);
  const chances = visits.filter(v => route(v.start, 3, m.settings.out)).length, outs = visits.filter(v => v.out);
  return { points, darts, chances, outs: outs.length, avg: darts ? points * 3 / darts : null,
    bestOut: Math.max(0, ...outs.map(v => v.start)), best: Math.max(0, ...visits.map(scored)),
    n180: visits.filter(v => scored(v) === 180).length, n100: visits.filter(v => scored(v) >= 100).length,
    n140: visits.filter(v => scored(v) >= 140).length, legs: won.length, played: m.legs.filter(l => l.winner !== null).length, bestLeg: won.length ? Math.min(...won.map(mine)) : null,
    doubles: m.settings.out === 'double' ? outs.length : 0, bulls: thrown.filter(d => d.s === 'Bull').length };
}
