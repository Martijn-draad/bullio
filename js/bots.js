// Characters and the throw simulation. Port of BullioBots; the score follows from where the dart lands.
import { route, isOnDouble, isDouble, value, centerOf, segmentAt } from './core.js';

import { BOTS } from './roster.js';
import { OWN } from './own.js';
export { BOTS };
export const STYLE = { beginner: 'beginner', erratic: 'erratic', consistent: 'consistent', finisher: 'finisher', highScorer: 'high scorer', aggressive: 'aggressive', tactician: 'tactician', complete: 'complete' };
export const botBy = id => BOTS.find(b => b.id === id) ?? ownBy(id);

// Your own bot. Port of OwnBot.swift: his id holds the goals, so a saved match can always go on.
export { OWN };
const near = v => Math.min(OWN.max, Math.max(OWN.min, Math.round(v / OWN.step) * OWN.step));
export const isOwn = id => String(id).startsWith('own-');
export const newOwn = avg => ({ name: OWN.name, goal: avg == null ? 45 : near(avg + 5), focus: 'doubles', shirt: 'lime' });
export function ownBot({ name, goal, focus, shirt }) {
  const { spreads, title, ...f } = OWN.focus.find(f => f.id === focus);
  return { ...f, id: `own-${goal}-${focus}-${shirt}`, img: `coach-${shirt}`, name, avg: goal, note: `${goal} avg, ${title.toLowerCase()}`, spread: spreads[(goal - OWN.min) / OWN.step], lines: OWN.lines };
}
function ownBy(id) {
  const [own, avg, focus, shirt, more] = String(id).split('-'), goal = +avg;
  if (own !== 'own' || more != null || near(goal) !== goal || !OWN.focus.some(f => f.id === focus) || !OWN.shirts.some(s => s.id === shirt)) return;
  return ownBot({ name: OWN.name, goal, focus, shirt });
}
/** The name of a bot's pictures. */
export const imgOf = id => botBy(id)?.img ?? id;

const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());

export class BotBrain {
  constructor(bot) { this.bot = bot; this.form = 0; this.off = { x: 0, y: 0 }; this.hot = false; }
  throwDart(m) {
    const b = this.bot, p = m.player, c = { left: m.remaining(p), darts: m.dartsLeft, rule: m.settings.out, other: m.m.players.length > 1 ? m.remaining(1 - p) : null };
    if (c.darts === 3) {
      this.form = .45 * this.form + .9 * gauss();
      this.off = { x: gauss() * b.spread * .25, y: gauss() * b.spread * .25 };
      this.hot = false;
    }
    const target = chooseTarget(c, b.style);
    let spread = b.spread * Math.exp(this.form * b.swing);
    if (value(target) === c.left && (c.rule === 'single' || isDouble(target))) {
      spread *= b.doubleSpread;
      if (m.isMatchLeg(p) || (c.other && route(c.other, 3, c.rule))) spread *= 1 + b.pressure;
    }
    if (this.hot) spread *= 1 - b.streak;
    if (Math.random() < b.wildChance) spread *= 2.6;
    const aim = centerOf(target), pos = { x: aim.x + this.off.x + gauss() * spread * .94, y: aim.y + this.off.y + gauss() * spread * 1.06 }, s = segmentAt(pos);
    this.hot = s[0] === 'T';
    return { s, p: pos };
  }
}

export function chooseTarget(c, style) {
  const r = route(c.left, c.darts, c.rule), dbl = c.rule === 'double';
  if (r) {
    // With one dart left on 50 most players lay up, unless the opponent is about to finish.
    if (c.left === 50 && c.darts === 1 && dbl && style !== 'aggressive' && style !== 'complete' && (c.other ?? 501) > 80) return '10';
    if (style === 'aggressive' && c.darts >= 2 && dbl) {
      const setup = c.left - 50;
      if (setup >= 15 && setup <= 20) return '' + setup;
      if (setup > 40 && setup % 3 === 0 && setup / 3 >= 17 && setup / 3 <= 20) return 'T' + setup / 3;
    }
    return r[0];
  }
  if (c.left > 230) return 'T20';
  // No finish this visit: score, but leave something good for the next one.
  const cares = style === 'beginner' || style === 'erratic' ? .4 : 1;
  const utility = left => {
    if (left < (dbl ? 2 : 1)) return -500;
    if (!route(left, 3, c.rule)) return -left * .5 - 20 * cares;
    return -left * .5 + (isOnDouble(left) && left <= 40 ? ({ 40: 14, 32: 15, 36: 11, 24: 10, 16: 9 })[left] ?? 5 : 0) * cares;
  };
  let best = '1', top = -Infinity;
  for (let n = 1; n <= 20; n++) {
    const single = utility(c.left - n), treble = .3 * utility(c.left - 3 * n) + .7 * single + .4 * n;
    if (single > top) { top = single; best = '' + n; }
    if (treble > top) { top = treble; best = 'T' + n; }
  }
  return best;
}
