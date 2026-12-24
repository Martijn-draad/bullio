// Short generated sounds and a caller. iOS only allows sound after a tap.
let ctx = null, on = true;
export const setSound = v => { on = v; if (!v) window.speechSynthesis?.cancel(); };
export function unlock() {
  try { navigator.audioSession && (navigator.audioSession.type = 'play-and-record'); } catch {}
  ctx ??= new (window.AudioContext || window.webkitAudioContext)();
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
}
function tone(f, at, len, gain = .16, type = 'triangle', to = f) {
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + len);
  o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + len + .02);
}
const SOUNDS = {
  dart: () => { tone(190, 0, .09, .5, 'sine', 70); tone(1400, 0, .025, .05, 'square', 500); },
  score: () => tone(520, .05, .12, .07),
  miss: () => tone(300, .05, .18, .08, 'triangle', 220),
  bust: () => { tone(260, 0, .22, .16, 'sawtooth', 180); tone(180, .18, .34, .16, 'sawtooth', 90); },
  ton: () => [523, 659, 784].forEach((f, i) => tone(f, i * .07, .22)),
  big: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * .09, .45)),
  win: () => [392, 523, 659, 784, 659, 1047].forEach((f, i) => tone(f, i * .12, .4)),
};
export function play(name) { if (on && ctx?.state === 'running') SOUNDS[name](); }
export function call(text) {
  if (!on || !window.speechSynthesis) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-GB'; u.rate = 1.05;
  speechSynthesis.speak(u);
}
