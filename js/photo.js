// Lets someone place their photo in the round avatar. The result is a small square JPEG.
const SIZE = 320;
export async function load(file) {
  const img = new Image();
  try { await new Promise((ok, fail) => { img.onload = ok; img.onerror = fail; img.src = URL.createObjectURL(file); }); } catch { URL.revokeObjectURL(img.src); throw new Error('This file can’t be opened as a photo. Try a JPEG or PNG.'); }
  return img;
}
export class Cropper {
  constructor(canvas, img, slider) {
    Object.assign(this, { canvas, img, slider, touches: new Map() });
    canvas.width = canvas.height = SIZE * 2;
    const { naturalWidth: w, naturalHeight: h } = img;
    this.fit = 1 / Math.max(w, h); this.cover = 1 / Math.min(w, h); // canvas is one unit wide
    this.k = this.cover; this.x = .5; this.y = .5;
    // Faces are usually in the upper part of a portrait photo.
    if (h > w) this.y = Math.min(h * this.k / 2, .5 + (h * this.k - 1) * .25);
    slider.min = 0; slider.max = 1; slider.step = .001; slider.value = this.toSlider(this.k);
    slider.oninput = () => this.zoom(this.fit * (this.cover * 4 / this.fit) ** slider.value);
    canvas.onpointerdown = e => { canvas.setPointerCapture(e.pointerId); this.touches.set(e.pointerId, e); };
    canvas.onpointermove = e => this.move(e);
    canvas.onpointerup = canvas.onpointercancel = e => this.touches.delete(e.pointerId);
    this.draw();
  }
  toSlider(k) { return Math.log(k / this.fit) / Math.log(this.cover * 4 / this.fit); }
  zoom(k) { k = Math.max(this.fit, Math.min(this.cover * 4, k)); const f = k / this.k; this.k = k; this.x = .5 + (this.x - .5) * f; this.y = .5 + (this.y - .5) * f; this.draw(); }
  move(e) {
    const old = this.touches.get(e.pointerId);
    if (!old) return;
    const w = this.canvas.getBoundingClientRect().width, other = [...this.touches.values()].find(t => t.pointerId !== e.pointerId), n = this.touches.size;
    this.x += (e.clientX - old.clientX) / w / n; this.y += (e.clientY - old.clientY) / w / n;
    this.touches.set(e.pointerId, e);
    if (other) { const d = t => Math.hypot(t.clientX - other.clientX, t.clientY - other.clientY); this.zoom(this.k * d(e) / Math.max(1, d(old))); this.slider.value = this.toSlider(this.k); }
    this.draw();
  }
  paint(c) {
    const s = c.canvas.width, w = this.img.naturalWidth * this.k, h = this.img.naturalHeight * this.k;
    const hold = (v, size) => size >= 1 ? Math.min(size / 2, Math.max(1 - size / 2, v)) : .5; // never past the edge of the photo
    this.x = hold(this.x, w); this.y = hold(this.y, h);
    c.fillStyle = '#2a2e33'; c.fillRect(0, 0, s, s); c.imageSmoothingQuality = 'high';
    c.drawImage(this.img, (this.x - w / 2) * s, (this.y - h / 2) * s, w * s, h * s);
  }
  draw() { this.paint(this.canvas.getContext('2d')); }
  result() { const c = document.createElement('canvas'); c.width = c.height = SIZE; this.paint(c.getContext('2d')); return c.toDataURL('image/jpeg', .85); }
}
