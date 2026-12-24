// Movement: pages update in place, so pictures never reload and things glide instead of jump.
const OUT = 'cubic-bezier(.2, .8, .2, 1)';
const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** Fades in, with a little travel unless the phone asks for less motion. */
export const enter = (el, y = 0, duration = 260, delay = 0) => el.animate({ opacity: [0, 1], ...(y && !calm.matches && { translate: [`0 ${y}px`, '0 0'] }) }, { duration, delay, easing: OUT, fill: 'backwards' });
export function leave(el, duration = 180) {
  el.leaving = true;
  el.animate({ opacity: [getComputedStyle(el).opacity, 0] }, { duration, easing: 'ease-out', fill: 'forwards' }).onfinish = () => el.remove();
}

// MARK: Updating in place
const key = n => n.nodeType !== 1 ? n.nodeName : [n.nodeName, n.id, n.dataset.key, n.dataset.act, n.dataset.act === 'go' ? '' : n.dataset.k, ['set', 'challenge', 'step'].includes(n.dataset.act) && n.dataset.k !== 'mode' ? n.dataset.v : '', n.getAttribute('class')?.split(' ')[0]].join('|');
function morph(from, to, fresh) {
  if (from.nodeType !== 1) { if (from.data !== to.data) { from.data = to.data; if (from.parentElement?.closest('.tick')) enter(from.parentElement, 0, 220); } return; }
  for (const a of [...from.attributes]) if (!to.hasAttribute(a.name)) from.removeAttribute(a.name);
  for (const a of to.attributes) if (from.getAttribute(a.name) !== a.value) from.setAttribute(a.name, a.value);
  children(from, to, fresh);
}
function children(from, to, fresh) {
  let at = from.firstChild;
  for (const want of [...to.childNodes]) {
    let hit = at;
    while (hit && (hit.leaving || key(hit) !== key(want))) hit = hit.nextSibling;
    if (hit) {
      while (at !== hit) { const gone = at; at = at.nextSibling; if (!gone.leaving) gone.remove(); }
      at = hit.nextSibling; morph(hit, want, fresh);
    } else { from.insertBefore(want, at); if (want.nodeType === 1) fresh.push(want); }
  }
  while (at) { const gone = at; at = at.nextSibling; if (!gone.leaving) gone.remove(); }
}
/** Only touches what changed. Blocks of a page that get a new place slide there; new ones fade in. */
export function put(el, html) {
  if (el.html === html) return;
  // Drawings need the browser's own parser: a template would turn their lines into invisible HTML.
  if (el instanceof SVGElement) { el.html = html; el.innerHTML = html; return; }
  const first = el.html == null, next = document.createElement('template');
  el.html = html; next.innerHTML = html;
  if (first) return el.replaceChildren(next.content);
  const blocks = () => el.firstElementChild?.matches('.page') ? [...el.firstElementChild.children] : [];
  const tops = new Map(blocks().map(b => [b, b.getBoundingClientRect().top])), fresh = [];
  children(el, next.content, fresh);
  for (const b of blocks()) for (const a of b.getAnimations()) if (a.id === 'slide') a.cancel();
  if (!calm.matches) for (const [b, top] of blocks().filter(b => tops.has(b)).map(b => [b, b.getBoundingClientRect().top])) {
    const by = tops.get(b) - top;
    if (Math.abs(by) > 1) b.animate({ translate: [`0 ${by}px`, '0 0'] }, { id: 'slide', duration: 420, easing: 'cubic-bezier(.35, 0, .1, 1)' });
  }
  for (const n of fresh) if (!n.closest('svg') || n.nodeName === 'svg') enter(n, n.parentElement?.matches('.page') ? 10 : 0);
}

// MARK: Screens
/** The old screen fades out just before the new one comes in. */
export function ghost(app) {
  if (!app.firstChild) return;
  const g = app.cloneNode(true), rows = app.querySelectorAll('.bots');
  Object.assign(g.style, { position: 'fixed', left: 0, right: 0, top: -scrollY + 'px', pointerEvents: 'none', zIndex: 1 });
  g.inert = true; g.setAttribute('aria-hidden', 'true');
  const films = app.querySelectorAll('video');
  // A copy of a film is empty; the frame that was on screen takes its place.
  g.querySelectorAll('video').forEach((v, i) => {
    const from = films[i], c = document.createElement('canvas');
    if (!v.classList.contains('film') || !document.documentElement.classList.contains('filming')) return v.remove();
    c.className = 'film'; c.width = from.videoWidth; c.height = from.videoHeight; c.getContext('2d').drawImage(from, 0, 0); v.replaceWith(c);
  });
  app.after(g);
  g.querySelectorAll('.bots').forEach((r, i) => { r.scrollLeft = rows[i].scrollLeft; });
  leave(g, 110);
}
/** Blocks below the fold rise in when they scroll into view. They are never hidden beforehand. */
const seen = new IntersectionObserver(list => {
  for (const e of list) if (e.isIntersecting) { seen.unobserve(e.target); if (!e.target.getAnimations().some(a => a.id === 'slide')) enter(e.target, 18, 480); }
});
export function reveal(app) {
  seen.disconnect();
  for (const b of app.querySelectorAll('.page > *')) if (b.getBoundingClientRect().top > innerHeight) seen.observe(b);
}

// MARK: Touch
/** A press sinks in at once and always shows, even on a very quick tap. */
let press = null;
const release = () => {
  const p = press; press = null;
  if (p) setTimeout(() => { p.el.animate(p.up, { duration: 260, easing: OUT }); p.down.cancel(); }, Math.max(0, 90 - (performance.now() - p.at)));
};
document.addEventListener('pointerdown', e => {
  release();
  const el = e.target.closest('button, .filebtn');
  if (!el || el.disabled || el.matches('.tap')) return;
  const w = el.offsetWidth, to = calm.matches ? null : 1 - Math.min(.08, 7 / w), frames = to ? { scale: [1, to] } : { opacity: [1, .7] };
  press = { el, at: performance.now(), up: to ? { scale: [to, 1] } : { opacity: [.7, 1] }, down: el.animate(frames, { duration: 90, easing: 'ease-out', fill: 'forwards' }) };
}, { passive: true });
for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, release, { passive: true });
export const glide = () => calm.matches ? 'auto' : 'smooth';
