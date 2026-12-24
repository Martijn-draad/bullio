// Sound effects, the crowd and the caller. Recorded files, made by tools/sound. iOS only allows sound after a tap.
let ctx = null, on = true, fx = null, talk = null, all = null, soft = null, volume = 1, effects = 1, caller = true, speaking = [], packs = null;
const clips = new Map();
export const setSound = v => { on = v; if (!v) hush(); };
/** From 0 to 1. The effects have their own share of the whole. */
export function setVolumes(v, e, says) {
  volume = v; effects = e; caller = says;
  if (!says) hush();
  if (ctx) { all.gain.setTargetAtTime(v, ctx.currentTime, .02); soft.gain.setTargetAtTime(e, ctx.currentTime, .02); }
}
export function unlock() {
  try { navigator.audioSession && (navigator.audioSession.type = 'play-and-record'); } catch {}
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const even = ctx.createDynamicsCompressor(); even.threshold.value = -10; even.ratio.value = 4; all = ctx.createGain(); all.gain.value = volume; even.connect(all).connect(ctx.destination); soft = ctx.createGain(); soft.gain.value = effects; soft.connect(even);
    fx = ctx.createGain(); fx.connect(soft); talk = ctx.createGain(); talk.connect(even);
    // The short effects are ready before the first dart, a line of the caller is unpacked when it is needed.
    load().then(p => Object.keys(p.effects.index).forEach(k => clip('effects', k))).catch(() => {});
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
}
/** One file with many sounds: the length of the index, the index, then the sounds. */
export function unpack(data) {
  const n = new DataView(data).getUint32(0, true);
  return { data, start: 4 + n, index: JSON.parse(new TextDecoder().decode(new Uint8Array(data, 4, n))) };
}
const get = name => fetch(new URL(`../sound/${name}.bin`, import.meta.url)).then(r => { if (!r.ok) throw Error(r.status); return r.arrayBuffer(); }).then(unpack);
function load() { return packs ??= Promise.all([get('effects'), get('caller')]).then(([effects, caller]) => ({ effects, caller })).catch(e => { packs = null; throw e; }); }
/** Decoded once, then kept. */
function clip(pack, name) {
  const key = pack + name;
  if (!clips.has(key)) clips.set(key, load().then(p => {
    const { data, start, index } = p[pack], [at, size] = index[name];
    return ctx.decodeAudioData(data.slice(start + at, start + at + size));
  }).catch(e => { clips.delete(key); throw e; }));
  return clips.get(key);
}
function run(buffer, to, at, gain = 1) {
  const s = ctx.createBufferSource(), g = ctx.createGain();
  s.buffer = buffer; g.gain.value = gain; s.connect(g).connect(to); s.start(at); return s;
}
const ready = () => on && ctx?.state === 'running';
export function play(name, gain = 1) {
  if (!ready()) return;
  if (name === 'dart') name += 1 + Math.floor(Math.random() * 4);
  const asked = ctx.currentTime;
  // A sound that comes much too late is worse than none.
  clip('effects', name).then(b => { if (ready() && ctx.currentTime - asked < .6) run(b, fx, 0, gain); }).catch(() => {});
}
let turn = 0;
export function hush() { turn++; for (const s of speaking) try { s.stop(); } catch {} speaking = []; }
/** The caller says these lines after each other. A number is a pause in seconds. He never talks through himself. */
export async function call(...lines) {
  if (!ready() || !caller) return;
  hush(); const mine = turn;
  try {
    const parts = await Promise.all(lines.map(l => typeof l === 'number' ? l : clip('caller', l)));
    if (mine !== turn || !ready()) return;
    let at = ctx.currentTime + .02; const begin = at;
    for (const p of parts) if (typeof p === 'number') at += p; else { speaking.push(run(p, talk, at)); at += p.duration; }
    // The hall makes room for him.
    fx.gain.cancelScheduledValues(begin); fx.gain.setTargetAtTime(.5, begin, .05); fx.gain.setTargetAtTime(1, at - .2, .25);
  } catch {}
}
