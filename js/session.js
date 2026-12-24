// Runs one match: feeds darts from any source into the rules and turns events into sound,
// announcements and bot reactions. Port of MatchSession.
import { complete, statsOf, legsToWin } from './core.js';
import { BotBrain, botBy } from './bots.js';
import { camera } from './camera.js';
import { play, call, hush } from './sound.js';

const any = a => a[Math.floor(Math.random() * a.length)];
/** The board sounds different for every kind of hit. */
const landing = s => s === 'Miss' ? 'miss' : s === 'Bull' ? 'bull' : s[0] === 'T' ? 'treble' : 'dart';
/** What the caller says when a leg begins. */
export function opening(e) {
  return e.m.players.every((_, p) => e.isMatchLeg(p)) ? 'last' : e.settings.sets > 1 && e.leg.leg === 0 && e.leg.set > 0 ? 'newset' : ['on', 'leg2', 'leg3', 'leg4', 'leg5', 'leg6', 'leg7'][e.leg.leg] ?? 'next';
}
export class Session {
  constructor(match, hooks) {
    this.e = match; this.h = hooks; // {render, save, finish, input}
    this.brains = match.m.players.map(p => p.bot ? new BotBrain(botBy(p.bot)) : null);
    this.bot = this.brains.find(Boolean)?.bot ?? null;
    Object.assign(this, { moment: null, mood: 'neutral', line: null, throwing: false, q: null, botDarts: [], correcting: null, onBoard: false, leftover: false, filled: 0, run: 0 });
    camera.onevent = e => this.vision(e);
  }
  get prefs() { return this.h.prefs?.() ?? { calls: true, talk: true, caller: true, vibrate: true, pace: 'normal' }; }
  get botTurn() { return !this.e.finished && !!this.brains[this.e.player]; }
  render() { this.h.render(); }
  begin() {
    if (!this.e.canUndo) { play('start'); call(.9, 'on'); }
    if (this.bot && !this.e.canUndo) this.say(this.bot.lines.greeting, 'smug', 2600);
    this.runBot(); this.render();
  }
  stop() { this.stopped = true; if (!this.e.finished) hush(); this.cancel(); clearTimeout(this.mt); clearTimeout(this.lt); camera.onevent = () => {}; camera.stop(); }
  /** Ends the running bot visit and a pending result. */
  cancel() { this.run++; this.throwing = false; clearTimeout(this.ft); }

  enter(s, p) {
    if (this.correcting !== null) return this.correct(this.correcting, { s, p });
    if (this.botTurn || this.e.finished) return;
    if (this.q?.t === 'tap') camera.keep(); // this dart is known now, so the camera must not count it again
    const missing = this.q?.t === 'missing';
    this.q = null;
    this.apply({ s, p });
    if (missing && this.e.visit.darts.length) this.askMissing();
    this.render();
  }
  correct(i, dart) {
    this.correcting = null; this.cancel(); this.moment = null; this.filled = 0;
    const ev = this.e.replace(i, dart);
    if (ev.some(e => e.t === 'visit')) this.ended(ev);
    this.after();
    this.render();
  }
  undo() {
    if (!this.e.canUndo) return;
    this.cancel(); hush();
    const filled = this.filled;
    Object.assign(this, { correcting: null, q: null, leftover: false, filled: 0, moment: null, botDarts: [] });
    // Bot darts are taken back together, so undo always returns to a person's dart.
    while (this.e.canUndo && this.brains[this.e.lastThrown.player]) this.e.undo();
    for (let i = 0; i < Math.max(1, filled); i++) this.e.undo();
    if (filled) this.askMissing(); else if (this.reads && !this.botTurn) this.q = { t: 'tap' };
    this.after(); this.render();
  }
  /** The camera sees the board well enough to count by itself. */
  get reads() { return this.h.input() === 'camera' && !!camera.stream && !['searching', 'lost'].includes(camera.status); }
  apply(dart, quiet) {
    const ev = this.e.apply(dart);
    this.filled = 0;
    if (!quiet) { play(landing(dart.s)); if (this.prefs.vibrate) navigator.vibrate?.(15); }
    if (ev.some(e => e.t === 'visit')) this.ended(ev); else this.present(ev);
    this.after();
  }
  ended(ev) {
    this.present(ev);
    // The next turn starts at once. The camera sees by itself when these darts are gone.
    this.leftover = this.onBoard;
  }
  after() {
    this.h.save();
    if (!this.e.finished) return this.runBot();
    camera.stop(); this.q = null;
    // Recorded a moment later, so the last dart can be seen first.
    this.ft = setTimeout(() => this.h.finish(), 2400);
  }

  async runBot() {
    if (!this.botTurn || this.throwing) return;
    this.throwing = true;
    const run = this.run, p = this.e.player, pace = { relaxed: 1.5, fast: .45 }[this.prefs.pace] ?? 1, wait = ms => new Promise(r => setTimeout(r, ms * pace));
    await wait(this.moment ? 2000 : 900);
    if (run !== this.run) return;
    this.botDarts = []; this.render();
    while (!this.e.finished && this.e.player === p) {
      await wait(650 + Math.random() * 350);
      if (run !== this.run) return;
      const d = this.brains[p].throwDart(this.e);
      this.botDarts.push(d.p);
      const ev = this.e.apply(d);
      play(landing(d.s), .85); this.present(ev); this.h.save(); this.render();
      if (ev.some(e => e.t === 'visit')) break;
    }
    this.throwing = false;
    if (this.e.finished) this.after(); else this.runBot();
    this.render();
  }
  say(lines, mood, ms = 2400) {
    this.line = this.prefs.talk ? any(lines) : null; this.mood = mood;
    clearTimeout(this.lt);
    this.lt = setTimeout(() => { this.line = null; this.mood = 'neutral'; this.render(); }, ms);
  }
  /** After the score, the caller tells the next player what is left when it can be finished. */
  requires() { const e = this.e, n = e.remaining(e.player); return this.prefs.calls && !e.finished && n <= 170 && e.route(e.player) ? [.25, 'need', 'n' + n] : []; }
  present(ev) {
    const has = t => ev.some(e => e.t === t);
    for (const { t, p, n } of ev) {
      const b = this.brains[p]?.bot;
      if (t === 'missedDouble') { if (!has('bust')) play('oh', .8); if (b && Math.random() < .5) this.say(b.lines.missedDouble, 'angry'); }
      else if (t === 'bust') { this.show({ t: 'bust' }); play('bust'); call(.35, 'none', ...this.requires()); if (b) this.say(b.lines.bust, 'sad'); }
      else if (t === 'visit' && !has('checkout') && !has('bust')) {
        call(.3, n ? 'n' + n : 'none', ...this.requires());
        if (n === 180) { this.show({ t: 'max' }); play('max'); } else if (n >= 100) { this.show({ t: 'big', n }); play('ton', n >= 140 ? 1 : .75); } else if (!this.prefs.caller) play('score');
        if (b) {
          if (n === 180) this.say(b.lines.maximum, 'happy');
          else if (n >= Math.max(80, b.avg + 40)) this.say(b.lines.bigVisit, 'smug');
          else if (n < b.avg / 3 && this.e.remaining(p) > 170 && Math.random() < .5) this.say(b.lines.poorVisit, 'sad');
        } else if (n === 180 && this.bot) this.say(this.bot.lines.opponentMaximum, 'shocked');
      }
      else if (t === 'checkout') { this.show({ t: 'out', n }); play(has('match') || n >= 100 ? 'max' : 'out'); call(.35, ...(has('match') ? ['match'] : [has('set') ? 'set' : 'leg', .7, opening(this.e)])); if (b) this.say(b.lines.checkout, 'happy'); }
      else if (t === 'match' && this.bot) this.say(b ? this.bot.lines.win : this.bot.lines.lose, b ? 'happy' : 'sad', 6000);
    }
  }
  show(m) {
    this.moment = m; clearTimeout(this.mt);
    this.mt = setTimeout(() => { this.moment = null; this.render(); }, m.t === 'max' || (m.t === 'out' && m.n >= 100) ? 2400 : 1350);
  }

  // MARK: Camera. It never asks anything: every dart counts at once and the turn passes by itself.
  // A wrong dart is corrected by tapping it, or with undo.
  vision(e) {
    if (this.stopped || this.h.input() !== 'camera' || this.e.finished) return;
    const old = this.leftover; // darts of the turn before are still in the board
    if (e.t === 'removed' || e.t === 'lost') this.onBoard = this.leftover = false; else if (e.t === 'dart' || e.t === 'unreadable') this.onBoard = true;
    if (e.t === 'dart') {
      if (this.botTurn) return;
      this.q = null;
      this.apply({ s: e.d.s, p: e.d.p });
    } else if (e.t === 'unreadable') {
      if (this.botTurn || old) return; // someone is pulling darts
      this.q = { t: 'tap' }; // only a hint, the next dart simply counts
    } else if (e.t === 'removed') {
      if (this.botTurn) return;
      else if (this.e.visit.darts.length) this.fillMisses(3 - this.e.visit.darts.length);
      else if (this.q?.t === 'tap') this.askMissing();
    } else return;
    this.render();
  }
  askMissing() { const n = this.e.visit.darts.length; if (!this.botTurn && !this.e.finished && n < 3) this.q = { t: 'missing', n: 3 - n }; }
  /** The board is empty before three darts were seen: the others missed. One undo takes them back together. */
  fillMisses(n = this.q?.n ?? 0) {
    const p = this.e.player;
    this.q = null;
    let i = 0;
    while (i < n && this.e.player === p && !this.e.finished) { this.apply({ s: 'Miss' }, true); i++; }
    this.filled = i;
    this.render();
  }

  summary() {
    const m = this.e.m, sets = m.settings.sets > 1, tally = p => sets ? this.e.setsWon(p) : m.legs.filter(l => l.winner === p).length;
    return { id: m.id ?? 'web-' + m.end, at: m.end, settings: m.settings, players: m.players, winner: m.winner, score: m.players.map((_, p) => tally(p)), stats: m.players.map((_, p) => statsOf(m, p)) };
  }
}
export { complete, legsToWin };
