import { Scene } from './scene.js';
import { centerOf } from '../js/core.js';
export function install(camera) {
  const scene = new Scene(), c = document.createElement('canvas'); c.width = scene.width; c.height = scene.height;
  const ctx = c.getContext('2d'); let img = null, n = 0;
  const draw = () => { const f = scene.render(++n); img = new ImageData(f.px, f.width, f.height); };
  draw(); setInterval(() => ctx.putImageData(img, 0, 0), 60);
  camera.sim = async () => c.captureStream(20);
  window.sim = {
    scene, camera,
    dart(s, p) { scene.darts.push({ tip: p ?? centerOf(s) }); draw(); },
    clear() { scene.darts = []; draw(); },
  };
}
