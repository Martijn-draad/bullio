// Runs the rear camera and feeds frames to the vision worker.
const video = document.createElement('video'); // stays in the page, or iOS pauses it
video.muted = true; video.playsInline = true; video.setAttribute('playsinline', ''); video.className = 'grab'; video.setAttribute('aria-hidden', 'true');
const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true });

export const camera = {
  access: 'unknown', status: 'searching', cal: null, size: { w: 1080, h: 1920 }, stream: null,
  onchange() {}, onevent() {},
  wanted: false, busy: false, last: 0,

  async start() {
    if (this.wanted) return;
    this.wanted = true;
    if (!navigator.mediaDevices?.getUserMedia) { this.access = 'insecure'; this.wanted = false; return this.onchange(); }
    this.access = 'asking'; this.onchange();
    let stream;
    try {
      stream = this.sim ? await this.sim() : await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
    } catch (e) {
      this.wanted = false; this.access = e.name === 'NotAllowedError' ? 'denied' : 'unavailable';
      return this.onchange();
    }
    if (!this.wanted || this.stream) return stream.getTracks().forEach(t => t.stop()); // stopped while iOS was asking
    this.stream = stream; this.access = 'granted'; this.last = 0; this.busy = false;
    stream.getVideoTracks()[0].onended = () => { this.stop(); this.start(); };
    if (!video.isConnected) document.body.append(video);
    video.srcObject = stream;
    video.play().catch(() => {});
    this.send('restart');
    this.onchange();
    this.loop();
  },
  stop() {
    this.wanted = false;
    this.stream?.getTracks().forEach(t => { t.onended = null; t.stop(); });
    this.stream = null; video.srcObject = null;
    if (this.access === 'granted') this.access = 'unknown';
  },
  loop() {
    if (!this.stream) return;
    requestAnimationFrame(() => this.loop());
    // Ten frames a second is plenty and keeps the phone cool. Searching costs more, so it runs slower.
    const now = performance.now();
    if (this.busy || now - this.last < (this.cal ? 95 : 400) || video.readyState < 2 || !video.videoWidth) return;
    this.last = now;
    const w = video.videoWidth, h = video.videoHeight;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; this.size = { w, h }; this.cal = null; this.onchange(); }
    ctx.drawImage(video, 0, 0, w, h);
    const { data } = ctx.getImageData(0, 0, w, h);
    this.busy = true;
    worker.postMessage({ t: 'frame', width: w, height: h, buffer: data.buffer }, [data.buffer]);
  },
  send(t) { worker.postMessage({ t }); },
  /** Compares from the current board on. The board must be empty. */
  restart() { this.send('restart'); },
  /** The player entered the dart that couldn't be read. */
  keep() { this.send('keep'); },
  searchAgain() { this.cal = null; this.status = 'searching'; this.send('anew'); this.onchange(); },
  /** The player tapped the real 20, this many beds clockwise from the found one. */
  turn(beds) { worker.postMessage({ t: 'turn', beds }); },
  useHandles(points) { worker.postMessage({ t: 'handles', points, width: this.size.w, height: this.size.h }); },
};

const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
worker.onmessage = ({ data: m }) => {
  if (m.t === 'cal') { camera.cal = m.cal; camera.status = 'settling'; return camera.onchange(); }
  camera.busy = false;
  if (!camera.stream) return;
  let changed = camera.status !== m.status;
  camera.status = m.status;
  for (const e of m.events) {
    if (e.t === 'found') { camera.cal = e.cal; changed = true; }
    if (e.t === 'lost') { camera.cal = null; changed = true; }
    camera.onevent(e);
  }
  if (changed) camera.onchange();
};
// iOS cuts the camera when the app goes to the background.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { camera.paused = camera.wanted; camera.stop(); }
  else if (camera.paused) { camera.paused = false; camera.start(); }
});
