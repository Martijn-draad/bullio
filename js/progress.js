// Level, XP, missions, achievements and daily challenges. Port of BullioProgression: always worked out again from the matches.
import { BOTS } from './roster.js';
import { ACHIEVEMENTS, MISSIONS, CHALLENGES, REWARDS } from './goals.js';

export function levelOf(xp) {
  const cost = l => Math.min(1500, 150 + (l - 1) * 75);
  let level = 1;
  while (xp >= cost(level)) xp -= cost(level++);
  return { level, into: xp, needed: cost(level) };
}

/** What one match counted for the player of this phone. Matches from before this version miss a few numbers. */
function read(m) {
  const s = m.stats[0], solo = !m.players[1], won = !solo && m.winner === 0, sets = m.settings.sets > 1;
  return { ...s, solo, won, bot: m.players[1]?.bot, start: m.settings.start, n140: s.n140 ?? +(s.best >= 140), legs: s.legs ?? (sets ? 0 : m.score[0]), played: s.played ?? (sets ? 1 : m.score.reduce((a, b) => a + b, 0)) };
}
const add = (list, k) => list.reduce((t, m) => t + (m[k] ?? 0), 0), top = (list, k) => Math.max(0, ...list.map(m => m[k] ?? 0));
const METRIC = {
  matches: l => l.length, wins: l => l.filter(m => m.won).length, maximums: l => add(l, 'n180'), visits140: l => add(l, 'n140'), visits100: l => add(l, 'n100'),
  checkouts: l => add(l, 'outs'), highestCheckout: l => top(l, 'bestOut'), legsWon: l => add(l, 'legs'), doublesHit: l => add(l, 'doubles'), bullsHit: l => add(l, 'bulls'), points: l => add(l, 'points'),
  bestAverage: l => Math.floor(top(l.filter(m => m.won && m.start >= 301), 'avg')),
  // Kept as "darts under 60", so that higher is better like everywhere else.
  bestLeg: l => { const n = l.filter(m => m.start === 501 && m.bestLeg).map(m => m.bestLeg); return n.length ? Math.max(0, 60 - Math.min(...n)) : 0; },
  // Only the regulars count. The Coach can be set as easy as you like.
  botsBeaten: l => new Set(l.filter(m => m.won && BOTS.some(b => b.id === m.bot)).map(m => m.bot)).size,
};

export const dayKey = at => { const d = new Date(at), two = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
const M = (1n << 64n) - 1n;
/** Three challenges for a day, the same ones as in the iPhone app: same generator, same shuffle. */
export function challengesOf(day) {
  let state = 1469598103934665603n;
  for (const c of day) state = ((state ^ BigInt(c.charCodeAt(0))) * 1099511628211n) & M;
  const next = () => {
    state = (state + 0x9E3779B97F4A7C15n) & M;
    let z = state;
    z = ((z ^ (z >> 30n)) * 0xBF58476D1CE4E5B9n) & M; z = ((z ^ (z >> 27n)) * 0x94D049BB133111EBn) & M;
    return z ^ (z >> 31n);
  };
  const below = n => { let m = next() * n; const t = ((1n << 64n) - n) % n; while ((m & M) < t) m = next() * n; return Number(m >> 64n); };
  const pool = [...CHALLENGES], used = new Set();
  for (let i = 0; i < pool.length - 1; i++) { const j = i + below(BigInt(pool.length - i)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return pool.filter(c => !used.has(c.metric) && used.add(c.metric)).slice(0, 3);
}

/** Everything the profile shows. `history` is newest first. */
export function progress(history, now = Date.now()) {
  const ledger = [], seen = new Set(), all = [];
  let day = '', today = [], goals = [];
  for (const m of [...history].sort((a, b) => a.at - b.at)) {
    const p = read(m), award = (id, xp, note) => { if (!seen.has(id)) { seen.add(id); ledger.push({ id, xp, note, at: m.at }); } }, key = 'match:' + m.id;
    award(key, p.solo ? 10 : 20 + Math.min(40, p.played * 5), p.solo ? 'Practice leg' : 'Match played');
    if (p.won) { const bot = BOTS.find(b => b.id === p.bot); award(key + ':win', 25 + Math.floor((bot?.avg ?? 45) / 2), bot ? `Beat ${bot.name}` : 'Match won'); }
    if (p.n180) award(key + ':180', 50 * p.n180, p.n180 === 1 ? '180' : `${p.n180} × 180`);
    if (p.bestOut >= 100) award(key + ':checkout', Math.floor(p.bestOut / 2), `${p.bestOut} checkout`);
    all.push(p);
    if (dayKey(m.at) !== day) { day = dayKey(m.at); today = []; goals = challengesOf(day); }
    today.push(p);
    for (const c of goals) if (METRIC[c.metric](today) >= c.goal) award(`daily:${day}:${c.id}`, c.xp, c.title);
    for (const g of MISSIONS) { const v = METRIC[g.metric](all); g.tiers.forEach((t, i) => { if (v >= t) award(`mission:${g.id}:${t}`, g.xp[i], `${g.title}: ${t.toLocaleString('en-GB')}`); }); }
    for (const a of ACHIEVEMENTS) if (!seen.has('achievement:' + a.id) && METRIC[a.metric](all) >= a.goal) award('achievement:' + a.id, a.xp, a.title);
  }
  const here = dayKey(now), current = day === here ? today : [];
  const level = levelOf(ledger.reduce((t, x) => t + x.xp, 0));
  const open = r => r.level ? level.level >= r.level : !r.achievement || seen.has('achievement:' + r.achievement);
  return {
    ledger, level,
    daily: challengesOf(here).map(c => { const value = METRIC[c.metric](current); return { ...c, value, target: c.goal, done: value >= c.goal }; }),
    missions: MISSIONS.map(g => { const value = METRIC[g.metric](all), i = g.tiers.findIndex(t => value < t), k = i < 0 ? g.tiers.length - 1 : i; return { ...g, value, target: g.tiers[k], xp: g.xp[k], done: i < 0 }; }),
    achievements: ACHIEVEMENTS.map(a => ({ ...a, value: METRIC[a.metric](all), target: a.goal, done: seen.has('achievement:' + a.id) })),
    rewards: REWARDS.map(r => ({ ...r, open: open(r), need: r.level ? `Reach level ${r.level}` : ACHIEVEMENTS.find(a => a.id === r.achievement)?.detail })),
  };
}
