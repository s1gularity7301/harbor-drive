// The wheelhouse as it stands on the boats close by: walls with real openings, glass in
// rubber seals, a sliding door on its rails, and behind the glass the place of the helmsman.
import { clamp, lerp } from '../../core/math.js';
import { LAYER } from './kit.js';
import { SLOT } from './hull.js';

const { PLAIN, PAINT, GALV } = LAYER;
const UP = [0, 1, 0], AHEAD = [0, 0, 1], ASTERN = [0, 0, -1], PORT = [1, 0, 0], STARBOARD = [-1, 0, 0];

// An outline with its corners rounded off.
export function rounded(points, r, steps) {
  const out = [];
  points.forEach((p, i) => {
    const toward = (q) => { const x = q[0] - p[0], y = q[1] - p[1], l = Math.hypot(x, y) || 1, k = Math.min(r, l * 0.48) / l; return [p[0] + x * k, p[1] + y * k]; };
    const a = toward(points[(i + points.length - 1) % points.length]), b = toward(points[(i + 1) % points.length]);
    for (let j = 0; j <= steps; j++) { const t = j / steps, q = 1 - t; out.push([0, 1].map((c) => q * q * a[c] + 2 * q * t * p[c] + t * t * b[c])); }
  });
  return out;
}

// Rubber moulding round an opening, and the glass a little way in. Works in the plane of the
// panel that has the opening.
export function glazing(k, O, S, T, ring, { seal = '#1b1c1e', width = 0.02, depth = 0.016, density = 0.34 } = {}) {
  const N = [S[1] * T[2] - S[2] * T[1], S[2] * T[0] - S[0] * T[2], S[0] * T[1] - S[1] * T[0]], n = ring.length;
  const at = (s, t, d) => [0, 1, 2].map((c) => O[c] + S[c] * s + T[c] * t + N[c] * d);
  k.use(PLAIN, seal, 0.25);
  const first = k.count;
  ring.forEach((p, i) => {
    const a = ring[(i + n - 1) % n], b = ring[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, x = (b[1] - a[1]) / l, y = (a[0] - b[0]) / l;
    for (const [o, d, side, face] of [[-width * 0.7, -0.012, -1, 0.1], [-width * 0.5, 0.009, -0.5, 1], [width * 0.6, 0.009, 0.5, 1], [width, 0, 1, 0.1]]) {
      const q = at(p[0] + x * o, p[1] + y * o, d);
      k.vert(...q, ...[0, 1, 2].map((c) => (S[c] * x + T[c] * y) * side + N[c] * face), 0, 0);
    }
  });
  for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) { const a = first + i * 4 + j, b = first + ((i + 1) % n) * 4 + j; k.quad(a, b, b + 1, a + 1); }
  if (!k.glass) return;
  // Hardly any sheet of glass is quite flat: the reflections wander over it.
  const g = k.glass, start = g.count, m = [0, 1].map((c) => ring.reduce((sum, p) => sum + p[c], 0) / n);
  g.m.set(k.m);
  g.use(0, '#93a6a2', density);
  for (const p of ring) {
    const a = (p[0] - m[0]) * 0.05, b = (p[1] - m[1]) * 0.05;
    g.vert(...at(p[0], p[1], -depth), ...[0, 1, 2].map((c) => N[c] + S[c] * a + T[c] * b), p[0], p[1]);
  }
  for (let i = 1; i + 1 < n; i++) g.tri(start, start + i, start + i + 1);
}

// Everything at the helm that shows through the windows.
function helm(k, { y, w, f, b, sill, h }) {
  const top = y + h - 0.02, x = w > 1 ? -w * 0.3 : 0, at = f - 0.62;
  k.open(0.3).paletted(SLOT.HOUSE, PLAIN, 0.5).face([w, top, f], [-w, top, f], [-w, top, b], [w, top, b]);
  k.open(0.42).use(LAYER.WOOD, '#c9a678', 0.2).extrude([[f - 0.07, y + 0.02], [f - 0.07, sill + 0.06], [f - 0.24, sill + 0.06], [f - 0.52, sill - 0.05], [f - 0.52, y + 0.02]], w - 0.07);
  // Fish finder, plotter and radio on the console, compass between them.
  for (const [q, hw, hh, tone] of [[x + 0.02, 0.17, 0.13, '#17363f'], [x + 0.42, 0.14, 0.11, '#22304a'], [x - 0.36, 0.11, 0.08, '#20262a']]) {
    if (Math.abs(q) + hw > w - 0.08) continue;
    k.push().move(q, sill + 0.06 + hh, f - 0.32).yaw(Math.PI).pitch(-0.2).use(PLAIN, '#24272a', 0.25).rbox(0, 0, 0, hw, hh, 0.05, 0.014);
    k.use(PLAIN, tone, 0).box(-0.02, 0.008, 0.051, hw - 0.045, hh - 0.025, 0.002, 'z').use(PLAIN, '#8e9296', 0.2);
    for (let i = 0; i < 3; i++) k.box(hw - 0.022, hh * (0.5 - i * 0.5), 0.053, 0.009, 0.009, 0.004, 'z');
    k.pop();
  }
  k.use(PLAIN, '#e9e8e2', 0.2).turned(x + 0.235, sill + 0.05, f - 0.36, [[0.045, 0], [0.05, 0.04], [0.035, 0.075], [0, 0.085]], 8);
  k.push().move(x, sill - 0.02, at).pitch(0.35).use(PLAIN, '#3a2b20', 0.25);
  k.push().pitch(Math.PI / 2).ring(0, 0, 0, 0.2, 0.014, 18, 5).pop().use(GALV, '#ffffff', 0.15).cyl(0, 0, 0, 0, -0.02, 0.16, 0.022, 0.03, 8);
  for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 + 0.3; k.cyl(0, 0, 0, Math.cos(a) * 0.195, Math.sin(a) * 0.195, 0, 0.008, 0.007, 4, 0); }
  k.pop();
  k.use(PLAIN, '#23262a', 0.3).box(x + 0.32, sill + 0.02, f - 0.45, 0.05, 0.05, 0.05).use(GALV, '#ffffff', 0.1).cyl(x + 0.31, sill + 0.06, f - 0.45, x + 0.31, sill + 0.17, f - 0.49, 0.006, 0.006, 4).use(PLAIN, '#b8302a', 0.2).ball(x + 0.31, sill + 0.18, f - 0.49, 0.018, 6, 4);
  // Seat, and what hangs on the wall behind it.
  if (f - b > 1.5) {
    k.use(GALV, '#8f9294', 0.3).post(x, y, at - 0.5, 0.035, 0.6, 7).use(PLAIN, '#2c3f52', 0.35).rbox(x, y + 0.66, at - 0.5, 0.2, 0.05, 0.2, 0.03).rbox(x, y + 0.98, at - 0.7, 0.19, 0.26, 0.04, 0.03);
    k.use(PLAIN, '#e2672a', 0.35).rbox(w * 0.55, sill + 0.16, b + 0.14, 0.19, 0.27, 0.06, 0.05).use(PLAIN, '#d9d7cd', 0.2).box(w * 0.55, sill + 0.14, b + 0.2, 0.16, 0.02, 0.006);
    k.use(PLAIN, '#efece0', 0.1).box(-w * 0.72, sill + 0.24, b + 0.062, 0.13, 0.17, 0.004, 'z').use(PLAIN, '#5a86ad', 0.1).box(-w * 0.72, sill + 0.31, b + 0.067, 0.115, 0.08, 0.002, 'z');
  }
  k.open(1);
}

// Wiper with its motor over the screen, blade resting on the glass.
function wiper(k, x, low, high, screen, swing) {
  const at = (px, q, d) => [px, q, screen(q) + d], tip = at(x + Math.sin(swing) * (high - low) * 0.8, high - Math.cos(swing) * (high - low) * 0.8, 0.02);
  k.use(PLAIN, '#26282a', 0.3).rbox(x, high + 0.045, screen(high + 0.045) + 0.02, 0.045, 0.03, 0.03, 0.012);
  k.tube([at(x, high + 0.04, 0.05), at(lerp(x, tip[0], 0.5), lerp(high, tip[1], 0.5), 0.042), tip], 0.006, 4);
  const dx = Math.sin(swing) * 0.17, dy = -Math.cos(swing) * 0.17;
  k.tube([at(tip[0] - dx, tip[1] - dy, 0.008), at(tip[0] + dx * 0.6, tip[1] + dy * 0.6, 0.008)], 0.007, 4);
}

// Ring with its bands, hung against a wall that faces along x.
export function lifebuoy(k, x, y, z, side) {
  k.push().move(x + side * 0.055, y, z).roll(-side * Math.PI / 2);
  const p = Array.from({ length: 9 }, (_, i) => { const a = (i / 8) * Math.PI * 2; return [0.235 + Math.cos(a) * 0.058, Math.sin(a) * 0.045]; });
  for (let i = 0; i < 4; i++) {
    k.use(PLAIN, '#e4602a', 0.4).lathe(p, 7, Math.PI / 2 - 0.36, i * Math.PI / 2 + 0.18);
    k.use(PLAIN, '#efeee8', 0.4).lathe(p.map(([r, q]) => [0.235 + (r - 0.235) * 1.05, q * 1.05]), 2, 0.36, i * Math.PI / 2 - 0.18);
  }
  k.pop();
  k.use(GALV, '#ffffff', 0.4).box(x + side * 0.05, y + 0.2, z, 0.05, 0.012, 0.012);
}

// Standing at (z, y): half width w, length l, height h, front raked by r.
export function fineHouse(k, { z, y, w, l, h, r = 0.35, windows = 2, visor = 0.28, door = true }) {
  const b = z - l / 2, f = z + l / 2, sill = y + h * 0.5, head = y + h * 0.86, top = y + h, c = 0.06, thick = 0.05;
  const coarse = k.grade.round < 1, bend = coarse ? 1 : 3, front = (q) => f - r * clamp((q - sill) / (top - sill), 0, 1), low = sill + 0.08;
  const wall = () => k.paletted(SLOT.HOUSE, PLAIN, 0.45), window = (points) => rounded(points, 0.055, bend);
  helm(k, { y, w, f, b, sill, h });

  // Front, upright below and raked above the sill.
  const n = w > 0.95 ? 3 : 2, gap = 0.09, each = (2 * w - 0.2 - gap * (n - 1)) / n, long = Math.hypot(top - sill, r), rake = [0, (top - sill) / long, -r / long];
  const along = (q) => ((q - sill) * long) / (top - sill), lights = [];
  for (let i = 0; i < n; i++) { const x0 = 0.1 - c + i * (each + gap); lights.push(window([[x0, along(low)], [x0 + each, along(low)], [x0 + each, along(head)], [x0, along(head)]])); }
  const O = [-w + c, sill, f], wide = 2 * (w - c);
  wall().sheet([-w + c, y, f], PORT, UP, [[0, 0], [wide, 0], [wide, sill - y], [0, sill - y]]);
  k.sheet(O, PORT, rake, [[0, 0], [wide, 0], [wide, long], [0, long]], lights, thick, { inside: 0.4 });
  for (const ring of lights) glazing(k, O, PORT, rake, ring);
  for (let i = 0; i < n; i++) wiper(k, O[0] + 0.1 - c + i * (each + gap) + each * 0.5, low, head, front, (i % 2 ? -1 : 1) * 0.5);

  // Back wall with one window and a louvre.
  const back = window([[0.24, low - y], [0.24 + w * 0.62, low - y], [0.24 + w * 0.62, head - y], [0.24, head - y]]), B = [w - c, y, b];
  wall().sheet(B, STARBOARD, UP, [[0, 0], [wide, 0], [wide, h], [0, h]], [back], thick, { inside: 0.4 });
  glazing(k, B, STARBOARD, UP, back);
  k.use(GALV, '#d9dad6', 0.5).box(-w * 0.45, y + h * 0.74, b - 0.008, 0.16, 0.12, 0.008, 'Z');
  for (let i = 0; i < 5; i++) k.push().move(-w * 0.45, y + h * 0.74 - 0.08 + i * 0.04, b - 0.02).pitch(-0.7).box(0, 0, 0, 0.14, 0.004, 0.02).pop();

  // Sides, with a sliding door hung outside the wall.
  const doorway = door ? Math.min(0.62, l * 0.36) : 0, z1 = f - 0.14, z0 = b + 0.14 + doorway + (door ? 0.1 : 0), one = (z1 - z0 - 0.09 * (windows - 1)) / windows;
  for (const s of [1, -1]) {
    const S = s > 0 ? ASTERN : AHEAD, from = [s * w, y, s > 0 ? f : b], q = (zz) => (s > 0 ? f - zz : zz - b), order = (points) => (s > 0 ? points : points.reverse());
    const holes = [];
    for (let i = 0; i < windows; i++) {
      const a = z0 + i * (one + 0.09), e = a + one, t = i === windows - 1 ? Math.min(e, front(head) - 0.13) : e;
      holes.push(window(order([[q(e), low - y], [q(a), low - y], [q(a), head - y], [q(t), head - y]])));
    }
    const a = b + 0.13, e = a + doorway, leaf = order([[q(e), 0.05], [q(a), 0.05], [q(a), h * 0.88], [q(e), h * 0.88]]);
    const through = order([[q(e - 0.07), sill - y + 0.02], [q(a + 0.07), sill - y + 0.02], [q(a + 0.07), h * 0.83], [q(e - 0.07), h * 0.83]]);
    wall().sheet(from, S, UP, order([[q(f - c), 0], [q(b + c), 0], [q(b + c), h], [q(f - r - c), h], [q(f - c), sill - y]]), door ? [...holes, through] : holes, thick, { inside: 0.4 });
    for (const ring of holes) {
      glazing(k, from, S, UP, ring);
      // Two sashes, one behind the other.
      const mid = (ring.reduce((m, p) => Math.min(m, p[0]), 9) + ring.reduce((m, p) => Math.max(m, p[0]), -9)) / 2;
      if (one > 0.55) k.use(GALV, '#e6e6e2', 0.15).box(s * (w - 0.012), (low + head) / 2, s > 0 ? f - mid : b + mid, 0.01, (head - low) / 2, 0.016, 'yY');
    }
    if (door) {
      const F = [s * (w + 0.045), y, from[2]], light = window(order([[q(e - 0.1), sill - y + 0.06], [q(a + 0.1), sill - y + 0.06], [q(a + 0.1), h * 0.8], [q(e - 0.1), h * 0.8]]));
      // It runs in a dark gap.
      k.use(PLAIN, '#1d1e1f', 0.3).sheet([s * (w + 0.016), y, from[2]], S, UP, order([[q(e + 0.014), 0.04], [q(a - 0.014), 0.04], [q(a - 0.014), h * 0.89], [q(e + 0.014), h * 0.89]]), [through], 0.012, { edge: true });
      k.paletted(SLOT.HOUSE, PLAIN, 0.6).sheet(F, S, UP, rounded(leaf, 0.05, bend), [light], 0.032, { edge: true, inside: 0.4 });
      glazing(k, F, S, UP, light);
      const m = (a + e) / 2, X = s * (w + 0.03);
      k.use(GALV, '#ffffff', 0.3).box(X, y + h * 0.9, m + doorway * 0.42, 0.028, 0.022, doorway * 0.95).box(X, y + 0.03, m + doorway * 0.42, 0.026, 0.016, doorway * 0.95);
      const g = e - 0.055, H = s * (w + 0.045);
      k.tube([[H, y + h * 0.38, g], [H + s * 0.045, y + h * 0.39, g], [H + s * 0.045, y + h * 0.47, g], [H, y + h * 0.48, g]], 0.009, 5);
      for (const v of [a + 0.1, e - 0.1]) k.push().move(H, y + h * 0.885, v).roll(-s * Math.PI / 2).lathe([[0.026, 0, 1], [0.026, 0.012, 1], [0, 0.014]], 8).pop();
    }
    // Rounded corners where the walls meet.
    for (const [rows, turn] of [[[y, sill, top], 1], [[y, top], -1]]) {
      wall();
      const first = k.count, steps = coarse ? 1 : 2;
      for (const v of rows) for (let j = 0; j <= steps; j++) {
        const t = (j / steps) * Math.PI / 2, zc = turn > 0 ? front(v) - c : b + c;
        k.vert(s * (w - c + c * Math.cos(t)), v, zc + turn * c * Math.sin(t), s * Math.cos(t), 0.1, turn * Math.sin(t), 0, v / 2);
      }
      for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j < steps; j++) { const p = first + i * (steps + 1) + j; k.quad(p, p + 1, p + steps + 2, p + steps + 1); }
    }
    // Painted moulding under the windows.
    k.paletted(SLOT.STRIPE, PLAIN, 0.5).box(s * (w + 0.008), sill - 0.03, (z0 + f - c) / 2, 0.01, 0.028, (f - c - z0) / 2, s > 0 ? 'x' : 'X');
  }
  k.box(0, sill - 0.03, f + 0.008, w - c * 0.6, 0.028, 0.01, 'z');

  // Roof with a rolled edge, crowned so that the rain runs off, and a drip rail.
  const rz = z - r / 2 + visor / 2 - 0.02, rl = l / 2 - r / 2 + visor / 2 + 0.08, rw = w + 0.1;
  k.paletted(SLOT.ROOF, PLAIN, 0.4).rbox(0, top + 0.035, rz, rw, 0.042, rl, 0.034);
  k.patch(6, 1, (u, v) => [lerp(-rw + 0.04, rw - 0.04, u), top + 0.076 + 0.045 * Math.sin(u * Math.PI), lerp(rz + rl - 0.04, rz - rl + 0.04, v)]);
  const roof = (x) => top + 0.078 + 0.045 * Math.cos((x / rw) * Math.PI / 2);
  for (const s of [1, -1]) k.box(s * (rw - 0.02), top - 0.012, rz, 0.008, 0.014, rl - 0.03, 'Y');

  // Hand rails, searchlight on its yoke, horn, side lights in their screens, vent, aerials.
  const steel = () => k.use(GALV, '#ffffff', 0.25);
  for (const s of [1, -1]) {
    const x = s * w * 0.88, q = roof(x) - 0.01, za = z - l * 0.4, ze = z + l * 0.16, m = (za + ze) / 2;
    steel().tube([[x, q, za], [x, q + 0.1, za + 0.02], [x, q + 0.13, za + 0.06], [x, q + 0.13, ze - 0.06], [x, q + 0.1, ze - 0.02], [x, q, ze]], 0.014, 6).post(x, q, m, 0.011, 0.12, 5, 0);
    for (const v of [za, m, ze]) k.box(x, q + 0.004, v, 0.032, 0.006, 0.032, 'y');
    const Z = z + l * 0.18, Y = top - 0.13;
    k.use(PAINT, s > 0 ? '#c7372b' : '#1d8a5a', 0.25).box(s * (w + 0.012), Y, Z, 0.01, 0.075, 0.13).box(s * (w + 0.07), Y - 0.07, Z, 0.06, 0.006, 0.13).box(s * (w + 0.07), Y, Z - 0.125, 0.06, 0.075, 0.006);
    k.use(PLAIN, '#2a2c2e', 0.3).post(s * (w + 0.075), Y - 0.065, Z, 0.036, 0.024, 8).post(s * (w + 0.075), Y + 0.045, Z, 0.036, 0.02, 8).use(PLAIN, s > 0 ? '#d8332a' : '#23a06c', 0).post(s * (w + 0.075), Y - 0.042, Z, 0.03, 0.088, 8, 0);
  }
  const lx = w * 0.42, ly = roof(lx), lz = z + l * 0.24;
  steel().turned(lx, ly - 0.01, lz, [[0.05, 0], [0.05, 0.012, 1], [0.02, 0.02], [0.018, 0.08]], 8).tube([[lx - 0.1, ly + 0.2, lz], [lx - 0.095, ly + 0.1, lz], [lx, ly + 0.07, lz], [lx + 0.095, ly + 0.1, lz], [lx + 0.1, ly + 0.2, lz]], 0.009, 4);
  k.push().move(lx, ly + 0.2, lz).pitch(Math.PI / 2 - 0.06).use(PLAIN, '#e6e6e2', 0.3).lathe([[0.03, -0.12], [0.07, -0.1], [0.09, 0.02], [0.095, 0.1, 1], [0.085, 0.1, 1], [0.03, 0.03]], 14).use(PLAIN, '#dfe6e8', 0).lathe([[0.086, 0.088], [0.05, 0.1], [0, 0.104]], 12).pop();
  for (const o of [0, 0.09]) k.push().move(-w * 0.18 - o, roof(0) + 0.045, z + l * 0.2).pitch(Math.PI / 2).use(GALV, '#f3f3f0', 0.1).lathe([[0.022, -0.09], [0.016, -0.05], [0.015, 0.06], [0.024, 0.13 + o], [0.05, 0.19 + o], [0.046, 0.19 + o], [0.012, 0.1]], 10).pop();
  k.use(PLAIN, '#e9e8e2', 0.3).turned(-w * 0.45, roof(w * 0.45), z - l * 0.2, [[0.05, -0.02], [0.05, 0.12], [0.115, 0.135], [0.12, 0.155], [0.1, 0.2], [0, 0.225]], 12);
  k.turned(w * 0.1, roof(0) - 0.01, z - l * 0.3, [[0.03, 0], [0.012, 0.03], [0.012, 0.16], [0.055, 0.17], [0.06, 0.2], [0.035, 0.235], [0, 0.24]], 10);
  // Exhaust up the back wall, sooty at its mouth.
  if (door) {
    const ex = w * 0.72, ez = b - 0.1, tall = top + 0.62;
    k.use(GALV, '#b9b6ad', 0.6).tube([[ex, y + 0.02, ez], [ex, tall - 0.12, ez], [ex, tall - 0.03, ez - 0.03], [ex, tall + 0.02, ez - 0.11]], 0.045, 9).use(PLAIN, '#1a1816', 0.2).cyl(ex, tall + 0.014, ez - 0.095, ex, tall + 0.036, ez - 0.14, 0.047, 0.047, 9, 0).cyl(ex, tall + 0.02, ez - 0.11, ex, tall + 0.021, ez - 0.112, 0.043, 0.043, 9);
    steel();
    for (const v of [y + h * 0.3, y + h * 0.72]) k.ring(ex, v, ez, 0.052, 0.008, 10, 4).box(ex, v, ez + 0.075, 0.012, 0.012, 0.03);
    lifebuoy(k, -w - 0.012, y + h * 0.25, (z0 + z1) / 2 + 0.05, -1);
    // Extinguisher in its bracket by the door.
    k.use(PAINT, '#c22a22', 0.3).turned(w + 0.075, y + 0.3, z0 + 0.12, [[0.055, 0, 1], [0.058, 0.01], [0.058, 0.3], [0.03, 0.35], [0.016, 0.36]], 10).use(PLAIN, '#26282a', 0.3).box(w + 0.075, y + 0.68, z0 + 0.12, 0.014, 0.022, 0.05).tube([[w + 0.075, y + 0.67, z0 + 0.16], [w + 0.12, y + 0.6, z0 + 0.2], [w + 0.12, y + 0.4, z0 + 0.19]], 0.009, 4);
    steel().box(w + 0.02, y + 0.5, z0 + 0.12, 0.018, 0.012, 0.065);
  }
  if (w > 1.05 && door) {
    // Inflatable raft in its shell.
    const rx = w * 0.28, ry = roof(rx) + 0.21, za = z - l * 0.08;
    k.push().move(rx, ry, za).pitch(Math.PI / 2).use(PLAIN, '#f1f0ea', 0.35).lathe([[0, -0.4], [0.12, -0.385], [0.175, -0.33], [0.185, -0.012, 1], [0.2, -0.012, 1], [0.2, 0.012, 1], [0.185, 0.012, 1], [0.175, 0.33], [0.12, 0.385], [0, 0.4]], 16).pop();
    steel();
    for (const v of [-0.22, 0.22]) k.box(rx, ry - 0.19, za + v, 0.2, 0.025, 0.02).push().move(rx, ry, za + v).pitch(Math.PI / 2).ring(0, 0, 0, 0.187, 0.006, 16, 3).pop();
  }
}
