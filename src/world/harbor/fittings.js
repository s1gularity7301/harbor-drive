// What the boats carry: masts, fenders, winches, lamps, covers, motors, ropes and boxes.
// detail 0 is built for the eye a few metres away, 1 and 2 for the road and beyond.
import { clamp, lerp, rng, smoothstep } from '../../core/math.js';
import { LAYER } from './kit.js';
import { SLOT } from './hull.js';
import { fineHouse } from './wheelhouse.js';

const { PLAIN, PAINT, GALV, NET, ROPE, CLOTH, CRATE, FOAM, RUBBER, DECK, GLASS } = LAYER;

// Window pane: four corners counter-clockwise from outside, set in a rubber seal.
export function pane(k, a, b, c, d, detail) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const l = 1 / (Math.hypot(nx, ny, nz) || 1);
  nx *= l; ny *= l; nz *= l;
  const off = (p, o) => [p[0] + nx * o, p[1] + ny * o, p[2] + nz * o];
  if (detail === 0) {
    const m = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2], g = 1 + 0.05 / Math.max(0.2, Math.hypot(vx, vy, vz));
    const wide = (p) => off([m[0] + (p[0] - m[0]) * g, m[1] + (p[1] - m[1]) * g, m[2] + (p[2] - m[2]) * g], 0.004);
    k.use(RUBBER, '#ffffff', 0.1).face(wide(a), wide(b), wide(c), wide(d));
  }
  const was = k.fit;
  k.fit = true;
  k.use(GLASS, '#ffffff', 0).face(off(a, detail ? 0.02 : 0.009), off(b, detail ? 0.02 : 0.009), off(c, detail ? 0.02 : 0.009), off(d, detail ? 0.02 : 0.009));
  k.fit = was;
}

// Wheelhouse standing at (z, y): half width w, length l, height h, front raked by r.
export function house(k, spec, detail) {
  if (detail === 0) { fineHouse(k, spec); return; }
  const { z, y, w, l, h, r = 0.35, windows = 2, visor = 0.28, door = true } = spec;
  if (k.least) {
    // White box, dark band of windows, roof.
    k.paletted(SLOT.HOUSE, PLAIN, 0.3).box(0, y + h / 2, z, w, h / 2, l / 2 - r * 0.25, 'Y').use(GLASS, '#ffffff', 0).box(0, y + h * 0.68, z - 0.01, w + 0.02, h * 0.17, l / 2 - r * 0.25 + 0.03, 'Yz');
    k.paletted(SLOT.ROOF, PLAIN, 0.3).face([-w - 0.1, y + h, z + l / 2], [w + 0.1, y + h, z + l / 2], [w + 0.1, y + h, z - l / 2], [-w - 0.1, y + h, z - l / 2]);
    return;
  }
  const b = z - l / 2, f = z + l / 2, sill = y + h * 0.5, head = y + h * 0.86;
  k.paletted(SLOT.HOUSE, PLAIN, 0.45);
  const front = (q) => f - r * clamp((q - sill) / (y + h - sill), 0, 1);
  k.extrude([[b, y], [f, y], [f, sill], [f - r, y + h], [b, y + h]], w, detail < 2 ? 0.05 : 0);
  k.paletted(SLOT.ROOF, PLAIN, 0.4);
  if (detail < 2) k.rbox(0, y + h + 0.035, z - r / 2 + visor / 2 - 0.02, w + 0.09, 0.045, l / 2 - r / 2 + visor / 2 + 0.06, 0.035);
  else k.box(0, y + h + 0.035, z - r / 2 + visor / 2, w + 0.09, 0.045, l / 2 - r / 2 + visor / 2 + 0.06, 'y');
  // Front lights.
  const n = w > 0.95 ? 3 : 2, gap = 0.07, each = (2 * w - 0.16 - gap * (n - 1)) / n;
  if (detail === 2) pane(k, [-w + 0.1, sill + 0.08, front(sill + 0.08)], [w - 0.1, sill + 0.08, front(sill + 0.08)], [w - 0.1, head, front(head)], [-w + 0.1, head, front(head)], 2);
  else for (let i = 0; i < n; i++) {
    const x0 = -w + 0.08 + i * (each + gap), x1 = x0 + each;
    pane(k, [x0, sill + 0.08, front(sill + 0.08)], [x1, sill + 0.08, front(sill + 0.08)], [x1, head, front(head)], [x0, head, front(head)], detail);
  }
  // Side lights, and a sliding door aft of them.
  const doorway = door ? Math.min(0.62, l * 0.36) : 0;
  const z1 = f - 0.12, z0 = b + 0.12 + doorway + (door ? 0.08 : 0), run = z1 - z0, one = (run - 0.07 * (windows - 1)) / windows;
  for (const s of [1, -1]) {
    for (let i = 0; i < (detail === 2 ? 1 : windows); i++) {
      const a = z0 + i * (one + 0.07), c = detail === 2 ? z1 : a + one, top = i === windows - 1 || detail === 2 ? Math.min(c, front(head) - 0.1) : c;
      const p = [[s * w, sill + 0.08, a], [s * w, sill + 0.08, c], [s * w, head, top], [s * w, head, a]];
      if (s > 0) pane(k, p[1], p[0], p[3], p[2], detail); else pane(k, p[0], p[1], p[2], p[3], detail);
    }
    if (door && detail === 1) {
      const a = b + 0.12, c = a + doorway, X = s * (w + 0.03);
      k.paletted(SLOT.HOUSE, PLAIN, 0.6).box(s * (w + 0.015), y + h * 0.46, (a + c) / 2, 0.015, h * 0.42, doorway / 2, s > 0 ? 'x' : 'X');
      const p = [[X, sill + 0.06, a + 0.08], [X, sill + 0.06, c - 0.08], [X, head - 0.03, c - 0.08], [X, head - 0.03, a + 0.08]];
      if (s > 0) pane(k, p[1], p[0], p[3], p[2], 1); else pane(k, ...p, 1);
    }
  }
}

// Mast with crosstree, lamps, radar and whip aerials.
export function mast(k, { z, y, h, x = 0, radar = true, r = 0.045 }, detail) {
  if (k.least) { if (h > 3) { r = Math.max(r, 0.055); k.use(PAINT, '#e4e4df', 0.3).cyl(x, y, z, x, y + h, z, r, r, 3, 0); } return; }
  const sides = [12, 5, 4][detail];
  k.use(PAINT, '#e4e4df', 0.45).post(x, y, z, r, h, sides, 1, r * 0.62);
  if (detail === 2) return;
  k.cyl(x - 0.55, y + h * 0.72, z, x + 0.55, y + h * 0.72, z, 0.022, 0.022, 5);
  if (detail === 1) return;
  for (const s of [1, -1]) {
    k.use(GALV, '#9c9a94', 0.2).tube([[x + s * 0.5, y + h * 0.72, z], [x + s * 0.72, y - 0.1, z - 0.15]], 0.007, 3);
    k.use(PAINT, '#f1efe8', 0.1, 0).post(x + s * 0.5, y + h * 0.72, z, 0.045, 0.09, 8);
  }
  k.use(GLASS, '#ffffff', 0).post(x, y + h, z, 0.055, 0.11, 8);
  k.use(PAINT, '#e4e4df', 0.2).post(x, y + h + 0.11, z, 0.06, 0.02, 8);
  k.use(PAINT, '#f3f2ec', 0.05).post(x + 0.33, y + h * 0.72, z, 0.007, 1.7, 4, 0, 0.003).post(x - 0.36, y + h * 0.72, z, 0.007, 1.3, 4, 0, 0.003);
  if (radar) {
    k.use(PAINT, '#e4e4df', 0.3).box(x, y + h * 0.5, z + 0.18, 0.14, 0.02, 0.2);
    k.use(PLAIN, '#f3f3ef', 0.1).turned(x, y + h * 0.5 + 0.02, z + 0.24, [[0.2, 0, 1], [0.22, 0.03], [0.225, 0.07, 1], [0.216, 0.07, 1], [0.212, 0.13], [0.165, 0.18], [0.08, 0.2], [0, 0.203]], 18);
  }
}

// A tyre hung against the side on a rope.
export function tyre(k, h, z, side, detail, drop = 0.42) {
  const u = h.at(z), y = h.sheer(u) - drop, x = h.room(z, y);
  // Flat against the skin: turned to the line of the side and leaned with its flare.
  const [nx, ny, nz] = h.facing(z, y), plan = Math.atan2(nz, nx), flare = -Math.asin(ny), gap = 0.09;
  k.push().move(side * (x + nx * gap), y + ny * gap, z + nz * gap).yaw(-side * plan).roll(Math.PI / 2 - side * flare);
  if (detail === 0) {
    k.use(PLAIN, '#29292a', 0.45).lathe([[0.21, 0.02], [0.145, -0.05, 1], [0.18, -0.082], [0.25, -0.066, 1]], 16).lathe([[0.25, 0.066, 1], [0.21, 0.086], [0.165, 0.076], [0.145, 0.05, 1], [0.21, -0.02]], 16);
    k.use(RUBBER, '#ffffff', 0.4).lathe([[0.25, -0.066, 1], [0.267, -0.04], [0.267, 0.04], [0.25, 0.066, 1]], 16);
  } else { k.fewest = 9; k.use(RUBBER, '#ffffff', 0.4).ring(0, 0, 0, 0.21, 0.075, 9, 3); k.fewest = 0; }
  k.pop();
  if (detail) return;
  // The lanyard goes through the tyre and over the rail.
  const top = [side * (h.half(u) + 0.05), h.sheer(u) + 0.045, z], up = 0.16;
  const out = (q, r) => [side * (h.room(z, y + q) + r), y + q, z];
  k.use(ROPE, '#c9bfa2', 0.4).tube([out(up - 0.03, 0.03), out(up - 0.05, 0.19), out(up + 0.14, 0.18), out(up + 0.17, 0.06), top, [side * (h.half(u) - 0.12), h.sheer(u) + 0.045, z + 0.03]], 0.012, 5);
}

export function ballFender(k, h, z, side, colour, r = 0.17) {
  const u = h.at(z), y = h.sheer(u) - 0.5, [nx, , nz] = h.facing(z, y), l = Math.hypot(nx, nz);
  const x = Math.max(h.room(z, y), h.room(z, y + r * 0.7) - r * 0.3) + (nx / l) * r, zb = z + (nz / l) * r;
  k.use(PLAIN, colour, 0.35).turned(side * x, y, zb, [[0, -1.12], [0.45, -1.02], [0.8, -0.68], [0.98, -0.2], [0.96, 0.25], [0.74, 0.72], [0.4, 1.02], [0.2, 1.14]].map(([a, b]) => [a * r, b * r]), 14);
  k.use(PLAIN, '#2b4d86', 0.35).turned(side * x, y, zb, [[0.21, 1.1], [0.19, 1.34], [0.1, 1.42], [0, 1.42]].map(([a, b]) => [a * r, b * r]), 10);
  k.use(ROPE, '#d9d2bb', 0.4).tube([[side * x, y + r * 1.36, zb], [side * (h.half(u) + 0.045), h.sheer(u) + 0.04, z], [side * (h.half(u) - 0.1), h.sheer(u) + 0.045, z]], 0.01, 5);
}

export function crate(k, ...rest) { k.whole(() => fishBox(k, ...rest)); }
function fishBox(k, x, y, z, colour, full, yaw = 0, open = true) {
  k.push().move(x, y, z).yaw(yaw);
  k.fit = true;
  k.use(CRATE, colour, 0.35);
  k.box(0, 0.14, 0, 0.3, 0.14, 0.2, 'yY');
  k.fit = false;
  if (!k.plain) crateTrim(k, colour, 0, open);
  if (full) k.use(LAYER.FISH, '#ffffff', 0).face([-0.29, 0.22, 0.19], [0.29, 0.22, 0.19], [0.29, 0.22, -0.19], [-0.29, 0.22, -0.19]);
  else if (open || k.plain) k.open(0.45).use(CRATE, colour, 0.5).face([-0.29, 0.02, 0.19], [0.29, 0.02, 0.19], [0.29, 0.02, -0.19], [-0.29, 0.02, -0.19]).open(1);
  k.pop();
}

// What stands out from the walls of a fish box: rolled rim, corner posts, ledge and foot,
// and the inside of its walls. The box is 0.6 by 0.28 by 0.4 with its floor at `y`.
export function crateTrim(k, colour, y, open = true) {
  k.use(LAYER.PLAIN, colour, 0.3);
  for (const s of [1, -1]) {
    k.box(0, y + 0.264, s * 0.204, 0.311, 0.016, 0.009).box(s * 0.304, y + 0.264, 0, 0.009, 0.016, 0.196, 'zZ');
    k.box(0, y + 0.012, s * 0.2025, 0.3, 0.012, 0.004, 'y').box(s * 0.3025, y + 0.012, 0, 0.004, 0.012, 0.2, 'yzZ');
    for (const q of [-0.285, -0.098, 0.098, 0.285]) k.box(q, y + 0.136, s * 0.2025, q * q > 0.05 ? 0.017 : 0.008, 0.112, 0.0045, s > 0 ? 'yYz' : 'yYZ');
    for (const q of [-0.186, 0.186]) k.box(s * 0.3025, y + 0.136, q, 0.0045, 0.112, 0.016, s > 0 ? 'yYx' : 'yYX');
  }
  if (!open) return;
  k.fit = true; k.open(0.5).use(CRATE, colour, 0.4);
  for (const s of [1, -1]) {
    k.face([-s * 0.292, y + 0.02, -s * 0.192], [s * 0.292, y + 0.02, -s * 0.192], [s * 0.292, y + 0.278, -s * 0.192], [-s * 0.292, y + 0.278, -s * 0.192]);
    k.face([-s * 0.292, y + 0.02, s * 0.192], [-s * 0.292, y + 0.02, -s * 0.192], [-s * 0.292, y + 0.278, -s * 0.192], [-s * 0.292, y + 0.278, s * 0.192]);
  }
  k.fit = false; k.open(1);
}

export function netPile(k, x, y, z, rx, rz, h, colour, seed, detail, folds = 0) {
  if (k.least && !folds) { k.use(NET, colour, 0).box(x, y + h * 0.45, z, rx * 0.8, h * 0.45, rz * 0.8); return; }
  const n = folds ? 26 : [12, 7, 5][detail], random = rng(seed), p = [random() * 9, random() * 9, random() * 9];
  k.use(NET, colour, 0.25);
  k.patch(n, Math.max(3, n >> 1), (u, v) => {
    const a = u * Math.PI * 2, f = folds * (Math.sin(a * 9 + p[2] + v * 7) * 0.6 + Math.sin(a * 14 + p[0] - v * 11) * 0.4) * (1 - v), r = (1 - v) ** 0.45 * (1 + 0.16 * Math.sin(a * 3 + p[0]) + 0.1 * Math.sin(a * 5 + p[1] + v * 6) + f);
    return [x + Math.cos(a) * rx * r, y + h * Math.sin(v * Math.PI / 2) * (0.85 + 0.15 * Math.sin(a * 2 + p[2] + v * 5) + folds * 0.8 * Math.sin(a * 6 + v * 13 + p[1]) * v * (1 - v) * 2), z + Math.sin(a) * rz * r];
  }, [3.2 * rx, 1.6 * h + 1]);
}

// Net dropped on the ground in armfuls: soft lobes that sink into one another and a hem that
// lies flat. `shell` puts a second, looser layer that far outside the first.
export function netHeap(k, x, y, z, rx, rz, h, seed, nu, nv, shell = 0) {
  const TAU = Math.PI * 2, random = rng(seed), p = [random() * 9, random() * 9, random() * 9];
  k.patch(nu, nv, (u, v) => {
    const a = u * TAU, t = Math.max(0, (v - 0.14) / 0.86), hem = Math.max(0, 1 - v / 0.14), up = Math.sin(t * Math.PI / 2);
    const lobes = 0.17 * Math.sin(a * 2 + p[0]) + 0.10 * Math.sin(a * 3 + p[1] + t * 2.5) + 0.05 * Math.sin(a * 6 + p[2] - t * 5);
    const r = Math.sqrt(1 - t) * (1 + lobes * (1 - 0.6 * t)) + hem * (0.10 + 0.07 * Math.sin(a * 5 + p[1])) + shell * (1 - t);
    const roll = 0.13 * Math.sin(a * 2 + p[2] + t * 4) + 0.10 * Math.sin(a * 4 - t * 8 + p[0]) * (1 - t) + 0.07 * Math.sin(a * 5 + t * 11 + p[1]);
    return [x + Math.cos(a) * rx * r, y + 0.035 * Math.min(1, v / 0.14) + h * up * (0.92 + roll) + shell * 0.7 * Math.min(1, v * 5), z + Math.sin(a) * rz * r];
  }, [3.2 * rx, 1.6 * h + 1]);
}

// Rope laid down in rings, two abreast, with its end left lying.
export function coil(k, x, y, z, r, colour, turns = 3) {
  k.use(ROPE, colour, 0.35);
  if (k.plain) { k.turned(x, y, z, [[r, 0], [r - 0.02, turns * 0.036], [r - 0.09, 0.01]], 6); return; }
  const fine = k.grade.round === 1, per = fine ? 13 : 9, thick = 0.017, points = [], n = (turns + 2) * per;
  for (let i = 0; i <= n; i++) {
    const t = i / per, ring = Math.floor(t), a = t * Math.PI * 2, into = lerp(ring % 2, (ring + 1) % 2, smoothstep(0.8, 1, t - ring)), up = lerp(Math.floor(ring / 2), Math.floor((ring + 1) / 2), smoothstep(0.8, 1, t - ring));
    const d = r - 0.037 * into + 0.011 * Math.sin(a * 0.43 + ring * 2.1 + r * 40);
    points.push([Math.cos(a) * d, thick + up * 0.03 + 0.003 * Math.sin(a * 3), Math.sin(a) * d]);
  }
  const [ex, ey] = points[n], turn = (n / per) * Math.PI * 2, c = Math.cos(turn), s = Math.sin(turn);
  for (const [out, on, h] of [[0.03, 0.12, 0.6], [0.09, 0.22, 0], [0.13, 0.36, 0], [0.11, 0.5, 0]]) points.push([ex + c * out - s * on, lerp(thick, ey, h), points[n][2] + s * out + c * on]);
  k.push().move(x, y, z).tube(points, thick, 4).pop();
}

// Overhead cover on a pipe frame, sagging slightly between the bars.
export function awning(k, { z0, z1, w, y, foot, bow = 0.1 }, detail) {
  k.use(GALV, '#dcdcd8', 0.3);
  for (const z of detail === 2 ? [z0] : [z0 + 0.06, z1 - 0.06]) for (const s of [1, -1]) k.post(s * (w - 0.04), foot, z, 0.02, y - foot, detail ? 4 : 8, 0);
  const n = [8, 4, 2][detail], m = [6, 2, 1][detail], over = (u) => y + bow * Math.sin(u * Math.PI);
  if (detail === 0) {
    for (const s of [1, -1]) k.tube([[s * (w - 0.04), y - 0.02, z0], [s * (w - 0.04), y - 0.02, z1]], 0.018, 6);
    // Hoops that carry the cloth, and stays to keep the frame square.
    for (const z of [z0 + 0.06, (z0 + z1) / 2, z1 - 0.06]) k.tube(Array.from({ length: 7 }, (_, i) => [lerp(-w + 0.04, w - 0.04, i / 6), over(i / 6) - 0.045, z]), 0.014, 5);
    for (const s of [1, -1]) k.tube([[s * (w - 0.04), y - 0.45, z0 + 0.06], [s * (w - 0.04), y - 0.03, z0 + 0.5]], 0.011, 4);
  }
  k.paletted(SLOT.CANVAS, CLOTH, 0.5);
  // Drawn tight over the hoops, slack between them and towards the laced edges.
  k.patch(n, detail ? m : 8, (u, v) => { const slack = Math.sin(v * Math.PI * 2) ** 2, e = Math.abs(u * 2 - 1); return [lerp(-w, w, u), over(u) - slack * (0.035 + 0.02 * Math.sin(u * 9 + 1)) - (detail ? 0 : 0.012 * e * e * (1 - Math.cos(v * 12 * Math.PI))), lerp(z0, z1, v)]; }, [2 * w, z1 - z0]);
  if (detail > 0) return;
  for (const s of [1, -1]) {
    k.paletted(SLOT.CANVAS, CLOTH, 0.5).patch(m * 2, 1, (u, v) => [s * (w + 0.012 * v), y - (0.11 + 0.025 * Math.cos(u * 6 * Math.PI)) * v, lerp(z0, z1, u)], [z1 - z0, 0.13]);
    // Laced to the rail.
    k.use(ROPE, '#e6e0cc', 0.2);
    for (let i = 0; i <= 6; i++) { const z = lerp(z0 + 0.05, z1 - 0.05, i / 6); k.tube([[s * (w + 0.006), y - 0.05, z], [s * (w - 0.03), y - 0.045, z + 0.02]], 0.005, 3); }
  }
}

// Hatch to the hold: coaming, a lid that laps over it, hinges, dogs and sunk handles.
export function hatch(k, x, y, z, hx, hz, detail) {
  if (k.least) return;
  if (detail > 0) { k.paletted(SLOT.HULL, DECK, 0.6).box(x, y + 0.08, z, hx, 0.08, hz, 'y'); return; }
  k.paletted(SLOT.HULL, PLAIN, 0.65).rbox(x, y + 0.055, z, hx - 0.03, 0.07, hz - 0.03, 0.02);
  k.paletted(SLOT.HULL, DECK, 0.6).rbox(x, y + 0.145, z, hx, 0.024, hz, 0.014);
  for (const s of [1, -1]) {
    k.use(PLAIN, '#3a3c3b', 0.5).box(x + s * hx * 0.5, y + 0.1695, z + hz * 0.55, 0.075, 0.001, 0.035, 'yxXzZ');
    k.use(GALV, '#ffffff', 0.35).tube([[-0.055, 0.17, 0], [-0.05, 0.185, 0], [0.05, 0.185, 0], [0.055, 0.17, 0]].map(([a, b, c]) => [x + s * hx * 0.5 + a, y + b, z + hz * 0.55 + c]), 0.007, 5);
    k.box(x + s * hx * 0.6, y + 0.15, z - hz - 0.006, 0.05, 0.022, 0.008).cyl(x + s * hx * 0.6 - 0.05, y + 0.168, z - hz - 0.006, x + s * hx * 0.6 + 0.05, y + 0.168, z - hz - 0.006, 0.01, 0.01, 6);
    k.box(x + s * hx * 0.72, y + 0.1, z + hz - 0.018, 0.02, 0.045, 0.014).post(x + s * hx * 0.72, y + 0.14, z + hz + 0.014, 0.011, 0.045, 6);
  }
}

// Outboard motor clamped to the transom, tiller inboard.
export function outboard(k, z, y, detail) {
  k.push().move(0, y, z - 0.24);
  if (detail > 0) { k.use(PLAIN, '#23262b', 0.2).box(0, 0.34, -0.02, 0.14, 0.18, 0.2).box(0, -0.1, -0.02, 0.05, 0.3, 0.08, 'Y').pop(); return; }
  // Cowling, fuller at the back, over the pan it closes on.
  const round = (v, e) => Math.sign(v) * Math.abs(v) ** e;
  const shell = (low, high, fat) => k.patch(18, 7, (u, v) => {
    const a = u * Math.PI * 2, t = v * Math.PI * 0.5, r = Math.cos(t) ** 0.36;
    return [round(Math.cos(a), 0.62) * 0.142 * fat * r, lerp(low, high, Math.sin(t) ** 0.8), -0.03 + round(Math.sin(a), 0.62) * 0.21 * fat * r - 0.02 * v];
  });
  k.use(PLAIN, '#202329', 0.16); shell(0.27, 0.56, 1);
  k.use(PLAIN, '#3b3f45', 0.3).push().move(0, 0.29, -0.03).size(0.142, 1, 0.21).lathe([[0.55, -0.12], [0.86, -0.08], [1.02, -0.02], [1.02, 0], [0.94, 0.004]], 18).pop();
  k.use(PLAIN, '#c9cdd0', 0.15).box(0, 0.37, -0.02, 0.1445, 0.012, 0.1, 'yYzZ').box(0, 0.4, -0.03, 0.143, 0.006, 0.08, 'yYzZ');
  k.use(PLAIN, '#2c3036', 0.3).extrude([[-0.13, 0.2], [0.05, 0.2], [0.035, -0.4], [0.03, -0.62], [-0.1, -0.62], [-0.1, -0.4]], 0.042, 0.018);
  k.rbox(0, -0.47, -0.08, 0.085, 0.007, 0.17, 0.005).extrude([[-0.12, -0.62], [0.03, -0.64], [-0.02, -0.86], [-0.08, -0.87]], 0.012, 0.005);
  k.push().move(0, -0.7, -0.06).pitch(Math.PI / 2).lathe([[0, 0.17], [0.03, 0.14], [0.046, 0.06], [0.046, -0.08], [0.036, -0.13]], 10);
  k.use(PLAIN, '#17181a', 0.2).lathe([[0, -0.21], [0.03, -0.2], [0.036, -0.13]], 10);
  for (let b = 0; b < 3; b++) k.push().yaw((b / 3) * Math.PI * 2).move(0, -0.165, 0).patch(3, 3, (p, q) => { const c = 0.13 * Math.sin((q * 0.8 + 0.2) * Math.PI) ** 0.6 * (p - 0.5); return [c * 0.75, c * 0.65, 0.03 + q * 0.09]; }).pop();
  k.pop();
  // Clamp bracket over the transom, tiller with its grip, fuel line.
  k.use(PLAIN, '#4a4e54', 0.4);
  for (const s of [1, -1]) k.push().move(s * 0.09, 0, 0).extrude([[0.02, 0.16], [0.28, 0.21], [0.32, 0.17], [0.32, 0.03], [0.28, 0.03], [0.27, 0.15], [0.17, 0.15], [0.14, -0.18], [0.06, -0.18]], 0.012, 0.004).pop().use(GALV, '#ffffff', 0.2).cyl(s * 0.09, 0.08, 0.3, s * 0.09, 0.08, 0.39, 0.009, 0.009, 6).box(s * 0.09, 0.08, 0.39, 0.035, 0.007, 0.007).use(PLAIN, '#4a4e54', 0.4);
  k.use(PLAIN, '#26292e', 0.3).tube([[0.03, 0.3, 0.14], [0.05, 0.36, 0.3], [0.07, 0.4, 0.52]], 0.017, 7).tube([[0.07, 0.4, 0.5], [0.085, 0.42, 0.65]], 0.024, 8);
  k.use(PLAIN, '#17181a', 0.2).tube([[-0.05, 0.28, 0.14], [-0.12, 0.22, 0.34], [-0.22, -0.1, 0.46], [-0.3, -0.18, 0.62]], 0.008, 4);
  k.pop();
}

// Rail on stanchions, following the sheer.
export function handrail(k, h, from, to, height, detail) {
  if (detail > 0) return;
  k.use(GALV, '#e2e2de', 0.2);
  for (const s of [1, -1]) {
    const n = 9, top = [], mid = [];
    for (let i = 0; i <= n; i++) {
      const u = lerp(from, to, i / n), x = s * Math.max(0.05, h.half(u) - 0.07), y = h.sheer(u), z = h.sheerZ(u);
      top.push([x, y + height, z]); mid.push([x, y + height * 0.52, z]);
      if (i % 2 === 1 || i === 0) k.post(x, y, z, 0.012, height, 5, 0);
    }
    k.tube(top, 0.015, 5); k.tube(mid, 0.01, 4);
  }
}

// Line hauler: a grooved wheel on a hydraulic motor, on a pillar by the rail.
export function hauler(k, h, z, side, detail) {
  if (k.least) return;
  const u = h.at(z), x = side * (h.half(u) - 0.16), y = h.sheer(u);
  k.use(PAINT, '#3f7f9a', 0.55);
  if (detail > 0) { k.box(x, y + 0.25, z, 0.1, 0.28, 0.12, 'y').use(GALV, '#ffffff', 0.35).cyl(x + side * 0.1, y + 0.44, z, x + side * 0.24, y + 0.44, z, 0.17, 0.17, 7); return; }
  k.turned(x, y - 0.5, z, [[0.11, 0], [0.11, 0.015, 1], [0.06, 0.02], [0.055, 0.8]], 12).rbox(x, y + 0.42, z, 0.09, 0.11, 0.12, 0.03);
  k.push().move(x + side * 0.09, y + 0.44, z).roll(-side * Math.PI / 2);
  k.lathe([[0.075, -0.02], [0.075, 0.03, 1], [0.05, 0.03]], 12);
  k.use(GALV, '#ffffff', 0.35).lathe([[0.03, 0.03], [0.185, 0.03, 1], [0.2, 0.036], [0.2, 0.05], [0.12, 0.1], [0.115, 0.115], [0.12, 0.13], [0.2, 0.18], [0.2, 0.194], [0.185, 0.2, 1], [0.06, 0.2, 1], [0.05, 0.215], [0, 0.215]], 20);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; k.turned(Math.cos(a) * 0.1, 0.2, Math.sin(a) * 0.1, [[0.012, 0], [0.012, 0.012, 1], [0, 0.012]], 6); }
  k.pop();
  // Hoses down to the deck, the valve lever, and the roller that leads the line in.
  k.use(PLAIN, '#1d1e20', 0.3);
  for (const s of [1, -1]) k.tube([[x - side * 0.09, y + 0.44, z + s * 0.05], [x - side * 0.2, y + 0.36, z + s * 0.07], [x - side * 0.17, y - 0.05, z + s * 0.08], [x - side * 0.08, y - 0.44, z + s * 0.06]], 0.013, 5);
  k.use(GALV, '#ffffff', 0.2).cyl(x, y + 0.52, z - 0.06, x - side * 0.05, y + 0.72, z - 0.1, 0.008, 0.008, 5).use(PLAIN, '#b8302a', 0.2).ball(x - side * 0.05, y + 0.73, z - 0.1, 0.022, 7, 5);
  const rail = side * (h.half(u) + 0.03);
  k.use(GALV, '#ffffff', 0.35).box(rail, y + 0.09, z - 0.17, 0.03, 0.055, 0.008).box(rail, y + 0.09, z + 0.17, 0.03, 0.055, 0.008).use(PLAIN, '#e0752e', 0.35).cyl(rail, y + 0.1, z - 0.16, rail, y + 0.1, z + 0.16, 0.034, 0.034, 10);
}

// Glass lamp with its cap, hanging from (x, y, z).
function lamp(k, x, y, z, detail) {
  if (detail === 2) return;
  k.push().move(x, y, z);
  if (detail === 1) {
    k.use(PLAIN, '#c4ced0', 0).lathe([[0, -0.37], [0.095, -0.24], [0.045, -0.06], [0.045, 0.02]], 5);
  } else {
    // Clear bulb with the burner inside it, in a porcelain socket.
    const bulb = [[0.012, -0.395], [0.05, -0.365], [0.082, -0.305], [0.094, -0.235], [0.08, -0.165], [0.052, -0.115], [0.044, -0.08]], sides = k.grade.round < 1 ? 8 : 10;
    if (k.glass) { k.glass.m.set(k.m); k.glass.use(0, '#dfe9ea', 0.3).lathe(bulb, sides); }
    k.use(PLAIN, '#f6f5ee', 0).post(0, -0.33, 0, 0.017, 0.16, 5, 0).use(GALV, '#cfcabd', 0.2).post(0, -0.17, 0, 0.008, 0.09, 3, 0);
    k.use(PLAIN, '#dcd8cb', 0.35).lathe([[0.048, -0.1, 1], [0.054, -0.09], [0.054, -0.005], [0.018, 0.03]], sides);
  }
  k.pop();
}

// Two long rows of lamps on a frame over the deck.
export function lampRows(k, { z0, z1, y, x, count, foot, width }, detail) {
  if (k.least) {
    for (const z of [z0, z1]) for (const s of [1, -1]) k.use(PAINT, '#d9d9d3', 0.3).cyl(s * x * 1.35, foot(z), z, s * x, y, z, 0.05, 0.05, 3, 0);
    for (const s of [1, -1]) k.use(PLAIN, '#d7e0e1', 0).face([s * x, y - 0.22, z0], [s * x, y - 0.22, z1], [s * x, y + 0.16, z1], [s * x, y + 0.16, z0]);
    return;
  }
  k.use(PAINT, '#d9d9d3', 0.5);
  const posts = [z0, lerp(z0, z1, 0.5), z1];
  for (const z of posts) {
    for (const s of [1, -1]) k.cyl(s * Math.min(x * 1.35, width(z)), foot(z), z, s * x, y + 0.18, z, 0.034, 0.028, detail ? 4 : 9, 0);
    k.cyl(-x, y + 0.18, z, x, y + 0.18, z, 0.026, 0.026, detail ? 4 : 8, 0);
  }
  for (const s of [1, -1]) {
    k.cyl(s * x, y + 0.18, z0, s * x, y + 0.18, z1, 0.026, 0.026, detail ? 4 : 8, 0);
    if (detail === 0) k.use(RUBBER, '#ffffff', 0).tube([[s * x, y + 0.23, z0], [s * x * 0.9, y + 0.2, lerp(z0, z1, 0.3)], [s * x, y + 0.23, lerp(z0, z1, 0.62)], [s * x, y + 0.23, z1]], 0.014, 4).use(PAINT, '#d9d9d3', 0.5);
    for (let i = 0; i < count; i++) lamp(k, s * x, y + 0.13, lerp(z0, z1, (i + 0.5) / count), detail);
    if (detail === 2) k.use(PLAIN, '#c4ced0', 0).box(s * x, y - 0.1, (z0 + z1) / 2, 0.06, 0.09, (z1 - z0) / 2);
    k.use(PAINT, '#d9d9d3', 0.5);
  }
}

// Automatic jigging machine: a cabinet with its panel, an oval drum on each side that winds
// the line, and the rollers over the rail the line runs out on.
export function jigger(k, h, z, side, detail) {
  const u = h.at(z), y = h.sheer(u);
  k.push().move(side * (h.half(u) - 0.12), y, z);
  if (detail > 0) {
    k.use(PAINT, '#d8dad6', 0.45).box(0, 0.32, 0, 0.09, 0.3, 0.13, 'y').use(PAINT, '#2f6f8f', 0.4);
    for (const s of [1, -1]) k.box(0, 0.46, s * 0.25, 0.09, 0.15, 0.08);
    k.use(PLAIN, '#e0752e', 0.3).box(side * 0.6, 0.27, 0, 0.03, 0.03, 0.26).pop();
    return;
  }
  k.use(GALV, '#d9dbd8', 0.45).box(0, 0.045, 0, 0.1, 0.012, 0.13).post(0, 0.05, 0, 0.045, 0.2, 10, 0);
  k.use(PAINT, '#e3e4df', 0.45).rbox(0, 0.42, 0, 0.1, 0.19, 0.13, 0.03);
  // Panel towards the deck: screen, dial and switches.
  const X = -side * 0.102, face = side > 0 ? 'X' : 'x';
  k.use(PLAIN, '#2b3035', 0.3).box(X, 0.47, 0, 0.004, 0.09, 0.09, face).use(PLAIN, '#7f9a86', 0).box(X - side * 0.004, 0.505, 0.012, 0.003, 0.032, 0.056, face);
  k.use(PLAIN, '#d8d9d5', 0.2);
  for (const q of [-0.055, -0.018, 0.02]) k.cyl(X, 0.42, q, X - side * 0.02, 0.42, q, 0.012, 0.01, 7);
  k.use(PLAIN, '#c8372c', 0.2).cyl(X, 0.42, 0.06, X - side * 0.018, 0.42, 0.06, 0.015, 0.015, 8);
  for (const s of [1, -1]) {
    k.push().move(side * 0.01, 0.46, s * 0.14).pitch(s * Math.PI / 2).use(GALV, '#ffffff', 0.3).lathe([[0.022, -0.02], [0.022, 0.06]], 8).size(0.7, 1, 1.12);
    k.use(PAINT, '#2f6f8f', 0.4).lathe([[0.05, 0.05], [0.158, 0.052, 1], [0.165, 0.066, 1], [0.13, 0.068, 1]], 12).lathe([[0.13, 0.2, 1], [0.165, 0.202, 1], [0.158, 0.216, 1], [0, 0.218]], 12);
    k.use(ROPE, '#c4d3a4', 0.2).lathe([[0.13, 0.068], [0.15, 0.1], [0.15, 0.17], [0.13, 0.2]], 12).pop();
  }
  // Frame over the side, held up by a stay.
  const out = (d, q, zz) => [side * d, q, zz];
  k.use(GALV, '#ffffff', 0.3);
  for (const s of [1, -1]) k.tube([out(0.02, 0.09, s * 0.32), out(0.4, 0.16, s * 0.32), out(0.74, 0.3, s * 0.3)], 0.013, 6).tube([out(0.09, 0.5, s * 0.1), out(0.62, 0.26, s * 0.31)], 0.006, 4);
  k.tube([out(0.02, 0.09, -0.33), out(0.02, 0.09, 0.33)], 0.013, 6);
  for (const d of [0.16, 0.27, 0.38, 0.49]) k.tube([out(d, 0.115 + d * 0.13, -0.32), out(d, 0.095 + d * 0.13, 0), out(d, 0.115 + d * 0.13, 0.32)], 0.006, 4);
  k.use(PLAIN, '#e0752e', 0.3).cyl(...out(0.74, 0.31, -0.29), ...out(0.74, 0.31, 0.29), 0.034, 0.034, 12).use(PLAIN, '#e8e6dd', 0.35).cyl(...out(0.58, 0.245, -0.3), ...out(0.58, 0.245, 0.3), 0.024, 0.024, 10);
  k.pop();
}

// Flags hung along a line, each bellying a little to leeward.
export function dress(k, a, b, n, detail = 0) {
  const len = Math.hypot(b[1] - a[1], b[2] - a[2], b[0] - a[0]), cols = k.plain ? 1 : [5, 2, 1][detail];
  for (let i = 0; i < n; i++) {
    const t0 = (i + 0.12) / n, t1 = (i + 0.88) / n, tall = Math.min(1.25, (len / n) * 0.62), [u0, v0, u1, v1] = k.signs.rects[`flag${(i % 3) + 1}`];
    if (k.plain) k.use(PLAIN, ['#1d57a5', '#c8322b', '#1c7a5b'][i % 3], 0); else k.use(LAYER.SIGN, '#ffffff', 0.12);
    const id = [];
    for (let j = 0; j <= 2; j++) for (let c = 0; c <= cols; c++) {
      const s = c / cols, d = j / 2, t = lerp(t0, t1, s), out = (0.16 * Math.sin(s * 5 + i * 1.7) + 0.22) * d * tall;
      id.push(k.vert(lerp(a[0], b[0], t) + out, lerp(a[1], b[1], t) - d * tall, lerp(a[2], b[2], t), 1, 0.25, 0.5 * Math.cos(s * 5 + i * 1.7), lerp(u0, u1, s), lerp(v1, v0, d)));
    }
    for (let j = 0; j < 2; j++) for (let c = 0; c < cols; c++) { const q = j * (cols + 1) + c; k.quad(id[q], id[q + 1], id[q + cols + 2], id[q + cols + 1]); }
  }
}

export function rigging(k, lines, detail) {
  if (detail === 2) return;
  k.use(PLAIN, '#a8a69e', 0.1);
  for (const l of lines) k.tube(l, detail ? 0.014 : 0.009, 3);
}

// Loose gear on a working deck, different on every boat type.
export function litter(k, h, spots, level, seed, detail) {
  if (detail > 0) return;
  const random = rng(seed), colours = ['#2c6db5', '#e3b62f', '#2c6db5', '#d8d8d2', '#3d8f6a'];
  for (const [wide, z] of spots) {
    const y = level(h.at(z)) + 0.01, what = random();
    const free = Math.max(0, Math.min(h.room(z - 0.3, y), h.room(z + 0.3, y)) - 0.45), x = clamp(wide, -free, free);
    if (what < 0.4) { const n = random.int(1, 3); for (let i = 0; i < n; i++) crate(k, x, y + i * 0.27, z, random.pick(colours), i === n - 1 && random.chance(0.4), random.range(-0.2, 0.2)); }
    else if (what < 0.6) coil(k, x, y, z, random.range(0.2, 0.3), random.pick(['#d8cfae', '#3f7fb0', '#c9742e', '#b9b7ad']));
    else if (what < 0.75) { k.use(PLAIN, random.pick(['#2f6fb5', '#d44f2d', '#e9e6dc']), 0.4).turned(x, y, z, [[0.12, 0], [0.16, 0.3], [0.15, 0.3], [0.11, 0.03], [0, 0.03]], 10); }
    else if (what < 0.9) for (let i = 0; i < 3; i++) k.use(PLAIN, random.pick(['#e8692b', '#e9b22b', '#e8692b']), 0.4).ball(x + random.range(-0.25, 0.25), y + 0.14, z + random.range(-0.25, 0.25), 0.14, 8, 5);
    else { k.fit = true; k.use(FOAM, '#ffffff', 0.35).box(x, y + 0.16, z, 0.3, 0.16, 0.2, 'y'); k.fit = false; }
  }
}

// A sail lashed along its boom.
export function furled(k, a, b, detail) {
  if (detail === 2) return;
  k.use(PAINT, '#d9d6cb', 0.5).cyl(...a, ...b, 0.035, 0.03, detail ? 4 : 6);
  k.paletted(SLOT.CANVAS, CLOTH, 0.5);
  const n = detail ? 3 : 8;
  k.patch(detail ? 5 : 8, n, (u, v) => { const w = u * Math.PI * 2, r = (0.13 + 0.03 * Math.sin(v * 25)) * Math.sin(Math.min(1, v * 5, (1 - v) * 5) * 1.57 + 0.05); return [Math.cos(w) * r, lerp(a[1], b[1], v) + 0.1 + Math.sin(w) * r, lerp(a[2], b[2], v)]; }, [0.8, 2]);
}

// Fish and squid split open along the back and dried, in the colour in use. They hang from the
// origin with the inside towards +z; rows are [how far down, half the width]. The two halves
// stand out by `out`, the rim has curled and browned, and so has the place of the backbone.
const browned = new Map();
export function splitFish(k, rows, out, bone = true) {
  const flesh = k.rgb, first = k.count;
  let dark = browned.get(flesh);
  if (!dark) { dark = [flesh.map((v, i) => Math.round(v * [0.9, 0.79, 0.68][i])), flesh.map((v, i) => Math.round(v * [0.93, 0.84, 0.76][i]))]; browned.set(flesh, dark); }
  const across = bone ? [[-1, 0, dark[0]], [-0.5, 1, flesh], [0, 0.3, dark[1]], [0.5, 1, flesh], [1, 0, dark[0]]] : [[-1, 0, dark[0]], [0, 1, flesh], [1, 0, dark[0]]], n = across.length;
  for (const [down, half] of rows) for (const [side, lift, colour] of across) { k.rgb = colour; k.vert(side * half, -down, out * lift, side * 0.7, 0, 1, side * half, down); }
  k.rgb = flesh;
  for (let j = 0; j + 1 < rows.length; j++) for (let c = 0; c + 1 < n; c++) { const a = first + j * n + c; k.quad(a, a + n, a + n + 1, a + 1); }
}

export function floatLine(k, points, colour, every = 2) {
  const fine = [];
  for (let i = 0; i + 1 < points.length; i++) for (let j = 0; j < 3; j++) fine.push(points[i].map((v, c) => lerp(v, points[i + 1][c], j / 3)));
  k.use(ROPE, '#cfc6a6', 0.3).tube(fine, 0.014, 4);
  fine.forEach((p, i) => { if (i % every === 0) k.use(PLAIN, colour, 0.35).ball(p[0], p[1] + 0.03, p[2], 0.065, 9, 6, 1.3); });
}
