import { Match, value, spoken, left, sum, complete, scored, statsOf, legsToWin, segmentAt, polar, R } from './core.js';
import { BOTS, STYLE, botBy } from './bots.js';
import { HANDLES, apply, fromHandles } from './vision.js';
import { camera } from './camera.js';
import { Session } from './session.js';
import { boardSVG, tapped } from './board.js';
import { setSound, unlock, play } from './sound.js';

const $ = (s, root = document) => root.querySelector(s);
const app = $('#app'), sheet = $('#sheet');
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const one = n => n == null ? '–' : n.toFixed(1);
const AVATARS = ['bear', 'rabbit', 'dog', 'penguin', 'koala', 'frog', 'panda', 'tiger', 'wolf', 'lion', 'dragon'];

// MARK: Storage. Everything stays on this phone.
const KEY = 'bullio';
const db = Object.assign({ me: null, friend: '', history: [], active: null, input: 'camera', sound: true, setup: { mode: 'bot', bot: 'otis', start: 501, out: 'double', legs: 3, sets: 1, first: 0 } }, (() => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } })());
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) { console.warn('Could not save', e); } };
setSound(db.sound);
// A bot can get a new name in an update; saved matches follow.
for (const m of [db.active, ...db.history]) for (const p of m?.players ?? []) if (p.bot) p.name = botBy(p.bot)?.name ?? p.name;

// MARK: Pieces
const ICON = {
  x: '<path d="M6 6l12 12M18 6L6 18"/>', undo: '<path d="M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3"/>',
  sound: '<path d="M4 9v6h4l5 4V5L8 9zM16.5 8.5a5 5 0 010 7M19 6a9 9 0 010 12"/>', mute: '<path d="M4 9v6h4l5 4V5L8 9zM17 9l5 6M22 9l-5 6"/>',
  camera: '<path d="M3 8V5a2 2 0 012-2h3M16 3h3a2 2 0 012 2v3M21 16v3a2 2 0 01-2 2h-3M8 21H5a2 2 0 01-2-2v-3"/><circle cx="12" cy="12" r="3.5"/>',
  pad: '<path d="M4 4h4v4H4zM10 4h4v4h-4zM16 4h4v4h-4zM4 10h4v4H4zM10 10h4v4h-4zM16 10h4v4h-4zM4 16h4v4H4zM10 16h4v4h-4zM16 16h4v4h-4z" fill="currentColor" stroke="none"/>',
  board: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>', back: '<path d="M15 5l-7 7 7 7"/>', again: '<path d="M19 12a7 7 0 11-2.5-5.4M17 2v5h-5"/>',
};
const icon = n => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;
const face = (key, cls = '') => `<img class="face ${cls}" src="img/${key}.png" alt="">`;
const choice = (name, options, now) => `<div class="choice" role="group">${options.map(([v, t]) => `<button data-act="set" data-k="${name}" data-v="${v}" aria-pressed="${String(v) === String(now)}">${esc(t)}</button>`).join('')}</div>`;
/** Only touches the page when something changed, so taps and video are never interrupted. */
const put = (el, html) => { if (el.html !== html) { el.html = html; el.innerHTML = html; } };

let screen = 'home', session = null, result = null, ring = '', lastPlayer = null;
function go(name) {
  screen = name; app.html = null; app.innerHTML = ''; app.className = name;
  if (name !== 'match') { session?.stop(); session = null; wake(false); }
  render(); scrollTo(0, 0);
}
function render() {
  if (!db.me) screen = app.className = 'player';
  if (screen === 'match') return renderMatch();
  const old = $('.bots', app)?.scrollLeft;
  put(app, ({ home, player, setup, result: resultScreen })[screen]());
  const row = $('.bots', app), chosen = $('.bots [aria-pressed=true]', app);
  if (row) row.scrollLeft = old || (chosen ? chosen.offsetLeft - (row.clientWidth - chosen.offsetWidth) / 2 : 0);
}

// MARK: Player, home, setup, result
let draft = { name: db.me?.name ?? '', avatar: db.me?.avatar ?? 'bear' };
const player = () => `<div class="page">
  <h1 class="brand">BULLIO</h1>
  <h2>Who is throwing?</h2>
  <label class="field">Name<input id="name" maxlength="14" autocomplete="nickname" enterkeyhint="done" value="${esc(draft.name)}"></label>
  <div class="avatars">${AVATARS.map(a => `<button data-act="avatar" data-v="${a}" aria-pressed="${a === draft.avatar}" aria-label="${a}">${face(a)}</button>`).join('')}</div>
  <button class="primary" data-act="saveMe">${db.me ? 'Save' : 'Let’s play'}</button></div>`;

function home() {
  const a = db.active && Match.from(db.active), h = db.history, me = totals();
  return `<div class="page">
  <button class="me" data-act="go" data-v="player" aria-label="Change player">${face(db.me.avatar)}<b>${esc(db.me.name)}</b></button>
  <button class="play" data-act="go" data-v="setup"><strong>Play</strong><span>501 against bots or friends</span>${boardSVG()}</button>
  ${a ? `<button class="row resume" data-act="resume"><span><b>Continue your match</b><small>${a.m.players.map((p, i) => `${esc(p.name)} ${a.remaining(i)}`).join(', ')}</small></span>${icon('again')}</button>` : ''}
  <h2>Challenge a bot</h2>
  <div class="bots">${BOTS.map(b => `<button data-act="challenge" data-v="${b.id}">${face(b.id)}<b>${b.name.replace('Professor ', '')}</b><small>${b.avg} avg</small></button>`).join('')}</div>
  <h2>Your numbers</h2>
  ${h.length ? `<div class="numbers">${[[one(me.avg), 'Average'], [me.chances ? Math.round(me.outs / me.chances * 100) + '%' : '–', 'Checkout'], [me.n180, '180s']].map(([n, t]) => `<div><strong>${n}</strong><small>${t}</small></div>`).join('')}</div>` : '<p class="soft">Play a match and your average, checkouts and 180s appear here.</p>'}
  ${h.length ? `<h2>Recent matches</h2>${h.slice(0, 8).map(m => {
    const o = m.players[1], won = m.winner === 0;
    return `<div class="row">${face(o ? o.bot ?? o.avatar : m.players[0].avatar)}<span><b>${esc(o?.name ?? 'Practice')}</b><small>${m.settings.start}, ${new Date(m.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}</small></span><span class="end"><strong class="${won ? 'won' : ''}">${o ? m.score.join('–') : one(m.stats[0].avg)}</strong><small>${o ? `${won ? 'Won' : 'Lost'}, avg ${one(m.stats[0].avg)}` : 'average'}</small></span></div>`;
  }).join('')}` : ''}</div>`;
}
function totals() {
  const t = { points: 0, darts: 0, outs: 0, chances: 0, n180: 0 };
  for (const m of db.history) for (const k in t) t[k] += m.stats[0][k];
  return { ...t, avg: t.darts ? t.points * 3 / t.darts : null };
}
function setup() {
  const s = db.setup, b = botBy(s.bot), other = s.mode === 'bot' ? b.name : db.friend || 'Friend';
  const step = (k, title, note, min, max) => `<div class="step"><span><b>${title}</b><small>${note}</small></span><button data-act="step" data-k="${k}" data-v="-2" ${s[k] <= min ? 'disabled' : ''} aria-label="Fewer ${k}">−</button><button data-act="step" data-k="${k}" data-v="2" ${s[k] >= max ? 'disabled' : ''} aria-label="More ${k}">+</button></div>`;
  return `<div class="page"><button class="iconbtn" data-act="go" data-v="home" aria-label="Back">${icon('back')}</button>
  ${choice('mode', [['bot', 'Bot'], ['friend', 'Friend'], ['practice', 'Practice']], s.mode)}
  ${s.mode === 'bot' ? `<div class="hero"><img src="img/${b.id}-smug.png" alt=""><div><h1>${b.name}</h1><b class="won">${b.avg} average, ${STYLE[b.style]}</b><p>${b.tagline}</p></div></div>
  <div class="bots small">${BOTS.map(x => `<button data-act="set" data-k="bot" data-v="${x.id}" aria-pressed="${x.id === s.bot}" aria-label="${x.name}">${face(x.id)}<b>${x.avg}</b></button>`).join('')}</div>` : ''}
  ${s.mode === 'friend' ? `<label class="field">Your friend’s name<input id="friend" maxlength="14" autocomplete="off" enterkeyhint="done" value="${esc(db.friend)}"></label>` : ''}
  <h3>Start score</h3>${choice('start', [[501, '501'], [301, '301']], s.start)}
  <h3>Finish</h3>${choice('out', [['double', 'Double out'], ['single', 'Single out']], s.out)}
  ${s.mode === 'practice' ? '' : `<h3>Match length</h3>
  ${step('legs', s.legs === 1 ? 'Single leg' : `Best of ${s.legs} legs`, `First to ${legsToWin(s)}`, 1, 11)}
  ${step('sets', s.sets === 1 ? 'No sets' : `Best of ${s.sets} sets`, s.sets === 1 ? 'Tap plus to play sets' : `First to ${(s.sets + 1) / 2}`, 1, 7)}
  <h3>Who throws first</h3>${choice('first', [[0, 'You'], [1, other], ['random', 'Random']], s.first)}`}
  <h3>Scoring</h3>${choice('input', [['camera', 'Camera'], ['pad', 'By hand']], db.input === 'camera' ? 'camera' : 'pad')}
  <p class="soft">${db.input === 'camera' ? 'Put the phone on a stand 1 to 1.5 metres from the board, a little to one side. You can switch during the match.' : 'Tap each dart on the pad or on a board. You can switch during the match.'}</p>
  <button class="primary" data-act="start">Start match</button></div>`;
}
function resultScreen() {
  const m = result, solo = m.players.length === 1, w = m.winner, bot = m.players.find(p => p.bot);
  const rows = [['Average', s => one(s.avg)], ['Best visit', s => s.best], ['100 and up', s => s.n100], ['180s', s => s.n180], ['Best finish', s => s.bestOut || '–']];
  return `<div class="page">${bot ? `<img class="bust" src="img/${bot.bot}-${w === 0 ? 'sad' : 'happy'}.png" alt="">` : ''}
  <h1 class="huge">${solo ? 'Leg done' : w === 0 ? 'You won' : `${esc(m.players[w].name)} won`}</h1>
  ${solo ? '' : `<p class="final">${m.score.join('–')}</p>`}
  <table><thead><tr><th></th>${m.players.map(p => `<th scope="col">${esc(p.name)}</th>`).join('')}</tr></thead><tbody>${rows.map(([t, f]) => `<tr><th scope="row">${t}</th>${m.stats.map(s => `<td>${f(s)}</td>`).join('')}</tr>`).join('')}</tbody></table>
  <button class="primary" data-act="start">Play again</button><button class="secondary" data-act="go" data-v="home">Done</button></div>`;
}

// MARK: Match
function openMatch(match) {
  unlock();
  screen = 'match'; app.html = null; app.className = 'match'; lastPlayer = null; ring = '';
  app.innerHTML = `<header id="top"></header><section id="score"><div id="panels"></div><div id="moment" aria-live="polite"></div></section>
  <section id="dock"><div id="tabs"></div><div id="cam" hidden><button class="window" data-act="aim" aria-label="Live camera. Tap to align the board."><video muted playsinline autoplay></video><svg class="rings"></svg></button><div id="panel" aria-live="polite"></div></div><div id="pane"></div></section>`;
  session?.stop();
  db.active = match.m; save();
  session = new Session(match, {
    render: () => screen === 'match' && renderMatch(), input: () => db.input,
    save: () => { db.active = session.e.finished ? db.active : session.e.m; save(); },
    finish: () => { result = session.summary(); db.history.unshift(result); db.history.length = Math.min(db.history.length, 200); db.active = null; save(); if (result.winner === 0 && result.players[1]) play('win'); go('result'); },
  });
  camera.onchange = () => { if (session) renderMatch(); renderAim(); };
  if (db.input === 'camera') camera.start();
  wake(true);
  session.begin();
}
function startMatch() {
  const s = db.setup, players = [{ name: db.me.name, avatar: db.me.avatar }];
  if (s.mode === 'bot') players.push({ name: botBy(s.bot).name, bot: s.bot });
  if (s.mode === 'friend') players.push({ name: db.friend || 'Friend', avatar: db.me.avatar === 'rabbit' ? 'bear' : 'rabbit' });
  const { start, out, legs, sets, first } = s, solo = s.mode === 'practice';
  openMatch(new Match({ start, out, legs: solo ? 1 : legs, sets: solo ? 1 : sets, first }, players));
}
function renderMatch() {
  const e = session.e, s = e.settings, solo = e.m.players.length === 1;
  const title = solo ? 'Practice' : s.sets > 1 ? `Set ${e.leg.set + 1}, leg ${e.leg.leg + 1}` : s.legs === 1 ? 'Single leg' : `Leg ${e.leg.leg + 1}, first to ${legsToWin(s)}`;
  put($('#top'), `<button class="iconbtn" data-act="leave" aria-label="Leave match">${icon('x')}</button><div><b>${title}</b><small>${s.start}, ${s.out} out</small></div><button class="iconbtn" data-act="sound" aria-label="${db.sound ? 'Mute' : 'Turn sound on'}">${icon(db.sound ? 'sound' : 'mute')}</button>`);
  put($('#panels'), e.m.players.map((_, i) => panel(i)).join(''));
  const m = session.moment;
  put($('#moment'), m ? `<div class="${m.t === 'bust' ? 'bad' : m.t === 'max' || m.n >= 100 && m.t === 'out' ? 'gold' : ''}"><strong>${m.t === 'max' ? 180 : m.t === 'bust' ? 'Bust' : m.n}</strong>${({ max: 'Maximum!', bust: 'Score goes back', out: m.n >= 100 ? 'What a finish!' : 'Game shot!' })[m.t] ?? ''}</div>` : '');
  renderDock();
}
function panel(i) {
  const e = session.e, p = e.m.players[i], active = e.finished ? e.m.winner === i : e.player === i, st = statsOf(e.m, i), solo = e.m.players.length === 1;
  const recent = e.leg.visits.filter(v => v.player === i && complete(v)).slice(-4).reverse();
  let darts = '';
  if (active) {
    const v = e.finished ? e.lastThrown : e.visit, route = e.route(i) ?? [];
    darts = `<div class="darts">${[0, 1, 2].map(k => {
      const d = v.darts[k], hint = !d && route[k - v.darts.length];
      return `<button data-act="fix" data-v="${k}" class="${d ? 'thrown' : ''}" ${d && !session.botTurn && !e.finished ? '' : 'disabled'} aria-pressed="${session.correcting === k}" aria-label="${d ? `Dart ${k + 1}, ${spoken(d.s)}. Tap to correct.` : hint ? 'Aim at ' + spoken(hint) : `Dart ${k + 1} not thrown`}">${d?.s ?? (hint || '')}</button>`;
    }).join('')}<output>${v.darts.length ? sum(v) : ''}</output></div>`;
  }
  return `<div class="panel ${active ? 'active' : ''}"><div class="who">${face(p.bot ?? p.avatar)}<b>${esc(p.name)}</b><em class="mini">${e.remaining(i)}</em>${solo ? '' : `${e.settings.sets > 1 ? `<span>Sets <strong>${e.setsWon(i)}</strong></span>` : ''}<span>Legs <strong>${e.legsWon(i)}</strong></span>`}</div>
  <div class="mid"><strong class="left">${e.remaining(i)}</strong><div class="side"><strong>${one(st.avg)}</strong><small>average</small>${active ? recent.map(v => `<i>${v.bust ? 'Bust' : scored(v)}</i>`).join('') : recent[0] ? `<small><b>${recent[0].bust ? 'Bust' : 'Last ' + scored(recent[0])}</b></small>` : ''}</div></div>${darts}</div>`;
}
function renderDock() {
  const e = session.e, fixing = session.correcting !== null, bot = (session.botTurn && !fixing) || (e.finished && session.bot), mode = db.input;
  $('#tabs').hidden = !!bot || fixing || e.finished;
  put($('#tabs'), [['camera', 'Camera'], ['pad', 'Pad'], ['board', 'Board']].map(([k, t]) => `<button data-act="input" data-v="${k}" aria-pressed="${k === mode}">${icon(k)}${t}</button>`).join(''));
  const cam = !bot && !fixing && mode === 'camera' && !e.finished;
  $('#cam').hidden = !cam; $('#pane').hidden = cam;
  if (cam) {
    const video = $('.window video');
    if (video.srcObject !== camera.stream) { video.srcObject = camera.stream; video.play().catch(() => {}); }
    $('.window').classList.toggle('ready', camera.status === 'ready' && !!camera.stream);
    drawRings($('.window .rings'), camera.cal);
    return put($('#panel'), cameraPanel());
  }
  if (bot) return put($('#pane'), `<div class="stage">${boardSVG(session.botDarts)}<div class="actor">${session.line ? `<q>${session.line}</q>` : ''}<img src="img/${session.bot.id}-${session.mood}.png" alt=""><small>${e.finished ? '' : session.botDarts.length ? 'Throwing' : 'Stepping up'}</small></div></div>`);
  if (e.finished) return put($('#pane'), '');
  if (fixing) return put($('#pane'), `<div class="fixhead"><b>Correct dart ${session.correcting + 1}</b><button data-act="fixCancel">Cancel</button></div>${pad()}`);
  if (mode === 'board') return put($('#pane'), `<div class="boardin"><button class="tap" data-act="board" aria-label="Tap where the dart landed">${boardSVG(e.visit.darts.map(d => d.p), e.route(e.player)?.[0])}</button><div><button data-act="dart" data-v="Miss">Miss</button><button data-act="undo" aria-label="Undo last dart">${icon('undo')}</button></div></div>`);
  put($('#pane'), pad());
}
function pad(undo = true) {
  const key = (t, s, off) => `<button data-act="dart" data-v="${s}" aria-label="${spoken(s)}" ${off ? 'disabled' : ''}>${t}</button>`;
  return `<div class="pad ${ring ? 'ringed' : ''}"><div class="mult"><button data-act="ring" data-v="D" aria-pressed="${ring === 'D'}">Double</button><button data-act="ring" data-v="T" aria-pressed="${ring === 'T'}">Treble</button></div>
  <div class="keys">${Array.from({ length: 20 }, (_, i) => key(i + 1, ring + (i + 1))).join('')}${key('25', ring === 'D' ? 'Bull' : '25', ring === 'T')}</div>
  <div class="last">${key('Bull', 'Bull')}${key('Miss', 'Miss')}${undo ? `<button data-act="undo" aria-label="Undo last dart">${icon('undo')}</button>` : ''}</div></div>`;
}
function cameraPanel() {
  const note = (t, d) => `<h2>${t}</h2><p>${d}</p>`, btn = (t, act, v = '') => `<button class="small" data-act="${act}" data-v="${v}">${t}</button>`, q = session.q, other = btn('Enter score', 'other');
  switch (camera.access) {
    case 'denied': return note('Camera access is off', 'Allow the camera for this site in Safari’s settings, then try again.') + btn('Try again', 'camStart');
    case 'insecure': return note('Camera needs https', 'Open BULLIO with an address that starts with https.');
    case 'unavailable': return note('No camera here', 'The camera is missing or in use by another app.') + btn('Try again', 'camStart');
    case 'granted': break;
    default: return note('Starting the camera', 'Allow access when your phone asks.');
  }
  if (q?.t === 'confirm') return note('Is this right?', 'The dart is close to a wire or partly hidden.') + `<button class="yes" data-act="accept" data-v="${q.d.s}" aria-label="Yes, ${spoken(q.d.s)}">${q.d.s}</button><div class="alts">${q.d.alternatives.map(s => `<button data-act="accept" data-v="${s}" aria-label="${spoken(s)}">${s}</button>`).join('')}</div>` + other;
  if (q?.t === 'unreadable') return note('Couldn’t read that dart', 'Something changed on the board, but the dart isn’t clear.') + btn('Look again', 'retry') + other;
  if (q?.t === 'missing') return note(q.n === 1 ? 'One dart missing' : `${q.n} darts missing`, 'The board is empty, but this visit isn’t complete.') + btn(q.n === 1 ? 'It missed the board' : 'They missed the board', 'misses') + other;
  if (q?.t === 'pull') return note('Pull your darts', 'Scoring continues when the board is empty.') + btn('Board is empty', 'empty') + btn('Undo last dart', 'undo');
  switch (camera.status) {
    case 'searching': return note('Looking for your board', 'Keep the whole board in view, upright and well lit.') + btn('Align by hand', 'aim');
    case 'lost': return note('Board lost', 'The phone or board moved. Point it back at an empty board.') + btn('Align by hand', 'aim');
    case 'settling': return note('Keep it still', 'Taking a picture of the empty board.');
    case 'moving': return note('Hold on', 'Waiting for a clear view of the board.');
  }
  return note('Throw', 'Darts are scored as they land. Tap a dart above to correct it.') + btn('Undo last dart', 'undo');
}

// MARK: Aiming the camera
let handles = null, dragging = null;
function drawRings(svg, cal) {
  const { w, h } = camera.size;
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  if (!cal) return put(svg, '');
  const at = (r, a) => { const b = polar(r, a), p = apply(cal.h, b.x, b.y); return p[0].toFixed(1) + ' ' + p[1].toFixed(1); };
  let d = '';
  for (const r of [R.outer, R.t0, R.t1, R.d0, R.d1]) { for (let a = 0; a < 360; a += 6) d += (a ? 'L' : 'M') + at(r, a); d += 'Z'; }
  for (let i = 0; i < 20; i++) d += `M${at(R.outer, i * 18 + 9)}L${at(R.d1, i * 18 + 9)}`;
  const k = w / 20;
  put(svg, `<path d="${d}"/>` + (handles && svg.closest('#sheet') ? handles.map((p, i) => `<g data-h="${i}"><circle cx="${p.x}" cy="${p.y}" r="${k * 1.6}" class="grip"/><circle cx="${p.x}" cy="${p.y}" r="${k * .6}"/><text x="${p.x}" y="${p.y - k * 1.8}" font-size="${k * 1.4}">${['20', '6', '3', '11'][i]}</text></g>`).join('') : ''));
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
  put($('#aimhead'), `<div><h2>${handles ? 'Drag the four dots' : found ? 'Board found' : 'Looking for your board'}</h2><p>${handles ? 'Place each dot on the outer wire of the double ring, at the middle of its number.' : found ? 'The lines should lie on the wires. Remove all darts before you start.' : 'Show the whole board with the 20 at the top.'}</p></div><button class="iconbtn" data-act="close" aria-label="Close">${icon('x')}</button>`);
  put($('#aimfoot'), handles ? '<button class="secondary" data-act="handCancel">Cancel</button><button class="primary" data-act="handUse">Use this</button>'
    : '<button class="secondary" data-act="hand">Align by hand</button>' + (found ? '<button class="primary" data-act="close">Looks good</button>' : '<button class="secondary" data-act="search">Search again</button>'));
  drawRings($('.rings', sheet), handles ? fromHandles(handles, camera.size.w, camera.size.h) ?? camera.cal : camera.cal);
}
sheet.addEventListener('pointerdown', e => { const g = e.target.closest('[data-h]'); if (g && handles) { dragging = +g.dataset.h; sheet.setPointerCapture(e.pointerId); } });
sheet.addEventListener('pointermove', e => {
  if (dragging === null || !handles) return;
  const p = new DOMPoint(e.clientX, e.clientY).matrixTransform($('.rings', sheet).getScreenCTM().inverse()), { w, h } = camera.size;
  handles[dragging] = { x: Math.max(0, Math.min(w, p.x)), y: Math.max(0, Math.min(h, p.y)) };
  renderAim();
});
for (const t of ['pointerup', 'pointercancel']) sheet.addEventListener(t, () => { dragging = null; });
sheet.addEventListener('close', () => { handles = dragging = null; sheet.innerHTML = ''; sheet.className = ''; });
const openSheet = (cls, html) => { sheet.className = cls; sheet.innerHTML = html; if (!sheet.open) sheet.showModal(); };

// MARK: Actions
const ACTIONS = {
  go: v => { if (v === 'player') draft = { ...db.me }; go(v); },
  avatar: v => { draft.avatar = v; render(); },
  saveMe: () => { const name = draft.name.trim(); if (!name) return $('#name').focus(); db.me = { name, avatar: draft.avatar }; save(); go('home'); },
  challenge: v => { db.setup.mode = 'bot'; db.setup.bot = v; save(); go('setup'); },
  set: (v, k) => { if (k === 'input') db.input = v; else db.setup[k] = /^\d+$/.test(v) ? +v : v; save(); render(); },
  step: (v, k) => { db.setup[k] += +v; save(); render(); },
  start: startMatch,
  resume: () => openMatch(Match.from(db.active)),
  leave: () => {
    if (!session.e.canUndo) { db.active = null; save(); return go('home'); }
    openSheet('ask', '<h2>Leave this match?</h2><p>You can continue a saved match from the home screen.</p><button class="primary" data-act="close">Keep playing</button><button class="secondary" data-act="keep">Save and leave</button><button class="secondary bad" data-act="drop">Delete match</button>');
  },
  keep: () => { sheet.close(); go('home'); },
  drop: () => { sheet.close(); session.stop(); db.active = null; save(); go('home'); },
  sound: () => { db.sound = !db.sound; setSound(db.sound); save(); render(); },
  input: v => { db.input = v; session.q = null; session.pull = false; save(); if (v === 'camera') camera.start(); else camera.stop(); render(); },
  ring: v => { ring = ring === v ? '' : v; if (sheet.className === 'enter') drawEnter(); else render(); },
  dart: v => { ring = ''; if (sheet.open) sheet.close(); session.enter(v); },
  board: (v, k, ev, el) => { const p = tapped($('svg', el), ev); session.enter(segmentAt(p), p); },
  undo: () => session.undo(),
  fix: v => { ring = ''; session.correcting = session.correcting === +v ? null : +v; render(); },
  fixCancel: () => { session.correcting = null; ring = ''; render(); },
  accept: v => { if (session.q?.d) session.accept(v, session.q.d); },
  retry: () => session.retry(), misses: () => session.fillMisses(), empty: () => session.boardEmpty(),
  other: () => { ring = ''; drawEnter(); },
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
const drawEnter = () => openSheet('enter', `<h2>Where did it land?</h2>${pad(false)}<button class="secondary" data-act="close">Cancel</button>`);
document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-act]');
  if (!b || b.disabled) return;
  if (screen === 'match') unlock();
  ACTIONS[b.dataset.act](b.dataset.v, b.dataset.k, ev, b);
});
document.addEventListener('input', e => { if (e.target.id === 'name') draft.name = e.target.value; if (e.target.id === 'friend') { db.friend = e.target.value.trim(); save(); } });
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input')) { e.target.blur(); if (e.target.id === 'name') ACTIONS.saveMe(); } });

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
go('home');
