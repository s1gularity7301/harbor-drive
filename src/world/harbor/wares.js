// Things a fishing port leaves standing about: walls of fish boxes, ice tubs, squid on
// the line, hose reels, tyres, timber, trestles, stalls and benches.
import { lerp, rng } from '../../core/math.js';
import { splitFish } from './fittings.js';
import { LAYER } from './kit.js';
import { DECK, MARK } from './layout.js';

const { PLAIN, PAINT, GALV, WOOD, NET, ROPE, TARP, CLOTH, CRATE, FOAM, RUBBER, FISH } = LAYER;
const Y = DECK;
export const BLUES = ['#2c6db5', '#2c6db5', '#3b79bd', '#245f9f'], YELLOWS = ['#e3b62f', '#e3b62f', '#d9a51f'];

// Columns of nested fish boxes, tied together in blocks: nx by nz columns, up to `high` boxes.
// Each column is one tall box; the texture draws the single boxes.
export function boxWall(yard, x, z, yaw, nx, nz, high, seed, colours = BLUES, y = Y) {
  const k = yard.small(x), random = rng(seed), px = 0.63, pz = 0.44, hx = (nx * px) / 2, hz = (nz * pz) / 2;
  let top = 0;
  k.push().move(x, y, z).yaw(yaw);
  for (let i = 0; i < nx; i++) {
    let colour = random.pick(colours);
    for (let j = 0; j < nz; j++) {
      const slope = Math.min(1, 0.45 + 0.75 * Math.sin(((i + 0.7) / (nx + 0.4)) * Math.PI)), n = Math.max(1, Math.round(high * slope - random() * 1.7)), h = n * 0.27;
      if (random() < 0.45) colour = random.pick(colours);
      top = Math.max(top, h);
      const cx = -hx + (i + 0.5) * px + random.range(-0.012, 0.012), cz = -hz + (j + 0.5) * pz + random.range(-0.012, 0.012), a = 0.3, b = 0.2;
      k.push().move(cx, 0, cz).yaw(random.range(-0.03, 0.03)).use(CRATE, colour, 0.42);
      for (const [p, q, w] of [[[-a, b], [a, b], j === nz - 1], [[a, -b], [-a, -b], j === 0], [[a, b], [a, -b], true], [[-a, -b], [-a, b], true]]) {
        // Faces between two columns only show their upper part.
        if (w || !k.least) k.face([p[0], 0.01, p[1]], [q[0], 0.01, q[1]], [q[0], h, q[1]], [p[0], h, p[1]], [0, 0, 1, n]);
      }
      // The topmost box stands open.
      k.open(0.5).use(CRATE, colour, 0.5).face([-a, h - 0.2, b], [a, h - 0.2, b], [a, h - 0.2, -b], [-a, h - 0.2, -b], [0, 0, 1, 1]).open(1);
      k.pop();
    }
  }
  k.proxy(() => k.use(PLAIN).box(0, top * 0.42, 0, hx * 0.96, top * 0.42, hz * 0.96, 'y'));
  k.pop();
  yard.solid(x, z, hx, hz, Math.min(2, top), { yaw, y });
}

// Insulated tub on skids, full of ice, lidded, or empty.
export function tub(yard, x, z, yaw, colour = '#2c68ad', fill = 'ice', y = Y) {
  const k = yard.small(x);
  k.push().move(x, y, z).yaw(yaw);
  k.use(PLAIN, colour, 0.45).rbox(0, 0.52, 0, 0.7, 0.37, 0.56, 0.07);
  if (!k.least) for (const q of [-0.4, 0, 0.4]) k.use(PLAIN, colour, 0.7).box(0, 0.08, q, 0.62, 0.075, 0.07);
  for (const s of [1, -1]) k.box(0, 0.62, s * 0.565, 0.3, 0.035, 0.02).box(s * 0.705, 0.62, 0, 0.02, 0.035, 0.24);
  if (fill === 'lid') k.use(PLAIN, '#dfe2de', 0.45).rbox(0, 0.93, 0, 0.73, 0.055, 0.59, 0.03);
  else {
    k.open(0.6).use(PLAIN, colour, 0.5).face([-0.6, 0.892, 0.46], [0.6, 0.892, 0.46], [0.6, 0.892, -0.46], [-0.6, 0.892, -0.46]).open(1);
    k.use(fill === 'fish' ? FISH : FOAM, fill === 'fish' ? '#ffffff' : '#eef5f8', 0.05).patch(4, 4, (u, v) => { const a = u * 2 - 1, b = v * 2 - 1; return [a * 0.57, 0.898 + 0.1 * (1 - a * a) * (1 - b * b) + 0.02 * Math.sin(a * 7 + b * 5), b * 0.44]; }, [1.1, 0.9], true);
  }
  k.proxy(() => k.use(PLAIN).box(0, 0.47, 0, 0.7, 0.45, 0.56, 'y'));
  k.pop();
  yard.solid(x, z, 0.72, 0.58, 0.95, { yaw, y });
}

// Split squid on lines between poles, two rows deep: pale flags the sun shines through.
export function squidLines(yard, x, z, yaw, length, seed, rows = 2) {
  const k = yard.small(x), random = rng(seed), hx = length / 2, spans = Math.max(2, Math.round(length / 2.6));
  k.push().move(x, Y, z).yaw(yaw);
  for (let r = 0; r < rows; r++) {
    const q = (r - (rows - 1) / 2) * 1.15;
    k.use(PLAIN, '#9a8468', 0.6);
    for (let i = 0; i <= spans; i++) { const a = lerp(-hx, hx, i / spans); k.cyl(a, 0, q, a, 2.12, q, 0.036, 0.03, 6, 1); if (i === 0 || i === spans) k.cyl(a, 1.9, q, a + (i ? 0.75 : -0.75), 0, q, 0.024, 0.024, 5, 0); }
    for (const h of [2.0, 1.28]) {
      const sag = (u) => h - 0.07 * Math.sin(((u * spans) % 1) * Math.PI);
      if (!k.plain) { const p = []; for (let i = 0; i <= spans * 4; i++) { const u = i / (spans * 4); p.push([lerp(-hx, hx, u), sag(u), q]); } k.use(ROPE, '#cfd6cf', 0.2).tube(p, 0.006, 3); }
      if (k.least) { k.open(1).use(NET, '#fff2d8', 0, 0.3).face([-hx, h - 0.42, q], [hx, h - 0.42, q], [hx, h - 0.03, q], [-hx, h - 0.03, q]); continue; }
      const n = Math.round(length / 0.235);
      for (let i = 0; i < n; i++) {
        const u = (i + 0.5) / n, a = lerp(-hx, hx, u), post = Math.abs(((u * spans + 0.5) % 1) - 0.5) * (length / spans);
        if (post < 0.1 || random() < 0.05) continue;
        const y = sag(u) - 0.012, s = random.range(0.86, 1.12), w = 0.098 * s, l = 0.27 * s, t = random.range(-0.05, 0.05), d = random.range(-0.03, 0.03), glow = random.range(0.16, 0.3);
        k.use(PLAIN, random.pick(['#f2e4c8', '#efdcb8', '#f5ead4', '#e9cfa4']), 0.05, glow);
        // Mantle hung by the fins, arms below.
        if (k.plain) { const v = (dx, dy) => k.vert(a + dx + dy * t, y - dy, q + d * dy * 3, 0.15 * Math.sign(dx), 0.05, 1, dx, dy), f = v(-w * 0.8, 0); v(w * 0.8, 0); v(w * 0.72, l + 0.07); v(-w * 0.72, l + 0.07); k.quad(f, f + 1, f + 2, f + 3); continue; }
        k.push().move(a, y, q).roll(t).pitch(-d * 3);
        splitFish(k, [[-0.012, w * 0.1], [0.022, w * 0.8], [0.05, w * 1.3], [0.085, w * 0.74], [0.11, w * 0.9], [l * 0.6, w], [l * 0.9, w * 0.8], [l, w * 0.34]], 0.02 + 0.3 * Math.abs(d), false);
        // Five arms, every one dried in its own bend.
        for (let e = -1; e <= 1; e += 0.5) {
          const bend = 0.022 * Math.sin(i * 7.1 + e * 5), long = l + 0.12 + 0.05 * Math.abs(e), arm = (x, down, out) => k.vert(x, -down, out, 0.3 * e, 0, 1, x, down);
          const f = arm(w * e * 0.3 - 0.009, l - 0.014, 0.008); arm(w * e * 0.3 + 0.009, l - 0.014, 0.008); arm(w * e * 0.5 + 0.006, l + 0.06, 0.012 + bend); arm(w * e * 0.5 - 0.006, l + 0.06, 0.012 + bend); arm(w * e * 0.55 + bend, long, 0.004);
          k.quad(f, f + 3, f + 2, f + 1); k.tri(f + 3, f + 4, f + 2);
        }
        k.pop();
      }
    }
  }
  k.proxy(() => { k.use(PLAIN); for (let r = 0; r < rows; r++) for (const h of [1.65, 0.93]) k.box(0, h + 0.16, (r - (rows - 1) / 2) * 1.15, hx, 0.11, 0.012, 'yYxX'); });
  k.pop();
  yard.solid(x, z, hx, (rows - 1) * 0.6 + 0.1, 2.1, { yaw });
}

// Red hose on a stand by a water post.
export function hoseReel(yard, x, z, yaw, colour = '#c4402f') {
  const k = yard.small(x);
  k.push().move(x, Y, z).yaw(yaw);
  k.use(GALV, '#ffffff', 0.4);
  for (const s of [1, -1]) k.cyl(s * 0.24, 0, 0.26, s * 0.24, 0.62, 0, 0.022, 0.022, 5, 0).cyl(s * 0.24, 0, -0.26, s * 0.24, 0.62, 0, 0.022, 0.022, 5, 0);
  k.push().move(0, 0.62, 0).roll(Math.PI / 2);
  k.use(PAINT, '#3a6f8f', 0.5).lathe([[0.02, -0.24], [0.36, -0.235, 1], [0.36, -0.2, 1], [0.12, -0.19]], 16).lathe([[0.12, 0.19], [0.36, 0.2, 1], [0.36, 0.235, 1], [0.02, 0.24]], 16);
  k.use(PLAIN, colour, 0.35);
  k.lathe([[0.27, -0.18], [0.3, -0.13], [0.27, -0.08], [0.31, -0.03], [0.28, 0.02], [0.31, 0.07], [0.27, 0.12], [0.29, 0.18]], 14).pop();
  k.tube([[0.1, 0.36, 0.26], [0.12, 0.06, 0.5], [0.3, 0.02, 0.9], [0.05, 0.02, 1.35], [-0.35, 0.02, 1.5]], 0.018, 5);
  k.use(PAINT, '#dfe3e0', 0.5).rbox(0.62, 0.55, 0, 0.1, 0.55, 0.1, 0.02).use(PAINT, '#b8862a', 0.3).box(0.62, 0.72, 0.13, 0.025, 0.025, 0.04);
  k.proxy(() => k.use(PLAIN).box(0, 0.6, 0, 0.22, 0.33, 0.33).box(0.62, 0.55, 0, 0.1, 0.55, 0.1, 'y'));
  k.pop();
  yard.solid(x, z, 0.45, 0.4, 1, { yaw });
}

// Old tyres kept for fenders.
export function tyreHeap(yard, x, z, seed, n = 9) {
  const k = yard.small(x), random = rng(seed);
  k.push().move(x, Y, z).yaw(random() * 3).use(RUBBER, '#ffffff', 0.45);
  const ring = (a, y, b, tilt, lean) => { k.push().move(a, y, b).pitch(tilt).roll(lean); if (k.plain) k.lathe([[0.17, -0.09], [0.31, -0.08], [0.31, 0.08], [0.17, 0.09]], 8); else k.ring(0, 0, 0, 0.235, 0.09, 15, 8); k.pop(); };
  for (let i = 0; i < n; i++) { const c = i % 3; ring((c - 1) * 0.7 + random.range(-0.05, 0.05), 0.09 + Math.floor(i / 3) * 0.175, random.range(-0.05, 0.05) + (c === 1 ? 0.12 : 0), 0, 0); }
  ring(1.05, 0.33, 0.35, 1.25, 0.2); ring(-0.3, 0.31, 0.62, 1.2, -0.1);
  k.proxy(() => k.use(PLAIN).box(0, n * 0.03, 0, 1.0, n * 0.03, 0.32, 'y'));
  k.pop();
  yard.solid(x, z, 1.05, 0.45, 0.8);
}

// Boards stacked with battens between, under a sheet at one end.
export function timber(yard, x, z, yaw, length, layers, seed) {
  const k = yard.small(x), random = rng(seed), hx = length / 2;
  k.push().move(x, Y, z).yaw(yaw);
  for (const q of [-0.36, 0.36]) k.use(PLAIN, '#7c6a52', 0.7).box(q * length, 0.06, 0, 0.06, 0.06, 0.6);
  for (let j = 0; j < layers; j++) {
    const y = 0.17 + j * 0.13;
    if (k.plain) k.use(WOOD, j % 2 ? '#d9b98a' : '#c7a678', 0.3).box(0, y, 0, hx, 0.05, 0.56);
    else for (let i = 0; i < 5; i++) k.use(WOOD, random.pick(['#e0c295', '#d3b384', '#c7a678', '#b89a72']), 0.3).box(random.range(-0.12, 0.12), y, -0.47 + i * 0.235, hx, 0.045, 0.105);
    for (const q of [-0.36, 0.36]) k.use(PLAIN, '#a58d68', 0.5).box(q * length, y + 0.065, 0, 0.03, 0.02, 0.56);
  }
  k.proxy(() => k.use(PLAIN).box(0, 0.08 + layers * 0.065, 0, hx, 0.05 + layers * 0.065, 0.56, 'y'));
  k.pop();
  yard.solid(x, z, hx, 0.6, 0.2 + layers * 0.13, { yaw });
}

// Trestles with planks beside a hull being painted, a ladder and the pots below.
export function scaffold(yard, x, z, yaw, length, seed) {
  const k = yard.small(x), random = rng(seed), n = Math.max(2, Math.round(length / 2.4) + 1), h = 1.35;
  k.push().move(x, Y, z).yaw(yaw);
  for (let i = 0; i < n; i++) {
    const a = lerp(-length / 2 + 0.3, length / 2 - 0.3, i / (n - 1));
    k.use(PAINT, '#d9a62b', 0.6);
    for (const s of [1, -1]) k.cyl(a, 0, s * 0.42, a, h, s * 0.24, 0.028, 0.028, 6, 0);
    k.cyl(a, h, -0.34, a, h, 0.34, 0.03, 0.03, 6).cyl(a, 0.5, -0.37, a, 0.5, 0.37, 0.022, 0.022, 5, 0);
  }
  for (const s of [-0.13, 0.13]) k.use(WOOD, '#cdb48a', 0.4).box(0.06 * s, h + 0.05, s, length / 2, 0.022, 0.12);
  k.use(PAINT, '#c9ccca', 0.4);
  for (const s of [1, -1]) k.cyl(length / 2 - 0.1 + 0, 0, s * 0.18 + 0.75, length / 2 - 0.1, h + 0.75, s * 0.18 + 0.2, 0.026, 0.026, 5, 0);
  for (let i = 0; i < 6; i++) { const t = (i + 0.7) / 7; k.cyl(length / 2 - 0.1, t * (h + 0.75), 0.75 - t * 0.55 - 0.18, length / 2 - 0.1, t * (h + 0.75), 0.75 - t * 0.55 + 0.18, 0.018, 0.018, 5, 0); }
  for (let i = 0; i < 5; i++) {
    const a = random.range(-length / 2, length / 2), up = i < 2;
    k.use(PLAIN, random.pick(['#2f7a5c', '#b8322a', '#e9e7df', '#2f5f8f']), 0.4).turned(a, up ? h + 0.07 : 0, up ? 0 : random.range(-0.9, -0.55), [[0.1, 0], [0.1, 0.2, 1], [0.085, 0.2], [0.085, 0.17], [0, 0.17]], 16);
  }
  k.proxy(() => k.use(PLAIN).box(0, h + 0.05, 0, length / 2, 0.02, 0.26, 'yY'));
  k.pop();
  yard.solid(x, z, length / 2, 0.45, 1.5, { yaw });
}

// Outboard motors clamped to a rail, waiting for the season.
export function motorRack(yard, x, z, yaw, n, seed) {
  const k = yard.small(x), random = rng(seed), hx = n * 0.31;
  k.push().move(x, Y, z).yaw(yaw).use(PLAIN, '#8c7a60', 0.6);
  for (const s of [1, -1]) k.box(s * hx, 0.55, 0.22, 0.04, 0.56, 0.04).box(s * hx, 0.55, -0.22, 0.04, 0.56, 0.04);
  k.box(0, 1.05, 0, hx + 0.1, 0.09, 0.05);
  for (let i = 0; i < n; i++) {
    const a = -hx + (i + 0.5) * 0.62;
    k.use(PLAIN, random.pick(['#23262b', '#dfe2e2', '#2b4a73', '#23262b']), 0.3).rbox(a, 1.33, 0.02, 0.13, 0.17, 0.2, 0.06).use(PLAIN, '#4a4e54', 0.4).box(a, 0.72, 0.05, 0.05, 0.45, 0.09).box(a, 0.24, 0.02, 0.022, 0.06, 0.17);
  }
  k.proxy(() => k.use(PLAIN).box(0, 1.2, 0, hx, 0.3, 0.12));
  k.pop();
  yard.solid(x, z, hx + 0.1, 0.35, 1.4, { yaw });
}

// A market stall: four poles, a striped awning, a table with the goods.
export function stall(yard, x, z, yaw, colours, seed) {
  const k = yard.small(x), random = rng(seed), hx = 1.5, hz = 1.15, h = 2.15, peak = 2.75;
  k.push().move(x, Y, z).yaw(yaw).use(GALV, '#ffffff', 0.2);
  for (const a of [1, -1]) for (const b of [1, -1]) k.post(a * (hx - 0.05), 0, b * (hz - 0.05), 0.024, h, 6, 0);
  // Pitched roof in stripes, with a scalloped border.
  const n = 8;
  for (const s of [1, -1]) for (let i = 0; i < n; i++) {
    const a = lerp(-hx - 0.1, hx + 0.1, i / n), b = lerp(-hx - 0.1, hx + 0.1, (i + 1) / n), e = s * (hz + 0.1);
    if (!k.plain) {
      // Hangs a little between ridge and eaves, and the border ends in a tongue for every stripe.
      k.use(CLOTH, colours[i % 2], 0.35).patch(1, 5, (u, v) => [lerp(a, b, u), lerp(h, peak, v) - 0.09 * Math.sin(v * Math.PI) * (0.6 + 0.4 * Math.sin(lerp(a, b, u) * 2.1 + s)), e * (1 - v)], [b - a, 1.4], s < 0);
      k.patch(4, 1, (u, v) => [lerp(a, b, u), h - (0.13 + 0.07 * Math.sin(u * Math.PI)) * (1 - v), e * (1.02 - 0.02 * v)], [b - a, 0.2], s < 0);
      continue;
    }
    k.use(TARP, colours[i % 2], 0.15);
    const p = [[a, h, e], [b, h, e], [b, peak, 0], [a, peak, 0]], q = [[a, h - 0.2, e * 1.02], [b, h - 0.2, e * 1.02], [b, h, e], [a, h, e]];
    if (s > 0) k.face(...p).face(...q); else k.face(p[1], p[0], p[3], p[2]).face(q[1], q[0], q[3], q[2]);
  }
  for (const s of [1, -1]) k.use(WOOD, '#cbb38c', 0.3).box(0, 0.78, s * (hz - 0.35), hx - 0.1, 0.025, 0.36);
  k.use(CLOTH, '#e9e5d8', 0.4);
  // A cloth tacked along the table, hanging in folds that open towards the ground.
  for (const s of [1, -1]) if (k.plain) k.box(0, 0.42, s * (hz - 0.02), hx - 0.1, 0.35, 0.01, 'xX');
  else k.patch(44, 3, (u, v) => { const q = u * (2 * hx - 0.2), fold = Math.sin(q * 17 + s) * (0.6 + 0.4 * Math.sin(q * 3.1 + s * 2)); return [q - hx + 0.1, 0.77 - 0.68 * v, s * (hz - 0.02 + (0.006 + 0.022 * v) * fold)]; }, [2 * hx, 0.7], s > 0);
  // Boxes of fish on ice, dried goods in trays, shells in nets.
  for (const s of [1, -1]) for (let i = 0; i < 4; i++) {
    const a = -1.05 + i * 0.7, kind = random();
    k.push().move(a, 0.81, s * (hz - 0.35)).pitch(s * 0.12);
    k.use(FOAM, '#ffffff', 0.1).box(0, 0.05, 0, 0.3, 0.05, 0.22).use(kind < 0.55 ? FISH : PLAIN, kind < 0.55 ? '#ffffff' : random.pick(['#c96f3a', '#6f3f2a', '#a6b04a', '#d9a86a']), 0.05).face([-0.27, 0.108, 0.19], [0.27, 0.108, 0.19], [0.27, 0.108, -0.19], [-0.27, 0.108, -0.19]).pop();
  }
  k.use(PLAIN, '#fff0c8', 0, 2.2).ball(0, h - 0.05, 0.4, 0.05, 8, 5).ball(0, h - 0.05, -0.4, 0.05, 8, 5);
  k.proxy(() => { k.use(PLAIN); for (const s of [1, -1]) k.face([-hx, h, s * hz], [hx, h, s * hz], [hx, peak, 0], [-hx, peak, 0]); k.box(0, 0.5, 0, hx - 0.1, 0.3, hz, 'y'); });
  k.pop();
  yard.solid(x, z, hx, hz, 2, { yaw });
}

export function bench(yard, x, z, yaw, colour = '#4f8a86') {
  const k = yard.small(x);
  k.push().move(x, Y, z).yaw(yaw);
  k.use(PAINT, '#e6e8e4', 0.4);
  for (const s of [1, -1]) k.box(s * 0.7, 0.2, 0, 0.03, 0.2, 0.2).box(s * 0.7, 0.62, -0.23, 0.025, 0.23, 0.025);
  k.use(PLAIN, colour, 0.45);
  for (const q of [-0.13, 0.02, 0.17]) k.box(0, 0.43, q, 0.9, 0.018, 0.065);
  for (const h of [0.6, 0.78]) k.box(0, h, -0.255, 0.9, 0.065, 0.014);
  k.proxy(() => k.use(PLAIN).box(0, 0.43, 0.02, 0.9, 0.02, 0.21, 'y').box(0, 0.69, -0.25, 0.9, 0.16, 0.02));
  k.pop();
  yard.solid(x, z, 0.9, 0.28, 0.8, { yaw });
}

// Eight widths of canvas pulled tight over bent ribs, drawn in and sagging between them.
function canopy(k, colours) {
  const n = 8, R = 1.35, rib = (v) => 2.5 - 0.33 * v - 0.09 * v * v, turn = (i) => (i / n) * Math.PI * 2;
  for (let i = 0; i < n; i++) {
    const hem = (u, v, down) => { const between = Math.sin(u * Math.PI), a = turn(i + u), r = lerp(0.03, R, v) * (1 - (0.076 + 0.035 * v * v) * between); return [Math.cos(a) * r, rib(v) - 0.045 * between * v * (1.15 - v) * 2 - down, Math.sin(a) * r]; };
    k.use(CLOTH, colours[i % 2], 0.3).patch(4, 4, (u, v) => hem(u, v, 0), [1.0, 1.35], true);
    k.patch(4, 1, (u, v) => { const p = hem(u, 1, v * (0.10 + 0.06 * Math.sin(u * Math.PI))); p[0] *= 1 + 0.012 * v; p[2] *= 1 + 0.012 * v; return p; }, [1.0, 0.15], true);
    const c = Math.cos(turn(i)), s = Math.sin(turn(i)), at = (r, y) => [c * r, y, s * r];
    k.use(WOOD, '#c9a878', 0.3).tube([at(0.04, rib(0) - 0.03), at(0.7, rib(0.5) - 0.018), at(R - 0.01, rib(1) - 0.012)], 0.009, 4).tube([at(0.04, 1.86), at(0.72, rib(0.52) - 0.025)], 0.0085, 4);
  }
  k.use(WOOD, '#b8946a', 0.3).turned(0, 1.8, 0, [[0.03, 0, 1], [0.055, 0.01], [0.055, 0.09], [0.03, 0.1]], 12).turned(0, 2.47, 0, [[0.07, 0, 1], [0.06, 0.03], [0.022, 0.045], [0.03, 0.08], [0.018, 0.11], [0, 0.115]], 12);
}

// Parasol over a round table with stools.
export function parasol(yard, x, z, colours, seed) {
  const k = yard.small(x), random = rng(seed);
  k.push().move(x, Y, z).yaw(random() * 3);
  k.use(PAINT, '#e9e9e4', 0.3).post(0, 0, 0, 0.026, 2.45, 7).turned(0, 0.7, 0, [[0.5, 0], [0.52, 0.02], [0.5, 0.04], [0, 0.045]], 26).turned(0, 0, 0, [[0.26, 0], [0.22, 0.07], [0.03, 0.09]], 12);
  if (!k.plain) canopy(k, colours); else for (let i = 0; i < 8; i++) {
    const a = (i / 8) * 6.283, b = ((i + 1) / 8) * 6.283, r = 1.35, p = (q, s, h) => [Math.cos(q) * s, h, Math.sin(q) * s];
    k.use(TARP, colours[i % 2], 0.1).face(p(b, r, 2.08), p(a, r, 2.08), p(a, 0.03, 2.5), p(b, 0.03, 2.5)).face(p(b, r * 1.01, 1.94), p(a, r * 1.01, 1.94), p(a, r, 2.08), p(b, r, 2.08));
  }
  for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.5; k.use(PLAIN, random.pick(['#c9553a', '#3f7f9a', '#e0ddd2']), 0.3).turned(Math.cos(a) * 0.85, 0, Math.sin(a) * 0.85, [[0.17, 0], [0.13, 0.22], [0.17, 0.43], [0, 0.44]], 10); }
  k.proxy(() => k.use(PLAIN).lathe([[1.35, 2.05], [0, 2.5]], 8).box(0, 0.72, 0, 0.45, 0.02, 0.45, 'y'));
  k.pop();
  yard.solid(x, z, 0.6, 0.6, 2.2);
}

// Skid marks from the turning circle of trucks: an arc of two tracks.
export function tyreTracks(yard, x, z, yaw, radius, turn, strength = 0.5) {
  if (!yard.live) return;
  const n = Math.max(3, Math.round(Math.abs(radius * turn) / 1.6)), c0 = Math.cos(yaw), s0 = Math.sin(yaw);
  for (const side of [-0.62, 0.62]) for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) / n) * turn, r = radius + side * Math.sign(turn), lx = radius * Math.sign(turn) - r * Math.sign(turn) * Math.cos(a), lz = r * Math.sin(Math.abs(a));
    yard.mark(MARK.TYRE, x + lx * c0 + lz * s0, z - lx * s0 + lz * c0, 0.085, (Math.abs(r * turn) / n) * 0.53, { yaw: yaw + a, colour: '#15161a', strength, uv: [0, i, 1, i + 1] });
  }
}
