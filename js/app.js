import { Match, value, spoken, left, sum, complete, scored, statsOf, legsToWin, segmentAt, centerOf, polar, R } from './core.js';
import { BOTS, OWN, STYLE, botBy, coachAt, firstGoal, imgOf, isOwn } from './bots.js';
import { HANDLES, apply, fromHandles, inverse, placement } from './vision.js';
import { camera } from './camera.js';
import { Session } from './session.js';
import { boardSVG, tapped } from './board.js';
import { LOGO, MARK } from './logo.js';
import { progress } from './progress.js';
import * as account from './account.js';
import { load, Cropper } from './photo.js';
import { call, setSound, setVolumes, unlock, play } from './sound.js';
import { matchTable } from './export.js';
import { put, enter, leave, ghost, reveal } from './motion.js';

const $ = (s, root = document) => root.querySelector(s);
const app = $('#app'), sheet = $('#sheet');
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const one = n => n == null ? '–' : n.toFixed(1);

// MARK: Storage. Everything stays on this phone.
const KEY = 'bullio';
const db = Object.assign({ me: null, goal: null, friend: '', history: [], active: null, input: 'camera', sound: true, setup: { mode: 'bot', bot: 'otis', start: 501, out: 'double', legs: 3, sets: 1, first: 0 } }, (() => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } })());
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { console.warn('Could not save', e); } };
/** What you can set. Everything here is on the settings screen. Port of AppSettings. */
const PREFS = { volume: 1, effects: 1, caller: true, calls: true, help: true, talk: true, vibrate: true, pace: 'normal', awake: true, film: true };
db.prefs = { ...PREFS, ...db.prefs };
const applySound = () => { setSound(db.sound); setVolumes(db.prefs.volume, db.prefs.effects, db.prefs.caller); };
if (db.input === 'board') db.input = 'camera'; // the board is part of the camera view now
if (db.own) { db.goal = db.own.goal; delete db.own; } // the first version of the Coach
applySound();
for (const m of db.history) m.id ??= 'web-' + m.at; // matches from before accounts
// A bot can get a new name in an update; saved matches follow.
for (const m of [db.active, ...db.history]) for (const p of m?.players ?? []) if (p.bot) p.name = botBy(p.bot)?.name ?? p.name;

// MARK: Pieces
const ICON = {
  x: '<path d="M6 6l12 12M18 6L6 18"/>', undo: '<path d="M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3"/>',
  sound: '<path d="M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 010 7M19 6a9 9 0 010 12"/>', mute: '<path d="M4 9v6h4l5 4V5L8 9zM17 9l5 6M22 9l-5 6"/>',
  camera: '<path d="M3 8V5a2 2 0 012-2h3M16 3h3a2 2 0 012 2v3M21 16v3a2 2 0 01-2 2h-3M8 21H5a2 2 0 01-2-2v-3"/><circle cx="12" cy="12" r="3.5"/>',
  pad: '<path d="M4 4h4v4H4zM10 4h4v4h-4zM16 4h4v4h-4zM4 10h4v4H4zM10 10h4v4h-4zM16 10h4v4h-4zM4 16h4v4H4zM10 16h4v4h-4zM16 16h4v4h-4z" fill="currentColor" stroke="none"/>',
  back: '<path d="M15 5l-7 7 7 7"/>', next: '<path d="M9 5l7 7-7 7"/>', again: '<path d="M19 12a7 7 0 11-2.5-5.4M17 2v5h-5"/>',
};
/** The bar at the bottom. Same tabs as RootView.swift. */
const TABS = {
  home: ['Play', '<path d="M7 4.9v14.2a1.9 1.9 0 0 0 2.9 1.6l11.2-7.1a1.9 1.9 0 0 0 0-3.2L9.9 3.3A1.9 1.9 0 0 0 7 4.9z"/>'],
  stats: ['Stats', '<rect x="3" y="12" width="4.8" height="9" rx="1.4"/><rect x="9.6" y="3" width="4.8" height="18" rx="1.4"/><rect x="16.2" y="8" width="4.8" height="13" rx="1.4"/>'],
  player: ['Profile', '<path fill-rule="evenodd" d="M12 2a10 10 0 100 20 10 10 0 000-20zm0 4.2a3.7 3.7 0 110 7.4 3.7 3.7 0 010-7.4zM5.9 17.6c1.1-1.9 3.4-3 6.1-3s5 1.1 6.1 3a8.3 8.3 0 01-12.2 0z"/>'],
  settings: ['Settings', `<g fill="none" stroke="currentColor"><circle cx="12" cy="12" r="5.6" stroke-width="4.4"/><path stroke-width="3.8" d="${Array.from({ length: 8 }, (_, i) => { const [x, y] = [Math.sin(i * Math.PI / 4), Math.cos(i * Math.PI / 4)]; return `M${12 + x * 7} ${12 + y * 7}L${12 + x * 10.4} ${12 + y * 10.4}`; }).join('')}"/></g>`],
};
const icon = n => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;
const face = key => `<img class="face" src="img/${key}.png" alt="">`;
/** The portrait on a bot card. Same as BotStand.swift. */
const stand = (b, mood) => `<span class="stand"><img data-key="${b.id}" src="img/${imgOf(b.id)}-${mood}.png" alt=""></span>`;
/** Someone's photo, or the first letters of their name. */
const portrait = (name, photo) => photo ? `<img class="face photo" src="${esc(photo)}" alt="">` : `<span class="face letters" aria-hidden="true"><svg viewBox="0 0 100 100"><text x="50" y="68">${esc(initials(name))}</text></svg></span>`;
/** The chosen bot's text in the space of the longest one, so the bubble keeps its height. */
const tallest = (bot, text) => (isOwn(bot.id) ? [...BOTS, bot] : BOTS).map(x => `<span${x === bot ? '' : ' aria-hidden="true"'}>${text(x)}</span>`).join('');
const initials = n => { const w = n.trim().split(/[\s_]+/).filter(Boolean).map(x => [...x]); return (w.length > 1 ? w[0][0] + w.at(-1)[0] : (w[0] ?? ['?']).slice(0, 2).join('')).toUpperCase(); };
/** The first player is always the owner of this phone. */
const faceOf = (p, i) => p.bot ? face(imgOf(p.bot)) : portrait(p.name, i === 0 ? db.me?.photo : null);
const choice = (name, options, now) => `<div class="choice" role="group" data-key="${name}" style="--n:${options.length};--i:${options.findIndex(([v]) => String(v) === String(now))}">${options.map(([v, t]) => `<button data-act="set" data-k="${name}" data-v="${v}" aria-pressed="${String(v) === String(now)}">${esc(t)}</button>`).join('')}</div>`;

let screen = 'home', session = null, result = null, ring = '', lastPlayer = null;
function go(name) {
  if (name === 'setup' && tab()) setupFrom = screen;
  ghost(app);
  screen = name; app.html = null; app.innerHTML = ''; app.className = name;
  if (name !== 'match') { session?.stop(); session = null; wake(false); }
  render(); scrollTo(0, 0);
  enter(app, 10, 280, 70); reveal(app);
}
function render() {
  if (!db.me && !GUEST.includes(screen)) screen = app.className = 'welcome';
  renderNav();
  if (screen === 'match') return renderMatch();
  const first = app.html == null;
  put(app, ({ home, botlist, stats, player, look, settings, setup, result: resultScreen, welcome, register, verify, signin, forgot, reset })[screen]());
  if (first) rollFilm($('.film', app));
}

/** The list of bots belongs to Play. */
const tab = () => screen === 'botlist' ? 'home' : screen === 'look' ? 'player' : screen in TABS ? screen : null;
function renderNav() {
  const now = db.me && tab(), on = !!now;
  $('#nav').hidden = !on;
  document.documentElement.classList.toggle('tabbed', on);
  if (on) put($('#nav'), Object.entries(TABS).map(([id, [name, shape]]) => `<button data-act="go" data-v="${id}" ${id === now ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${shape}</svg>${name}</button>`).join(''));
}

// MARK: Player, home, bots, stats, setup, result
const GUEST = ['welcome', 'player', 'register', 'verify', 'signin', 'forgot', 'reset'];
let draft = { ...db.me }, mail = '', setupFrom = 'home';
const back = to => `<button class="iconbtn" data-act="go" data-v="${to}" aria-label="Back">${icon('back')}</button>`;
/** Top of a screen inside the app: the mark sits in the right corner. */
const bar = (left = '') => `<div class="bar">${left}${MARK}</div>`;
const field = (name, label, attrs = '') => `<label class="field">${label}<input name="${name}" ${attrs}><em data-for="${name}" role="alert"></em></label>`;
const form = (name, title, detail, fields, button, extra = '', from = 'welcome') => `<div class="page">${from === 'player' ? bar(`${back(from)}<h1>${title}</h1>`) : `${back(from)}${LOGO}<h1>${title}</h1>`}<p class="soft">${detail}</p>
  <form data-form="${name}" novalidate>${fields}<p class="problem" role="alert"></p><button class="primary">${button}</button></form>${extra}</div>`;
const link = (t, act, v) => `<button class="link" data-act="${act}" data-v="${v}">${t}</button>`;
const EMAIL = () => field('email', 'Email', `type="email" autocomplete="email" autocapitalize="none" inputmode="email" value="${esc(mail)}"`);
const CODE = field('code', 'Code', 'inputmode="numeric" autocomplete="one-time-code" maxlength="10"');
const welcome = () => `<div class="page hello">${LOGO}
  <div class="crew" aria-hidden="true">${['rascal-smug', 'hoot-smug', 'minx-smug', 'pip-happy', 'moe-smug'].map(k => `<img src="img/${k}.png" alt="">`).join('')}</div>
  <h1 class="slant">Your board.<br>Your rivals.</h1><p class="soft">Play 501 against eight characters or a friend. Point your phone at the board and let it keep score.</p>
  ${account.hasBackend ? `<button class="primary" data-act="go" data-v="register">Create account</button><button class="secondary" data-act="go" data-v="signin">Sign in</button>${link('Play without an account', 'go', 'player')}`
    : '<button class="primary" data-act="go" data-v="player">Create your player</button><p class="soft fine">Your player and matches stay on this phone.</p>'}</div>`;
const photoPick = () => `<div class="pick">${portrait(draft.name || '?', draft.photo)}<label class="secondary filebtn">${draft.photo ? 'Change photo' : 'Add a photo'}<input type="file" accept="image/*" id="photo"></label>${draft.photo ? link('Remove photo', 'noPhoto', '') : ''}</div>`;
const register = () => form('register', 'Create account', 'Your matches follow you to every device.', photoPick() +
  field('username', 'Username', `autocomplete="username" autocapitalize="none" maxlength="16" value="${esc(draft.name ?? '')}"`) + EMAIL() + field('password', 'Password', 'type="password" autocomplete="new-password"'), 'Create account', link('I already have an account', 'go', 'signin'), db.me ? 'settings' : 'welcome');
const verify = () => form('verify', 'Check your email', `We sent a code to ${esc(mail)}.`, CODE, 'Verify email', link('Send a new code', 'resend', ''), 'register');
const signin = () => form('signin', 'Sign in', 'Welcome back to the oche.', EMAIL() + field('password', 'Password', 'type="password" autocomplete="current-password"'), 'Sign in', link('Forgot your password?', 'go', 'forgot'), db.me ? 'settings' : 'welcome');
const forgot = () => form('forgot', 'Reset password', 'We’ll email you a code to choose a new password.', EMAIL(), 'Send code', '', 'signin');
const reset = () => form('reset', 'Reset password', `If ${esc(mail)} has an account, a code is on its way. Enter it with your new password.`, CODE + field('password', 'New password', 'type="password" autocomplete="new-password"'), 'Save new password', '', 'forgot');
const player = () => db.me ? profile() : edit();
/** Name and photo, of a new player or of yourself. */
function edit() {
  const s = account.current();
  return form('player', db.me ? 'Your look' : 'Who is throwing?', s ? esc(s.email) : 'Your player and matches stay on this phone.', photoPick() + field('name', s ? 'Username' : 'Name', `id="name" maxlength="${s ? 16 : 14}" autocomplete="nickname" enterkeyhint="done" value="${esc(draft.name ?? '')}"`), db.me ? 'Save' : 'Start playing',
    '', db.me ? 'player' : 'welcome');
}
const MEDAL = {
  flag: 'M5.5 3h2v18h-2zM8.5 4h10.5l-2.4 4 2.4 4H8.5z', trophy: 'M7 3h10v2h3.5v2.5c0 2.5-1.7 4.2-4 4.5-.8 1.6-2 2.6-3.5 2.9V18h3v2.5H8V18h3v-3.1c-1.5-.3-2.7-1.3-3.5-2.9-2.3-.3-4-2-4-4.5V5H7zM5.5 7v.5c0 1.1.5 1.9 1.5 2.3V7zM17 7v2.8c1-.4 1.5-1.2 1.5-2.3V7z',
  bolt: 'M13.5 2L5 13.5h5.5L9.5 22 19 10h-6z', 'bolt.horizontal': 'M2 14.5L10.5 6l3 5H22l-8.5 7.5-3-5z', flame: 'M12.5 2c.5 3.5 5.5 6 5.5 11.5 0 4.5-2.7 7.5-6 7.5s-6-2.5-6-6.5c0-2.5 1.2-4 2.5-5.5.2 1.5.8 2.3 1.8 2.8C10 8 10.5 4.5 12.5 2z',
  'checkmark.seal': 'M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19zM10.7 16.7L6.5 12.5l1.6-1.6 2.6 2.6 5.2-5.2 1.6 1.6z', star: 'M12 2.5l2.9 6.2 6.6.8-4.9 4.6 1.3 6.6-5.9-3.3-5.9 3.3 1.3-6.6L2.5 9.5l6.6-.8z',
  fish: 'M2 12c2.5-4 6-6 9.5-6 3.2 0 5.6 1.6 7 3.6L22 7v10l-3.5-2.6c-1.4 2-3.8 3.6-7 3.6C8 18 4.5 16 2 12zM7 10.7a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6z', 'chart.line.uptrend.xyaxis': 'M3 3h2v16h16v2H3zM7 14.5l4-4 3 3 4.5-5.5H16V6h6v6h-2V9.5l-5.8 6.8-3.2-3.2L8.4 16z',
  crown: 'M3 18.5L2 7l5.5 4L12 4l4.5 7L22 7l-1 11.5z', hare: 'M3 5l8.5 7L3 19zM12 5l8.5 7-8.5 7z', timer: 'M10 1.5h4v2h-1v1.6a8.5 8.5 0 1 1-2 0V3.5h-1zM11 8v6h5v-2h-3V8z',
  'person.3': 'M12 4a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zM5 7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM19 7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM6.5 19c0-3.5 2.3-6 5.5-6s5.5 2.5 5.5 6zM1 18c0-2.8 1.5-5 4-5 .6 0 1.2.1 1.7.4C5.5 14.6 5 16.2 5 18zM23 18c0-2.8-1.5-5-4-5-.6 0-1.2.1-1.7.4 1.2 1.2 1.7 2.8 1.7 4.6z',
  target: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zM12 5a7 7 0 1 1 0 14 7 7 0 0 1 0-14zM12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z', check: 'M9.5 18.5L3.5 12.5l2-2 4 4 9-9 2 2z', play: 'M7 4v16l13-8z', lock: 'M7 10V8a5 5 0 0 1 10 0v2h1.5v11h-13V10zM9.2 10h5.6V8a2.8 2.8 0 0 0-5.6 0z',
};
const SAME = { 'flag.checkered': 'flag', scope: 'target', 'circle.circle': 'target', 'figure.play': 'play' };
const medal = name => { const k = name.replace('.fill', ''); return `<svg class="glyph" viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" d="${MEDAL[SAME[k] ?? k] ?? MEDAL.star}"/></svg>`; };
const num = n => n.toLocaleString('en-GB'), meter = f => `<span class="meter" aria-hidden="true"><i style="width:${Math.min(1, f) * 100}%"></i></span>`;
/** A twelve sided line, this far from the edge. */
const gon = (inset, rest) => `<path pathLength="12" d="M${Array.from({ length: 12 }, (_, i) => { const a = (i * 30 - 15) * Math.PI / 180, r = (50 - inset) / Math.cos(Math.PI / 12); return `${(50 + r * Math.sin(a)).toFixed(2)} ${(50 - r * Math.cos(a)).toFixed(2)}`; }).join('L')}z" fill="none" ${rest}/>`;
const RING = {
  wire: gon(1.75, 'stroke="var(--muted)" stroke-width="3.5"'), segments: gon(2.5, 'stroke="var(--accent)" stroke-width="5" stroke-dasharray=".5 .5"'),
  double: gon(1.5, 'stroke="var(--accent)" stroke-width="3"') + gon(6.75, 'stroke="var(--text)" stroke-width="2.5"'),
  maximum: gon(2.5, 'stroke="var(--gold)" stroke-width="5"') + gon(2.5, 'stroke="var(--danger)" stroke-width="5" stroke-dasharray="1 2"'),
};
const THEME = { lime: '#bdf23a', ice: '#7fe3ff', ember: '#ffa463', violet: '#c9b0ff', gold: '#f6c64f' };
/** You, with the ring you wear. */
const myself = (frame = db.look?.frame) => RING[frame] ? `<span class="face ringed">${portrait(db.me.name, db.me.photo)}<svg viewBox="0 0 100 100" aria-hidden="true">${RING[frame]}</svg></span>` : portrait(db.me.name, db.me.photo);
const dress = () => { const c = db.look?.theme; if (c && c !== 'lime' && THEME[c]) document.documentElement.style.setProperty('--accent', THEME[c]); else document.documentElement.style.removeProperty('--accent'); };
dress();
const goalRow = g => `<div class="goal${g.done ? ' done' : ''}">${medal(g.done ? 'check' : g.icon)}<div><span><b>${g.title}</b><small>${g.done ? 'Done' : `${num(Math.min(g.value, g.target))} of ${num(g.target)}`}</small></span>${g.done ? '' : meter(g.value / g.target)}</div><em>+${g.xp} XP</em></div>`;
/** Port of ProfileView. */
function profile() {
  const p = progress(db.history), me = totals(), h = db.history, badge = p.rewards.find(r => r.kind === 'badge' && r.key !== 'none' && r.key === db.look?.badge);
  return `<div class="page">${bar('<h1>Profile</h1>')}
  <div class="self">${myself()}<h2>${esc(db.me.name)}</h2>${badge ? `<p class="badge">${medal('star')}${badge.name}</p>` : ''}${meter(p.level.into / p.level.needed)}<p class="split"><b>Level ${p.level.level}</b><span>${num(p.level.into)} of ${num(p.level.needed)} XP</span></p></div>
  <button class="secondary" data-act="go" data-v="look">Change your look</button>
  <div class="numbers">${[[h.length, 'Matches'], [h.filter(m => m.players[1] && m.winner === 0).length, 'Wins'], [one(me.avg), 'Average']].map(([n, t]) => `<div><strong>${n}</strong><small>${t}</small></div>`).join('')}</div>
  <h2>Today’s challenges</h2><div>${p.daily.map(goalRow).join('')}</div>
  <h2>Missions</h2><div>${p.missions.map(goalRow).join('')}</div>
  <div class="head"><h2>Achievements</h2><small>${p.achievements.filter(a => a.done).length} of ${p.achievements.length}</small></div>
  <div class="medals">${p.achievements.map(a => `<div class="${a.done ? 'done' : ''}"><span class="disc">${medal(a.icon)}${!a.done && a.value > 0 ? `<svg viewBox="0 0 100 100" aria-hidden="true">${gon(3, `stroke="var(--gold)" stroke-width="4" stroke-dasharray="${(12 * Math.min(1, a.value / a.target)).toFixed(2)} 12"`)}</svg>` : ''}</span><b>${a.title}</b><small>${a.detail}</small></div>`).join('')}</div>
  <h2>XP history</h2>${p.ledger.length ? `<dl class="facts xp">${p.ledger.slice(-8).reverse().map(x => `<div><dt>${esc(x.note)}</dt><dd>+${x.xp} XP</dd></div>`).join('')}</dl>` : '<p class="soft">Finish a match to earn your first points.</p>'}</div>`;
}
/** Everything that can be unlocked and worn, below your name and photo. */
function look() {
  const p = progress(db.history), now = { frame: 'none', theme: 'lime', badge: 'none', ...db.look };
  const show = r => r.kind === 'frame' ? myself(r.key) : r.kind === 'theme' ? `<span class="disc swatch" style="--c:${THEME[r.key]}"></span>` : `<span class="disc">${medal(r.key === 'none' ? 'target' : 'star')}</span>`;
  const row = (kind, title) => `<h2>${title}</h2><div class="medals wear">${p.rewards.filter(r => r.kind === kind).map(r => `<button data-act="wear" data-k="${kind}" data-v="${r.key}" aria-pressed="${now[kind] === r.key}" ${r.open ? '' : 'disabled'}><span class="shown">${show(r)}${r.open ? '' : medal('lock')}</span><b>${r.name}</b>${r.open ? '' : `<small>${r.need}</small>`}</button>`).join('')}</div>`;
  return edit().replace(/<\/div>$/, `${row('frame', 'Ring')}${row('theme', 'Theme')}${row('badge', 'Badge')}</div>`);
}

// Behind Play three darts make 180, over and over. The film starts and ends in the dark, so it loops unseen.
let film = !matchMedia('(prefers-reduced-motion: reduce)').matches;
/** The picture stays until the film really plays, however long loading takes. */
const filming = on => document.documentElement.classList.toggle('filming', on);
function rollFilm(v) {
  filming(false);
  if (!v) return;
  v.muted = true;
  v.addEventListener('playing', () => filming(true), { once: true });
  v.onerror = () => { film = false; filming(false); v.remove(); };
  // In low power mode a phone only starts a film after a touch.
  v.play().catch(e => { if (e.name === 'NotAllowedError') addEventListener('touchend', () => $('.film', app)?.play().catch(() => {}), { once: true }); });
  // Out of sight it rests, which saves the battery.
  new IntersectionObserver(([e]) => e.isIntersecting ? v.play().catch(() => {}) : v.pause()).observe(v);
}
const botCard = b => `<button data-act="challenge" data-v="${b.id}">${stand(b, 'neutral')}<span class="name"><b class="title">${b.name}</b><strong>${b.avg}</strong><small>avg</small></span></button>`;
function home() {
  const a = db.active && Match.from(db.active), h = db.history, me = totals();
  return `<div class="page">
  <button class="me" data-act="go" data-v="player" aria-label="Your profile">${myself()}<b>${esc(db.me.name)}</b>${MARK}</button>
  <button class="play" data-act="go" data-v="setup">${film && db.prefs.film ? '<video class="film" src="img/board-hero.mp4?4" muted loop playsinline autoplay preload="auto" aria-hidden="true" tabindex="-1"></video>' : ''}<b class="title">Play</b><span class="sub">501 against bots or friends</span></button>
  ${a ? `<button class="row resume" data-act="resume"><span><b>Continue your match</b><small>${a.m.players.map((p, i) => `${esc(p.name)} ${a.remaining(i)}`).join(', ')}</small></span>${icon('again')}</button>` : ''}
  ${section('Challenge a bot', 'All bots', 'botlist')}
  <div class="bots cards">${[...BOTS, coach()].map(botCard).join('')}</div>
  ${section('Recent matches', 'See all', 'stats')}${matches(h.slice(0, 3))}
  ${section('Your numbers', 'Statistics', 'stats')}
  ${numbers(me)}</div>`;
}
/** A title with the way to the tab that shows all of it. */
const section = (title, more, to) => `<div class="head"><h2>${title}</h2><button class="link" data-act="go" data-v="${to}">${more}</button></div>`;
const numbers = me => `<div class="numbers">${[[one(me.avg), 'Average'], [me.chances ? Math.round(me.outs / me.chances * 100) + '%' : '–', 'Checkout'], [me.n180, '180s']].map(([n, t]) => `<div><strong>${n}</strong><small>${t}</small></div>`).join('')}</div>`;
const matches = list => list.length ? list.map(m => {
    const o = m.players[1], won = m.winner === 0;
    return `<div class="row">${o ? faceOf(o, 1) : faceOf(m.players[0], 0)}<span><b>${esc(o?.name ?? 'Practice')}</b><small>${m.settings.start}, ${new Date(m.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</small></span><span class="end"><strong class="${won ? 'won' : ''}">${o ? m.score.join('–') : one(m.stats[0].avg)}</strong><small>${o ? `${won ? 'Won' : 'Lost'}, avg ${one(m.stats[0].avg)}` : 'average'}</small></span></div>`;
  }).join('') : '<p class="soft">Your results show up here after the first one.</p>';
/** Port of BotsView. */
function botlist() {
  return `<div class="page">${bar(back('home') + '<h1>Bots</h1>')}<div class="roster">${coachRow()}</div><div class="bots cards grid">${BOTS.map(botCard).join('')}</div></div>`;
}
/** Port of SettingsView. */
function settings() {
  const s = account.current(), p = db.prefs, n = db.history.length;
  const flip = (k, title, note = '', on = p[k], off = false) => `<button class="opt" role="switch" data-act="pref" data-k="${k}" aria-checked="${!!on}" ${off ? 'disabled' : ''}><span>${title}${note && `<small>${note}</small>`}</span><i></i></button>`;
  const range = (k, title) => { const v = Math.round(p[k] * 100); return `<label class="slide ${db.sound ? '' : 'off'}">${title}<output>${v}%</output><input type="range" min="0" max="100" step="5" value="${v}" data-pref="${k}" style="--at:${v}%" ${db.sound ? '' : 'disabled'}></label>`; };
  return `<div class="page">${bar('<h1>Settings</h1>')}
  <h2>Sound</h2><div class="opts">${flip('sound', 'Sound', '', db.sound)}${range('volume', 'Volume')}${range('effects', 'Sound effects')}${flip('caller', 'Caller', 'Calls the score of every visit', p.caller, !db.sound)}${flip('calls', 'Checkout calls', 'Says what you need when you can finish', p.calls, !db.sound || !p.caller)}</div>
  <button class="secondary" data-act="testSound" ${db.sound ? '' : 'disabled'}>Play a test sound</button>
  <h2>Match</h2><div class="opts">${flip('help', 'Checkout help', 'Shows the darts that finish the leg')}${flip('talk', 'Talking bots', 'Speech bubbles during the match')}${navigator.vibrate ? flip('vibrate', 'Vibrate on every dart') : ''}</div>
  <h3>Bot speed</h3>${choice('pace', [['relaxed', 'Relaxed'], ['normal', 'Normal'], ['fast', 'Fast']], p.pace)}
  <h2>Scoring</h2>${choice('input', [['camera', 'Camera'], ['pad', 'By hand']], db.input === 'camera' ? 'camera' : 'pad')}
  <p class="soft">Try the camera on your own board before a match. Nothing is recorded or sent: every picture is analysed on this phone and then dropped.</p>
  <button class="secondary" data-act="aim">Test the camera</button>
  <h2>Display</h2><div class="opts">${navigator.wakeLock ? flip('awake', 'Keep the screen on', 'During a match') : ''}${flip('film', 'Film behind Play', 'Off saves some battery')}</div>
  <h2>Your data</h2><p class="soft">${n ? `Save ${n === 1 ? 'your match' : `all ${n} matches`} as a table for Numbers or Excel.` : 'Your matches can be saved as a table after the first one.'}</p>
  <button class="secondary" data-act="exportMatches" ${n ? '' : 'disabled'}>Export matches</button><button class="secondary" data-act="restore">Restore default settings</button>
  ${s ? '' : `<button class="link bad" data-act="askErase">Erase player and matches</button>`}
  ${!account.hasBackend ? '' : `<h2>Account</h2>${s ? `<p class="soft">${esc(s.email)}</p><button class="secondary" data-act="signOut">Sign out</button>${link('Delete account', 'askDelete', '')}`
    : `<p class="soft">With an account your matches follow you to every device.</p><button class="secondary" data-act="go" data-v="register">Create account</button>${link('Sign in', 'go', 'signin')}`}`}<p class="problem" role="alert"></p></div>`;
}
/** Through the share sheet of the phone, or as a download where there is none. */
async function exportMatches() {
  const file = new File([matchTable(db.history)], 'bullio-matches.csv', { type: 'text/csv' });
  if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] }).catch(e => { if (e.name !== 'AbortError') throw e; });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
/** Everything you threw, and every match. */
function stats() {
  const h = db.history, me = totals();
  return `<div class="page">${bar('<h1>Statistics</h1>')}
  ${numbers(me)}
  <dl class="facts">${[['Highest visit', me.best || '–'], ['Highest checkout', me.bestOut || '–'], ['Visits of 100+', me.n100], ['Matches played', h.length], ['Matches won', h.filter(m => m.players[1] && m.winner === 0).length]].map(([t, n]) => `<div><dt>${t}</dt><dd>${n}</dd></div>`).join('')}</dl>
  <h2>Match history</h2>${matches(h)}</div>`;
}
function totals() {
  const t = { points: 0, darts: 0, outs: 0, chances: 0, n180: 0, n100: 0 }, high = { best: 0, bestOut: 0 };
  for (const { stats: [s] } of db.history) { for (const k in t) t[k] += s[k] ?? 0; for (const k in high) high[k] = Math.max(high[k], s[k] ?? 0); }
  return { ...t, ...high, avg: t.darts ? t.points * 3 / t.darts : null };
}
/** A length both ways: "First to 3 legs" is the same match as "Best of 5 legs". */
function length(n, unit) {
  const w = (n + 1) / 2, say = (t, k) => `${t} ${k} ${unit}${k === 1 ? '' : 's'}`, both = [say('Best of', n), say('First to', w)];
  return db.setup.count === 'first' ? both.reverse() : both;
}
/** A match is played for legs or for sets. Switching keeps the number; a set is always first to 3 legs. */
function playFor(unit) {
  const s = db.setup;
  if (unit === 'sets' && s.sets === 1) { s.sets = Math.min(13, Math.max(3, s.legs)); s.legs = 5; }
  if (unit === 'legs' && s.sets > 1) { s.legs = s.sets; s.sets = 1; }
}
/** The chosen bot on the edge of the card, talking to you. */
const hero = b => `<div class="hero"><img data-key="${b.img ?? b.id}" src="img/${b.img ?? b.id}-smug.png" alt=""><div><q class="even">${tallest(b, x => esc(x.welcome))}</q>
  <h1 data-key="${b.img ?? b.id}">${b.name}</h1><span class="soft">${b.avg} avg, ${STYLE[b.style]}</span></div></div>`;
/** The Coach plays at the average you set. */
const coach = () => coachAt(db.goal ?? firstGoal(totals().avg));
const chosen = () => isOwn(db.setup.bot) ? coach() : botBy(db.setup.bot) ?? BOTS[0];
/** The Coach with minus and plus. While choosing (`now`) a tap selects him, elsewhere it challenges him. Port of CoachRow. */
function coachRow(now) {
  const c = coach(), on = isOwn(now?.id), step = (by, sign, label, off) => `<button class="round" data-act="goal" data-v="${by}" ${off ? 'disabled' : ''} aria-label="${label} average">${sign}</button>`;
  return `<div class="own"><button data-act="${now ? 'set' : 'challenge'}" data-k="bot" data-v="own-" ${now ? `aria-pressed="${on}"` : ''}><span class="tile"><img src="img/${c.img}-neutral.png" alt=""></span><span><b>${c.name}</b><small class="tick">${c.avg} average</small></span></button>${step(-OWN.step, '−', 'Lower', c.avg <= OWN.min)}${step(OWN.step, '+', 'Higher', c.avg >= OWN.max)}</div>`;
}
function setup() {
  const s = db.setup, b = chosen(), other = s.mode === 'bot' ? b.name : db.friend || 'Friend';
  const step = (k, title, note, min, max) => `<div class="step"><span><b class="tick">${title}</b><small class="tick">${note}</small></span><button data-act="step" data-k="${k}" data-v="-2" ${s[k] <= min ? 'disabled' : ''} aria-label="Fewer ${k}">−</button><button data-act="step" data-k="${k}" data-v="2" ${s[k] >= max ? 'disabled' : ''} aria-label="More ${k}">+</button></div>`;
  return `<div class="page">${bar(back(setupFrom))}
  ${choice('mode', [['bot', 'Bot'], ['friend', 'Friend'], ['practice', 'Practice']], s.mode)}
  ${s.mode === 'bot' ? `<div class="roster">${hero(b)}
  <div class="bots small">${BOTS.map(x => `<button data-act="set" data-k="bot" data-v="${x.id}" aria-pressed="${x.id === s.bot}" aria-label="${x.name}, ${x.avg} average"><span class="tile"><img class="face" src="img/${x.id}-neutral.png" alt=""></span><b>${x.avg}</b></button>`).join('')}</div>${coachRow(b)}</div>` : ''}
  ${s.mode === 'friend' ? `<label class="field">Your friend’s name<input id="friend" maxlength="14" autocomplete="off" enterkeyhint="done" value="${esc(db.friend)}"></label>` : ''}
  <h3>Start score</h3>${choice('start', [[501, '501'], [301, '301'], [101, '101']], s.start)}
  <h3>Finish</h3>${choice('out', [['double', 'Double out'], ['single', 'Single out']], s.out)}
  ${s.mode === 'practice' ? '' : `<h3>Match length</h3>
  ${choice('count', [['first', 'First to'], ['best', 'Best of']], s.count ?? 'best')}
  ${s.sets > 1 ? step('sets', ...length(s.sets, 'set'), 3, 13) : step('legs', ...length(s.legs, 'leg'), 1, 21)}
  ${choice('unit', [['legs', 'Legs'], ['sets', 'Sets']], s.sets > 1 ? 'sets' : 'legs')}
  <h3>Who throws first</h3>${choice('first', [[0, 'You'], [1, other], ['random', 'Random']], s.first)}`}
  <h3>Scoring</h3>${choice('input', [['camera', 'Camera'], ['pad', 'By hand']], db.input === 'camera' ? 'camera' : 'pad')}
  <p class="soft">${db.input === 'camera' ? 'Put the phone on a stand 1 to 1.5 metres from the board, a little to one side. You can switch during the match.' : 'Tap each dart on the pad. You can switch during the match.'}</p>
  <button class="primary" data-act="start">Start match</button></div>`;
}
function resultScreen() {
  const m = result, solo = m.players.length === 1, w = m.winner, bot = m.players.find(p => p.bot);
  const rows = [['Average', s => one(s.avg)], ['Best visit', s => s.best], ['100 and up', s => s.n100], ['180s', s => s.n180], ['Best finish', s => s.bestOut || '–']];
  return `<div class="page">${bar()}${bot ? `<img class="bust" src="img/${imgOf(bot.bot)}-${w === 0 ? 'sad' : 'happy'}.png" alt="">` : ''}
  <h1 class="huge slant">${solo ? 'Leg done' : w === 0 ? 'You won' : `${esc(m.players[w].name)} won`}</h1>
  ${solo ? '' : `<p class="final">${m.score.join('–')}</p>`}
  <table><thead><tr><th></th>${m.players.map(p => `<th scope="col">${esc(p.name)}</th>`).join('')}</tr></thead><tbody>${rows.map(([t, f]) => `<tr><th scope="row">${t}</th>${m.stats.map(s => `<td>${f(s)}</td>`).join('')}</tr>`).join('')}</tbody></table>
  <button class="primary" data-act="start">Play again</button><button class="secondary" data-act="go" data-v="home">Done</button></div>`;
}

// MARK: Match
function openMatch(match) {
  unlock();
  ghost(app);
  screen = 'match'; renderNav(); app.html = null; app.className = 'match'; lastPlayer = null; ring = '';
  app.innerHTML = `<header id="top"></header><section id="score"><div id="panels"></div><div id="moment" aria-live="polite"></div></section>
  <section id="dock"><div id="tabs"></div><div id="cam" hidden><video muted playsinline autoplay aria-hidden="true"></video><button class="tap" data-act="board"></button><div id="panel" aria-live="polite"></div></div><div id="pane"></div></section>`;
  session?.stop();
  db.active = match.m; save();
  session = new Session(match, {
    render: () => screen === 'match' && renderMatch(), input: () => db.input, prefs: () => db.prefs,
    save: () => { db.active = session.e.finished ? db.active : session.e.m; save(); },
    finish: () => { result = session.summary(); db.history.unshift(result); db.history.length = Math.min(db.history.length, 1000); db.active = null; save(); sync(); if (result.winner === 0 && result.players[1]) play('win'); go('result'); },
  });
  camera.onchange = () => { if (session) renderMatch(); renderAim(); };
  if (db.input === 'camera') camera.start();
  wake(db.prefs.awake);
  session.begin();
  scrollTo(0, 0); enter(app, 10, 280, 70);
}
function startMatch() {
  const s = db.setup, players = [{ name: db.me.name }];
  if (s.mode === 'bot') players.push({ name: chosen().name, bot: chosen().id });
  if (s.mode === 'friend') players.push({ name: db.friend || 'Friend' });
  const { start, out, sets, first } = s, legs = sets > 1 ? 5 : s.legs, solo = s.mode === 'practice';
  openMatch(new Match({ start, out, legs: solo ? 1 : legs, sets: solo ? 1 : sets, first }, players));
}
function renderMatch() {
  const e = session.e, s = e.settings, solo = e.m.players.length === 1;
  const title = solo ? 'Practice' : s.sets > 1 ? `Set ${e.leg.set + 1}, leg ${e.leg.leg + 1}` : s.legs === 1 ? 'Single leg' : `Leg ${e.leg.leg + 1}, first to ${legsToWin(s)}`;
  put($('#top'), `<button class="iconbtn" data-act="leave" aria-label="Leave match">${icon('x')}</button><button class="iconbtn" data-act="sound" aria-label="${db.sound ? 'Mute' : 'Turn sound on'}">${icon(db.sound ? 'sound' : 'mute')}</button><div><b>${title}</b><small>${s.start}, ${s.out} out</small></div>${MARK}`);
  put($('#panels'), e.m.players.map((_, i) => panel(i)).join(''));
  const m = session.moment;
  const shown = $('#moment').firstElementChild;
  if (!m && shown && !shown.leaving) { $('#moment').html = ''; leave(shown, 240); }
  put($('#moment'), m ? `<div data-key="${m.t}${m.n ?? ''}" class="${m.t === 'bust' ? 'bad' : m.t === 'max' || m.n >= 100 && m.t === 'out' ? 'gold' : ''}"><strong>${m.t === 'max' ? 180 : m.t === 'bust' ? 'Bust' : m.n}</strong>${({ max: 'Maximum!', bust: 'Score goes back', out: m.n >= 100 ? 'What a finish!' : 'Game shot!' })[m.t] ?? ''}</div>` : '');
  renderDock();
}
function panel(i) {
  const e = session.e, p = e.m.players[i], active = e.finished ? e.m.winner === i : e.player === i, st = statsOf(e.m, i), solo = e.m.players.length === 1;
  const recent = e.leg.visits.filter(v => v.player === i && complete(v)).slice(-4).reverse();
  let darts = '';
  if (active) {
    const v = e.finished ? e.lastThrown : e.visit, route = db.prefs.help && e.route(i) || [];
    darts = `<div class="darts">${[0, 1, 2].map(k => {
      const d = v.darts[k], hint = !d && route[k - v.darts.length];
      return `<button data-act="fix" data-v="${k}" class="${d ? 'thrown' : ''}" ${d && !session.botTurn && !e.finished ? '' : 'disabled'} aria-pressed="${session.correcting === k}" aria-label="${d ? `Dart ${k + 1}, ${spoken(d.s)}. Tap to correct.` : hint ? 'Aim at ' + spoken(hint) : `Dart ${k + 1} not thrown`}">${d?.s ?? (hint || '')}</button>`;
    }).join('')}<output>${v.darts.length ? sum(v) : ''}</output></div>`;
  }
  return `<div class="panel ${active ? 'active' : ''}"><div class="who">${faceOf(p, i)}<b>${esc(p.name)}</b><em class="mini">${e.remaining(i)}</em>${solo ? '' : `${e.settings.sets > 1 ? `<span>Sets <strong>${e.setsWon(i)}</strong></span>` : ''}<span>Legs <strong>${e.legsWon(i)}</strong></span>`}</div>
  <div class="mid"><strong class="left tick">${e.remaining(i)}</strong><div class="side"><strong>${one(st.avg)}</strong><small>average</small>${active ? recent.map(v => `<i>${v.bust ? 'Bust' : scored(v)}</i>`).join('') : recent[0] ? `<small><b>${recent[0].bust ? 'Bust' : 'Last ' + scored(recent[0])}</b></small>` : ''}</div></div>${darts}</div>`;
}
function renderDock() {
  const e = session.e, fixing = session.correcting !== null, bot = (session.botTurn && !fixing) || (e.finished && session.bot), mode = db.input;
  $('#tabs').hidden = !!bot || fixing || e.finished;
  put($('#tabs'), [['camera', 'Camera'], ['pad', 'Pad']].map(([k, t]) => `<button data-act="input" data-v="${k}" aria-pressed="${k === mode}">${icon(k)}${t}</button>`).join(''));
  const cam = !bot && !fixing && mode === 'camera' && !e.finished;
  $('#cam').hidden = !cam; $('#pane').hidden = cam;
  if (cam) {
    const video = $('#cam video'), tap = $('#cam .tap'), open = tappable();
    if (video.srcObject !== camera.stream) { video.srcObject = camera.stream; video.play().catch(() => {}); }
    $('#cam').classList.toggle('live', !!camera.stream);
    $('#cam').classList.toggle('ready', !!camera.stream && camera.status === 'ready');
    tap.disabled = !open; tap.setAttribute('aria-label', open ? 'Tap where the dart landed' : 'Darts on the board');
    put(tap, boardSVG(e.visit.darts.map(where), db.prefs.help && e.route(e.player)?.[0]));
    placeFilm(video, $('svg', tap));
    return put($('#panel'), cameraPanel());
  }
  if (bot) return put($('#pane'), `<div class="stage">${boardSVG(session.botDarts)}<div class="actor">${session.line ? `<q>${session.line}</q>` : ''}<img src="img/${imgOf(session.bot.id)}-${session.mood}.png" alt=""><small>${e.finished ? '' : session.botDarts.length ? 'Throwing' : 'Stepping up'}</small></div></div>`);
  if (e.finished) return put($('#pane'), '');
  if (fixing) return put($('#pane'), `<div class="fixhead"><b>Correct dart ${session.correcting + 1}</b><button data-act="fixCancel">Cancel</button></div>${pad()}`);
  put($('#pane'), pad());
}
function pad() {
  const key = (t, s, off) => `<button data-act="dart" data-v="${s}" aria-label="${spoken(s)}" ${off ? 'disabled' : ''}>${t}</button>`;
  return `<div class="pad ${ring ? 'ringed' : ''}"><div class="mult"><button data-act="ring" data-v="D" aria-pressed="${ring === 'D'}">Double</button><button data-act="ring" data-v="T" aria-pressed="${ring === 'T'}">Treble</button></div>
  <div class="keys">${Array.from({ length: 20 }, (_, i) => key(i + 1, ring + (i + 1))).join('')}${key('25', ring === 'D' ? 'Bull' : '25', ring === 'T')}</div>
  <div class="last">${key('Bull', 'Bull')}${key('Miss', 'Miss')}<button data-act="undo" aria-label="Undo last dart">${icon('undo')}</button></div></div>`;
}
const where = d => d.p ?? (d.s === 'Miss' ? null : centerOf(d.s));
/** The board takes taps while the camera can't read or gives a hint, so no dart is counted twice. */
const tappable = () => !session.botTurn && (camera.access !== 'granted' || !!session.q || ['searching', 'lost'].includes(camera.status));
/** Once the board is found, the filmed board lies exactly behind the drawn one. */
function placeFilm(video, board) {
  const cal = camera.cal;
  video.classList.toggle('placed', !!cal);
  if (!cal) return video.removeAttribute('style');
  const at = (x, y) => apply(cal.h, x, y), c = at(0, 0), r = [[R.d1, 0], [-R.d1, 0], [0, R.d1], [0, -R.d1]].reduce((s, p) => { const q = at(...p); return s + Math.hypot(q[0] - c[0], q[1] - c[1]) / 4; }, 0);
  const b = board.getBoundingClientRect(), o = $('#cam').getBoundingClientRect(), k = Math.min(b.width, b.height) / 400 * R.d1 / r;
  Object.assign(video.style, { width: camera.size.w * k + 'px', height: camera.size.h * k + 'px', left: b.x + b.width / 2 - o.x - c[0] * k + 'px', top: b.y + b.height / 2 - o.y - c[1] * k + 'px' });
}
addEventListener('resize', () => { if (screen === 'match') renderMatch(); });
function cameraPanel() {
  const note = (t, d) => `<h2>${t}</h2><p>${d}</p>`, btn = (t, act, v = '') => `<button class="small" data-act="${act}" data-v="${v}">${t}</button>`, q = session.q;
  const undo = session.e.canUndo ? btn('Undo', 'undo') : '', miss = btn('Miss', 'dart', 'Miss'), hand = `<div class="alts">${miss}${session.e.canUndo ? `<button data-act="undo" aria-label="Undo last dart">${icon('undo')}</button>` : ''}</div>`, view = btn('Camera view', 'aim');
  switch (camera.access) {
    case 'denied': return note('Camera is off', 'Allow it in your browser settings, or tap the board.') + btn('Try again', 'camStart') + hand;
    case 'insecure': return note('Needs https', 'The camera only works on an https address. Tap the board instead.') + hand;
    case 'unavailable': return note('No camera', 'It is missing or in use by another app. Tap the board instead.') + btn('Try again', 'camStart') + hand;
    case 'granted': break;
    default: return note('Starting', 'Allow the camera when your phone asks.');
  }
  if (q?.t === 'tap') return note('Tap your dart', 'Where did it land? Or just throw on.') + hand;
  if (q?.t === 'missing') return note(q.n === 1 ? '1 dart missing' : `${q.n} darts missing`, 'Tap where it landed.') + btn(q.n === 1 ? 'It missed' : 'They missed', 'misses') + undo;
  switch (camera.status) {
    case 'searching': return note('Finding your board', 'Show all of it. From the side is fine.') + view + hand;
    case 'lost': return note('Board lost', 'Point the phone at the empty board again.') + view + hand;
    case 'settling': return note('Keep it still', 'Looking at the empty board.') + view;
    case 'moving': if (!session.e.visit.darts.length) break; // darts are being pulled, nothing to wait for
      return note('Hold on', 'Waiting for a clear view.') + view + undo;
  }
  return `<h2 class="won">Throw</h2><p>Darts land here by themselves.</p>` + view + hand;
}

// MARK: Aiming the camera
let handles = null, dragging = null;
const PLACE = {
  cut: 'The board is partly out of the picture. Move the phone back a little.', far: 'Move the phone closer, about 1 to 1.5 metres from the board.',
  side: 'The phone is too far to the side. Move it more to the front.', front: 'Move the phone a little to one side, so flights don’t hide the points.',
};
function drawRings(svg, cal) {
  const { w, h } = camera.size;
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  if (!cal) return put(svg, '');
  const at = (r, a) => { const b = polar(r, a), p = apply(cal.h, b.x, b.y); return p[0].toFixed(1) + ' ' + p[1].toFixed(1); };
  let d = '';
  for (const r of [R.outer, R.t0, R.t1, R.d0, R.d1]) { for (let a = 0; a < 360; a += 6) d += (a ? 'L' : 'M') + at(r, a); d += 'Z'; }
  for (let i = 0; i < 20; i++) d += `M${at(R.outer, i * 18 + 9)}L${at(R.d1, i * 18 + 9)}`;
  const k = w / 20;
  const aim = svg.closest('#sheet'), top = at(199, 0).split(' ');
  put(svg, `<path d="${d}"/>` + (!aim ? '' : !handles ? `<text x="${top[0]}" y="${top[1]}" dy=".35em" font-size="${k * 1.5}">20</text>` : handles ? handles.map((p, i) => `<g data-h="${i}"><circle cx="${p.x}" cy="${p.y}" r="${k * 1.6}" class="grip"/><circle cx="${p.x}" cy="${p.y}" r="${k * .6}"/><text x="${p.x}" y="${p.y - k * 1.8}" font-size="${k * 1.4}">${['20', '6', '3', '11'][i]}</text></g>`).join('') : ''));
}
function openAim() {
  handles = null;
  sheet.className = 'aim'; sheet.html = null;
  sheet.innerHTML = '<div id="aimhead"></div><div class="picture"><video muted playsinline autoplay></video><svg class="rings"></svg></div><div id="aimfoot"></div>';
  sheet.showModal();
  if (!camera.stream) camera.start();
  renderAim();
}
function renderAim() {
  if (!sheet.open || sheet.className !== 'aim') return;
  const video = $('video', sheet), found = !!camera.cal;
  if (video.srcObject !== camera.stream) { video.srcObject = camera.stream; video.play().catch(() => {}); }
  put($('#aimhead'), `<div><h2>${handles ? 'Drag the four dots' : ['denied', 'insecure', 'unavailable'].includes(camera.access) ? 'Camera is off' : found ? 'Board found' : 'Looking for your board'}</h2><p>${handles ? 'Place each dot on the outer wire of the double ring, at the middle of its number.' : camera.access === 'denied' ? 'Allow it in your browser settings.' : camera.access === 'insecure' ? 'It only works on an https address.' : camera.access === 'unavailable' ? 'It is missing or in use by another app.' : found ? `${PLACE[placement(camera.cal)] ?? 'The phone stands well.'} Is the 20 somewhere else? Tap it. Remove all darts before you start.` : 'Show the whole board, the numbers too. From the side is fine.'}</p></div><button class="iconbtn" data-act="close" aria-label="Close">${icon('x')}</button>`);
  put($('#aimfoot'), handles ? '<button class="secondary" data-act="handCancel">Cancel</button><button class="primary" data-act="handUse">Use this</button>'
    : found ? '<button class="secondary" data-act="search">Search again</button><button class="primary" data-act="close">Looks good</button>' : '<button class="secondary" data-act="hand">Align by hand</button>');
  drawRings($('.rings', sheet), handles ? fromHandles(handles, camera.size.w, camera.size.h) ?? camera.cal : camera.cal);
}
/** A tap on the real 20 turns the board. The colours leave ten possible places. */
sheet.addEventListener('click', e => {
  if (handles || !camera.cal || !e.target.closest('.picture')) return;
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform($('.rings', sheet).getScreenCTM().inverse()), b = apply(inverse(camera.cal.h), p.x, p.y);
  const beds = Math.round(Math.atan2(b[0], b[1]) / (Math.PI / 5)) * 2, r = Math.hypot(b[0], b[1]);
  if (beds && r > 90 && r < 260) camera.turn((beds + 20) % 20);
});
sheet.addEventListener('pointerdown', e => { const g = e.target.closest('[data-h]'); if (g && handles) { dragging = +g.dataset.h; sheet.setPointerCapture(e.pointerId); } });
sheet.addEventListener('pointermove', e => {
  if (dragging === null || !handles) return;
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform($('.rings', sheet).getScreenCTM().inverse()), { w, h } = camera.size;
  handles[dragging] = { x: Math.max(0, Math.min(w, p.x)), y: Math.max(0, Math.min(h, p.y)) };
  renderAim();
});
for (const t of ['pointerup', 'pointercancel']) sheet.addEventListener(t, () => { dragging = null; });
// The sheet keeps its content while it slides away.
sheet.addEventListener('close', () => { handles = dragging = null; if (!session) camera.stop(); setTimeout(() => { if (!sheet.open) { sheet.innerHTML = ''; sheet.className = ''; } }, 320); });
const openSheet = (cls, html) => { sheet.className = cls; sheet.innerHTML = html; if (!sheet.open) sheet.showModal(); };

// MARK: Actions
const ACTIONS = {
  go: v => { if (v === screen && v in TABS) return scrollTo({ top: 0, behavior: 'smooth' }); if (v === 'look' || v === 'player' && tab()) draft = { ...db.me }; if (v === 'welcome') draft = {}; go(v); },
  noPhoto: () => { delete draft.photo; refreshPhoto(); },
  photoDone: () => { draft.photo = cropper.result(); sheet.close(); refreshPhoto(); },
  resend: (v, k, ev, b) => busy(b, async () => { await account.resend(mail); b.textContent = 'Code sent again'; }),
  signOut: (v, k, ev, b) => busy(b, async () => {
    try { await pull(); } catch (e) { if (e.kind !== 'expired') throw e; }
    await account.signOut(); forget();
  }),
  wear: (v, k) => { db.look = { ...db.look, [k]: v }; save(); dress(); render(); },
  askDelete: () => openSheet('ask', '<h2>Delete your account?</h2><p>This removes your account, photo and all matches, everywhere. It can’t be undone.</p><p class="problem" role="alert"></p><button class="primary" data-act="close">Keep my account</button><button class="secondary bad" data-act="deleteAccount">Delete account</button>'),
  deleteAccount: (v, k, ev, b) => busy(b, async () => { await account.deleteAccount(); sheet.close(); forget(); }),
  challenge: v => { db.setup.mode = 'bot'; db.setup.bot = v; save(); go('setup'); },
  set: (v, k) => { if (k === 'input') db.input = v; else if (k === 'pace') db.prefs.pace = v; else if (k === 'unit') playFor(v); else db.setup[k] = /^\d+$/.test(v) ? +v : v; save(); render(); },
  goal: v => { db.goal = coach().avg + +v; if (screen === 'setup') db.setup.bot = 'own-'; save(); render(); },
  pref: (v, k) => { if (k === 'sound') db.sound = !db.sound; else db.prefs[k] = !db.prefs[k]; applySound(); save(); render(); },
  testSound: () => { unlock(); applySound(); play('treble'); play('max'); call(.3, 'n180'); },
  exportMatches: (v, k, ev, b) => busy(b, exportMatches),
  restore: (v, k, ev, b) => { db.prefs = { ...PREFS }; db.sound = true; applySound(); save(); render(); for (const r of document.querySelectorAll('[data-pref]')) { r.value = db.prefs[r.dataset.pref] * 100; slide(r); } b.textContent = 'Settings restored'; setTimeout(() => { b.textContent = 'Restore default settings'; }, 2400); },
  askErase: () => openSheet('ask', '<h2>Erase this player?</h2><p>All matches and statistics are removed from this phone. It can’t be undone.</p><button class="primary" data-act="close">Keep my player</button><button class="secondary bad" data-act="erase">Erase everything</button>'),
  erase: () => { sheet.close(); forget(); },
  step: (v, k) => { db.setup[k] += +v; save(); render(); },
  start: startMatch,
  resume: () => openMatch(Match.from(db.active)),
  leave: () => {
    if (!session.e.canUndo) { db.active = null; save(); return go('home'); }
    openSheet('ask', '<h2>Leave this match?</h2><p>You can continue a saved match from Play.</p><button class="primary" data-act="close">Keep playing</button><button class="secondary" data-act="keep">Save and leave</button><button class="secondary bad" data-act="drop">Delete match</button>');
  },
  keep: () => { sheet.close(); go('home'); },
  drop: () => { sheet.close(); session.stop(); db.active = null; save(); go('home'); },
  sound: () => { db.sound = !db.sound; setSound(db.sound); save(); render(); },
  input: v => { db.input = v; session.q = null; save(); if (v === 'camera') camera.start(); else camera.stop(); render(); },
  ring: v => { ring = ring === v ? '' : v; render(); },
  dart: v => { ring = ''; session.enter(v); },
  board: (v, k, ev, el) => { const p = tapped($('svg', el), ev); session.enter(segmentAt(p), p); },
  undo: () => session.undo(),
  fix: v => { ring = ''; session.correcting = session.correcting === +v ? null : +v; render(); },
  fixCancel: () => { session.correcting = null; ring = ''; render(); },
  misses: () => session.fillMisses(),
  camStart: () => camera.start(), aim: openAim, close: () => sheet.close(),
  search: () => camera.searchAgain(),
  hand: () => {
    const { w, h } = camera.size, r = Math.min(w, h) * .36, c = camera.cal;
    handles = HANDLES.map(p => { if (!c) return { x: w / 2 + p.x / 170 * r, y: h / 2 - p.y / 170 * r }; const q = apply(c.h, p.x, p.y); return { x: q[0], y: q[1] }; });
    renderAim();
  },
  handCancel: () => { handles = null; renderAim(); },
  handUse: () => { camera.useHandles(handles); handles = null; renderAim(); },
};
// MARK: Accounts and photos
let cropper = null;
/** Only the photo changes, so what someone typed in the form stays. */
const refreshPhoto = () => { const el = $('.pick', app); if (el) el.outerHTML = photoPick(); };
const showProblem = (el, text) => { const p = $('.problem', el.closest('form, dialog, .page')); if (p) p.textContent = text; };
/** Runs one request at a time and shows its error next to the button. */
async function busy(button, work) {
  if (button.disabled) return;
  button.disabled = true; showProblem(button, '');
  try { await work(); } catch (e) { if (!e.kind) console.error(e); showProblem(button, e.kind ? e.message : 'Something went wrong. Try again.'); }
  button.disabled = false;
}
/** Sends new matches and gets those from other devices. */
async function pull() {
  if (!account.current()) return;
  const known = new Map(db.history.map(m => [m.id, m]));
  for (const m of await account.syncMatches(db.history)) known.set(m.id, m);
  db.history = [...known.values()].sort((a, b) => b.at - a.at).slice(0, 1000);
  save();
}
const sync = () => pull().then(() => { if (['home', 'botlist', 'stats', 'player'].includes(screen)) render(); }).catch(e => console.warn('Sync later:', e.message));
function forget() { db.look = null; dress(); db.me = db.active = db.goal = null; if (isOwn(db.setup.bot)) db.setup.bot = 'otis'; db.history = []; db.friend = ''; draft = {}; mail = ''; save(); go('welcome'); }
/** After signing in or up: matches of the player on this phone move to the account. */
async function entered() {
  const p = await account.fetchProfile().catch(() => null), photo = draft.photo ?? p?.photo ?? db.me?.photo;
  db.me = { name: p?.username ?? account.current().username ?? draft.name ?? 'Player', ...(photo && { photo }) };
  if (photo && photo !== p?.photo) account.saveProfile({ photo }).catch(e => console.warn('Photo not saved online:', e.message));
  for (const m of db.history) delete m.synced;
  save(); go('home'); sync();
}
const FORMS = {
  async player(f) {
    const name = f.name.trim(), online = !!account.current();
    if (online && (name !== db.me.name || draft.photo !== db.me.photo)) await account.saveProfile({ username: name, photo: draft.photo ?? null });
    const known = !!db.me;
    db.me = { name, ...(draft.photo && { photo: draft.photo }) }; save(); go(known ? 'player' : 'home');
  },
  async register(f) { mail = f.email; draft.name = f.username; if (await account.signUp(f.username, f.email, f.password)) await entered(); else go('verify'); },
  async verify(f) { await account.verifySignUp(mail, f.code); await entered(); },
  async signin(f) {
    mail = f.email;
    try { await account.signIn(f.email, f.password); } catch (e) { if (e.kind !== 'unverified') throw e; await account.resend(mail).catch(() => {}); return go('verify'); }
    draft = {}; await entered();
  },
  async forgot(f) { mail = f.email; await account.forgot(mail); go('reset'); },
  async reset(f) { await account.reset(mail, f.code, f.password); draft = {}; await entered(); },
};
document.addEventListener('submit', ev => {
  const el = ev.target, name = el.dataset.form;
  if (!name) return;
  ev.preventDefault();
  const f = {}; let first = null;
  for (const i of el.querySelectorAll('input[name]')) {
    f[i.name] = i.type === 'password' ? i.value : i.value.trim();
    const check = i.name === 'name' ? (account.current() ? account.problems.username : v => v ? '' : 'Enter your name.') : name === 'signin' && i.name === 'password' ? v => v ? '' : 'Enter your password.' : account.problems[i.name];
    const text = check(f[i.name]);
    $(`[data-for="${i.name}"]`, el).textContent = text; i.setAttribute('aria-invalid', !!text);
    if (text) first ??= i;
  }
  if (first) return first.focus();
  busy($('.primary', el), () => FORMS[name](f));
});
document.addEventListener('change', async ev => {
  const file = ev.target.id === 'photo' && ev.target.files[0];
  if (!file) return;
  const input = ev.target;
  try {
    const img = await load(file);
    openSheet('crop', '<h2>Place your photo</h2><p>Drag to move, pinch or slide to zoom.</p><canvas></canvas><input type="range" aria-label="Zoom"><button class="primary" data-act="photoDone">Use photo</button><button class="secondary" data-act="close">Cancel</button>');
    cropper = new Cropper($('canvas', sheet), img, $('input', sheet));
  } catch (e) { showProblem(input, e.message); }
  input.value = '';
});

document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-act]');
  if (!b || b.disabled) return;
  if (screen === 'match') unlock();
  ACTIONS[b.dataset.act](b.dataset.v, b.dataset.k, ev, b);
});
document.addEventListener('input', e => { if (e.target.getAttribute('aria-invalid') === 'true') { e.target.removeAttribute('aria-invalid'); $('em', e.target.closest('.field')).textContent = ''; } if (e.target.name === 'name' || e.target.name === 'username') { draft.name = e.target.value; if (!draft.photo) refreshLetters(); } if (e.target.name === 'email') mail = e.target.value.trim(); if (e.target.id === 'friend') { db.friend = e.target.value.trim(); save(); } });
const refreshLetters = () => { const t = $('.pick text', app); if (t) t.textContent = initials(draft.name || '?'); };
/** A volume follows the thumb, with a sound at the end to hear it. */
const slide = r => { r.style.setProperty('--at', r.value + '%'); r.closest('.slide').querySelector('output').textContent = r.value + '%'; };
document.addEventListener('input', e => { const k = e.target.dataset?.pref; if (k) { db.prefs[k] = e.target.value / 100; slide(e.target); applySound(); save(); } });
document.addEventListener('change', e => { if (e.target.dataset?.pref) { unlock(); applySound(); play('treble'); } });
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'friend') e.target.blur(); });

// MARK: Phone. It is a scoreboard, so it must not fall asleep between visits.
let lock = null, wantsLock = false;
async function wake(on) {
  wantsLock = on;
  if (!on) { lock?.release().catch(() => {}); lock = null; return; }
  try { lock = await navigator.wakeLock?.request('screen'); } catch {}
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && wantsLock) wake(true); });
navigator.serviceWorker?.register('sw.js').catch(() => {});

// Development only: ?sim replaces the camera with a rendered board. Throw with sim.dart('T20'), sim.clear().
if (new URLSearchParams(location.search).has('sim')) await import('../test/sim.js').then(m => m.install(camera));
// The score font and the bots are there before the first screen, so nothing shifts when they arrive.
for (const b of [...BOTS, coach()]) new Image().src = `img/${imgOf(b.id)}-smug.png`;
await Promise.race([Promise.all(['750 46px Score', '600 expanded 31px Title', 'italic 650 expanded 46px Title'].map(f => document.fonts.load(f))), new Promise(r => setTimeout(r, 800))]).catch(() => {});
go('home');
if (db.me) sync();
