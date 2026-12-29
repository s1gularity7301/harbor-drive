// One sheet of painted detail for the vehicles: shut lines, handles, grilles, lamp
// internals, lettering and number plates. Transparent where the paint shows.
import * as THREE from 'three';
import { rng } from '../core/math.js';
import { FLEET } from './vehicles.js';
import { R } from './regions.js';

const SIZE = 2048;
const FONT = '"Yu Gothic UI","Yu Gothic","Meiryo","MS Gothic","Noto Sans CJK JP",sans-serif';

export function createLivery(anisotropy) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const g = canvas.getContext('2d');
  g.lineJoin = g.lineCap = 'round';
  const cells = [];
  // A view w x h metres at s pixels per metre, bottom left at (a0, b0). Cells are
  // placed and painted together at the end, tallest first.
  const cell = (a0, b0, w, h, s, paint) => {
    const c = { W: Math.ceil(w * s), H: Math.ceil(h * s), ox: 0, oy: 0, a0, b0, s, paint };
    cells.push(c);
    const at = (a, b) => [(c.ox + (Math.min(a0 + w, Math.max(a0, a)) - a0) * s) / SIZE, 1 - (c.oy + c.H - (Math.min(b0 + h, Math.max(b0, b)) - b0) * s) / SIZE];
    // Where the same spot lies for the other half: across the middle of an end view.
    at.has = (u, v) => u > c.ox / SIZE && u < (c.ox + c.W) / SIZE && v < 1 - c.oy / SIZE && v > 1 - (c.oy + c.H) / SIZE;
    at.across = (u) => (2 * (c.ox - a0 * s)) / SIZE - u;
    at.move = (to, u, v) => { const q = to(a0, b0), p = at(a0, b0); return [u - p[0] + q[0], v - p[1] + q[1]]; };
    at.cell = { w, h, at: (u, v) => at(a0 + u * w, b0 + v * h) };
    return at;
  };
  const blank = [0.5 / SIZE, 1 - 0.5 / SIZE]; // the first corner stays clear

  // ---- Strokes in metres.
  const line = (pts, w = 0.007, color = '#0a0a0b', a = 0.82) => { g.globalAlpha = a; g.strokeStyle = color; g.lineWidth = w; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.stroke(); g.globalAlpha = 1; };
  const area = (pts, color, a = 1) => { g.globalAlpha = a; g.fillStyle = color; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); g.fill(); g.globalAlpha = 1; };
  const rect = (x, y, w, h, color, a = 1, r = 0) => { g.globalAlpha = a; g.fillStyle = color; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); g.globalAlpha = 1; };
  const shut = (x, y, w, h, r = 0.05) => { g.globalAlpha = 0.8; g.strokeStyle = '#0a0a0b'; g.lineWidth = 0.007; g.beginPath(); g.roundRect(x, y, w, h, r); g.stroke(); g.globalAlpha = 0.18; g.strokeStyle = '#ffffff'; g.lineWidth = 0.004; g.beginPath(); g.roundRect(x + 0.007, y - 0.007, w, h, r); g.stroke(); g.globalAlpha = 1; };
  const grime = (a0, w, y0, h, a) => { const q = g.createLinearGradient(0, y0, 0, y0 + h); q.addColorStop(0, `rgba(92,82,68,${a})`); q.addColorStop(1, 'rgba(92,82,68,0)'); g.fillStyle = q; g.fillRect(a0, y0, w, h); };
  const handle = (z, y, w = 0.17) => { rect(z, y - 0.034, w, 0.062, '#000000', 0.38, 0.028); rect(z - 0.008, y - 0.01, w + 0.016, 0.03, '#ffffff', 0.28, 0.014); rect(z, y - 0.012, w, 0.008, '#000000', 0.5, 0.004); };
  const text = (s, x, y, h, color, o = {}) => {
    g.save(); g.translate(x, y); g.scale((o.squeeze ?? 1) / 100, -1 / 100);
    g.font = `${o.weight ?? 700} ${h * 100}px ${FONT}`; g.textAlign = o.align ?? 'center'; g.textBaseline = 'middle'; g.fillStyle = color; g.globalAlpha = o.a ?? 1;
    g.fillText(s, 0, 0); g.restore();
  };
  const lens = (poly, dir) => { // reflector bowl and lens ribs inside a lamp outline
    const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.min(Math.max(...xs), 1.1), y0 = Math.min(...ys), y1 = Math.max(...ys), h = (y1 - y0) / 2;
    g.save(); g.beginPath(); poly.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); g.lineWidth = 0.012; g.clip();
    if (dir > 0) {
      rect(x0, y0, x1 - x0, y1 - y0, '#4d5256', 0.55);
      for (const [k, r] of [[0.32, 0.9], [0.72, 0.62]]) {
        const cx = x0 + (x1 - x0) * k, cy = (y0 + y1) / 2 + (k > 0.5 ? 0.01 : 0), q = g.createRadialGradient(cx, cy, 0, cx, cy, h * r * 0.8);
        q.addColorStop(0, 'rgba(255,255,250,.95)'); q.addColorStop(0.3, 'rgba(70,76,82,.8)'); q.addColorStop(0.75, 'rgba(235,240,242,.9)'); q.addColorStop(1, 'rgba(50,54,58,.7)');
        g.fillStyle = q; g.beginPath(); g.arc(cx, cy, h * r * 0.8, 0, 7); g.fill();
      }
    } else {
      for (let x = x0; x < x1; x += 0.02) line([[x, y0], [x, y1]], 0.004, '#2a0304', 0.5);
      for (let y = y0; y < y1; y += 0.02) line([[x0, y], [x1, y]], 0.004, '#ff8f84', 0.18);
      rect(x0, y0, (x1 - x0), (y1 - y0) * 0.24, '#e6d9d2', 0.8);
    }
    g.restore();
  };
  const both = (fn) => { fn(1); g.save(); g.scale(-1, 1); fn(-1); g.restore(); };
  const mesh = (x, y, w, h, step, vertical) => { rect(x, y, w, h, '#0b0c0d', 0.95, 0.02); for (let t = step; t < (vertical ? w : h); t += step) line(vertical ? [[x + t, y + 0.01], [x + t, y + h - 0.01]] : [[x + 0.01, y + t], [x + w - 0.01, y + t]], 0.007, '#6a6e72', 0.7); };

  const art = {};
  // ---- Car.
  {
    const v = FLEET.hatch;
    art.hatch = {
      blank,
      side: cell(-2, 0.18, 4, 1.34, 170, () => {
        grime(-2, 4, 0.18, 0.4, 0.3);
        rect(-2, 0.18, 4, 0.045, '#101011', 0.9);
        shut(-0.26, 0.29, 1.12, 1.18, 0.09); shut(-1.12, 0.29, 0.86, 1.18, 0.12);
        line([[1.02, 0.86], [1.3, 0.93], [1.97, 0.8]]); line([[1.62, 0.42], [1.66, 0.66]]); line([[-1.62, 0.42], [-1.72, 0.72]]);
        handle(-0.2, 0.86); handle(-1.02, 0.87); shut(-1.62, 0.74, 0.17, 0.17, 0.03); rect(1.42, 0.66, 0.07, 0.025, '#c96a12', 0.9, 0.01);
        rect(-1.2, 1.45, 2, 0.02, '#0a0a0b', 0.7);
      }),
      front: cell(-0.88, 0.18, 1.76, 0.86, 180, () => {
        lens(v.lampFront.end, 1); g.save(); g.scale(-1, 1); lens(v.lampFront.end, 1); g.restore();
        mesh(-0.42, 0.66, 0.84, 0.075, 0.024); mesh(-0.5, 0.27, 1.0, 0.13, 0.03); g.fillStyle = '#d6dadc'; g.beginPath(); g.ellipse(0, 0.755, 0.05, 0.032, 0, 0, 7); g.fill();
        line([[-0.86, 0.58], [-0.42, 0.6], [0.42, 0.6], [0.86, 0.58]]); rect(-0.2, 0.33, 0.4, 0.19, '#111213', 0.9, 0.01); both(() => rect(0.55, 0.28, 0.14, 0.09, '#0d0e0f', 0.9, 0.04)); both(() => line([[0.42, 0.79], [0.5, 0.86], [0.55, 1.03]]));
        grime(-0.9, 1.8, 0.18, 0.2, 0.3);
      }),
      rear: cell(-0.88, 0.18, 1.76, 1.36, 160, () => {
        lens(v.lampRear.end, -1); g.save(); g.scale(-1, 1); lens(v.lampRear.end, -1); g.restore();
        shut(-0.59, 0.56, 1.18, 0.92, 0.1); line([[-0.86, 0.55], [0.86, 0.55]]); rect(-0.25, 0.68, 0.5, 0.21, '#000000', 0.3, 0.02); rect(-0.2, 0.9, 0.4, 0.03, '#d6dadc', 0.8, 0.01); rect(-0.5, 0.2, 1, 0.1, '#111213', 0.9, 0.03); both(() => rect(0.58, 0.3, 0.18, 0.035, '#8d0a0c', 0.9, 0.01));
        grime(-0.9, 1.8, 0.18, 0.4, 0.35); text('NAGISA', -0.42, 0.62, 0.05, '#c9ccce', { weight: 600 });
      }),
    };
  }
  {
    const v = FLEET.sedan;
    art.sedan = {
      blank,
      side: cell(-2.3, 0.18, 4.6, 1.3, 170, () => {
        grime(-2.3, 4.6, 0.18, 0.36, 0.26);
        rect(-2.3, 0.18, 4.6, 0.04, '#101011', 0.9);
        shut(-0.24, 0.29, 1.12, 1.14, 0.09); shut(-1.12, 0.29, 0.88, 1.1, 0.14);
        line([[1.04, 0.85], [1.5, 0.86], [2.26, 0.7]]); line([[1.92, 0.4], [1.95, 0.6]]); line([[-1.92, 0.4], [-2.0, 0.7]]); line([[-1.5, 0.96], [-2.0, 0.9]]);
        handle(-0.18, 0.8); handle(-1.02, 0.81); shut(-1.78, 0.68, 0.17, 0.17, 0.03); rect(-1.35, 0.5, 2.6, 0.03, '#c4c8ca', 0.55, 0.01); rect(1.55, 0.64, 0.08, 0.022, '#c96a12', 0.9, 0.01);
      }),
      front: cell(-0.9, 0.18, 1.8, 0.8, 180, () => {
        lens(v.lampFront.end, 1); g.save(); g.scale(-1, 1); lens(v.lampFront.end, 1); g.restore();
        mesh(-0.36, 0.6, 0.72, 0.115, 0.05, true); rect(-0.37, 0.71, 0.74, 0.014, '#dfe3e5', 0.9); g.fillStyle = '#e4e7e9'; g.beginPath(); g.arc(0, 0.66, 0.036, 0, 7); g.fill();
        mesh(-0.46, 0.25, 0.92, 0.11, 0.028); rect(-0.2, 0.31, 0.4, 0.19, '#111213', 0.8, 0.01); line([[-0.88, 0.55], [-0.38, 0.565], [0.38, 0.565], [0.88, 0.55]]); both(() => rect(0.55, 0.27, 0.16, 0.07, '#0d0e0f', 0.9, 0.03));
        grime(-0.9, 1.8, 0.18, 0.18, 0.28);
      }),
      rear: cell(-0.9, 0.18, 1.8, 1.0, 170, () => {
        lens(v.lampRear.end, -1); g.save(); g.scale(-1, 1); lens(v.lampRear.end, -1); g.restore();
        shut(-0.6, 0.56, 1.2, 0.5, 0.06); line([[-0.88, 0.54], [0.88, 0.54]]); rect(-0.24, 0.52, 0.48, 0.2, '#000000', 0.35, 0.02); rect(-0.28, 0.73, 0.56, 0.02, '#d6dadc', 0.8, 0.01); rect(-0.55, 0.2, 1.1, 0.07, '#111213', 0.85, 0.03);
        text('SHIOMI', -0.5, 0.92, 0.045, '#d2d5d7', { weight: 600 }); grime(-0.9, 1.8, 0.18, 0.35, 0.3);
      }),
    };
  }
  {
    const v = FLEET.van;
    art.van = {
      blank,
      side: cell(-1.72, 0.22, 3.44, 1.68, 170, () => {
        grime(-1.72, 3.44, 0.22, 0.5, 0.35);
        shut(0.36, 0.34, 1.02, 1.42, 0.07); line([[1.38, 0.9], [1.28, 0.62], [1.4, 0.56]]);
        shut(-0.69, 0.32, 1.03, 1.44, 0.05); rect(-1.6, 0.95, 1.95, 0.02, '#0a0a0b', 0.75); handle(0.42, 0.93, 0.15); handle(0.14, 0.93, 0.15); shut(-1.6, 0.62, 0.17, 0.17, 0.03);
        rect(-1.7, 0.4, 3.4, 0.035, '#0a0a0b', 0.25, 0.01); rect(1.46, 0.6, 0.08, 0.03, '#c96a12', 0.9, 0.01);
      }),
      front: cell(-0.78, 0.22, 1.56, 0.9, 170, () => {
        lens(v.lampFront.end, 1); g.save(); g.scale(-1, 1); lens(v.lampFront.end, 1); g.restore();
        mesh(-0.36, 0.72, 0.72, 0.08, 0.026); rect(-0.74, 0.56, 1.48, 0.012, '#0a0a0b', 0.75); mesh(-0.42, 0.28, 0.84, 0.09, 0.03); rect(-0.2, 0.35, 0.4, 0.19, '#111213', 0.6, 0.01); shut(-0.6, 0.67, 1.2, 0.29, 0.06); grime(-0.8, 1.6, 0.22, 0.25, 0.35);
      }),
      rear: cell(-0.78, 0.22, 1.56, 1.68, 150, () => {
        lens(v.lampRear.end, -1); g.save(); g.scale(-1, 1); lens(v.lampRear.end, -1); g.restore();
        shut(-0.58, 0.46, 1.16, 1.32, 0.05); rect(-0.22, 0.46, 0.44, 0.2, '#000000', 0.3, 0.02); rect(-0.12, 0.96, 0.24, 0.05, '#101112', 0.9, 0.02); rect(-0.74, 0.3, 1.48, 0.1, '#17181a', 0.85, 0.03); grime(-0.8, 1.6, 0.22, 0.6, 0.45);
      }),
    };
  }
  {
    const v = FLEET.kei;
    art.kei = {
      blank,
      side: cell(-1.72, 0.28, 3.44, 1.5, 170, () => {
        grime(0.4, 1.3, 0.28, 0.5, 0.42);
        shut(0.6, 0.4, 0.92, 1.24, 0.06); handle(0.66, 0.93, 0.15); rect(1.52, 0.62, 0.07, 0.03, '#c96a12', 0.9, 0.01); rect(0.56, 0.3, 1.14, 0.08, '#111213', 0.7);
        // Folding side of the bed: pressed ribs, hinges, catches, rust.
        for (let z = -1.62; z < 0.44; z += 0.2) { rect(z, 0.74, 0.012, 0.18, '#000000', 0.3); rect(z + 0.012, 0.74, 0.01, 0.18, '#ffffff', 0.3); }
        rect(-1.7, 0.945, 2.17, 0.016, '#ffffff', 0.35); rect(-1.7, 0.69, 2.17, 0.02, '#000000', 0.35); for (const z of [-1.45, -0.62, 0.2]) { rect(z, 0.68, 0.06, 0.05, '#1a1a1b', 0.85, 0.01); rect(z - 0.02, 0.62, 0.09, 0.05, '#7a4a2a', 0.35, 0.02); }
        rect(-1.69, 0.8, 0.05, 0.1, '#1a1a1b', 0.8, 0.01); grime(-1.72, 2.2, 0.66, 0.2, 0.4);
      }),
      front: cell(-0.78, 0.28, 1.56, 0.86, 170, () => {
        lens(v.lampFront.end, 1); g.save(); g.scale(-1, 1); lens(v.lampFront.end, 1); g.restore();
        rect(-0.4, 0.76, 0.8, 0.045, '#101112', 0.9, 0.01); rect(-0.76, 0.28, 1.52, 0.3, '#1b1c1e', 0.92, 0.02); mesh(-0.4, 0.31, 0.8, 0.06, 0.02); shut(-0.62, 0.62, 1.24, 0.34, 0.05); rect(-0.2, 0.36, 0.4, 0.19, '#000000', 0.5, 0.01); grime(-0.8, 1.6, 0.28, 0.4, 0.35);
      }),
      rear: cell(-0.78, 0.28, 1.56, 1.5, 120, () => {
        for (let x = -0.6; x < 0.66; x += 0.2) { rect(x, 0.74, 0.012, 0.18, '#000000', 0.3); rect(x + 0.012, 0.74, 0.01, 0.18, '#ffffff', 0.3); }
        both(() => rect(0.55, 0.8, 0.07, 0.1, '#1a1a1b', 0.85, 0.01)); grime(-0.8, 1.6, 0.66, 0.26, 0.5); text('汐見浦漁協', 0, 0.83, 0.11, '#1c3f6b', { a: 0.85 });
      }),
    };
  }
  {
    const v = FLEET.lorry;
    const ribs = (z0, z1, y0, y1, step) => { for (let z = z0; z < z1; z += step) { rect(z, y0, 0.018, y1 - y0, '#3a3e42', 0.3); rect(z + 0.018, y0, 0.014, y1 - y0, '#ffffff', 0.35); } };
    art.lorry = {
      blank,
      side: cell(1.3, 0.4, 1.76, 1.75, 150, () => {
        grime(1.3, 1.8, 0.4, 0.6, 0.35); shut(1.64, 0.56, 1.16, 1.46, 0.07); handle(1.7, 1.12, 0.17); rect(1.36, 0.42, 1.7, 0.1, '#141516', 0.8); rect(2.86, 0.7, 0.09, 0.05, '#c96a12', 0.9, 0.01); rect(1.4, 0.98, 1.6, 0.05, '#1f5f8c', 0.9);
      }),
      front: cell(-0.9, 0.4, 1.8, 0.95, 160, () => {
        lens(v.lampFront.end, 1); g.save(); g.scale(-1, 1); lens(v.lampFront.end, 1); g.restore();
        mesh(-0.44, 0.82, 0.88, 0.12, 0.03); rect(-0.88, 0.4, 1.76, 0.25, '#dcdedd', 0.85, 0.03); mesh(-0.5, 0.42, 1.0, 0.08, 0.026); shut(-0.72, 0.72, 1.44, 0.45, 0.06); rect(-0.72, 1.02, 1.44, 0.05, '#1f5f8c', 0.9); grime(-0.9, 1.8, 0.4, 0.3, 0.3);
      }),
      rear: () => blank,
      boxSide: cell(-3.05, 0.9, 4.3, 2.04, 140, () => {
        ribs(-3.0, 1.2, 0.98, 2.88, 0.16);
        rect(-2.62, 1.55, 3.4, 0.72, '#f0f0ec', 0.92, 0.02); rect(-2.62, 1.55, 3.4, 0.055, '#1f5f8c', 1); rect(-2.62, 2.215, 3.4, 0.055, '#1f5f8c', 1); grime(-3.05, 4.3, 0.9, 0.7, 0.35);
        for (let i = 0; i < 9; i++) rect(-2.9 + i * 0.47, 2.2, 0.02, 0.7, '#5d5b55', 0.12);
      }),
      boxRear: cell(-1, 0.9, 2, 2.04, 140, () => {
        ribs(-0.94, 0.94, 0.98, 2.88, 0.16); line([[0, 0.96], [0, 2.9]], 0.014); shut(-0.93, 0.96, 1.86, 1.93, 0.02); both(() => { line([[0.18, 0.98], [0.18, 2.86]], 0.026, '#d9dcdd', 0.95); line([[0.62, 0.98], [0.62, 2.86]], 0.026, '#d9dcdd', 0.95); for (const y of [1.2, 1.9, 2.6]) rect(0.88, y, 0.07, 0.09, '#54585b', 0.9, 0.01); rect(0.1, 1.38, 0.17, 0.04, '#d9dcdd', 1, 0.01); });
        rect(-0.8, 2.3, 0.62, 0.24, '#f0f0ec', 0.95, 0.01); text('浜風運送', -0.49, 2.42, 0.13, '#1f5f8c'); grime(-1, 2, 0.9, 0.9, 0.45);
      }),
    };
    const words = cell(0, 0, 3.0, 0.52, 150, () => { text('浜風運送', 1.12, 0.27, 0.42, '#1f5f8c', { weight: 800 }); text('鮮魚・冷蔵', 2.55, 0.36, 0.17, '#1f5f8c'); text('潮見港 〜 全国', 2.55, 0.14, 0.11, '#3c4650', { weight: 600 }); });
    art.lorry.words = [{ cell: { ...words.cell, x: v.width / 2, region: R.ALU }, flat: true, z: -0.92, y: 1.91, width: 3.0 }];
  }
  {
    const v = FLEET.bus, side = (left) => () => {
      rect(-4.5, 0.3, 9, 0.42, '#1d6f8f', 1); area([[-4.5, 0.72], [4.5, 0.72], [4.5, 1.12], [2.2, 0.98], [-1.5, 0.86], [-4.5, 0.84]], '#1d6f8f'); area([[-4.5, 0.88], [-1.5, 0.9], [2.2, 1.03], [4.5, 1.18], [4.5, 1.24], [2.2, 1.09], [-1.5, 0.95], [-4.5, 0.92]], '#e8a23a');
      rect(-3.95, 1.34, 8.1, 1.16, '#0c0d0e', 0.93, 0.05);
      for (const z of [-3.2, -2.4, -0.9, 0.1, 1.1]) shut(z, 0.42, 0.82, 0.5, 0.03);
      for (let z = -4.3; z < 4.4; z += 0.62) rect(z, 2.62, 0.006, 0.2, '#0a0a0b', 0.3);
      if (left) {
        for (const [z, w] of [[3.36, 0.86], [-0.24, 1.0]]) {
          rect(z - 0.03, 0.4, w + 0.06, 2.12, '#0c0d0e', 0.95, 0.03);
          for (const k of [0, 0.5]) { rect(z + 0.03 + k * w, 0.5, w / 2 - 0.06, 1.94, '#27323a', 1, 0.03); rect(z + 0.05 + k * w, 0.55, w / 2 - 0.1, 0.9, '#3a4a55', 0.55, 0.03); rect(z + 0.03 + k * w + (k ? 0.02 : w / 2 - 0.1), 0.9, 0.025, 0.7, '#d8b23a', 1, 0.01); }
        }
        rect(1.1, 2.5, 0.9, 0.2, '#0b0b0c', 1, 0.02); text('汐見浦港', 1.55, 2.6, 0.13, '#ffa53a');
      } else { rect(3.4, 1.0, 0.7, 0.3, '#ffffff', 0.0); shut(3.36, 0.5, 0.78, 1.98, 0.06); }
      grime(-4.5, 9, 0.3, 0.5, 0.35);
    };
    art.bus = {
      blank,
      side: cell(-4.5, 0.3, 9, 2.75, 150, side(true)),
      sideRight: cell(-4.5, 0.3, 9, 2.75, 150, side(false)),
      front: cell(-1.18, 0.3, 2.36, 2.75, 150, () => {
        rect(-1.18, 0.3, 2.36, 0.42, '#1d6f8f', 1); rect(-1.18, 0.72, 2.36, 0.36, '#1d6f8f', 1); rect(-1.18, 1.1, 2.36, 0.05, '#e8a23a', 1); both(() => { rect(0.7, 0.5, 0.4, 0.4, '#101112', 0.9, 0.04); lens([[0.72, 0.66], [0.72, 0.86], [1.06, 0.86], [1.06, 0.66]], 1); });
        rect(-0.86, 2.5, 1.72, 0.3, '#070708', 1, 0.03); text('3 汐見浦港', 0, 2.65, 0.22, '#ffa53a'); mesh(-0.5, 0.36, 1.0, 0.1, 0.03); line([[-1.1, 0.52], [1.1, 0.52]]); text('汐見浦バス', 0, 0.94, 0.13, '#f3f4f2'); rect(-0.2, 0.46, 0.4, 0.19, '#0b0c0d', 0.4, 0.01);
      }),
      rear: cell(-1.18, 0.3, 2.36, 2.75, 120, () => {
        rect(-1.18, 0.3, 2.36, 0.54, '#1d6f8f', 1); rect(-1.18, 0.86, 2.36, 0.05, '#e8a23a', 1); lens(v.lampRear.end, -1); g.save(); g.scale(-1, 1); lens(v.lampRear.end, -1); g.restore();
        shut(-0.8, 0.5, 1.6, 0.95, 0.05); mesh(-0.7, 1.12, 1.4, 0.26, 0.04); rect(-0.55, 2.5, 1.1, 0.24, '#070708', 1, 0.03); text('3 汐見浦港', 0, 2.62, 0.17, '#ffa53a'); grime(-1.2, 2.4, 0.3, 0.9, 0.5);
      }),
    };
    const words = cell(0, 0, 1.5, 0.26, 150, () => text('汐見浦バス', 0.75, 0.13, 0.22, '#1d5f7c'));
    art.bus.words = [{ cell: words.cell, z: -3.1, y: 1.13, width: 1.35 }];
  }
  art.scooter = { blank };
  art.van.words = [{ cell: cell(0, 0, 1.0, 0.3, 190, () => { text('丸屋鮮魚店', 0.5, 0.2, 0.17, '#20452f'); text('TEL 0193-22-46', 0.5, 0.06, 0.07, '#20452f', { weight: 600 }); }).cell, z: -0.16, y: 0.7, width: 0.85 }];

  for (const a of Object.values(art)) {
    a.other = (u, v) => {
      for (const end of [a.front, a.rear]) if (end?.has?.(u, v)) return [end.across(u), v];
      return a.sideRight && a.side.has(u, v) ? a.side.move(a.sideRight, u, v) : null;
    };
  }

  // ---- Number plates: private white, light vehicles yellow, trade green.
  let px = 12, py = 12, row = 0;
  for (const c of cells.sort((a, b) => b.H - a.H)) {
    if (px + c.W + 4 > SIZE) { px = 4; py += row + 6; row = 0; }
    c.ox = px; c.oy = py;
    px += c.W + 6;
    row = Math.max(row, c.H);
    g.save();
    g.beginPath(); g.rect(c.ox, c.oy, c.W, c.H); g.clip();
    g.translate(c.ox - c.a0 * c.s, c.oy + c.H + c.b0 * c.s);
    g.scale(c.s, -c.s);
    c.paint();
    g.restore();
  }
  if (px + 6 * 134 > SIZE || row > 210) { px = 4; py += row + 6; }
  const random = rng(77), kana = 'さすせそたちつてとなにぬねのはひふほまみむもやゆよらりるろ', plates = { white: [], yellow: [], green: [] };
  const tint = { white: ['#eceee9', '#1f5a34'], yellow: ['#e9c22c', '#17181a'], green: ['#1f5a3a', '#eef0ea'] };
  let i = 0;
  for (const kind of ['white', 'yellow', 'green']) {
    for (let n = 0; n < 6; n++, i++) {
      const x = px + (i % 6) * 134, y = py + Math.floor(i / 6) * 70, [bg, fg] = tint[kind];
      if (y + 66 > SIZE) throw new Error('livery sheet is full');
      g.fillStyle = bg; g.beginPath(); g.roundRect(x, y, 128, 64, 6); g.fill();
      g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 2; g.stroke();
      g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `700 17px ${FONT}`;
      g.save(); g.translate(x, y);
      g.fillText(`汐見 ${kind === 'yellow' ? 480 + n : kind === 'green' ? 100 + n : 500 + n * 7}`, 66, 14);
      g.font = `700 16px ${FONT}`; g.fillText(kana[random.int(0, kana.length - 1)], 14, 42);
      g.font = '700 36px "Arial Narrow",Arial,sans-serif'; g.fillText(`${random.int(10, 99)}-${random.int(10, 99)}`, 74, 43, 100);
      g.restore();
      plates[kind].push([x / SIZE, 1 - (y + 64) / SIZE]);
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.premultiplyAlpha = true;
  texture.anisotropy = anisotropy;
  return { texture, art, plates, used: (py + 220) / SIZE };
}
