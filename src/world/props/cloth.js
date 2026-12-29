// Cloth: washing on a pole, a quilt over a rail, the split curtain of a shop door. Every
// piece is a grid with folds in it, drawn from both sides.
import { L, S } from '../town/mesher.js';
import { drum, soft } from './shapes.js';

const TURN = Math.PI * 2;

// Grid of nx by ny over at(u, v) -> [x, y, z]; u to the right and v upwards as seen from
// outside. `w`, `h`: size in metres for the weave, or `rect`: a picture printed on it.
export function drape(m, nx, ny, at, w, h, { inner = 0.62, rect = null, single = false } = {}) {
  const e = 0.012, { uo, vo, ao } = m;
  if (m.thrift) { nx = Math.ceil(nx * 0.75); ny = Math.ceil(ny * 0.75); }
  if (rect) m.uo = m.vo = 0;
  for (const s of single ? [1] : [1, -1]) {
    const first = m.count;
    for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
      const u = i / nx, v = j / ny, p = at(u, v), a = at(u - e, v), b = at(u + e, v), c = at(u, v - e), d = at(u, v + e);
      const [ax, ay, az] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], [bx, by, bz] = [d[0] - c[0], d[1] - c[1], d[2] - c[2]];
      const n = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx], k = (0.0015 * s) / (Math.hypot(...n) || 1);
      const [q, t] = rect ? [rect[0] + (rect[2] - rect[0]) * u, rect[1] + (rect[3] - rect[1]) * v] : [u * w, v * h];
      m.vertex(p[0] + n[0] * k, p[1] + n[1] * k, p[2] + n[2] * k, n[0] * s, n[1] * s, n[2] * s, q, t, s > 0 ? ao : ao * inner);
    }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const q = first + j * (nx + 1) + i;
      if (s > 0) m.quad(q, q + 1, q + nx + 2, q + nx + 1); else m.quad(q, q + nx + 1, q + nx + 2, q + 1);
    }
  }
  m.uo = uo; m.vo = vo;
}

// Over a pole or rail and down on both sides: height above the pole and distance from it.
const over = (v, front, back, r) => {
  if (v < 0.5) { const t = 1 - v * 2; return [-front * t, r, t]; }
  if (v < 0.75) { const a = (v - 0.5) * 4 * Math.PI; return [Math.sin(a) * r, Math.cos(a) * r, 0]; }
  const t = (v - 0.75) * 4; return [-back * t, -r, t];
};

const PEG = [0x4f8fc4, 0xe28aa0, 0xf0e6c8, 0x6fae7c];
function peg(m, x, y, z, k) { m.style(L.paint, PEG[k & 3], 0.4).shade(0.95); soft(m, x - 0.007, y - 0.045, z - 0.024, x + 0.007, y + 0.03, z + 0.024, 0.004); }

function shirt(m, x, y, z, sway, long) {
  const { r, g, b } = m, tint = (r << 16) | (g << 8) | b;
  m.style(L.paint, 0x5d86ad, 0.4).shade(0.9).path([[x, y - 0.1, z], [x, y - 0.03, z], [x, y + 0.012, z + 0.02], [x, y + 0.026, z], [x, y + 0.008, z - 0.018]], 0.0035, 4);
  m.style(L.fabric, tint).shade(0.95);
  drape(m, 12, 4, (u, v) => { // a loose bag, pinched together at the shoulders
    const t = u * TURN, s = Math.sin(t), c = Math.cos(t), low = 1 - v;
    return [x + s * (0.19 + 0.025 * low), y - 0.1 - 0.56 * low - v * v * (0.055 * Math.abs(s) + 0.055 * Math.max(0, 1 - Math.abs(s) * 2.6)), z + c * (0.008 + 0.05 * low ** 0.6) + low * (sway + 0.013 * Math.sin(5 * t + x * 7))];
  }, 0.86, 0.6);
  for (const s of [-1, 1]) {
    const [dx, dy, len] = long ? [0.24 * s, -0.97, 0.48] : [0.62 * s, -0.78, 0.19];
    drape(m, 8, long ? 3 : 2, (u, v) => { const t = u * TURN, w = 0.068 - (long ? 0.02 * (1 - v) : 0), k = Math.sin(t) * w; return [x + s * 0.165 + dx * len * (1 - v) - dy * k, y - 0.215 + dy * len * (1 - v) + dx * k, z + Math.cos(t) * 0.026 + sway * 0.5 * (1 - v)]; }, 0.3, len);
  }
}

function trousers(m, x, y, z, sway) {
  for (const s of [-1, 1]) drape(m, 9, 4, (u, v) => { const t = u * TURN; return [x + s * (0.088 + 0.012 * (1 - v)) + Math.sin(t) * (0.082 + 0.022 * v), y - 0.05 - 0.88 * (1 - v), z + Math.cos(t) * (0.035 + 0.012 * Math.sin(v * 5 + s)) + (1 - v) * sway * s]; }, 0.4, 0.88);
  drape(m, 12, 1, (u, v) => { const t = u * TURN; return [x + Math.sin(t) * 0.192, y - 0.05 + 0.045 * v, z + Math.cos(t) * 0.042]; }, 0.8, 0.05);
}

const CLOTH = [0xe8e6df, 0x9db7cf, 0x2f4a6b, 0xd9b9b0, 0x5a6a58, 0xe9d9a0, 0x7d3a36, 0xc7cfd3, 0x3a3d44];
// Shirts, towels and trousers on a pole; from a distance the same ones, flat.
export function laundry(m, x0, x1, y, z, r, lod = 0) {
  const flat = (x, w, top, foot) => { m.shade(0.95, 0.8).front(x, y - foot, x + w, y - top, z + 0.02); m.shade(0.7, 0.6).back(x, y - foot, x + w, y - top, z - 0.02); };
  m.style(L.paint, 0x8fa7a8, 0.55).shade(0.9).tube([x0, y, z], [x1, y, z], 0.015, lod ? 3 : 8);
  if (!lod) for (const [x, yaw] of [[x0, -Math.PI / 2], [x1, Math.PI / 2]]) { m.push(x, y, z, yaw); m.style(L.paint, 0x3d6b8c, 0.4); drum(m, 0, 0, [[0.018, -0.03], [0.018, 0.004], [0.012, 0.009]], 8); m.pop(); }
  for (let x = x0 + 0.12, k = 0; x < x1 - 0.35; k++) {
    const tint = r.pick(CLOTH), type = r(), sway = r.range(-0.05, 0.05);
    m.style(L.fabric, tint).shade(0.95);
    if (lod) {
      if (type < 0.45) { flat(x + 0.04, 0.36, 0.1, 0.68); flat(x - 0.04, 0.52, 0.12, type > 0.3 ? 0.62 : 0.36); x += 0.56; } else if (type < 0.8) { const w = r.range(0.3, 0.6), h = r.range(0.5, 0.95); flat(x, w, 0, h); x += w + 0.06; } else { flat(x, 0.17, 0.02, 0.94); flat(x + 0.19, 0.17, 0.02, 0.94); x += 0.46; }
    } else if (type < 0.45) { shirt(m, x + 0.22, y, z, sway, type > 0.3); x += 0.56; } else if (type < 0.8) {
      const w = r.range(0.3, 0.6), h = r.range(0.5, 0.95), at = x, back = h * (0.5 + type * 0.4);
      drape(m, 8, 8, (u, v) => { const [up, out, low] = over(v, h, back, 0.017); return [at + w * (u + (0.5 - u) * 0.05 * low), y + up, z + out + low * (Math.sign(out) * 0.012 + sway * (0.5 + 0.5 * u) + 0.013 * Math.sin(u * 11 + at * 5))]; }, w, h * 2);
      peg(m, x + w * 0.12, y, z, k); peg(m, x + w * 0.88, y, z, k);
      x += w + 0.06;
    } else { trousers(m, x + 0.18, y, z, sway); for (const s of [-1, 1]) peg(m, x + 0.18 + s * 0.12, y - 0.01, z, k + 1); x += 0.46; }
  }
}

// Thick bedding airing over a rail whose top is at y.
export function quilt(m, x, y, z, r, lod = 0) {
  const tint = r.pick([0xc98f94, 0x7d98b8, 0xe0d7c4, 0xb7c3a0]), w = 1.05;
  m.style(L.fabric, tint).shade(0.97);
  if (lod) { m.box(x + 0.02, y - 0.72, z + 0.02, x + w - 0.02, y + 0.09, z + 0.09, S.back); m.top(x + 0.02, z - 0.13, x + w - 0.02, z + 0.02, y + 0.09); m.back(x + 0.02, y - 0.44, x + w - 0.02, y + 0.09, z - 0.13); return; }
  drape(m, 14, 18, (u, v) => {
    // Round at the hems and the two sides, puffed up between its seams.
    const hem = Math.min(1, Math.min(v, 1 - v) * 12), side = Math.min(1, Math.min(u, 1 - u) * 9), puff = Math.abs(Math.sin(u * Math.PI * 4) * Math.sin(v * Math.PI * 6));
    const t = 0.012 + 0.05 * Math.sqrt(Math.max(0, hem * (2 - hem) * side * (2 - side))) + 0.016 * puff, [up, out, low] = over(v, 0.74, 0.46, 0.035 + t);
    return [x + w * u, y + up, z - 0.03 + out + low * 0.012 * Math.sin(u * 7)];
  }, w, 1.3, { single: true });
  for (const q of [0.16, 0.84]) { m.style(L.paint, 0x5d9ac4, 0.4).shade(0.95); soft(m, x + w * q - 0.02, y - 0.05, z - 0.135, x + w * q + 0.02, y + 0.115, z + 0.075, 0.012); }
}

// Split curtain over a shop door, every strip swinging a little on its own.
export function noren(m, lod, { rect, x, y, w, h = 0.55, z = 0.1 }) {
  m.age = 0.3;
  if (lod) { m.picture(rect, x, y - h, x + w, y, z); return; }
  m.style(L.wood, 0x6b4c33, 0.1).shade(0.95).tube([x - 0.1, y - 0.012, z], [x + w + 0.1, y - 0.012, z], 0.015, 9);
  for (const [q, yaw] of [[x - 0.1, -Math.PI / 2], [x + w + 0.1, Math.PI / 2]]) { m.push(q, y - 0.012, z, yaw); drum(m, 0, 0, [[0.021, -0.02], [0.021, 0.006], [0.013, 0.014]], 9); m.pop(); }
  m.style(L.paint, 0x2b2a28, 0.3).shade(0.85); for (const q of [x - 0.05, x + w + 0.05]) { m.tube([q, y - 0.03, 0], [q, y - 0.03, z], 0.006, 6); m.tube([q, y - 0.032, z + 0.018], [q, y - 0.005, z + 0.02], 0.006, 6); }
  const n = 4;
  for (let i = 0; i < n; i++) {
    const a = x + (w * i) / n + 0.006, b = x + (w * (i + 1)) / n - 0.006, sway = 0.05 * Math.sin(i * 2.1 + x), at = (k) => rect[0] + ((rect[2] - rect[0]) * k) / n;
    m.style(L.sign).shade(0.95);
    drape(m, 6, 5, (u, v) => { const low = 1 - v, bow = Math.max(0, 1 - low * 12); return [a + (b - a) * (u + (0.5 - u) * 0.04 * low), y - h * low, z + 0.017 * bow + low * (sway * (1 - 0.4 * u) + 0.016 * Math.sin(u * 8 + i * 1.7 + v * 2))]; }, 1, 1, { rect: [at(i), rect[1], at(i + 1), rect[3]], inner: 0.55 });
  }
}
