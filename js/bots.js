// Characters and the throw simulation. Port of BullioBots; the score follows from where the dart lands.
import { route, isOnDouble, isDouble, value, centerOf, segmentAt } from './core.js';

export const BOTS = [
  {"id": "pip", "name": "Pip", "avg": 30, "style": "beginner", "tagline": "First week with darts", "spread": 22.65, "doubleSpread": 1.15, "swing": 0.12, "wildChance": 0.05, "pressure": 0.0, "streak": 0.0, "lines": {"greeting": ["Which end is the sharp end?", "Hi! I brought snacks."], "maximum": ["WAIT. Was that good?"], "bigVisit": ["Did you see that?!", "I meant that one!"], "poorVisit": ["The wall is winning.", "Closer than yesterday!"], "missedDouble": ["That ring is so thin!", "Doubles are mean."], "bust": ["Oh no, too much!", "Is that allowed?"], "checkout": ["I DID IT!", "Is it over? Did I win?"], "win": ["Best Tuesday ever!"], "lose": ["Again! Again!"], "opponentMaximum": ["Whoa. Teach me."]}},
  {"id": "rascal", "name": "Rascal", "avg": 40, "style": "erratic", "tagline": "Brilliant or terrible, no middle", "spread": 18.14, "doubleSpread": 1.05, "swing": 0.5, "wildChance": 0.12, "pressure": 0.1, "streak": 0.1, "lines": {"greeting": ["Let's make some noise.", "Rules? Loosely."], "maximum": ["HA! Try catching that!"], "bigVisit": ["Pure instinct.", "Didn't even look."], "poorVisit": ["The floor had it coming.", "Warm-up. Still."], "missedDouble": ["Who moved it?", "Rude."], "bust": ["Overcooked it.", "Greedy hands."], "checkout": ["Mine now!", "Snatched it."], "win": ["Keep the change."], "lose": ["I let you have that."], "opponentMaximum": ["Okay, show-off."]}},
  {"id": "otis", "name": "Otis", "avg": 50, "style": "consistent", "tagline": "Slow, steady, still standing", "spread": 15.1, "doubleSpread": 1.0, "swing": 0.04, "wildChance": 0.0, "pressure": 0.0, "streak": 0.0, "lines": {"greeting": ["No hurry.", "Take your time. I will."], "maximum": ["Well now. That's rare."], "bigVisit": ["Tidy.", "That'll do nicely."], "poorVisit": ["Hm.", "Patience."], "missedDouble": ["It'll still be there.", "Next time."], "bust": ["Counted that wrong.", "Happens."], "checkout": ["There we are.", "Slow and steady."], "win": ["Good game. Tea?"], "lose": ["Well played, youngster."], "opponentMaximum": ["Lovely throwing."]}},
  {"id": "minx", "name": "Minx", "avg": 58, "style": "finisher", "tagline": "Give her one dart at a double", "spread": 14.88, "doubleSpread": 0.68, "swing": 0.12, "wildChance": 0.01, "pressure": -0.1, "streak": 0.0, "lines": {"greeting": ["Wake me at forty.", "Do try to be interesting."], "maximum": ["Yes, I can do that too."], "bigVisit": ["Easy.", "If I must."], "poorVisit": ["I was bored.", "Saving it."], "missedDouble": ["That did not happen.", "You saw nothing."], "bust": ["Tsk.", "Unacceptable."], "checkout": ["Straight down.", "One was enough."], "win": ["Naturally."], "lose": ["I wasn't even awake."], "opponentMaximum": ["Cute."]}},
  {"id": "moe", "name": "Big Moe", "avg": 66, "style": "highScorer", "tagline": "All treble twenty, no finish", "spread": 8.7, "doubleSpread": 1.6, "swing": 0.14, "wildChance": 0.01, "pressure": 0.18, "streak": 0.12, "lines": {"greeting": ["Stand back.", "I only aim at treble twenty."], "maximum": ["ONE HUNDRED AND EIGHTY!", "BOOM!"], "bigVisit": ["Heavy!", "Feel that?"], "poorVisit": ["Grrr.", "Board moved."], "missedDouble": ["I HATE that ring.", "Too small! Too small!"], "bust": ["Hit it too hard.", "Argh!"], "checkout": ["FINALLY!", "Got the little thing!"], "win": ["Hammered it!"], "lose": ["My doubles. Always my doubles."], "opponentMaximum": ["Respect."]}},
  {"id": "razor", "name": "Razor", "avg": 75, "style": "aggressive", "tagline": "Goes for the bull every time", "spread": 9.7, "doubleSpread": 1.05, "swing": 0.28, "wildChance": 0.02, "pressure": -0.05, "streak": 0.18, "lines": {"greeting": ["I can smell a finish.", "Harpoon's ready."], "maximum": ["Thar she blows!", "One-eighty. Next."], "bigVisit": ["Blood in the water.", "More."], "poorVisit": ["Shallow.", "I'll come round again."], "missedDouble": ["It wriggled free.", "Snapped too early."], "bust": ["Sailed too close.", "Worth it."], "checkout": ["Landed it.", "Reeled in."], "win": ["Home with the catch."], "lose": ["You got away. Once."], "opponentMaximum": ["Fresh bait."]}},
  {"id": "hoot", "name": "Professor Hoot", "avg": 85, "style": "tactician", "tagline": "Has already done the maths", "spread": 7.6, "doubleSpread": 0.95, "swing": 0.08, "wildChance": 0.004, "pressure": 0.25, "streak": 0.05, "lines": {"greeting": ["Shall we begin the lecture?", "Statistically, I am favoured."], "maximum": ["As calculated.", "The optimal visit."], "bigVisit": ["Within tolerance.", "Precisely."], "poorVisit": ["An outlier.", "Noted."], "missedDouble": ["Improbable.", "I shall revise that."], "bust": ["An arithmetic error. Mine.", "How embarrassing."], "checkout": ["Q.E.D.", "Proof complete."], "win": ["Class dismissed."], "lose": ["Fascinating. Truly."], "opponentMaximum": ["Full marks."]}},
  {"id": "vesper", "name": "Vesper", "avg": 96, "style": "complete", "tagline": "The one nobody wants to draw", "spread": 7.04, "doubleSpread": 0.85, "swing": 0.1, "wildChance": 0.002, "pressure": -0.1, "streak": 0.08, "lines": {"greeting": ["You're brave.", "Let's be quick."], "maximum": ["Again.", "Mm."], "bigVisit": ["Fine.", "Getting warm."], "poorVisit": ["Interesting.", "Enjoy that one."], "missedDouble": ["Once.", "Hm. No."], "bust": ["...", "Don't get used to it."], "checkout": ["Done.", "Thank you for coming."], "win": ["Next."], "lose": ["Remember this. I will."], "opponentMaximum": ["Good. Finally."]}},
];
export const STYLE = { beginner: 'beginner', erratic: 'erratic', consistent: 'consistent', finisher: 'finisher', highScorer: 'high scorer', aggressive: 'aggressive', tactician: 'tactician', complete: 'complete' };
export const botBy = id => BOTS.find(b => b.id === id);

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
