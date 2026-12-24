import { Pipeline, fromHandles, refineManual } from './vision.js';
const pipe = new Pipeline();
let latest = null;
onmessage = ({ data: m }) => {
  if (m.t === 'frame') {
    latest = { width: m.width, height: m.height, px: new Uint8ClampedArray(m.buffer) };
    let events = [];
    try { events = pipe.process(latest); } catch (e) { console.error(e); pipe.forget(); }
    postMessage({ t: 'frame', status: pipe.status, events });
  } else if (m.t === 'handles') {
    let c = fromHandles(m.points, m.width, m.height);
    if (!c) return;
    if (latest && latest.width === m.width && latest.height === m.height) c = refineManual(c, latest);
    pipe.use(c);
    postMessage({ t: 'cal', cal: c });
  } else if (m.t === 'turn') {
    const c = pipe.turn(m.beds);
    if (c) postMessage({ t: 'cal', cal: c });
  } else pipe[m.t]?.(); // restart, retry, anew
};
