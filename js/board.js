// The BULLIO dartboard as SVG, to regulation proportions. Origin is the bull, in millimetres.
import { ORDER, R, polar } from './core.js';
const at = (r, a) => { const p = polar(r, a); return `${p.x.toFixed(2)} ${(-p.y).toFixed(2)}`; };
const wedge = (r0, r1, mid) => `M${at(r1, mid - 9)}A${r1} ${r1} 0 0 1 ${at(r1, mid + 9)}L${at(r0, mid + 9)}A${r0} ${r0} 0 0 0 ${at(r0, mid - 9)}Z`;
export function boardSVG(darts = [], hot = null) {
  let s = '<circle r="200" fill="#101214"/>';
  ORDER.forEach((n, i) => {
    const dark = i % 2 === 0, single = dark ? '#23272c' : '#4b5159', ring = dark ? 'var(--accent)' : 'var(--text)';
    for (const [a, b, id, c] of [[R.outer, R.t0, '' + n, single], [R.t0, R.t1, 'T' + n, ring], [R.t1, R.d0, '' + n, single], [R.d0, R.d1, 'D' + n, ring]])
      s += `<path d="${wedge(a, b, i * 18)}" fill="${id === hot ? 'var(--accent)' : c}"${hot && id !== hot && c === ring ? ' opacity=".45"' : ''}/>`;
    const p = polar(185, i * 18), on = hot?.replace(/\D/, '') === '' + n;
    s += `<text x="${p.x.toFixed(1)}" y="${(-p.y + 8).toFixed(1)}" fill="${on ? 'var(--accent)' : 'var(--muted)'}">${n}</text>`;
  });
  s += `<circle r="${R.outer}" fill="${hot === '25' ? 'var(--accent)' : 'var(--text)'}"/><circle r="${R.bull}" fill="var(--accent)"/>`;
  // Sisal, steel wire and lamplight from tools/board-render.swift lie over the drawing.
  s += '<image class="light" href="img/board-light.avif" x="-200" y="-200" width="400" height="400"/>';
  darts.filter(Boolean).forEach((d, i, a) => s += `<g class="dart" transform="translate(${d.x.toFixed(1)} ${(-d.y).toFixed(1)})"><circle r="10" fill="#0a0b0c"/><circle r="7" fill="${i === a.length - 1 ? 'var(--danger)' : 'var(--text)'}"/><circle r="2" fill="#0a0b0c"/></g>`);
  return `<svg class="board" viewBox="-200 -200 400 400" role="img" aria-label="Dartboard">${s}</svg>`;
}
/** Board millimetres for a tap on the board. */
export function tapped(svg, ev) { const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(svg.getScreenCTM().inverse()); return { x: p.x, y: -p.y }; }
