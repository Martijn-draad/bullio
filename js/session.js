// Runs one match: feeds darts from any source into the rules and turns events into sound,
// announcements and bot reactions. Port of MatchSession.
import { complete, statsOf, legsToWin, centerOf } from './core.js';
import { BotBrain, botBy } from './bots.js';
import { camera } from './camera.js';
import { play, call } from './sound.js';

const any = a => a[Math.floor(Math.random() * a.length)];
export class Session {
  constructor(match, hooks) {
    this.e = match; this.h = hooks; // {render, save, finish, input}
    this.brains = match.m.players.map(p => p.bot ? new BotBrain(botBy(p.bot)) : null);
    this.bot = this.brains.find(Boolean)?.bot ?? null;
    Object.assign(this, { moment: null, mood: 'neutral', line: null, throwing: false, q: null, botDarts: [], landed: [], out: false, correcting: null, pull: false, waiting: [], removedWhileAsking: false, run: 0 });
    camera.onevent = e => this.vision(e);
  }
  get botTurn() { return !this.e.finished && !!this.brains[this.e.player]; }
  get asking() { return this.q?.t === 'confirm' || this.q?.t === 'unreadable'; }
  render() { this.h.render(); }
  begin() { if (this.bot && !this.e.canUndo) this.say(this.bot.lines.greeting, 'smug', 2600); this.runBot(); this.render(); }
  stop() { this.stopped = true; this.cancel(); clearTimeout(this.mt); clearTimeout(this.lt); camera.onevent = () => {}; camera.stop(); }
  /** Ends the running bot visit and a pending result. */
  cancel() { this.run++; this.throwing = false; clearTimeout(this.ft); }

  enter(s, p) {
    if (this.correcting !== null) return this.correct(this.correcting, { s, p });
    if (this.botTurn || this.e.finished) return;
    const answers = this.asking;
    this.q = null;
    this.apply({ s, p });
    if (answers) this.continueReading(); else if (this.out) this.askMissing();
    this.render();
  }
  correct(i, dart) {
    this.correcting = null; this.cancel(); this.moment = null;
    const ev = this.e.replace(i, dart);
    if (ev.some(e => e.t === 'visit')) this.ended(ev);
    this.after();
    this.render();
  }
  undo() {
    if (!this.e.canUndo) return;
    this.cancel();
    Object.assign(this, { correcting: null, q: null, waiting: [], pull: false, removedWhileAsking: false, out: false, moment: null, botDarts: [] });
    // Bot darts are taken back together, so undo always returns to a person's dart.
    while (this.e.canUndo && this.brains[this.e.lastThrown.player]) this.e.undo();
    this.e.undo();
    this.after(); this.render();
  }
  apply(dart) {
    const ev = this.e.apply(dart);
    play('dart'); navigator.vibrate?.(15);
    if (ev.some(e => e.t === 'visit')) this.ended(ev); else this.present(ev);
    this.after();
  }
  ended(ev) {
    this.present(ev);
    this.landed = this.e.lastThrown?.darts.map(d => d.p ?? (d.s === 'Miss' ? null : centerOf(d.s))) ?? [];
    // Only wait for an empty board when the camera can see it and there are darts in it.
    const reads = this.h.input() === 'camera' && camera.stream && !['searching', 'lost'].includes(camera.status), out = this.out;
    this.out = false;
    if (reads && !out) { this.pull = true; this.waiting = []; this.q = { t: 'pull' }; }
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
    const run = this.run, p = this.e.player, wait = ms => new Promise(r => setTimeout(r, ms));
    await wait(this.moment ? 2000 : 900);
    if (run !== this.run) return;
    this.botDarts = []; this.render();
    while (!this.e.finished && this.e.player === p) {
      await wait(650 + Math.random() * 350);
      if (run !== this.run) return;
      const d = this.brains[p].throwDart(this.e);
      this.botDarts.push(d.p);
      const ev = this.e.apply(d);
      play('dart'); this.present(ev); this.h.save(); this.render();
      if (ev.some(e => e.t === 'visit')) break;
    }
    this.throwing = false;
    if (this.e.finished) this.after(); else this.runBot();
    this.render();
  }
  say(lines, mood, ms = 2400) {
    this.line = any(lines); this.mood = mood;
    clearTimeout(this.lt);
    this.lt = setTimeout(() => { this.line = null; this.mood = 'neutral'; this.render(); }, ms);
  }
  present(ev) {
    const has = t => ev.some(e => e.t === t);
    for (const { t, p, n } of ev) {
      const b = this.brains[p]?.bot;
      if (t === 'missedDouble') { if (!has('bust')) play('miss'); if (b && Math.random() < .5) this.say(b.lines.missedDouble, 'angry'); }
      else if (t === 'bust') { this.show({ t: 'bust' }); play('bust'); call('No score'); if (b) this.say(b.lines.bust, 'sad'); }
      else if (t === 'visit' && !has('checkout') && !has('bust')) {
        call(n ? '' + n : 'No score');
        if (n === 180) { this.show({ t: 'max' }); play('big'); } else if (n >= 100) { this.show({ t: 'big', n }); play('ton'); } else play('score');
        if (b) {
          if (n === 180) this.say(b.lines.maximum, 'happy');
          else if (n >= Math.max(80, b.avg + 40)) this.say(b.lines.bigVisit, 'smug');
          else if (n < b.avg / 3 && this.e.remaining(p) > 170 && Math.random() < .5) this.say(b.lines.poorVisit, 'sad');
        } else if (n === 180 && this.bot) this.say(this.bot.lines.opponentMaximum, 'shocked');
      }
      else if (t === 'checkout') { this.show({ t: 'out', n }); play(n >= 100 ? 'big' : 'ton'); call(has('match') ? 'Game shot, and the match' : 'Game shot'); if (b) this.say(b.lines.checkout, 'happy'); }
      else if (t === 'match' && this.bot) this.say(b ? this.bot.lines.win : this.bot.lines.lose, b ? 'happy' : 'sad', 6000);
    }
  }
  show(m) {
    this.moment = m; clearTimeout(this.mt);
    this.mt = setTimeout(() => { this.moment = null; this.render(); }, m.t === 'max' || (m.t === 'out' && m.n >= 100) ? 2400 : 1350);
  }

  // MARK: Camera
  vision(e) {
    if (this.stopped || this.h.input() !== 'camera' || this.e.finished) return;
    if (e.t === 'dart') {
      if (this.botTurn || this.pull || !this.e.dartsLeft) return;
      if (this.asking) { if (this.waiting.length < 2) this.waiting.push(e.d); return; }
      this.consider(e.d);
    } else if (e.t === 'unreadable') {
      if (this.botTurn || this.pull || this.asking) return;
      this.q = { t: 'unreadable' };
    } else if (e.t === 'removed') {
      if (this.asking) { this.removedWhileAsking = true; return; }
      if (this.pull) { this.pull = false; this.q = null; } else this.askMissing();
    } else return;
    this.render();
  }
  askMissing() { const n = this.e.visit.darts.length; if (!this.botTurn && n > 0 && n < 3) this.out = true, this.q = { t: 'missing', n: 3 - n }; }
  consider(d) {
    if (d.level === 'high') this.accept(d.s, d);
    else this.q = d.confidence < .2 ? { t: 'unreadable' } : { t: 'confirm', d };
  }
  /** After an answer: handle darts that arrived in the meantime, then an emptied board. */
  continueReading() {
    if (this.h.input() !== 'camera' || this.botTurn || this.e.finished || this.pull) {
      if (this.removedWhileAsking) { this.removedWhileAsking = this.pull = false; if (this.q?.t === 'pull') this.q = null; }
      return;
    }
    if (this.waiting.length) return this.consider(this.waiting.shift());
    if (this.removedWhileAsking) { this.removedWhileAsking = false; this.askMissing(); }
  }
  accept(s, d) {
    this.q = null; this.out = false;
    this.apply({ s, p: s === d.s ? d.p : undefined });
    this.continueReading();
    this.render();
  }
  retry() { this.q = null; camera.retry(); this.render(); }
  fillMisses() {
    const n = this.q?.n ?? 0, p = this.e.player;
    this.q = null;
    for (let i = 0; i < n && this.e.player === p && !this.e.finished; i++) this.apply({ s: 'Miss' });
    this.pull = false; this.q = null; // these darts are already off the board
    this.render();
  }
  boardEmpty() { this.pull = false; this.q = null; camera.restart(); this.render(); }

  summary() {
    const m = this.e.m, sets = m.settings.sets > 1, tally = p => sets ? this.e.setsWon(p) : m.legs.filter(l => l.winner === p).length;
    return { id: m.id ?? 'web-' + m.end, at: m.end, settings: m.settings, players: m.players, winner: m.winner, score: m.players.map((_, p) => tally(p)), stats: m.players.map((_, p) => statsOf(m, p)) };
  }
}
export { complete, legsToWin };
