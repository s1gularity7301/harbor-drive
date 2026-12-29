// The picture that a car wears: shut lines and, in the low tiers, vents, grilles, engine
// window, wheel faces and number plate, painted instead of modelled. White means "the
// car's paint"; every other colour is itself. This file has the places in the picture and
// the drawing tools; what is drawn stands in the files of each car.
import * as THREE from 'three';
import { lerp } from '../../core/math.js';
import { canvas } from '../materials.js';
import { outline } from './mesher.js';
import { drawName, drawPlate } from './pieces.js';
import { PICTURE, pt } from './shape.js';

// Everything in units of the full picture, 2048 x 1024.
const { w: W, h: H } = PICTURE;
// A place in the picture; read a little inside its edges, where nothing bleeds in
const region = (x, y, w, h, m = 4) => Object.assign((a, b) => [(x + m + a * (w - 2 * m)) / W, (y + m + b * (h - 2 * m)) / H], { x, y, w, h });
export const PLATE = region(4, 660, 504, 252), FACE = region(528, 656, 256, 256), WINDOW = region(800, 656, 256, 352), HEX = region(1080, 656, 640, 352), LOGO = region(1732, 656, 304, 64);

const fine = (pts, step) => { // extra points so that straight runs follow the curved skin
  const out = [];
  pts.forEach((p, k) => {
    out.push(p);
    const n = pts[k + 1];
    if (!n) return;
    const m = Math.floor(Math.hypot(n[0] - p[0], n[1] - p[1]) / step);
    for (let i = 1; i <= m; i++) out.push([lerp(p[0], n[0], i / (m + 1)), lerp(p[1], n[1], i / (m + 1))]);
  });
  return out;
};

// kind: 'low', 'lite' (half the size, bolder lines) or 'full', which has real gaps and
// openings and wants only the shut lines, as soft shadows, and what is not modelled.
// draw(tools): places on the skin are [u, v] of the belt; the tools that end in one:
//   flank(corners)  outline [[z, y, radius], ...] on the side of the car
//   zy(points)      open line [[z, y], ...] on the side
//   end(corners, rear), onEnd(s, y, rear)  the same on nose or tail, by the distance s
//                   along the outline from its middle and the height
//   under(row, s, a, rear)  by the drop a below a belt row
// and those that draw: seam(places, width), fill(places, colour), slats(lines, colour, w),
// foot(places) for bare carbon from there down, face(ring => ...) for the wheel.
export function createPicture({ NU, NV, arcEnd, beltAt, beltPoint, beltUv, vOfArc }, kind, draw) {
  const small = kind === 'lite', full = kind === 'full', scale = small ? 0.5 : 1, U1 = NU - 1;
  // Where the flank has a given z and height, by Newton steps from a coarse table.
  const table = [], q = pt();
  function locate(z, y) {
    if (!table.length) for (let u = 3; u <= U1; u += 0.25) for (let v = 2.5; v <= NV - 2; v += 0.125) { beltAt(u, v, q); table.push(u, v, q.z, q.y); }
    let best = 9, u = 0, v = 0;
    for (let k = 0; k < table.length; k += 4) {
      const d = (table[k + 2] - z) ** 2 + (table[k + 3] - y) ** 2;
      if (d < best) { best = d; u = table[k]; v = table[k + 1]; }
    }
    for (let k = 0; k < 4; k++) {
      const h = 0.01, a = beltAt(u, v, q), z0 = a.z, y0 = a.y;
      beltAt(u + h, v, q); const zu = (q.z - z0) / h, yu = (q.y - y0) / h;
      beltAt(u, v + h, q); const zv = (q.z - z0) / h, yv = (q.y - y0) / h, det = zu * yv - zv * yu;
      if (Math.abs(det) < 1e-7) break;
      const ez = z - z0, ey = y - y0;
      u += Math.max(-0.3, Math.min(0.3, (ez * yv - zv * ey) / det)); v += Math.max(-0.2, Math.min(0.2, (zu * ey - ez * yu) / det));
    }
    beltAt(u, v, q);
    return Math.hypot(q.z - z, q.y - y) < 0.02 ? [u, v] : null;
  }
  // Same for the ends of the car, by distance along the outline from its middle.
  const onEnd = (s, y, rear) => {
    const v = vOfArc(rear ? arcEnd - Math.max(0, s) : Math.max(0, s));
    let lo = 4.5, hi = U1;
    for (let k = 0; k < 16; k++) { const m = (lo + hi) / 2; if (beltAt(m, v, q).y > y) lo = m; else hi = m; }
    return [(lo + hi) / 2, v];
  };
  const under = (row, s, a, rear) => { const o = beltPoint(row, rear ? arcEnd - Math.max(0, s) : Math.max(0, s), a, 0, pt()); return [o.u, o.v]; };

  const c = canvas(W * scale, H * scale, (g) => {
    g.scale(scale, scale);
    g.fillStyle = '#fff';
    g.fillRect(0, 0, W, H);
    g.lineJoin = g.lineCap = 'round';
    const px = ([u, v]) => { const t = beltUv({ u, v }); return [t[0] * W, t[1] * H]; };
    const path = (pts, closed) => {
      g.beginPath();
      let pen = false;
      for (const p of pts) { if (!p) { pen = false; continue; } const [x, y] = px(p); if (pen) g.lineTo(x, y); else g.moveTo(x, y); pen = true; }
      if (closed) g.closePath();
    };
    const shape = (corners) => { const { points } = outline(corners); return fine([...points, points[0]], 0.05); };
    const flank = (corners) => shape(corners).map(([z, y]) => locate(z, y));
    const line = (w, color) => { g.strokeStyle = color; g.lineWidth = w; g.stroke(); };
    const seam = (pts, w = small ? 4.5 : 3) => {
      path(pts);
      if (full && w < 3) { line(3, 'rgba(0,0,0,.25)'); line(1.5, 'rgba(0,0,0,.6)'); } else if (full) { line(6, 'rgba(0,0,0,.12)'); line(3.5, 'rgba(0,0,0,.25)'); line(1.8, 'rgba(0,0,0,.6)'); } else line(w, '#030303');
    };
    const fill = (pts, color) => { path(pts.filter(Boolean), true); g.fillStyle = color; g.fill(); };
    const end = (corners, rear) => shape(corners).map(([s, y]) => onEnd(s, y, rear));
    const zy = (pts) => fine(pts, 0.05).map(([z, y]) => locate(z, y));

    const slats = (rows, color, w) => { g.strokeStyle = color; g.lineWidth = w; for (const r of rows) { path(r); g.stroke(); } };
    // Bare carbon below a line round the foot of the car
    const foot = (pts) => { const p = pts.filter(Boolean); fill([...p, [U1 + 0.2, p.at(-1)[1]], [U1 + 0.2, p[0][1]]], '#0d0e10'); };
    // A wheel seen from the side, middle at 0, 0 and 128 across its half; ring(r, colour)
    const face = (paint) => {
      const [x, y] = FACE(0.5, 0.5);
      g.save();
      g.translate(x * W, y * H);
      paint((r, color) => { g.fillStyle = color; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); });
      g.restore();
    };
    draw({ g, small, full, locate, onEnd, under, fine, shape, flank, zy, end, seam, fill, slats, foot, face });
    if (full) return;

    // ---- pieces with places of their own, the same for every car
    g.save();
    g.translate(PLATE.x, PLATE.y);
    g.scale(504 / 512, 252 / 256);
    drawPlate(g, 512, 256);
    g.restore();
    const hex = (x0, y0, w, h, r) => {
      g.save();
      g.beginPath(); g.rect(x0, y0, w, h); g.clip();
      g.fillStyle = '#5a5e65'; g.fillRect(x0, y0, w, h);
      g.fillStyle = '#040405';
      for (let j = 0, y = y0; y < y0 + h + r; j++, y += r * 1.5) for (let x = x0 + (j % 2) * r * 0.866; x < x0 + w + r; x += r * 1.732) {
        g.beginPath();
        for (let k = 0; k < 6; k++) g.lineTo(x + Math.sin(k * Math.PI / 3) * r * 0.86, y + Math.cos(k * Math.PI / 3) * r * 0.86);
        g.fill();
      }
      g.restore();
    };
    hex(HEX.x, HEX.y, HEX.w, HEX.h, 11);
    g.save();
    g.translate(LOGO.x + 6, LOGO.y + 10);
    g.scale(0.32, 0.36);
    g.strokeStyle = '#090909';
    drawName(g);
    g.restore();
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.flipY = false;
  t.anisotropy = small ? 1 : 4;
  return t;
}
