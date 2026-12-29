// The leaf atlas: every spray, blade, frond, flower and bark the plants are made of,
// modelled leaf by leaf and drawn once into one texture.
import * as THREE from 'three';
import { rng, TAU } from '../../core/math.js';
import { bakeAtlas } from './bake.js';

const SIZE = 2048;
const LARGE = ['shii', 'konara', 'sugi', 'hinoki', 'pine', 'bamboo', 'citrus', 'cherry', 'grass', 'pampas', 'fern', 'ivy'];
const SMALL = ['persimmon', 'goldenrod', 'cosmos', 'reed', 'litter', 'weed', 'lily', 'turf', 'barkCedar', 'barkRough', 'culm', 'kudzu', 'maple', 'ginkgo', 'scrub', 'sasa'];
const PAD = 6;

// [u0, v0, u1, v1] of each tile's drawn area.
export const TILE = {};
const place = {};
LARGE.forEach((name, i) => { place[name] = [(i % 4) * 512, 1536 - 512 * Math.floor(i / 4), 512]; });
SMALL.forEach((name, i) => { place[name] = [(i % 8) * 256, 256 - 256 * Math.floor(i / 8), 256]; });
for (const [name, [x, y, s]] of Object.entries(place)) {
  TILE[name] = [(x + PAD) / SIZE, (y + PAD) / SIZE, (x + s - PAD) / SIZE, (y + s - PAD) / SIZE];
}

// What the coverage of a tile must be multiplied with at mip levels 1 to 6 so that the
// alpha test (0.38 for the small plants, 0.5 for the rest) keeps as much leaf as was
// drawn. Measured from the mip levels; measure again after changing a tile a lot.
const GAIN = {
  shii: [1.01, 0.95, 0.87, 0.94, 0.92, 0.89],
  konara: [1.01, 0.95, 0.89, 1.03, 0.95, 0.89],
  sugi: [0.98, 0.92, 0.91, 0.9, 0.94, 1.02],
  hinoki: [0.98, 0.96, 1.02, 1, 1.06, 1.05],
  pine: [0.97, 0.96, 1.04, 1.02, 1.18, 1.14],
  bamboo: [1.01, 0.98, 0.91, 1.02, 1.03, 0.98],
  citrus: [1.01, 1.01, 0.92, 1.11, 0.99, 1.12],
  cherry: [1.01, 1.01, 0.89, 1, 1.05, 1.09],
  grass: [0.77, 0.77, 0.79, 0.84, 0.89, 0.87],
  pampas: [0.77, 0.75, 0.79, 0.9, 0.92, 0.84],
  fern: [0.77, 0.75, 0.71, 0.75, 0.76, 0.84],
  ivy: [0.77, 0.77, 0.74, 0.84, 0.83, 0.83],
  persimmon: [1.01, 1.01, 0.89, 1.09, 1.11, 1.13],
  goldenrod: [0.77, 0.75, 0.79, 0.9, 0.93, 0.94],
  cosmos: [0.77, 0.85, 0.87, 0.98, 1.09, 1.13],
  reed: [0.77, 0.75, 0.8, 0.85, 0.87, 1.05],
  litter: [1.01, 1.01, 0.96, 1.12, 1.19, 1.42],
  weed: [0.77, 0.72, 0.64, 0.95, 1.01, 0.98],
  lily: [0.77, 0.77, 0.76, 0.92, 0.86, 1.43],
  turf: [0.77, 0.79, 0.76, 0.84, 0.9, 0.86],
  kudzu: [0.77, 0.75, 0.61, 1.15, 0.88, 1],
  maple: [1.01, 0.95, 0.9, 0.95, 0.99, 1.47],
  ginkgo: [1.01, 0.98, 0.76, 1.57, 1.42, 1.4],
  scrub: [0.9, 0.83, 0.73, 0.92, 0.89, 1.24],
  sasa: [0.77, 0.77, 0.77, 1.2, 1.23, 1.64],
};
const gainTable = (() => {
  const table = Array.from({ length: 64 }, () => null);
  for (const [name, [x, y, s]] of Object.entries(place)) for (let i = 0; i < s; i += 256) for (let j = 0; j < s; j += 256) table[(x + i) / 256 + (8 * (y + j)) / 256] = GAIN[name] ?? null;
  return table;
})();
const gainAt = (cell, level) => (level < 1 ? 1 : gainTable[cell]?.[Math.min(6, Math.round(level)) - 1] ?? 1);

const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

const SHAPE = {
  oval: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.85)), 0.75),
  lance: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 0.55)), 1.1),
  heart: (t) => (t < 0.22 ? 0.55 + 2.0 * t : Math.pow(Math.max(0, 1 - (t - 0.22) / 0.78), 0.72)),
  blade: (t) => (1 - t * t) * 0.9 + 0.1 * (1 - t),
  // Three points: two shoulders and the tip.
  ivy: (t) => (t < 0.3 ? 0.35 + 2.1 * t : t < 0.52 ? 0.98 - 2.3 * (t - 0.3) : 0.48 * (1 - (t - 0.52) / 0.48)),
  spoon: (t) => Math.pow(Math.sin(Math.PI * Math.pow(t, 1.5) * 0.96 + 0.04), 0.7),
  fan: (t) => (t < 0.93 ? 0.04 + 1.05 * Math.pow(t, 1.15) : 0.8),
  petal: (t) => Math.pow(Math.sin(Math.PI * Math.min(1, 0.12 + 0.8 * t)), 0.6),
};

// Collects triangles for all tiles. Tile space is x -1..1, y 0..2, z towards the viewer.
class Kit {
  constructor() {
    const vertices = 700000;
    this.position = new Float32Array(vertices * 3); this.colour = new Float32Array(vertices * 3);
    this.normal = new Float32Array(vertices * 4); this.index = new Uint32Array(vertices * 2);
    this.n = 0; this.used = 0;
  }
  link(...corners) { for (const c of corners) this.index[this.used++] = c; }
  open(name) {
    const [u0, v0, u1, v1] = TILE[name];
    this.ox = u0 + u1 - 1; this.oy = v0 * 2 - 1; this.sx = u1 - u0; this.sy = v1 - v0;
    return this;
  }
  vertex(x, y, z, n, c, leaf) {
    // Nothing may leave its tile, or it would show up on the neighbour.
    x = Math.max(-1, Math.min(1, x)); y = Math.max(0, Math.min(2, y));
    const k = this.n++, p = k * 3, q = k * 4, { position, normal, colour } = this;
    position[p] = this.ox + x * this.sx; position[p + 1] = this.oy + y * this.sy; position[p + 2] = -0.4 * Math.max(-2, Math.min(2, z));
    normal[q] = n[0]; normal[q + 1] = n[1]; normal[q + 2] = n[2]; normal[q + 3] = leaf;
    // Deeper leaves sit in the shade of the ones in front.
    const shade = 0.3 + 0.75 * Math.max(0, Math.min(1, (z + 0.34) / 0.6));
    colour[p] = c[0] * shade; colour[p + 1] = c[1] * shade; colour[p + 2] = c[2] * shade;
    return k;
  }
  leaf(at, dir, face, length, width, colour, { shape = 'oval', rows = 5, fold = 0.35, droop = 0.15, leaf = 1, tip = null } = {}) {
    dir = norm(dir);
    let n = norm(face);
    const side = norm(cross(n, dir));
    n = cross(dir, side);
    if (n[2] < 0) { n = mul(n, -1); }
    const profile = SHAPE[shape];
    let last = null;
    for (let k = 0; k <= rows; k++) {
      const t = k / rows, w = 0.5 * width * profile(t), d = droop * length * t * t;
      const x = at[0] + dir[0] * length * t - n[0] * d, y = at[1] + dir[1] * length * t - n[1] * d, z = at[2] + dir[2] * length * t - n[2] * d;
      const c = tip ? mix(colour, tip, t * t) : colour, edge = mul(c, 0.92 + 0.1 * t), rib = mul(c, 1.16);
      const nl = norm([n[0] + side[0] * fold, n[1] + side[1] * fold, n[2] + side[2] * fold]);
      const nr = norm([n[0] - side[0] * fold, n[1] - side[1] * fold, n[2] - side[2] * fold]);
      const lift = fold * w * 0.5;
      const row = [
        this.vertex(x - side[0] * w + n[0] * lift, y - side[1] * w + n[1] * lift, z - side[2] * w + n[2] * lift, nl, edge, leaf),
        this.vertex(x, y, z, n, rib, leaf),
        this.vertex(x + side[0] * w + n[0] * lift, y + side[1] * w + n[1] * lift, z + side[2] * w + n[2] * lift, nr, edge, leaf),
      ];
      if (last) this.link(last[0], last[1], row[0], last[1], row[1], row[0], last[1], last[2], row[1], last[2], row[2], row[1]);
      last = row;
    }
  }
  // Flat strip between points: twigs, stalks and needles. face: the way it looks, for
  // needles that together make a round brush.
  strip(points, w0, w1, colour, { leaf = 0, tip = colour, face = null } = {}) {
    let last = null;
    for (let i = 0; i < points.length; i++) {
      const p = points[i], a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)], t = i / (points.length - 1);
      const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, w = 0.5 * (w0 + (w1 - w0) * t);
      const nx = -dy / l, ny = dx / l, c = mix(colour, tip, t);
      const row = [
        this.vertex(p[0] + nx * w, p[1] + ny * w, p[2], face ?? norm([nx, ny, 0.7]), mul(c, 1.1), leaf),
        this.vertex(p[0] - nx * w, p[1] - ny * w, p[2], face ?? norm([-nx, -ny, 0.7]), mul(c, 0.85), leaf),
      ];
      if (last) this.link(last[0], last[1], row[0], last[1], row[1], row[0]);
      last = row;
    }
  }
  ball(x, y, z, r, colour, sides = 12) {
    const c = this.vertex(x - r * 0.2, y + r * 0.2, z + r, [-0.2, 0.2, 0.95], mul(colour, 1.15), 0);
    let first = 0;
    for (let ring = 1; ring <= 2; ring++) {
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * TAU, q = ring === 1 ? 0.62 : 1, h = Math.sqrt(Math.max(0, 1 - q * q));
        const v = this.vertex(x + Math.cos(a) * r * q, y + Math.sin(a) * r * q, z + r * h, norm([Math.cos(a) * q, Math.sin(a) * q, h + 0.05]), mul(colour, ring === 1 ? 1 : 0.72), 0);
        if (!i && ring === 1) first = v;
      }
    }
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides, a = first + i, b = first + j;
      this.link(c, a, b, a, a + sides, b, b, a + sides, b + sides);
    }
  }
  // Whole-tile quad shaded procedurally: kind selects the bark in the shader.
  slab(kind) {
    const n = [0, 0, 1];
    const a = [[-1, 0], [1, 0], [1, 2], [-1, 2]].map(([x, y]) => {
      const v = this.vertex(x, y, 0, n, [0, 0, 0], 0);
      this.colour[v * 3] = (x + 1) / 2; this.colour[v * 3 + 1] = y / 2; this.colour[v * 3 + 2] = -kind;
      return v;
    });
    this.link(a[0], a[1], a[2], a[0], a[2], a[3]);
  }
}

// A leafy spray: forked twigs with leaves set alternately along them.
function spray(kit, random, { twigs, leaves, length, width, colours, twig, shape = 'oval', spread = 1.15, tilt = 0.75, droop = 0.2, extra }) {
  const origin = [0, 0.06, -0.12];
  for (let k = 0; k < twigs; k++) {
    const u = twigs === 1 ? 0.5 : k / (twigs - 1), a = (u - 0.5) * 2 * spread + random.range(-0.12, 0.12);
    // The outline is a rough oval that stays clear of the tile's edges.
    const reach = (1.62 - 0.72 * Math.pow(Math.abs(u - 0.5) * 2, 1.4)) * random.range(0.84, 1), z1 = random.range(-0.3, 0.3);
    const pts = [];
    for (let i = 0; i <= 8; i++) {
      const t = i / 8, bend = a * (0.55 + 0.45 * t) - 0.12 * Math.sin(t * 5 + k);
      pts.push([origin[0] + Math.sin(bend) * reach * t * 0.94, origin[1] + Math.cos(bend) * reach * t * 0.92, origin[2] + z1 * t]);
    }
    kit.strip(pts, 0.032, 0.01, twig);
    for (let i = 0; i < leaves; i++) {
      const t = 0.16 + 0.84 * ((i + random()) / leaves), j = Math.min(7, Math.floor(t * 8)), f = t * 8 - j;
      const p = pts[j].map((v, q) => v + (pts[j + 1][q] - v) * f);
      const dx = pts[j + 1][0] - pts[j][0], dy = pts[j + 1][1] - pts[j][1], along = Math.atan2(dx, dy);
      const turn = along + (i % 2 ? 1 : -1) * random.range(0.45, 1.15) * (1 - 0.6 * t), l = length * random.range(0.72, 1.15);
      const dir = [Math.sin(turn), Math.cos(turn), random.range(-0.35, 0.5)];
      const face = [random.range(-tilt, tilt), random.range(-tilt, tilt) + 0.15, 1];
      const base = random.pick(colours), c = mul(base, random.range(0.78, 1.2));
      p[2] += random.range(-0.1, 0.16);
      kit.leaf(p, dir, face, l, l * width * random.range(0.85, 1.1), c, { shape, droop, rows: 5 });
    }
  }
  extra?.();
}

// A loose round bunch of leaves, as the outside of a broadleaf crown looks from a few
// steps away: shoots in all directions, dark gaps, single leaves at the edge.
function bunch(kit, random, { shoots, leaves, length, width, colours, twig, tilt = 0.8, droop = 0.2 }) {
  const mid = [0, 0.95];
  for (const x of [-0.45, -0.1, 0.3]) kit.strip([[x * 0.1, 0.04, -0.33], [x * 0.7, 0.6, -0.33], [x * 1.4, 1.25 - Math.abs(x), -0.3]], 0.034, 0.014, twig);
  for (let k = 0; k < shoots; k++) {
    // The later shoots lie in front, so they are drawn lighter by their depth.
    const q = Math.sqrt((k + 0.5) / shoots), a = k * 2.39996, z = random.range(-0.34, 0.3), rough = 0.88 + 0.12 * Math.sin(a * 3 + 1);
    const cx = mid[0] + Math.sin(a) * q * 0.84 * rough, cy = mid[1] + 0.03 + Math.cos(a) * q * 0.84 * rough;
    const turn = Math.atan2(cx, cy - 0.35) + random.range(-0.5, 0.5), long = random.range(0.2, 0.34), tone = random.range(0.8, 1.2), base = random.pick(colours);
    const from = [cx - Math.sin(turn) * long * 0.5, cy - Math.cos(turn) * long * 0.5, z - 0.05], to = [cx + Math.sin(turn) * long * 0.5, cy + Math.cos(turn) * long * 0.5, z + 0.05];
    kit.strip([from, to], 0.014, 0.006, twig);
    for (let i = 0; i < leaves; i++) {
      const t = (i + random() * 0.6) / leaves, at = from.map((v, n) => v + (to[n] - v) * t);
      const b = turn + (i % 2 ? 1 : -1) * random.range(0.35, 1.3) * (1 - 0.65 * t), l = length * random.range(0.7, 1.2);
      at[2] += random.range(-0.07, 0.1);
      const c = mul(mix(base, random.pick(colours), 0.5), tone * random.range(0.85, 1.15));
      kit.leaf(at, [Math.sin(b), Math.cos(b), random.range(-0.3, 0.5)], [random.range(-tilt, tilt), random.range(-tilt, tilt) + 0.15, 1], l, l * width * random.range(0.85, 1.1), c, { droop, rows: 4 });
    }
  }
}

// A cord of cedar: short awl needles all round a thin shoot that curves upwards.
function cord(kit, random, from, angle, length, colour, tip) {
  const bend = random.range(-0.5, 0.5), z = random.range(-0.1, 0.16), n = 5, pts = [from];
  for (let i = 1; i <= n; i++) { const a = angle + bend * (i / n), p = pts[i - 1]; pts.push([p[0] + (Math.sin(a) * length) / n, p[1] + (Math.cos(a) * length) / n, p[2] + z / n]); }
  kit.strip(pts, 0.03, 0.012, mul(colour, 0.7), { leaf: 1, tip });
  for (let i = 0; i < 18; i++) {
    const t = (i + 0.5) / 18, j = Math.min(n - 1, Math.floor(t * n)), f = t * n - j, a = angle + bend * t + (i % 2 ? 1 : -1) * random.range(0.35, 0.8);
    const at = [0, 1, 2].map((q) => pts[j][q] + (pts[j + 1][q] - pts[j][q]) * f), l = 0.052 * random.range(0.7, 1.15) * (1 - 0.35 * t);
    at[2] += random.range(-0.02, 0.05);
    kit.leaf(at, [Math.sin(a), Math.cos(a), random.range(-0.1, 0.5)], [random.range(-0.4, 0.4), 0.2, 1], l, 0.0145, mul(mix(colour, tip, t * 0.9), random.range(0.8, 1.2)), { shape: 'blade', rows: 1, fold: 0.6, droop: 0 });
  }
}
// A bough of cedar as it looks from a few steps off: tassels of cords, all hanging the same
// way and lying over each other like shingles, the tips light, dark where the next begins.
function cedarBough(kit, random, { tassels, cords, colours, twig }) {
  for (const x of [-0.42, -0.12, 0.2, 0.46]) kit.strip([[x * 0.2, 0.1, -0.36], [x * 0.8, 0.6, -0.35], [x * 1.25, 1.15, -0.34]], 0.032, 0.014, twig);
  for (let i = 0; i < tassels; i++) {
    // From the tips of the bough at the back to its stem in front.
    const row = i / (tassels - 1), y = 1.34 - 1.12 * row + random.range(-0.07, 0.07), half = 0.72 * Math.sqrt(Math.max(0.1, 1 - ((y - 0.74) / 0.78) ** 2)), x = (((i * 0.618034 + 0.35) % 1) * 2 - 1) * half, z = -0.27 + 0.44 * row + random.range(-0.05, 0.05);
    const out = x * 0.75 + random.range(-0.2, 0.2), base = random.pick(colours), tone = random.range(0.78, 1.2), tip = mul(mix(base, random.pick(colours), 0.5), 1.75 * tone);
    for (let k = 0; k < cords; k++) {
      const u = (k + 0.5) / cords * 2 - 1, l = random.range(0.33, 0.42) * (1 - 0.3 * u * u), side = 0.1 * u + random.range(-0.03, 0.03);
      cord(kit, random, [x + side * Math.cos(out), y - side * Math.sin(out) + random.range(-0.05, 0.05), z + random.range(-0.05, 0.06)], out + u * 0.62 + random.range(-0.12, 0.12), l, mul(base, tone * random.range(0.42, 0.72)), tip);
    }
  }
}
// One flat lace-like fan of cypress, twice divided, ending in blunt scaly tips.
function cypressFan(kit, random, from, angle, length, colour) {
  const N = 5, rib = [from], z = random.range(-0.08, 0.12), sag = random.range(-0.35, 0.35), tip = mul(colour, 1.5);
  for (let i = 1; i <= N; i++) { const a = angle + sag * (i / N), p = rib[i - 1]; rib.push([p[0] + (Math.sin(a) * length) / N, p[1] + (Math.cos(a) * length) / N, p[2] + z / N]); }
  kit.strip(rib, 0.026, 0.02, mul(colour, 0.8), { leaf: 1, tip });
  for (let i = 1; i <= N; i++) for (const e of [-1, 1]) {
    const t = i / N, l = length * 0.5 * (1.05 - 0.85 * t) * random.range(0.65, 1.15), a = angle + sag * t + e * (0.85 - 0.25 * t), p = rib[i];
    const q = (u, w = 0) => [p[0] + Math.sin(a - e * 0.35 * u) * l * u + w, p[1] + Math.cos(a - e * 0.35 * u) * l * u, p[2] + 0.02 + random.range(-0.01, 0.02)];
    kit.strip([q(0), q(1)], 0.016, 0.012, mul(colour, 0.9), { leaf: 1, tip });
    for (let j = 1; j <= 2; j++) for (const g of [-1, 1]) {
      const v = j / 2.6, o = q(v), b = a - e * 0.35 * v + g * 0.75, m = l * 0.3 * (1.1 - 0.7 * v) + 0.016;
      kit.strip([o, [o[0] + Math.sin(b) * m, o[1] + Math.cos(b) * m, o[2] + 0.015]], 0.015, 0.011, mul(colour, random.range(0.85, 1.1)), { leaf: 1, tip: mul(tip, random.range(0.85, 1.05)) });
    }
  }
}

const TWIG = lin(0x4a3b2c);
const DRAW = {
  // Evergreen oak and laurel: thick, dark, glossy.
  shii: (kit, r) => bunch(kit, r, {
    shoots: 46, leaves: 8, length: 0.15, width: 0.42, twig: TWIG,
    colours: [lin(0x415c33), lin(0x4c6839), lin(0x57733f), lin(0x6b804a), lin(0x395230)],
  }),
  // Deciduous oak at the turn of the season.
  konara: (kit, r) => bunch(kit, r, {
    shoots: 42, leaves: 7, length: 0.155, width: 0.54, twig: TWIG, tilt: 0.9,
    colours: [lin(0x5c743e), lin(0x687c42), lin(0x7b8448), lin(0x8f8549), lin(0x53693a), lin(0x61773f)],
  }),
  sugi: (kit, r) => cedarBough(kit, r, {
    tassels: 32, cords: 9, twig: lin(0x6a4a30),
    colours: [lin(0x3f573b), lin(0x4a623d), lin(0x567041), lin(0x647748), lin(0x74764a)],
  }),
  hinoki(kit, r) {
    const greens = [lin(0x455d3c), lin(0x506a40), lin(0x5d7446), lin(0x6b7d4e)];
    kit.strip([[0, 0.02, -0.3], [0.04, 0.9, -0.28], [-0.02, 1.7, -0.2]], 0.036, 0.014, lin(0x5b4732));
    for (let k = 0; k < 120; k++) {
      // Fans hang from side twigs, each at its own angle, the outer ones over the inner.
      const t = (k + 0.5) / 120, e = k % 2 ? 1 : -1, far = [0.1, 0.42, 0.66, 0.28, 0.54, 0.74][k % 6], y = 0.1 + 1.5 * t, x = e * far * (0.95 - 0.65 * t), a = e * (0.35 + 1.5 * far) * (1.25 - 0.6 * t) + r.range(-0.5, 0.5);
      if (far > 0.6 && k % 2) kit.strip([[0, y - 0.18, -0.26], [x * 0.55, y - 0.03, -0.2], [x, y, -0.12]], 0.014, 0.01, lin(0x5b4732));
      cypressFan(kit, r, [x, y, r.range(-0.3, 0.22)], a, r.range(0.19, 0.3), mul(r.pick(greens), r.range(0.55, 1.25)));
    }
  },
  // Black pine: brushes of stiff needles standing on their shoots, each lighter at the top
  // and dark at its foot, the front ones over the ones behind. Dense in the middle, so that
  // from afar no sky shows through, single brushes at the rim.
  pine(kit, r) {
    const greens = [lin(0x48603c), lin(0x526b40), lin(0x5d7444), lin(0x3f583a)], sunny = lin(0x97a35c), twig = lin(0x5b4634), n = 22;
    for (const x of [-0.5, -0.15, 0.2, 0.5]) kit.strip([[x * 0.5, 0.5, -0.36], [x * 0.75, 0.7, -0.35], [x, 0.95, -0.34]], 0.036, 0.016, twig);
    for (let i = 0; i < 150; i++) {
      const b = i * 2.39996, q = Math.sqrt((i + 0.5) / 150), x = Math.cos(b) * q * 0.54, y = 0.84 + Math.sin(b) * q * 0.42, a = x * 1.4 + r.range(-1.1, 1.1), l = r.range(0.2, 0.32), z = r.range(-0.36, -0.26);
      kit.strip([[x - Math.sin(a) * l * 0.5, y - Math.cos(a) * l * 0.5, z], [x + Math.sin(a) * l * 0.5, y + Math.cos(a) * l * 0.5, z]], 0.06, 0.03, mul(r.pick(greens), r.range(0.5, 0.85)), { leaf: 1 });
    }
    for (let i = 0; i < n; i++) {
      // From the back row at the top to the front row below.
      const row = i / (n - 1), y = 1.36 - 0.98 * row + r.range(-0.08, 0.08), half = 0.7 * Math.sqrt(Math.max(0.1, 1 - ((y - 0.84) / 0.72) ** 2)), x = ((i * 0.618034 + 0.2) % 1 * 2 - 1) * half, z = -0.22 + 0.42 * row + r.range(-0.08, 0.08);
      const base = r.pick(greens), tone = r.range(0.75, 1.25), turn = x * 1.2 + r.range(-0.25, 0.25), big = r.range(0.85, 1.15);
      kit.strip([[x - Math.sin(turn) * 0.2, y - 0.2, z - 0.06], [x, y, z]], 0.028, 0.022, twig);
      for (let k = 0; k < 92; k++) {
        // Needles spread like the ribs of an umbrella blown inside out.
        const u = r.range(-1, 1), a = turn + u * 1.45, reach = r.range(0.38, 0.47) * big * (1 - 0.25 * u * u), near = r.range(-0.35, 0.8), w = Math.sqrt(1 - near * near * 0.8), high = Math.max(0, Math.cos(a) * w);
        const foot = r.range(0, 0.1), dx = Math.sin(a) * w, dy = Math.cos(a) * w + 0.1, c = mul(base, tone * (0.42 + 0.75 * high) * r.range(0.8, 1.15));
        kit.strip([[x - Math.sin(turn) * foot, y - foot, z], [x + dx * reach * 0.55, y + dy * reach * 0.55, z + reach * near * 0.5], [x + dx * reach, y + dy * reach, z + reach * near * 0.8]], 0.017, 0.007, mul(c, 0.42), { leaf: 1, tip: mix(mul(c, 1.4), mul(sunny, tone), 0.45 * high * high), face: norm([dx * 0.9, dy * 0.9, near + 0.35]) });
      }
      // The bud of next year.
      if (i % 3 === 0) kit.strip([[x, y, z + 0.16], [x + Math.sin(turn) * 0.12, y + 0.14, z + 0.2]], 0.026, 0.01, lin(0xa79a72));
    }
  },
  bamboo(kit, r) {
    const greens = [lin(0x627a3e), lin(0x6f8546), lin(0x7f9150), lin(0x566e38), lin(0x9a9a5e)];
    for (let k = 0; k < 9; k++) {
      const a = ((k + 0.5) / 9 - 0.5) * 2.3, len = r.range(1.1, 1.75), z = r.range(-0.3, 0.3), pts = [];
      for (let i = 0; i <= 6; i++) { const t = i / 6, b = a * (1 + 0.45 * t); pts.push([Math.sin(b) * len * t * 0.62, 0.3 + Math.cos(b) * len * t * 0.85, z * t]); }
      kit.strip(pts, 0.018, 0.007, lin(0x7d8242));
      for (let i = 1; i <= 6; i++) {
        const n = r.int(4, 6);
        for (let q = 0; q < n; q++) {
          const fan = (q / (n - 1) - 0.5) * 1.9 + a * 0.4, l = r.range(0.24, 0.4);
          // Leaves hang from the twig end, so tips point down and out.
          kit.leaf([pts[i][0], pts[i][1], pts[i][2] + r.range(-0.06, 0.12)], [Math.sin(fan), -Math.cos(fan) * r.range(0.2, 1), r.range(-0.2, 0.5)],
            [r.range(-0.7, 0.7), r.range(-0.4, 0.4), 1], l, l * 0.17, mul(r.pick(greens), r.range(0.8, 1.2)), { shape: 'lance', rows: 4, droop: 0.25 });
        }
      }
    }
  },
  citrus: (kit, r) => spray(kit, r, {
    twigs: 8, leaves: 20, length: 0.26, width: 0.47, twig: lin(0x53512f),
    colours: [lin(0x3f5f2b), lin(0x4a6a2f), lin(0x587636), lin(0x36532a), lin(0x6e863f)],
    extra() {
      for (const [x, y] of [[-0.42, 0.72], [0.5, 0.95], [-0.05, 1.42], [-0.56, 1.12], [0.12, 0.66], [0.42, 1.36], [-0.3, 1.0]]) {
        kit.ball(x + r.range(-0.06, 0.06), y + r.range(-0.06, 0.06), r.range(0.05, 0.3), r.range(0.085, 0.105), r.pick([lin(0xe8912d), lin(0xe5a033), lin(0xd98526)]));
      }
    },
  }),
  cherry: (kit, r) => spray(kit, r, {
    twigs: 8, leaves: 14, length: 0.22, width: 0.5, twig: lin(0x54433c), tilt: 0.9, droop: 0.3,
    colours: [lin(0xa5502f), lin(0xb0683d), lin(0x963f2c), lin(0xb58a4a), lin(0x865432), lin(0x7c7440), lin(0x6f743f), lin(0x9a4a30)],
  }),
  persimmon: (kit, r) => spray(kit, r, {
    twigs: 5, leaves: 5, length: 0.36, width: 0.6, twig: lin(0x55483d), tilt: 0.9, droop: 0.35,
    colours: [lin(0xb06535), lin(0xa04c2e), lin(0xb58a46), lin(0x7f7740), lin(0x6d7440)],
    extra() {
      for (const [x, y] of [[-0.5, 0.75], [0.3, 0.6], [0.62, 1.05], [-0.15, 1.2], [0.2, 1.62]]) kit.ball(x, y, 0.25, 0.15, r.pick([lin(0xe2701e), lin(0xe8862a)]));
    },
  }),
  grass(kit, r) {
    const green = [lin(0x586636), lin(0x667341), lin(0x757e48), lin(0x4a5a30)], straw = [lin(0xa3966a), lin(0x8c8757), lin(0xb5a679), lin(0x9a8a5e)];
    for (let i = 0; i < 105; i++) {
      const x = r.range(-0.72, 0.72), h = r.range(0.6, 1.9) * (1 - 0.3 * Math.abs(x)), lean = x * 0.3 + r.range(-0.5, 0.5), z = r.range(-0.35, 0.35);
      const pts = [], n = 5;
      for (let k = 0; k <= n; k++) { const t = k / n; pts.push([x + lean * t * t, h * t * (1 - 0.1 * Math.abs(lean) * t), z]); }
      const dry = r.chance(0.5);
      kit.strip(pts, r.range(0.02, 0.036), 0.004, mul(r.pick(green), r.range(0.55, 0.85)), { leaf: 1, tip: mul(r.pick(dry ? straw : green), r.range(0.95, 1.3)) });
      if (i % 9 === 0) {
        // Seed heads.
        const e = pts[n];
        for (let q = 0; q < 12; q++) kit.leaf([e[0] - 0.02, e[1] - q * 0.026, z + 0.05], [r.range(-0.8, 0.8), 1, 0.2], [0, 0, 1], 0.07, 0.022, r.pick(straw), { rows: 2, shape: 'lance' });
      }
    }
  },
  turf(kit, r) {
    const green = [lin(0x5a6838), lin(0x687242), lin(0x7a7f4a), lin(0x948d5a), lin(0x4d5c33)];
    for (let i = 0; i < 100; i++) {
      const x = r.range(-0.85, 0.85), h = r.range(0.5, 1.75) * (1 - 0.35 * x * x), lean = r.range(-0.4, 0.4), z = r.range(-0.35, 0.35), pts = [];
      for (let k = 0; k <= 4; k++) { const t = k / 4; pts.push([x + lean * t * t, h * t, z]); }
      kit.strip(pts, r.range(0.03, 0.055), 0.008, mul(r.pick(green), 0.7), { leaf: 1, tip: mul(r.pick(green), r.range(1, 1.35)) });
    }
  },
  pampas(kit, r) {
    const green = [lin(0x6c7a3d), lin(0x7d8645), lin(0x9a9455)], silver = [lin(0xcdc6b6), lin(0xd6d0c2), lin(0xc2b9a8), lin(0xc6b8ab)];
    for (let i = 0; i < 95; i++) {
      const x = r.range(-0.2, 0.2), side = r.range(-1, 1), h = r.range(0.7, 1.45), z = r.range(-0.35, 0.3), pts = [];
      for (let k = 0; k <= 7; k++) { const t = k / 7; pts.push([x + side * 0.78 * Math.pow(t, 1.7), h * (t - 0.42 * Math.abs(side) * t * t * t), z]); }
      kit.strip(pts, 0.026, 0.005, mul(r.pick(green), 0.62), { leaf: 1, tip: mul(r.pick(green), r.range(1, 1.35)) });
    }
    for (let i = 0; i < 8; i++) {
      const side = ((i + 0.5) / 8 - 0.5) * 2 * r.range(0.75, 1), h = r.range(1.2, 1.7) - 0.2 * Math.abs(side), pts = [], z = r.range(-0.1, 0.35);
      for (let k = 0; k <= 8; k++) { const t = k / 8; pts.push([side * 0.1 + side * 0.52 * t * t, h * t, z]); }
      kit.strip(pts, 0.012, 0.007, lin(0xa49a62));
      // Plume: fourteen silky strands from the top of the stalk, spreading and drooping
      // over to the lee side; every strand is a row of fine hairs, not a ribbon.
      const [x1, y1] = pts[8], [x0, y0] = pts[7], tone = r.pick(silver), full = r.range(0.8, 1.15), along = Math.atan2(x1 - x0, y1 - y0);
      for (let q = 0; q < 12; q++) {
        const u = q / 11 - 0.5, l = 0.46 * full * (1 - 0.45 * Math.abs(u)) * r.range(0.8, 1.12), t0 = r() * 0.8, a = along + u * 0.85 + 0.16, sag = r.range(0.6, 1.3) * (u < 0 ? 0.6 : 1), tress = [], M = 9;
        for (let k = 0; k <= M; k++) { const v = k / M, c = a + sag * v * v; tress.push(k ? [tress[k - 1][0] + (Math.sin(c) * l) / M, tress[k - 1][1] + (Math.cos(c) * l) / M, z + 0.05 * v] : [x0 + (x1 - x0) * t0, y0 + (y1 - y0) * t0, z]); }
        const shade = r.range(0.62, 1.0);
        kit.strip(tress, 0.0075, 0.003, mul(tone, shade * 0.7), { leaf: 1, tip: mul(tone, 1.15) });
        for (let k = 1; k <= M; k++) for (const e of [-1, 1]) for (const f of [0.25, 0.75]) {
          const c = a + sag * (k / M) ** 2 + e * r.range(0.2, 0.5), hair = 0.032 * r.range(0.6, 1.2) * (1 - 0.4 * (k / M)), p = tress[k], o = tress[k - 1], b0 = [o[0] + (p[0] - o[0]) * f, o[1] + (p[1] - o[1]) * f, p[2]];
          kit.strip([b0, [b0[0] + Math.sin(c) * hair, b0[1] + Math.cos(c) * hair, z + 0.05]], 0.0045, 0.002, mul(tone, shade), { leaf: 1, tip: mul(tone, 1.15) });
        }
      }
    }
  },
  // A crown of fronds, each with toothed leaflets that leave air between them.
  fern(kit, r) {
    const green = [lin(0x55703a), lin(0x617a40), lin(0x6d8248), lin(0x4b6535), lin(0x7d8650)];
    for (const [f, lean] of [-1.15, 1.1, -0.62, 0.6, 0.02].entries()) {
      const len = r.range(1.45, 1.8) * (1 - 0.12 * Math.abs(lean)), z = -0.2 + 0.1 * f, tone = r.range(0.85, 1.15), rib = [], N = 21;
      for (let i = 0; i <= N; i++) { const t = i / N, a = lean * (0.45 + 0.75 * t); rib.push(i ? [rib[i - 1][0] + (Math.sin(a) * len) / N, rib[i - 1][1] + (Math.cos(a) * len) / N, z + 0.12 * Math.sin(t * 3)] : [lean * 0.04, 0.02, z]); }
      kit.strip(rib, 0.024, 0.008, lin(0x6d6a3a));
      for (let k = 3; k <= N; k++) {
        const t = k / N, w = 0.36 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.12 + 0.86 * t)), 0.85) + 0.02, p = rib[k], along = lean * (0.45 + 0.75 * t);
        for (const e of [-1, 1]) {
          const a = along + e * (1.25 - 0.4 * t);
          kit.leaf(p, [Math.sin(a), Math.cos(a), r.range(-0.1, 0.25)], [r.range(-0.3, 0.3), 0.3, 1], w * r.range(0.9, 1.1), 0.062 * (1.15 - 0.5 * t), mul(r.pick(green), tone * r.range(0.85, 1.15)), { rows: 3, shape: 'lance', fold: 0.3 });
        }
      }
    }
  },
  // Hanging shoots, dense at the wall top and thinning to single strands; small
  // three-pointed leaves, old ones dark, young ones light, a few turned red.
  ivy(kit, r) {
    const old = [lin(0x34502c), lin(0x3d5930), lin(0x466236), lin(0x2f4a2b)], young = [lin(0x5f7a3c), lin(0x6e8642)], turned = [lin(0x7d4a2c), lin(0x8a6a35)];
    for (let k = 0; k < 24; k++) {
      const e = ((k + 0.5) / 24 - 0.5) * 2, x0 = e * 0.9 + r.range(-0.03, 0.03), len = Math.min(1.93, (r.chance(0.3) ? r.range(1.2, 1.95) : r.range(0.35, 1.1)) * (1 - 0.45 * e * e)), pts = [], top = 1.99 - 0.16 * r() * r() - 0.12 * e * e, z0 = r.range(-0.3, 0.1);
      for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push([Math.max(-0.93, Math.min(0.93, x0 + 0.07 * Math.sin(t * 6 + k * 2.1) + 0.05 * e * t)), top - len * t, z0]); }
      kit.strip(pts, 0.012, 0.005, lin(0x4a3f2a));
      const n = Math.round(len * 44);
      for (let i = 0; i < n; i++) {
        const t = Math.pow((i + r()) / n, 1.2), j = Math.min(11, Math.floor(t * 12)), l = r.range(0.055, 0.105) * (1.05 - 0.4 * t), a = Math.PI + r.range(-1.3, 1.3), last = t > 0.82;
        const c = r.chance(0.035) ? r.pick(turned) : last ? r.pick(young) : r.pick(old);
        kit.leaf([pts[j][0] + r.range(-0.07, 0.07) * (1.1 - 0.7 * t), pts[j][1] + r.range(-0.05, 0.03), z0 + r.range(-0.05, 0.3)], [Math.sin(a), Math.cos(a), 0.3], [r.range(-0.6, 0.6), r.range(0, 0.8), 1], l, l * 1.02, mul(c, r.range(0.7, 1.25)), { shape: 'ivy', rows: 6, fold: 0.2 });
      }
    }
  },
  // Kudzu, the vine that swallows Japanese roadsides.
  kudzu(kit, r) {
    const green = [lin(0x4c6a33), lin(0x5a7539), lin(0x415c2d), lin(0x697c40)];
    for (let i = 0; i < 74; i++) {
      const a = r() * TAU, q = Math.sqrt(r()) * 0.82, x = Math.cos(a) * q, y = 1 + Math.sin(a) * q, l = r.range(0.24, 0.36);
      const b = r.range(-1.9, 1.9) + Math.PI;
      kit.leaf([x, Math.max(0.1, y), r.range(-0.35, 0.35)], [Math.sin(b), Math.cos(b), 0.3], [r.range(-0.5, 0.5), r.range(-0.1, 0.7), 1], l, l * 0.9, mul(r.pick(green), r.range(0.75, 1.2)), { shape: 'heart' });
    }
  },
  goldenrod(kit, r) {
    const green = [lin(0x5f7034), lin(0x6e7c3c)], gold = [lin(0xc79c2c), lin(0xd4ae40), lin(0xa98428)];
    for (let k = 0; k < 7; k++) {
      const x = ((k + 0.5) / 7 - 0.5) * 1.1, h = r.range(1.3, 1.92), top = x * 1.35 + r.range(-0.1, 0.1), z = r.range(-0.2, 0.2);
      kit.strip([[x, 0, z], [(x + top) / 2, h * 0.5, z], [top, h, z]], 0.03, 0.012, r.pick(green), { leaf: 1 });
      for (let i = 0; i < 18; i++) {
        const t = i / 22, a = (i % 2 ? 1 : -1) * r.range(0.7, 1.4), l = 0.26 * (1 - 0.4 * t);
        kit.leaf([x + (top - x) * t, h * t + 0.05, z], [Math.sin(a), Math.cos(a), 0.2], [0, 0.4, 1], l, l * 0.17, mul(r.pick(green), r.range(0.7, 1.15)), { shape: 'lance', rows: 3 });
      }
      for (let i = 0; i < 70; i++) {
        const t = r(), w = 0.13 * Math.sin(Math.PI * Math.min(1, t * 0.85 + 0.12)), s = r.range(0.018, 0.034);
        const a = r() * TAU;
        kit.leaf([top + r.range(-1, 1) * w, h - 0.52 + 0.55 * t, z + r.range(0, 0.15)], [Math.cos(a), Math.sin(a), 0.2], [0, 0.3, 1], s * 1.8, s * 1.3, mul(r.pick(gold), r.range(0.8, 1.1)), { rows: 2, leaf: 0.6 });
      }
    }
  },
  cosmos(kit, r) {
    const green = [lin(0x647c3a), lin(0x73883f)], petals = [lin(0xd98bb0), lin(0xf0e6ea), lin(0xb94a80), lin(0xe7a9c4)];
    for (let k = 0; k < 14; k++) {
      const x = r.range(-0.55, 0.55), h = r.range(0.9, 1.78), top = x * 1.4 + r.range(-0.12, 0.12), z = r.range(-0.25, 0.1);
      kit.strip([[x, 0, z], [(x + top) / 2, h * 0.55, z], [top, h, z]], 0.02, 0.01, r.pick(green), { leaf: 1 });
      for (let i = 0; i < 26; i++) {
        const t = r() * 0.85, a = r.range(-1.5, 1.5), l = r.range(0.1, 0.24), px = x + (top - x) * t, py = h * t;
        kit.strip([[px, py, z], [px + Math.sin(a) * l, py + Math.cos(a) * l, z]], 0.012, 0.004, r.pick(green), { leaf: 1 });
      }
      const c = r.pick(petals), size = r.range(0.075, 0.115), squash = r.range(0.45, 0.95);
      for (let q = 0; q < 8; q++) {
        const a = (q / 8) * TAU;
        kit.leaf([top, h, z + 0.3], [Math.cos(a), Math.sin(a) * squash, 0.2], [0, 0.2, 1], size, size * 0.72, mul(c, r.range(0.9, 1.08)), { shape: 'petal', rows: 3, fold: 0.1, leaf: 0.7 });
      }
      kit.ball(top, h, z + 0.36, size * 0.2, lin(0xd9a528), 8);
    }
  },
  // Red spider lily: leafless stems on the paddy and terrace banks in autumn.
  lily(kit, r) {
    for (let k = 0; k < 8; k++) {
      const x = r.range(-0.6, 0.6), h = r.range(1.0, 1.6), top = x * 1.2, z = r.range(-0.2, 0.1);
      kit.strip([[x, 0, z], [top, h, z]], 0.03, 0.022, lin(0x6d8038), { leaf: 1 });
      for (let q = 0; q < 34; q++) {
        const a = r.range(-2.2, 2.2), l = r.range(0.16, 0.34), c = r.pick([lin(0xc5231c), lin(0xd93a26), lin(0xa81a18)]);
        kit.strip([[top, h, z + 0.2], [top + Math.sin(a) * l * 0.7, h + Math.cos(a) * l * 0.5 + 0.05, z + 0.3], [top + Math.sin(a) * l, h + Math.cos(a) * l * 0.5 + 0.17, z + 0.3]], 0.02, 0.006, c, { leaf: 0.8 });
      }
    }
    for (let i = 0; i < 30; i++) {
      const x = r.range(-0.8, 0.8), h = r.range(0.25, 0.7), lean = r.range(-0.2, 0.2);
      kit.strip([[x, 0, -0.2], [x + lean * 0.4, h * 0.6, -0.2], [x + lean, h, -0.2]], 0.05, 0.01, lin(0x57692d), { leaf: 1, tip: lin(0x7d8543) });
    }
  },
  reed(kit, r) {
    const green = [lin(0x7c8748), lin(0x928f52), lin(0xa89a5f)], brown = [lin(0x8a6f50), lin(0x9b8163), lin(0x75593f)];
    for (let k = 0; k < 17; k++) {
      const x = ((k + 0.5) / 17 - 0.5) * 1.65, h = r.range(1.25, 1.95), top = x + r.range(-0.12, 0.16), z = r.range(-0.3, 0.3);
      kit.strip([[x, 0, z], [(x + top) / 2, h * 0.5, z], [top, h, z]], 0.026, 0.012, mul(r.pick(green), 0.8), { leaf: 1, tip: r.pick(green) });
      for (let i = 0; i < 7; i++) {
        const t = 0.15 + 0.11 * i, s = i % 2 ? 1 : -1, l = r.range(0.3, 0.52), px = x + (top - x) * t, py = h * t;
        kit.strip([[px, py, z], [px + s * l * 0.35, py + l * 0.62, z + 0.05], [px + s * l * 0.8, py + l * 0.68, z + 0.05]], 0.034, 0.006, mul(r.pick(green), 0.8), { leaf: 1, tip: mul(r.pick(green), 1.1) });
      }
      if (k % 2) for (let q = 0; q < 40; q++) {
        const t = r(), a = 0.5 + r.range(-0.6, 0.6), l = 0.13 * (1 - 0.6 * t) + 0.02;
        kit.strip([[top, h - 0.3 + 0.32 * t, z + 0.1], [top + Math.sin(a) * l, h - 0.3 + 0.32 * t + Math.cos(a) * l * 0.4, z + 0.1]], 0.018, 0.005, r.pick(brown), { leaf: 0.6 });
      }
    }
  },
  weed(kit, r) {
    const green = [lin(0x5a7132), lin(0x6b7e3a), lin(0x7c8a42), lin(0x4d642d)];
    for (let k = 0; k < 11; k++) {
      const x = r.range(-0.45, 0.45), h = r.range(0.7, 1.7), top = x * 1.7 + r.range(-0.15, 0.15), z = r.range(-0.3, 0.3);
      kit.strip([[x, 0, z], [(x + top) / 2, h * 0.55, z], [top, h, z]], 0.032, 0.012, lin(0x77743d), { leaf: 1 });
      for (let i = 0; i < 13; i++) {
        const t = (i + 1) / 13, a = (i % 2 ? 1 : -1) * r.range(0.6, 1.5), l = r.range(0.26, 0.4) * (1 - 0.45 * t);
        kit.leaf([x + (top - x) * t, h * t, z + 0.02], [Math.sin(a), Math.cos(a), 0.35], [r.range(-0.4, 0.4), 0.5, 1], l, l * 0.46, mul(r.pick(green), r.range(0.75, 1.2)), { rows: 4 });
      }
    }
  },
  litter(kit, r) {
    const tones = [lin(0x6f5539), lin(0x80623f), lin(0x927349), lin(0x5f4834), lin(0xa08557), lin(0x7a4a34), lin(0x54443a)];
    for (let i = 0; i < 88; i++) {
      // A loose heap, thinning to single leaves on all sides, a little lopsided.
      const b = r() * TAU, q = 0.88 * Math.pow(r(), 0.7) * (0.8 + 0.2 * Math.sin(2 * b + 1)), x = Math.cos(b) * q, y = 1 + Math.sin(b) * q, a = r() * TAU, l = r.range(0.14, 0.25);
      kit.leaf([x, y, r.range(-0.3, 0.3)], [Math.sin(a), Math.cos(a), 0.05], [r.range(-0.5, 0.5), r.range(-0.5, 0.5), 1], l, l * r.range(0.4, 0.6), mul(r.pick(tones), r.range(0.7, 1.15)), { rows: 3, leaf: 0.3 });
    }
  },
  // Japanese maple, half turned.
  maple(kit, r) {
    const tones = [lin(0xa03a22), lin(0xb24a26), lin(0xbd6630), lin(0x8c2f20), lin(0xa8762f), lin(0x74702f), lin(0x93401f)];
    for (let k = 0; k < 7; k++) { const a = ((k + 0.5) / 7 - 0.5) * 2.4; kit.strip([[0, 0.04, -0.3], [Math.sin(a) * 0.45, 0.5 + 0.3 * Math.cos(a), -0.25], [Math.sin(a) * 0.86, 0.75 + 0.85 * Math.cos(a), -0.1]], 0.03, 0.012, lin(0x4d3a33)); }
    for (let i = 0; i < 118; i++) {
      const q = Math.sqrt((i + 0.5) / 118) * 0.86, a = i * 2.39996, z = r.range(-0.3, 0.32), x = Math.sin(a) * q, y = 0.98 + Math.cos(a) * q, b0 = Math.PI + r.range(-1.2, 1.2), size = r.range(0.13, 0.19), c = mul(r.pick(tones), r.range(0.75, 1.2));
      for (const [b, l] of [[0, 1], [0.62, 0.86], [-0.62, 0.86], [1.25, 0.6], [-1.25, 0.6]]) kit.leaf([x, y, z], [Math.sin(b0 + b), Math.cos(b0 + b), 0.15], [r.range(-0.4, 0.4), r.range(-0.2, 0.5), 1], size * l, size * 0.3, c, { shape: 'lance', rows: 3, fold: 0.2, leaf: 1 });
    }
  },
  ginkgo(kit, r) {
    const tones = [lin(0xc79f2e), lin(0xd2ad3e), lin(0xb8922c), lin(0xa89f3c), lin(0x8a9440), lin(0xdcb94c)];
    for (let k = 0; k < 7; k++) {
      const a = ((k + 0.5) / 7 - 0.5) * 1.7, end = [Math.sin(a) * 0.9, 0.25 + 1.5 * Math.cos(a), r.range(-0.2, 0.2)];
      kit.strip([[0, 0.04, -0.3], [end[0] * 0.5, end[1] * 0.55, -0.22], end], 0.036, 0.016, lin(0x6b5f4c));
      for (let i = 0; i < 44; i++) {
        const t = 0.2 + 0.8 * r(), x = end[0] * t + r.range(-0.1, 0.1), y = 0.04 + (end[1] - 0.04) * t + r.range(-0.1, 0.1), b = r.range(-2.4, 2.4) + Math.PI * 0.5 * (r.chance(0.5) ? 1 : -1), l = r.range(0.13, 0.19);
        kit.leaf([x, y, r.range(-0.25, 0.3)], [Math.sin(b), Math.cos(b) - 0.2, 0.2], [r.range(-0.5, 0.5), r.range(-0.2, 0.5), 1], l, l * 1.15, mul(r.pick(tones), r.range(0.78, 1.12)), { shape: 'fan', rows: 4, fold: 0.15 });
      }
    }
  },
  // Coast shrubs (tobera, camellia): whorls of thick spoon-shaped leaves.
  scrub(kit, r) {
    const greens = [lin(0x3d5a34), lin(0x47663a), lin(0x547240), lin(0x344e31), lin(0x66804a)];
    for (let i = 0; i < 88; i++) {
      const q = Math.sqrt((i + 0.5) / 88) * 0.84, a = i * 2.39996, x = Math.sin(a) * q, y = 0.95 + Math.cos(a) * q, z = r.range(-0.3, 0.28), base = r.pick(greens), tone = r.range(0.8, 1.2), n = 8;
      kit.strip([[x * 0.3, Math.max(0.03, y - 0.5), -0.33], [x, y, z - 0.04]], 0.022, 0.012, TWIG);
      for (let k = 0; k < n; k++) { const b = (k / n) * TAU + r(), l = r.range(0.1, 0.15); kit.leaf([x, y, z], [Math.sin(b), Math.cos(b) * 0.8 + 0.2, 0.35], [Math.sin(b) * 0.4, 0.4, 1], l, l * 0.42, mul(base, tone * r.range(0.8, 1.2)), { shape: 'spoon', rows: 3, fold: 0.25, droop: 0.2 }); }
    }
  },
  // Dwarf bamboo of the forest floor, leaves with withered pale edges.
  sasa(kit, r) {
    const greens = [lin(0x4f6b38), lin(0x5b7740), lin(0x466033), lin(0x6b8348)];
    for (let k = 0; k < 12; k++) {
      const x = r.range(-0.42, 0.42), h = r.range(0.7, 1.55), top = x * 1.25, z = r.range(-0.3, 0.25);
      kit.strip([[x, 0, z], [(x + top) / 2, h * 0.55, z], [top, h, z]], 0.02, 0.01, lin(0x7a7a42), { leaf: 1 });
      for (let i = 0; i < 6; i++) {
        const b = ((i + 0.5) / 6 - 0.5) * 3.4 + r.range(-0.2, 0.2), l = r.range(0.3, 0.46), c = mul(r.pick(greens), r.range(0.8, 1.15)), at = [top - (top - x) * 0.12 * (i % 3), h - 0.1 * (i % 3), z + 0.02 * i], dir = [Math.sin(b), Math.cos(b) * 0.75, 0.3], face = [r.range(-0.3, 0.3), 0.6, 1];
        kit.leaf([at[0], at[1], at[2] - 0.012], dir, face, l, l * 0.27, mul(lin(0xb3a878), 0.85), { shape: 'lance', rows: 5, droop: 0.4 });
        kit.leaf(at, dir, face, l * 0.97, l * 0.21, c, { shape: 'lance', rows: 5, droop: 0.4 });
      }
    }
  },
  barkCedar: (kit) => kit.slab(1),
  barkRough: (kit) => kit.slab(2),
  culm: (kit) => kit.slab(3),
};

const VERTEX = /* glsl */`
attribute vec3 colour;
attribute vec4 facing;
varying vec3 vColour;
varying vec4 vFacing;
void main() { vColour = colour; vFacing = facing; gl_Position = vec4(position, 1.0); }`;

const FRAGMENT = /* glsl */`
layout(location = 0) out vec4 outColour;
layout(location = 1) out vec4 outNormal;
varying vec3 vColour;
varying vec4 vFacing;
float h2(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
float n2(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + 1.0), f.x), f.y);
}
// All patterns repeat after one tile in both directions, so bark runs round a trunk.
float per(vec2 p, vec2 size) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  vec2 a = mod(i, size), b = mod(i + 1.0, size);
  return mix(mix(h2(a), h2(vec2(b.x, a.y)), f.x), mix(h2(vec2(a.x, b.y)), h2(b), f.x), f.y);
}
float height(vec2 p, float kind) {
  float h = 0.0;
  if (kind < 1.5) { // cedar: long stringy strips
    float w = per(p * vec2(5.0, 2.0), vec2(5.0, 2.0)) * 0.9;
    h = 0.6 * abs(sin((p.x * 14.0 + w) * 3.14159)) + 0.4 * per(p * vec2(48.0, 5.0), vec2(48.0, 5.0));
  } else if (kind < 2.5) { // pine and old broadleaf: long plates between deep cracks
    vec2 size = vec2(11.0, 5.0), q = p * size;
    q += 0.55 * (vec2(per(p * vec2(9.0, 7.0), vec2(9.0, 7.0)), per(p * vec2(6.0, 5.0) + 3.0, vec2(6.0, 5.0))) - 0.5);
    float d = 9.0, e = 9.0; vec2 c = floor(q);
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 g = c + vec2(i, j), k = mod(g, size), o = g + 0.5 + 0.44 * (vec2(h2(k), h2(k + 31.0)) * 2.0 - 1.0);
      vec2 v = (q - o) * vec2(1.0, 0.8); float r = length(v); if (r < d) { e = d; d = r; } else e = min(e, r);
    }
    float flake = per(p * vec2(26.0, 9.0), vec2(26.0, 9.0));
    h = 0.42 * smoothstep(0.02, 0.3 + 0.3 * flake, e - d) + 0.36 * flake + 0.22 * per(p * vec2(60.0, 24.0), vec2(60.0, 24.0));
  } else { // bamboo: smooth, one node
    float ring = abs(p.y - 0.5);
    h = 0.7 + 0.25 * (1.0 - smoothstep(0.0, 0.05, ring)) - 0.3 * (1.0 - smoothstep(0.0, 0.012, abs(p.y - 0.47))) + 0.05 * n2(p * vec2(50.0, 4.0));
  }
  return h;
}
void main() {
  vec3 c = vColour, n = normalize(vFacing.xyz + vec3(0.0, 0.0, 1e-4));
  if (vColour.b < -0.5) {
    float kind = -vColour.b; vec2 p = vColour.rg;
    float h = height(p, kind);
    n = normalize(vec3(-dFdx(h), -dFdy(h), 0.055));
    if (kind < 1.5) c = mix(vec3(0.050, 0.036, 0.028), vec3(0.185, 0.135, 0.102), h);
    else if (kind < 2.5) c = mix(vec3(0.035, 0.030, 0.025), vec3(0.185, 0.160, 0.130), h);
    else c = mix(vec3(0.10, 0.13, 0.045), vec3(0.235, 0.27, 0.105), h);
    c *= 0.8 + 0.4 * per(p * 5.0, vec2(5.0));
    if (kind < 2.5) c = mix(c, c * vec3(0.7, 1.15, 0.62), 0.55 * smoothstep(0.5, 0.8, per(p * 3.0, vec2(3.0))));
  }
  outColour = vec4(c, 1.0);
  outNormal = vec4(n * 0.5 + 0.5, vFacing.w);
}`;

export const leafMaterial = () => new THREE.ShaderMaterial({
  glslVersion: THREE.GLSL3, side: THREE.DoubleSide, toneMapped: false,
  vertexShader: VERTEX, fragmentShader: FRAGMENT,
});
export function createLeafAtlas(renderer, flat = false) {
  const kit = new Kit();
  Object.entries(DRAW).forEach(([name, draw], i) => draw(kit.open(name), rng(4100 + i * 77)));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(kit.position.subarray(0, kit.n * 3), 3));
  geometry.setAttribute('colour', new THREE.BufferAttribute(kit.colour.subarray(0, kit.n * 3), 3));
  geometry.setAttribute('facing', new THREE.BufferAttribute(kit.normal.subarray(0, kit.n * 4), 4));
  geometry.setIndex(new THREE.BufferAttribute(kit.index.subarray(0, kit.used), 1));
  const material = leafMaterial();
  const mesh = new THREE.Mesh(geometry, material), scene = new THREE.Scene();
  mesh.frustumCulled = false;
  scene.add(mesh);
  const atlas = bakeAtlas(renderer, scene, { size: SIZE, normalSize: SIZE / 2, anisotropy: 4, gainAt: flat ? () => 1 : gainAt });
  geometry.dispose();
  material.dispose();
  atlas.triangles = kit.used / 3;
  return atlas;
}
