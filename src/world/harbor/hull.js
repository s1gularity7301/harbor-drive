// Hull surfaces for small Japanese working boats: raked, flared bow with a
// rising sheer, full shoulders and a near-square transom. Boat axes: +z towards
// the bow, +x to port, y = 0 at the waterline.
import { clamp, lerp, smoothstep } from '../../core/math.js';
import { LAYER, TILE } from './kit.js';

export const SLOT = { HULL: 1, STRIPE: 2, BAND: 3, DECK: 4, HOUSE: 5, ROOF: 6, BOTTOM: 7, CANVAS: 8, FLOAT: 9, GEAR: 10, INNER: 11, STAIN: 13, INK: 14, NAME: 15 };

export function hullShape(spec) {
  const { length: L, beam: B, draft, free, bow, stern, rake, transom = 0.84, shoulder = 0.46, fine = 2.5, flare = 1.7, run = 0 } = spec;
  const sheer = (u) => free + (bow - free) * clamp((u - 0.3) / 0.7, 0, 1) ** 2.5 + (stern - free) * clamp((0.32 - u) / 0.32, 0, 1) ** 2;
  const half = (u) => (B / 2) * (u < shoulder
    ? lerp(transom, 1, Math.sin((Math.PI / 2) * (u / shoulder)))
    : Math.max(0, 1 - ((u - shoulder) / (1 - shoulder)) ** fine) ** 1.12);
  // run: how far the bottom rises aft, to leave room for the propeller.
  const keel = (u) => -draft * (1 - 0.92 * clamp((u - 0.7) / 0.3, 0, 1) ** 2) * (1 - run * clamp((0.24 - u) / 0.24, 0, 1) ** 1.5);
  const breadth = (u, y) => {
    const t = clamp((y - keel(u)) / (sheer(u) - keel(u)), 0, 1);
    const w = smoothstep(0.42, 1, u), tc = lerp(0.3, 0.44, w), cw = lerp(0.9, 0.26, w);
    const k = t < tc ? cw * (t / tc) ** 0.62 : cw + (1 - cw) * ((t - tc) / (1 - tc)) ** lerp(0.85, flare, w);
    return Math.max(half(u) * k, 0.03);
  };
  const stem = (y) => (y >= 0 ? L / 2 - rake * (1 - clamp(y / bow, 0, 1) ** 0.85) : L / 2 - rake - 0.55 * draft * (y / draft) ** 2);
  const tail = (y) => -L / 2 + 0.16 * (1 - y / stern);
  // Along a line whose height is `rise(u)`, so waterlines run true into the stem.
  const along = (u, rise) => lerp(tail(rise(0)), stem(rise(1)), u);
  const sheerZ = (u) => along(u, sheer);
  const at = (z) => clamp((z - tail(stern)) / (stem(bow) - tail(stern)), 0, 1);
  // Half-breadth of the skin at a place. The lines of the skin run level at the
  // stripe and rise with the sheer above it, so the station is found by steps.
  const paint = (spec.boot ?? 0.1) + (spec.stripe ?? 0.13);
  const room = (z, y) => {
    let u = at(z);
    for (let i = 0; i < 12; i++) {
      const t = clamp((y - paint) / (sheer(u) - paint), 0, 1), low = Math.min(y, paint);
      const a = tail(lerp(low, sheer(0), t)), b = stem(lerp(low, sheer(1), t));
      u = clamp((z - a) / (b - a), 0, 1);
    }
    return breadth(u, y);
  };
  return {
    ...spec, stem, tail, at, room, sheer, half, keel, breadth, along, sheerZ,
    // Point on the skin where the height at u is rise(u).
    skin(u, rise) { const y = rise(u); return [breadth(u, y), y, along(u, rise)]; },
    // Outward direction in plan at the rail.
    outward(u) {
      const a = Math.max(0, u - 0.012), b = Math.min(1, u + 0.012), dx = half(b) - half(a), dz = sheerZ(b) - sheerZ(a), l = Math.hypot(dx, dz) || 1;
      return [dz / l, -dx / l];
    },
    // Outward normal of the port side at a place.
    facing(z, y) {
      const a = (room(z, y - 0.15) - room(z, y + 0.15)) / 0.3, b = (room(z - 0.2, y) - room(z + 0.2, y)) / 0.4, l = Math.hypot(1, a, b);
      return [1 / l, a / l, b / l];
    },
  };
}

const stations = (n) => Array.from({ length: n + 1 }, (_, i) => 1 - (1 - i / n) ** 1.25);

// Skin, transom and stem. bands: [[rise(u), slot], ...] from the keel up, each
// slot painting the strip above its line; the last line is the rail.
export function buildSkin(k, h, detail) {
  const n = [30, 13, 6][detail], us = stations(n);
  const top = h.sheer, boot = h.boot ?? 0.1, stripe = h.stripe ?? 0.13, band = h.band ?? 0.16;
  const line = (y) => (u) => Math.min(y, top(u) - band - 0.05);
  const between = (f, g, t) => (u) => lerp(f(u), g(u), t);
  const low = line(boot), mid = line(boot + stripe), high = (u) => top(u) - band;
  let bands = [[h.keel, SLOT.BOTTOM], [between(h.keel, low, 0.45), SLOT.BOTTOM], [low, SLOT.STRIPE], [mid, SLOT.HULL],
    [between(mid, high, 0.35), SLOT.HULL], [between(mid, high, 0.7), SLOT.HULL], [high, SLOT.BAND], [top, 0]];
  if (detail === 1) bands = [bands[1], bands[2], bands[3], bands[5], bands[6], bands[7]];
  if (detail === 2) bands = [bands[1], [low, SLOT.HULL], bands[6], bands[7]];
  const grid = bands.map(([rise]) => us.map((u) => h.skin(u, rise)));
  const rows = grid.length, normal = (r, i) => {
    const a = grid[r][Math.max(0, i - 1)], b = grid[r][Math.min(n, i + 1)], c = grid[Math.max(0, r - 1)][i], d = grid[Math.min(rows - 1, r + 1)][i];
    const ax = b[0] - a[0], ay = b[1] - a[1], az = b[2] - a[2], bx = d[0] - c[0], by = d[1] - c[1], bz = d[2] - c[2];
    const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx, s = x < 0 ? -1 : 1;
    return [x * s, y * s, z * s];
  };
  const T = TILE[LAYER.PLAIN];
  for (let r = 0; r + 1 < rows; r++) {
    const slot = bands[r][1];
    k.paletted(slot, LAYER.PLAIN, slot === SLOT.BOTTOM ? 0.75 : h.wear ?? 0.42);
    for (const side of [1, -1]) {
      const start = k.count;
      for (let i = 0; i <= n; i++) {
        for (const q of [r, r + 1]) {
          const p = grid[q][i], m = normal(q, i);
          k.vert(p[0] * side, p[1], p[2], m[0] * side, m[1], m[2], p[2] / T[0] + (side > 0 ? 0.3 : 0), p[1] / T[1]);
        }
      }
      for (let i = 0; i < n; i++) { const a = start + i * 2; k.quad(a, a + 2, a + 3, a + 1); }
    }
    // Transom, and the blunt edge of the stem.
    const a = grid[r][0], b = grid[r + 1][0], c = grid[r][n], d = grid[r + 1][n];
    k.face([a[0], a[1], a[2]], [-a[0], a[1], a[2]], [-b[0], b[1], b[2]], [b[0], b[1], b[2]]);
    k.face([-c[0], c[1], c[2]], [c[0], c[1], c[2]], [d[0], d[1], d[2]], [-d[0], d[1], d[2]]);
  }
}

// The least that still floats: two bands of planking, a deck and a transom.
export function plainHull(k, h, deck, foredeck) {
  const us = [0, 0.32, 0.62, 0.85, 1], boot = (h.boot ?? 0.1) + 0.04, V = (p, s, nx, ny, nz) => k.vert(p[0] * s, p[1], p[2], nx * s, ny, nz, p[2] / 2, p[1] / 2);
  for (const [low, high, slot] of [[() => -0.35, () => boot, SLOT.BOTTOM], [() => boot, (u) => h.sheer(u), SLOT.HULL]]) {
    k.paletted(slot, LAYER.PLAIN, 0.35);
    for (const s of [1, -1]) {
      const first = k.count;
      for (const u of us) { const [ox, oz] = h.outward(Math.min(u, 0.98)); V(h.skin(u, low), s, ox, -0.15, oz); V(h.skin(u, high), s, ox, 0.05, oz); }
      for (let i = 0; i + 1 < us.length; i++) { const a = first + i * 2; k.quad(a, a + 2, a + 3, a + 1); }
    }
  }
  // Rail in the trim colour, as a strip on top of the planking.
  const top = us.map((u) => h.skin(u, (w) => h.sheer(w))), foot = us.map((u) => h.skin(u, (w) => h.sheer(w) - 0.16));
  k.paletted(SLOT.BAND, LAYER.PLAIN, 0.2);
  for (const s of [1, -1]) for (let i = 0; i + 1 < us.length; i++) { const q = 0.02 * s, p = (v) => [v[0] * s + q, v[1] + 0.01, v[2]]; k.face(p(foot[i]), p(foot[i + 1]), p(top[i + 1]), p(top[i])); }
  k.paletted(SLOT.HULL, LAYER.PLAIN, 0.3).face([top[0][0], -0.2, top[0][2]], [-top[0][0], -0.2, top[0][2]], [-top[0][0], top[0][1], top[0][2]], [top[0][0], top[0][1], top[0][2]]);
  k.paletted(SLOT.DECK, LAYER.DECK, 0.3);
  const y = lerp(deck, h.free, 0.35), z = h.sheerZ(foredeck), w = h.half(foredeck) * 0.92;
  k.face([-top[0][0], y, top[0][2]], [top[0][0], y, top[0][2]], [w, y, z], [-w, y, z]);
  const tip = h.sheerZ(1), yt = h.sheer(foredeck) - 0.08, first = k.count;
  k.vert(w, yt, z, 0, 1, 0); k.vert(-w, yt, z, 0, 1, 0); k.vert(0, h.sheer(1) - 0.1, tip, 0, 1, 0); k.tri(first, first + 1, first + 2);
}

// A moulding swept round the boat along the line `base`. section: [outward, up] points from
// there. Towards the bow it dies away into the stem.
export function sweepRail(k, h, section, n, { from = 0, to = 1, sides = [1, -1], base = h.sheer } = {}) {
  const T = TILE[k.layer], m = section.length - 1;
  const flat = section.slice(1).map(([o, y], j) => { const [a, b] = section[j], l = Math.hypot(o - a, y - b) || 1; return [(y - b) / l, (a - o) / l]; });
  // Gentle bends are shaded round, sharp ones stay edges.
  const bend = (j, p) => { const q = flat[j], r = flat[p]; return r && q[0] * r[0] + q[1] * r[1] > 0.25 ? [q[0] + r[0], q[1] + r[1]] : q; };
  for (const side of sides) {
    for (let j = 0; j < m; j++) {
      const [o0, y0] = section[j], [o1, y1] = section[j + 1], l = Math.hypot(o1 - o0, y1 - y0), n0 = bend(j, j - 1), n1 = bend(j, j + 1);
      const start = k.count;
      for (let i = 0; i <= n; i++) {
        const u = from + (to - from) * (1 - (1 - i / n) ** 1.25), y = base(u), z = h.along(u, base), x = base === h.sheer ? h.half(u) : h.breadth(u, y), [ox, oz] = h.outward(u), near = Math.min(1, (1 - u) / 0.06) ** 0.7;
        for (const [o, q, v, nn] of [[o0, y0, 0, n0], [o1, y1, l, n1]]) {
          const w = o > 0 ? o * near : o;
          k.vert(Math.max(0.004, x + ox * w) * side, y + q, z + oz * w, nn[0] * ox * side, nn[1], nn[0] * oz, z / T[0], v / T[1]);
        }
      }
      for (let i = 0; i < n; i++) { const a = start + i * 2; k.quad(a, a + 2, a + 3, a + 1); }
    }
  }
}

// The bar that closes the bow from the rail down to the keel, rounded at the front.
export function buildStem(k, h, detail) {
  const boot = h.boot ?? 0.1, stripe = h.stripe ?? 0.13, top = h.bow + 0.05, band = h.bow - (h.band ?? 0.16), foot = h.keel(1), w = clamp(h.length * 0.0045, 0.036, 0.075), out = w * 1.25;
  const parts = [[top, band, SLOT.BAND, 1], [band, boot + stripe, SLOT.HULL, detail ? 1 : 4], [boot + stripe, boot, SLOT.STRIPE, 1], [boot, foot, SLOT.BOTTOM, 1]];
  const path = [];
  for (const [y0, y1, slot, n] of parts) for (let i = path.length ? 1 : 0; i <= n; i++) { const y = lerp(y0, y1, i / n); path.push([h.stem(y), y, slot]); }
  const upright = path.length; // up there the bar is built in level slices, so that the paint lines meet
  // On along the forefoot to where the keel begins.
  const more = detail ? 3 : 7;
  for (let i = 1; i <= more; i++) { const u = lerp(1, 0.7, i / more); path.push([h.along(u, h.keel), h.keel(u), SLOT.BOTTOM]); }
  const section = detail ? [[w, -w], [w * 0.8, out * 0.8], [0, out]] : [[w * 1.02, -w * 2], [w, out * 0.35], [w * 0.72, out * 0.8], [0, out]];
  const sides = section.map(([x, d], j) => { const [a, b] = section[Math.max(0, j - 1)], [c, e] = section[Math.min(section.length - 1, j + 1)]; return j === section.length - 1 ? [0, 1] : [Math.max(0.05, e - b), Math.max(0, a - c)]; });
  const normal = (i) => { const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
  for (let i = 0; i + 1 < path.length; i++) {
    k.paletted(path[i + 1][2], LAYER.PLAIN, path[i + 1][2] === SLOT.BOTTOM ? 0.75 : 0.5);
    for (const s of [1, -1]) {
      const first = k.count;
      for (const p of [i, i + 1]) {
        const [nz, ny] = normal(p), [z, y] = path[p], [oz, oy] = p < upright ? [1, 0] : [nz, ny];
        section.forEach(([x, d], j) => k.vert(x * s, y + oy * d, z + oz * d, sides[j][0] * s, sides[j][1] * ny, sides[j][1] * nz, z / 2, (x + d + y) / 2));
      }
      for (let j = 0; j + 1 < section.length; j++) { const a = first + j, b = a + section.length; k.quad(a, b, b + 1, a + 1); }
    }
  }
  k.paletted(SLOT.BAND, LAYER.PLAIN, 0.5).box(0, top - 0.004, h.stem(h.bow) + out * 0.5 - w * 0.75, w, 0.004, out * 0.5 + w * 0.75, 'y');
}

// Keel, and on boats with an engine inside the shaft, the propeller and the rudder.
export function buildKeel(k, h, detail, screw = true) {
  const deep = h.draft + (screw ? 0.13 : 0.06), aft = h.along(screw ? 0.12 : 0.1, h.keel), fore = h.along(0.76, h.keel), half = screw ? 0.05 : 0.03;
  // It reaches into the hull, further where the bottom above it is drawn with fewer bends.
  const into = 0.06 + (detail ? 0.22 * h.draft : 0), under = (z) => h.keel(clamp((z - aft) / (fore - aft), 0, 1) * 0.64 + (screw ? 0.12 : 0.1)) + into, sole = [];
  for (let i = 0; i <= 5; i++) { const z = lerp(aft, fore, i / 5); sole.push([z, under(z)]); }
  k.paletted(SLOT.BOTTOM, LAYER.PLAIN, 0.8).extrude([[aft, -deep], [lerp(aft, fore, 0.86), -deep], ...sole.reverse()], half, detail ? 0 : 0.014);
  if (!screw) return;
  const end = h.along(0, h.keel) - 0.02, post = aft - 0.62 * (aft - end), shaft = lerp(-deep, h.keel(0.06), 0.52), r = Math.min(0.42, (h.keel(0.08) + deep) * 0.43);
  // Shoe under the propeller, which carries the heel of the rudder.
  k.box(0, -deep + 0.03, (aft + post) / 2 - 0.05, half * 0.8, 0.03, (aft - post) / 2 + 0.1);
  k.extrude([[post + 0.05, -deep + 0.07], [post - r * 0.95, -deep + 0.09], [post - r * 1.02, h.keel(0.02) - 0.05], [post + 0.05, h.keel(0.05) - 0.02]], 0.026, detail ? 0 : 0.012);
  if (detail) return;
  k.use(LAYER.GALV, '#c9ccc9', 0.35).cyl(0, shaft, aft + 0.05, 0, shaft, post + 0.13, 0.026, 0.026, 8).post(0, -deep + 0.05, post, 0.03, h.keel(0.03) + deep, 8, 0);
  k.use(LAYER.GALV, '#b08d45', 0.3).push().move(0, shaft, post + 0.27).pitch(-Math.PI / 2).lathe([[0, -0.03], [0.04, -0.02], [0.058, 0.06], [0.055, 0.12], [0.03, 0.17], [0, 0.2]], 12);
  for (let b = 0; b < 3; b++) {
    const a0 = (b / 3) * Math.PI * 2 + 0.4;
    // Broad blades, twisted from the root to the tip.
    k.patch(4, 5, (p, q) => {
      const rr = lerp(0.045, r, q), chord = 0.62 * r * Math.sin(Math.min(1, q * 0.86 + 0.24) * Math.PI) ** 0.6 * (p - 0.5), twist = lerp(1.05, 0.42, q);
      return [Math.cos(a0 + (chord * Math.cos(twist)) / Math.max(rr, 0.08)) * rr, 0.06 + chord * Math.sin(twist), Math.sin(a0 + (chord * Math.cos(twist)) / Math.max(rr, 0.08)) * rr];
    }, [0.3, 0.3]);
  }
  k.pop();
  // Zinc anodes, eaten away.
  for (const s of [1, -1]) k.use(LAYER.GALV, '#aeb2b0', 0.7).rbox(s * 0.032, lerp(-deep, h.keel(0.02), 0.45), post - r * 0.45, 0.012, 0.035, 0.09, 0.01);
}

// Half-breadth of the skin as it is really built: flat between its painted lines, so that
// what is fixed to a hollow bow neither sinks nor floats.
function planking(h, detail) {
  const lines = detail ? [0, 0.7, 1] : [0, 0.35, 0.7, 1], foot = (h.boot ?? 0.1) + (h.stripe ?? 0.13);
  return (z, y) => {
    const head = h.sheer(h.at(z)) - (h.band ?? 0.16), t = clamp((y - foot) / (head - foot), 0, 1);
    const i = Math.max(1, lines.findIndex((l) => l >= t)), a = lines[i - 1], b = lines[i];
    return lerp(h.room(z, lerp(foot, head, a)), h.room(z, lerp(foot, head, b)), (t - a) / (b - a));
  };
}

// Freeing ports along the deck edge, each with the rust it has shed down the paint.
export function scuppers(k, h, places, deck, rect) {
  const skin = planking(h, 0);
  for (const z of places) for (const side of [1, -1]) {
    const y = deck + 0.06, x = skin(z, y), [nx, ny, nz] = h.facing(z, y);
    k.push().move(side * (x + nx * 0.004), y + ny * 0.004, z + nz * 0.004).yaw(-side * Math.atan2(nz, nx)).roll(side * Math.asin(ny));
    k.use(LAYER.GALV, '#d5d6d2', 0.6);
    for (const [cy, cz, hy, hz] of [[0.043, 0, 0.011, 0.125], [-0.043, 0, 0.011, 0.125], [0, 0.114, 0.032, 0.011], [0, -0.114, 0.032, 0.011]]) k.box(0, cy, cz, 0.009, hy, hz);
    k.use(LAYER.PLAIN, '#0c0d0e', 0.4).box(0, 0, 0, 0.003, 0.034, 0.105, side > 0 ? 'xyYzZ' : 'XyYzZ').pop();
    // The streak follows the skin down to the water.
    const n = 4, low = (h.boot ?? 0.1) + (h.stripe ?? 0.13), high = y - 0.05, first = k.count, layer = k.layer;
    k.paletted(SLOT.STAIN, LAYER.SIGN, 0.42);
    for (let i = 0; i <= n; i++) for (const q of [-1, 1]) {
      const v = lerp(high, low, i / n), zz = z + q * 0.13, w = skin(zz, v), [a, b, c] = h.facing(zz, v);
      k.vert((w + a * 0.008) * side, v + b * 0.008, zz + c * 0.008, a * side, b, c, q * side > 0 ? rect[0] : rect[2], lerp(rect[3], rect[1], i / n));
    }
    for (let i = 0; i < n; i++) { const a = first + i * 2; k.quad(a, a + 1, a + 3, a + 2); }
    k.layer = layer;
  }
}

// Deck between two stations at height level(u), with the inside of the bulwark.
export function buildDeck(k, h, { from, to, level, wall = 0.07, detail, deck = SLOT.DECK, inner = SLOT.INNER, layer = LAYER.DECK, wear = 0.55, ribs = 0 }) {
  const n = Math.max(2, Math.round([14, 6, 3][detail] * (to - from) + 1));
  // The bow is raked and hollow, so each height has its own station line and the
  // bulwark needs steps in between: a straight one cuts out through the flare.
  const steps = [[0, 0.3, 0.6, 0.82, 1], [0, 0.5, 1], [0, 1]][detail];
  const inside = (u, t) => {
    const rise = (w) => lerp(level(w), h.sheer(w), t), y = rise(u);
    const z = h.along(u, rise);
    return [Math.max(0.005, h.room(z, y) - wall), y, z];
  };
  const us = Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n), pts = us.map((u) => inside(u, 0));
  const T = TILE[layer];
  k.paletted(deck, layer, wear);
  const was = k.sky, start = k.count;
  k.open(0.72);
  for (const p of pts) for (const s of [1, 0, -1]) k.vert(p[0] * s, p[1] + (s ? 0 : 0.015), p[2], s * 0.02, 1, 0, (p[0] * s) / T[0], p[2] / T[1]);
  for (let i = 0; i < n; i++) for (const c of [0, 1]) { const a = start + i * 3 + c; k.quad(a, a + 1, a + 4, a + 3); }
  k.paletted(inner, LAYER.PLAIN, 0.5);
  for (const side of [1, -1]) {
    const first = k.count, m = steps.length;
    for (const u of us) {
      for (const t of steps) {
        const p = inside(u, t);
        k.open(lerp(0.5, 0.85, t)); k.vert(p[0] * side, p[1], p[2], -side, 0.12, 0, p[2] / 2, p[1] / 2);
      }
    }
    for (let i = 0; i < n; i++) for (let j = 0; j + 1 < m; j++) { const a = first + i * m + j; k.quad(a, a + m, a + m + 1, a + 1); }
  }
  // Frames that stiffen the bulwark, up to the rail.
  if (detail === 0 && ribs) for (let i = 1, m = Math.floor((h.sheerZ(to) - h.sheerZ(from)) / ribs); i < m; i++) {
    const u = h.at(h.sheerZ(from) + i * ribs), high = 0.93, rows = [0, 0.5, high].map((t) => inside(u, t));
    k.paletted(inner, LAYER.PLAIN, 0.55).open(0.7);
    for (const s of [1, -1]) for (let j = 0; j < 2; j++) {
      const p = rows[j], q = rows[j + 1], d0 = lerp(0.1, 0.045, j / 2), d1 = lerp(0.1, 0.045, (j + 1) / 2), t = 0.022;
      const at = (r, d, e) => [(r[0] - d) * s, r[1], r[2] + e * t];
      k.face(at(p, d0, s), at(p, d0, -s), at(q, d1, -s), at(q, d1, s));
      for (const e of [1, -1]) { const f = [at(p, 0, e), at(p, d0, e), at(q, d1, e), at(q, 0, e)]; if (e * s > 0) f.reverse(); k.face(...f); }
    }
  }
  k.sky = was;
  return pts;
}

// Lettering that follows the curve of the bow, readable from outside.
export function hullLetters(k, h, rect, { from, to, low, high, side, detail = 0, lift = 0.032 }) {
  if (k.plain) return;
  const flat = planking(h, detail);
  const n = 8, start = k.count, layer = k.layer;
  k.paletted(SLOT.NAME, LAYER.SIGN, 0.35);
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = lerp(from, to, t), [ox, oz] = h.outward(u);
    for (const [q, v] of [[low, rect[1]], [high, rect[3]]]) {
      const y = h.sheer(u) - q, z = h.along(u, (w) => h.sheer(w) - q), x = flat(z, y);
      const s = side > 0 ? 1 - t : t;
      k.vert((x + ox * lift) * side, y, z + oz * lift, ox * side, -0.12, oz, lerp(rect[0], rect[2], s), v);
    }
  }
  for (let i = 0; i < n; i++) { const a = start + i * 2; k.quad(a, a + 2, a + 3, a + 1); }
  k.layer = layer;
}
