// The trees, grown in code. Each variant is one mesh whose triangles are sorted so
// that the first part is a complete simple tree and the rest is detail. The shader
// shrinks the detail to nothing and swells the simple crown as the tree recedes, so
// the change to the short index range happens when both already look the same.
import * as THREE from 'three';
import { rng, TAU } from '../../core/math.js';
import { TILE } from './leaves.js';

const { sin, cos, sqrt, hypot, PI } = Math;
const GOLDEN = PI * (3 - sqrt(5));
const unit = (x, y, z) => { const l = hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

// Usual swelling of the simple cards once the detail is gone.
const SWELL = 0.35;

class Tree {
  constructor() {
    this.v = { position: [], offset: [], normal: [], uv: [], misc: [] };
    this.simple = [];
    this.detail = [];
    this.count = 0;
    this.radius = 0; this.height = 0; this.crown = Infinity;
  }
  // grow: -1 shrinks away with distance, 0 fixed, SWELL grows. flex 0..1 flutter.
  // ao 0..1, glow 0..1 how much sun passes through. Wood has glow 0, and in place of flex
  // how red its bark is.
  push(anchor, offset, n, u, w, grow, flex, ao, glow) {
    const { v } = this;
    v.position.push(anchor[0], anchor[1], anchor[2]);
    v.offset.push(offset[0], offset[1], offset[2]);
    v.normal.push(n[0], n[1], n[2]);
    v.uv.push(u, w);
    v.misc.push((grow + 1) / 2, flex, ao, glow);
    const x = anchor[0] + offset[0], y = anchor[1] + offset[1], z = anchor[2] + offset[2];
    this.radius = Math.max(this.radius, hypot(x, z));
    this.height = Math.max(this.height, y);
    return this.count++;
  }

  // A leafy card centred at c. up: growth direction, face: which way it looks.
  card(tile, c, up, face, w, h, n, { detail = false, ao = 1, flex = 1, glow = 1, flip = false, bend = 0, swell = SWELL, fan = 0.35, foot = 0.82 } = {}) {
    const right = unit(...cross(up, face)), r = TILE[tile], grow = detail ? -1 : swell;
    const [u0, u1] = flip ? [r[2], r[0]] : [r[0], r[2]], out = detail ? this.detail : this.simple;
    const ids = [];
    for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const b = sy < 0 ? -bend : bend * 0.3;
      const o = [0, 1, 2].map((q) => right[q] * sx * w * 0.5 + up[q] * sy * h * 0.5 + face[q] * b);
      // Corner normals fan out a little, so a flat card is lit like a tuft.
      const m = unit(n[0] + fan * (right[0] * sx + up[0] * sy), n[1] + fan * (right[1] * sx + up[1] * sy), n[2] + fan * (right[2] * sx + up[2] * sy));
      ids.push(this.push(c, o, m, sx < 0 ? u0 : u1, sy < 0 ? r[1] : r[3], grow, flex, ao * (sy < 0 ? foot : 1), glow));
    }
    out.push(ids[0], ids[1], ids[2], ids[0], ids[2], ids[3]);
    this.crown = Math.min(this.crown, c[1] - h * 0.5);
  }

  // Tapered tube along a path of [x, y, z, radius]. Bark patterns repeat, so each
  // piece of a trunk carries one whole tile and the pieces join without a seam.
  // ao: a number, or [foot, upper part] for a stem that goes up into a dark crown.
  // red: 0 grey to 1 the bare orange of upper pine limbs; a number or [foot, tip].
  wood(path, { bark = 'barkRough', sides = 6, detail = false, ao = 1, foot = 1, red = 0.3 } = {}) {
    const r = TILE[bark], out = detail ? this.detail : this.simple, inset = 0.0015, whole = sides > 5;
    let last = null, right = null;
    for (let i = 0; i < path.length; i++) {
      const p = path[i], a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)];
      const dir = unit(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      const ref = right ?? (Math.abs(dir[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]);
      const side = unit(...cross(dir, right ? cross(ref, dir) : ref));
      right = side;
      const other = cross(dir, side), shade = (ao.length ? ao[0] + (ao[1] - ao[0]) * Math.min(1, (1.6 * i) / (path.length - 1)) : ao) * (i === 0 ? foot : 1), warm = red.length ? red[0] + (red[1] - red[0]) * (i / (path.length - 1)) : red;
      const ring = (w) => {
        const ids = [];
        for (let k = 0; k <= sides; k++) {
          const t = (k / sides) * TAU, n = [0, 1, 2].map((q) => side[q] * cos(t) + other[q] * sin(t));
          const u = r[0] + inset + (r[2] - r[0] - 2 * inset) * (whole ? k / sides : Math.abs(1 - (2 * k) / sides));
          ids.push(this.push([p[0], p[1], p[2]], n.map((q) => q * p[3]), n, u, w ? r[3] - inset : r[1] + inset, detail ? -1 : 0, warm, shade, 0));
        }
        return ids;
      };
      const top = ring(whole || i % 2);
      if (last) for (let k = 0; k < sides; k++) out.push(last[k], last[k + 1], top[k], last[k + 1], top[k + 1], top[k]);
      last = whole && i < path.length - 1 ? ring(0) : top;
    }
  }

  geometry() {
    const g = new THREE.BufferGeometry(), { v } = this;
    const bytes = (list, k) => { const a = new Int8Array((list.length / k) * 4); for (let i = 0, o = 0; i < list.length; i += k, o += 4) for (let q = 0; q < k; q++) a[o + q] = Math.round(list[i + q] * 127); return a; };
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v.position), 3));
    g.setAttribute('offset', new THREE.BufferAttribute(new Float32Array(v.offset), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(bytes(v.normal, 3), 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(Uint16Array.from(v.uv, (x) => Math.round(x * 65535)), 2, true));
    g.setAttribute('misc', new THREE.BufferAttribute(Uint8Array.from(v.misc, (x) => Math.round(Math.max(0, Math.min(1, x)) * 255)), 4, true));
    g.setIndex(new THREE.BufferAttribute(Uint16Array.from([...this.simple, ...this.detail]), 1));
    return g;
  }
}

const bezier = (a, b, c, t) => a.map((v, i) => (1 - t) * (1 - t) * v + 2 * (1 - t) * t * b[i] + t * t * c[i]);

// Branch from a to c, sagging or rising through b, thinning from r0 to r1.
function limb(a, b, c, r0, r1, steps) {
  const path = [];
  for (let i = 0; i <= steps; i++) { const t = i / steps, p = bezier(a, b, c, t); path.push([...p, r0 + (r1 - r0) * t]); }
  return path;
}

// Foliage over a set of overlapping puffs [x, y, z, r, squash]. Cards buried in a
// neighbouring puff are left out, and those in a cleft between puffs are darkened.
function foliage(tree, random, lobes, { tile, simple, detail, size, shell = 0.85, glow = 1, floor = 0, dark = 0.3 }) {
  let cy = 0, top = 0, low = Infinity;
  for (const l of lobes) { cy += l[1] / lobes.length; top = Math.max(top, l[1] + l[3]); low = Math.min(low, l[1] - l[3]); }
  const cx = lobes.reduce((s, l) => s + l[0], 0) / lobes.length, cz = lobes.reduce((s, l) => s + l[2], 0) / lobes.length;
  const shoots = [];
  lobes.forEach((lobe, k) => {
    const [x, y, z, r, squash = 1] = lobe, area = r * r;
    // The dark inside of the puff, so that the sky does not show straight through.
    for (let i = 0; i < (r > size * 0.8 ? 2 : 1); i++) {
      const a = random() * TAU, f = [cos(a), 0.25, sin(a)];
      tree.card(tile, [x, y, z], unit(-sin(a) * 0.3 - f[0] * 0.25, 1, cos(a) * 0.3 - f[2] * 0.25), unit(...f), r * 1.5, r * 1.4 * squash, unit(x - cx + 0.01, 0.5, z - cz), { ao: dark * 0.9, glow: glow * 0.4, flex: 0.5 });
    }
    for (const isDetail of [false, true]) {
      const n = Math.round((isDetail ? detail : simple) * area), spin = random() * TAU;
      for (let i = 0; i < n; i++) {
        const h = 1 - (2 * (i + 0.5)) / n, q = sqrt(1 - h * h), a = i * GOLDEN + spin;
        const d = [cos(a) * q, h, sin(a) * q];
        if (d[1] < -0.72) continue;
        const reach = r * shell * random.range(0.74, 1.06);
        const p = [x + d[0] * reach, y + d[1] * reach * squash, z + d[2] * reach];
        if (p[1] < floor) continue;
        let open = 1;
        for (let j = 0; j < lobes.length; j++) {
          if (j === k) continue;
          const m = lobes[j], e = hypot(p[0] - m[0], (p[1] - m[1]) / (m[4] ?? 1), p[2] - m[2]) / m[3];
          open = Math.min(open, (e - 0.62) / 0.55);
        }
        if (open < 0) continue;
        const outward = unit(p[0] - cx, (p[1] - cy) * 0.9, p[2] - cz);
        const j3 = () => random.range(-0.28, 0.28), n3 = unit(d[0] * 0.75 + outward[0] * 0.55 + j3(), d[1] * 0.75 + outward[1] * 0.45 + 0.22 + j3(), d[2] * 0.75 + outward[2] * 0.55 + j3());
        const face = unit(d[0] + random.range(-0.75, 0.75), d[1] * 0.6 + random.range(-0.6, 0.6), d[2] + random.range(-0.75, 0.75));
        // Shoots grow up and away from the middle of the puff.
        let up = unit(d[0] * 0.8 + random.range(-0.5, 0.5), 0.75 + random.range(-0.4, 0.4), d[2] * 0.8 + random.range(-0.5, 0.5));
        up = unit(...cross(cross(face, up), face));
        const high = (p[1] - low) / (top - low);
        const ao = dark + (1 - dark) * Math.min(1, (0.25 + 0.75 * Math.min(1, open)) * (0.45 + 0.6 * high) * (0.7 + 0.35 * (d[1] * 0.5 + 0.5)) * 1.25);
        const s = size * random.range(0.8, 1.2), tone = random.range(0.72, 1.08), flip = random.chance(0.5);
        shoots.push([p, () => tree.card(tile, p, up, face, s, s, n3, { detail: isDetail, ao: ao * tone, glow, flex: 1, flip }), isDetail]);
      }
    }
  });
  // A shoot with nothing near it would hang in the air.
  const close = (size * 0.95) ** 2;
  for (const [p, draw, isDetail] of shoots) {
    let missing = isDetail ? 5 : 2; // itself included
    for (let i = 0; i < shoots.length && missing; i++) {
      const q = shoots[i][0];
      if ((isDetail || !shoots[i][2]) && (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2 < close) missing--;
    }
    if (!missing) draw();
  }
}

// Broadleaf tree: trunk, spreading limbs, a puff of leaves at each limb's end.
function broadleaf(seed, { height, spread, clear, limbs, tile, size = 1.25, simple = 3.8, detail = 7, puff = 0.42, trunk = 0.03, lean = 0.05, glow = 0.9, dome = 0.62, wind = 0 }) {
  const random = rng(seed), tree = new Tree(), H = height, lobes = [];
  const lx = random.range(-1, 1) * lean * H, lz = random.range(-1, 1) * lean * H, fork = [lx * 0.5, clear * H, lz * 0.5];
  const r0 = trunk * H;
  tree.wood([[0, -0.5, 0, r0 * 1.5], [0.02 * H * random.range(-1, 1), clear * H * 0.45, 0.02 * H * random.range(-1, 1), r0], [...fork, r0 * 0.82], [lx * 0.8, H * 0.62, lz * 0.8, r0 * 0.34]], { sides: 7, foot: 0.55, ao: 0.8 });
  const turn = random() * TAU;
  for (let i = 0; i < limbs; i++) {
    // Limbs in a golden spiral: the low ones reach wide, the high ones go up.
    const t = (i + 0.5) / limbs, a = turn + i * GOLDEN + random.range(-0.25, 0.25);
    const out = spread * sqrt(1 - Math.pow(t, 2.2) * 0.96) * random.range(0.6, 0.86), y = H * (clear + 0.14 + (1 - clear - 0.3) * Math.pow(t, dome)) + random.range(-0.3, 0.3);
    const r = puff * spread * random.range(0.8, 1.25) * (1.08 - 0.25 * t);
    const c = [lx * t + cos(a) * out, Math.min(y, H - r * 0.9), lz * t + sin(a) * out];
    lobes.push([...c, r, random.range(0.66, 0.82)]);
    const from = [fork[0] * (1 - t * 0.4), fork[1] + (H * 0.6 - fork[1]) * t * 0.7, fork[2] * (1 - t * 0.4)];
    const mid = [(from[0] + c[0]) * 0.5 + cos(a) * out * 0.12, from[1] + (c[1] - from[1]) * 0.3, (from[2] + c[2]) * 0.5 + sin(a) * out * 0.12];
    tree.wood(limb(from, mid, [c[0], c[1] - r * 0.2, c[2]], r0 * 0.42 * (1 - 0.4 * t), r0 * 0.1, 3), { sides: 4, detail: i % 2 === 1, ao: 0.6 });
  }
  // The middle of the crown, which hides the stem.
  for (const [h, w] of [[0.5, 0.36], [0.68, 0.42], [0.86, 0.32]]) lobes.push([lx * h + random.range(-0.3, 0.3), H * Math.max(h, clear + 0.22), lz * h + random.range(-0.3, 0.3), spread * w, 0.85]);
  // A few small puffs break the outline between the big ones.
  for (let i = 0; i < limbs * 0.6; i++) {
    const l = random.pick(lobes), a = random() * TAU, e = random.range(-0.2, 0.9);
    lobes.push([l[0] + cos(a) * l[3] * 0.72, l[1] + e * l[3] * 0.6, l[2] + sin(a) * l[3] * 0.72, l[3] * random.range(0.42, 0.6), 0.85]);
  }
  // The sea wind shears the crown: low to windward (-x), drawn out to lee.
  if (wind) for (const l of lobes) { const u = l[0] / spread; l[1] *= 1 - wind * Math.max(0, 0.35 - u) * 0.6; l[0] += wind * l[1] * 0.35; l[4] = (l[4] ?? 1) * (1 - 0.3 * wind); }
  foliage(tree, random, lobes, { tile, simple, detail, size, glow });
  return tree;
}

// Cedar and cypress: a straight stem hidden, above its bare part, by heavy boughs whose tips
// hang. Every bough is a mass of its own, lit on top and dark below, with air between some.
//   clear: bare share of the stem, round: 0.5 blunt crown to 1 a plain cone, gaps: share of
//   boughs that are missing, wild: how much they differ, dead: stubs on the bare stem.
function conifer(seed, { height: H, clear, radius, tile, tiers, round = 0.7, size = 1, glow = 0.45, dead = 9, bark = 'barkCedar', gaps = 0.08, wild = 0.22, hang = 0.62, lean = 0.012, light = 1 }) {
  const random = rng(seed), tree = new Tree(), r0 = 0.0125 * H + 0.03;
  const lx = random.range(-1, 1) * lean * H, lz = random.range(-1, 1) * lean * H, axis = (t) => [lx * t * t, lz * t * t];
  const path = [[-0.03, 1.6], [0.03, 1.1], [0.2, 0.92], [0.42, 0.74], [0.64, 0.5], [0.84, 0.26], [0.985, 0.05]].map(([t, r]) => { const [x, z] = axis(Math.max(0, t)); return [x, t * H, z, r0 * r]; });
  tree.wood(path, { bark, sides: 7, foot: 0.5, ao: [0.95, 0.3], red: [0.3, 0.3] });
  const base = clear * H, crown = H - base, turn = random() * TAU;
  // The sides of a tree never match: the light comes from one, a neighbour stood at another.
  const bulge = Array.from({ length: 6 }, () => [random() * TAU, random.range(0.05, 0.85), 1 + random.range(-1.4, 1.4) * wild]);
  let i = 0;
  for (let k = 0; k < tiers; k++) {
    const q = (k + 0.35) / tiers, R0 = radius * Math.pow(1 - q, round) * (0.82 + 0.18 * Math.min(1, q * 5)) + 0.16, n = Math.max(3, Math.round(2.4 + 1.25 * R0));
    for (let j = 0; j < n; j++, i++) {
      const a = turn + i * GOLDEN + random.range(-0.3, 0.3), y0 = base + crown * (q + random.range(-0.45, 0.45) / tiers);
      let R = R0 * random.range(1 - wild, 1 + wild * 0.8);
      for (const [ba, bq, bs] of bulge) R *= 1 + (bs - 1) * Math.exp(-26 * (q - bq) ** 2) * Math.max(0, cos(a - ba));
      if (random.chance(gaps) && q < 0.8) continue;
      const d = [cos(a), 0, sin(a)], s = [-d[2], 0, d[0]], [ax, az] = axis(y0 / H), r = (0.42 + 0.3 * R) * size, at = Math.max(0.12, R - r * 0.85);
      const o = [ax + d[0] * at, y0 - 0.1 * R, az + d[2] * at], open = 0.5 + 0.5 * q, tone = random.range(0.84, 1.12) * light;
      if (q < 0.5 && j % 2) tree.wood([[ax, y0 + 0.25, az, 0.035], [ax + d[0] * at * 0.6, y0 + 0.16, az + d[2] * at * 0.6, 0.022], [o[0], o[1], o[2], 0.01]], { bark, sides: 3, detail: true, ao: 0.5, red: 0.35 });
      const spin = random() * TAU;
      for (let m = 0; m < 7; m++) {
        // The first two carry the mass from afar: one across the bough, one along it.
        const isDetail = m > 1, b = spin + m * GOLDEN;
        const v = m === 0 ? [0, 0, 0] : m === 1 ? [0.05, 0.1, 0] : [0.62 * cos(b), random.range(-0.45, 0.6), 0.72 * sin(b)]; // out, up, aside
        const p = [0, 1, 2].map((x) => o[x] + r * (d[x] * v[0] + s[x] * v[2]) + (x === 1 ? r * v[1] * 0.9 : 0));
        const droop = hang * random.range(0.65, 1.35), away = isDetail ? 0.55 * sin(b) : 0;
        const up = unit(d[0] * (1 - droop * 0.55) + s[0] * away, -droop + 0.18 * q, d[2] * (1 - droop * 0.55) + s[2] * away);
        const want = m === 0 ? [d[0], 0.5, d[2]] : m === 1 ? [s[0], 0.15, s[2]] : [d[0] * cos(b) + s[0] * sin(b), random.range(0.1, 0.9), d[2] * cos(b) + s[2] * sin(b)];
        const face = unit(...cross(cross(up, want), up)), big = r * (isDetail ? random.range(1.15, 1.5) : random.range(1.95, 2.25));
        const nn = unit(d[0] * (0.55 + v[0]) + s[0] * v[2], 0.42 + 0.9 * v[1] + 0.3 * q, d[2] * (0.55 + v[0]) + s[2] * v[2]);
        const ao = Math.min(1, (0.5 + 0.34 * open + 0.3 * v[1]) * tone);
        // The stem end of a spray lies under the bough above and is the darker one.
        tree.card(tile, p, up, face, big, big * 1.05, nn, { detail: isDetail, ao, glow, flex: 0.5, flip: random.chance(0.5), swell: 0.28, fan: 0.4, foot: 0.72 });
      }
    }
    // Deep inside no light is left.
    if (k % 2 === 0 && q < 0.85) { const [ax, az] = axis((base + crown * q) / H), b = turn + k * 1.3; tree.card(tile, [ax, base + crown * q, az], [0, -1, 0], unit(cos(b), 0, sin(b)), R0 * 1.25, crown / tiers * 3, [cos(b), 0.3, sin(b)], { ao: 0.32, glow: glow * 0.4, flex: 0.2, swell: 0.1, fan: 0.6 }); }
  }
  const [tx, tz] = axis(1);
  for (const [b, w] of [[turn, 0.95], [turn + 1.6, 0.85]]) tree.card(tile, [tx, H - 0.42, tz], [0, 1, 0], unit(cos(b), 0, sin(b)), w * size, 1.25, [cos(b) * 0.3, 0.9, sin(b) * 0.3], { glow, swell: 0.1, ao: light });
  for (let k = 0; k < dead; k++) {
    const y = base * random.range(0.35, 1.05), a = random() * TAU, l = random.range(0.4, 1.3), rr = r0 * 0.8;
    tree.wood([[cos(a) * rr, y, sin(a) * rr, 0.022], [cos(a) * l, y - 0.12 * l, sin(a) * l, 0.007]], { bark, sides: 3, detail: true, ao: 0.6, red: 0 });
  }
  return tree;
}

// Smooth path through [x, y, z] points, `steps` rings a piece.
function winding(points, steps, radius) {
  const path = [], n = points.length - 1;
  for (let i = 0; i < n; i++) {
    const p0 = points[Math.max(0, i - 1)], p1 = points[i], p2 = points[i + 1], p3 = points[Math.min(n, i + 2)];
    for (let k = i ? 1 : 0; k <= steps; k++) {
      const t = k / steps, u = (i + t) / n;
      path.push([...[0, 1, 2].map((q) => 0.5 * (2 * p1[q] + (p2[q] - p0[q]) * t + (2 * p0[q] - 5 * p1[q] + 4 * p2[q] - p3[q]) * t * t + (3 * p1[q] - p0[q] - 3 * p2[q] + p3[q]) * t * t * t)), radius(u)]);
    }
  }
  return path;
}

// One cloud of a pine: lumps of upright needle brushes over a flat dark underside, with
// the twigs that carry them. c: middle of the underside, along: the way its limb points.
function cloud(tree, random, c, along, R, { from, thick = 0.42, size = 0.82, light = 1, sparse = 1 }) {
  const lumps = Math.max(3, Math.round((2.2 + 3.1 * R * R) * sparse)), turn = random() * TAU, ca = cos(along), sa = sin(along), long = random.range(1.05, 1.3), wide = random.range(0.8, 1.0);
  for (let i = 0; i < lumps; i++) {
    const u = lumps < 4 ? (i + 0.4) / lumps : i / (lumps - 0.6), b = turn + i * GOLDEN, q = sqrt(u) * R * random.range(0.86, 1.06) * (lumps < 7 ? 0.84 : 0.96);
    const px = cos(b) * q * long, pz = sin(b) * q * wide, r = 0.5 * size * random.range(0.8, 1.15) * (1.08 - 0.28 * u);
    // Domed on top, the rim a little lower, never quite even.
    const o = [c[0] + ca * px - sa * pz, c[1] + thick * R * (1 - u * 1.05) + random.range(-0.07, 0.09), c[2] + sa * px + ca * pz];
    const out = unit((o[0] - c[0]) / R, 0.55, (o[2] - c[2]) / R), tone = random.range(0.82, 1.1) * light;
    if (i % 2) tree.wood([[...(from ?? c), 0.03], [(c[0] + o[0]) / 2, c[1] - 0.02, (c[2] + o[2]) / 2, 0.02], [o[0], o[1] - r * 0.4, o[2], 0.008]], { sides: 3, detail: true, ao: 0.55, red: 0.35 });
    const n = 7, spin = random() * TAU;
    for (let k = 0; k < n; k++) {
      // Two crossed cards fill the lump; brushes stand round and on top of it.
      const isDetail = k > 1, a = spin + (isDetail ? k * GOLDEN : k * 1.5 + 0.2), f = [cos(a), 0, sin(a)];
      const lean = isDetail ? (k === 2 ? 0.1 : random.range(0.25, 0.6)) : random.range(-0.1, 0.25), s = size * (isDetail ? random.range(0.72, 0.95) : random.range(1.05, 1.2)) * (1.1 - 0.2 * u);
      const p = isDetail ? [o[0] + f[0] * r * 0.62 * (k === 2 ? 0 : 1), o[1] + (k === 2 ? 0.42 : random.range(-0.12, 0.3)) * r, o[2] + f[2] * r * 0.62 * (k === 2 ? 0 : 1)] : [o[0], o[1] + 0.05 * r, o[2]];
      const up = unit(f[0] * lean + out[0] * 0.35 * u + random.range(-0.12, 0.12), 1, f[2] * lean + out[2] * 0.35 * u + random.range(-0.12, 0.12));
      const face = unit(...cross(cross(up, f), up));
      // Light falls on the lump as on a ball, the ball sits on the dome of the cloud.
      const nn = unit((p[0] - o[0]) / r + out[0] * 0.8, 0.5 + (p[1] - o[1]) / r + 0.25 * (1 - u), (p[2] - o[2]) / r + out[2] * 0.8);
      const ao = Math.min(1, (0.56 + 0.3 * (1 - u) + 0.34 * ((p[1] - o[1]) / r)) * tone);
      tree.card('pine', p, up, face, s * 1.08, s * 0.86, nn, { detail: isDetail, ao, glow: 0.62 + 0.38 * u, flex: 0.4, flip: random.chance(0.5), swell: 0.12, fan: 0.62, foot: 0.4 });
    }
  }
  // Seen from below: twigs and needles in their own shade.
  for (let k = 0; k < 2; k++) {
    const b = random() * TAU, tilt = random.range(-0.16, 0.16);
    tree.card('pine', [c[0], c[1] + 0.02 + 0.05 * k, c[2]], unit(cos(b), tilt, sin(b)), unit(tilt * cos(b), 1, tilt * sin(b)), R * 1.35, R * 1.2, [0, -0.35, 0], { ao: 0.3, glow: 0.35, flex: 0.3, swell: 0.12, fan: 0.9, foot: 1 });
  }
}

// Black pine of the coast. stem: [height, lee, across] as shares of the height; a second stem
// may leave the first. Limbs wind their way out, bare below, and carry one or two clouds.
// The wind blows towards +x.
function blackPine(seed, { height: H, stem, twin, trunk = 0.026, limbs, from = 0.45, reach, pad = 1.25, wind = 0.5, rise = 0.12, shape = 0.75, sparse = 1, thick = 0.42, snags = 1, size = 0.82, light = 1 }) {
  const random = rng(seed), tree = new Tree(), r0 = trunk * H;
  const grow = (points, base, count, share, start) => {
    const path = winding(points, 4, (u) => base * (0.16 + 0.84 * Math.pow(1 - u, 0.8)) * (u < 0.06 ? 1.45 - 7 * u : 1.03));
    tree.wood(path, { sides: 8, foot: 0.55, ao: 0.9, red: [0, 0.7] });
    const along = (t) => { const f = t * (path.length - 1), i = Math.min(path.length - 2, f | 0), k = f - i; return path[i].map((v, q) => v + (path[i + 1][q] - v) * k); };
    const turn = random() * TAU;
    for (let i = 0; i < count; i++) {
      const t = start + (0.95 - start) * Math.pow((i + 0.35) / count, 0.9), s = along(t);
      let a = turn + i * GOLDEN + random.range(-0.35, 0.35);
      a -= wind * 0.55 * sin(a); // drawn round to lee
      const l = reach * share * (1.08 - shape * t * t) * random.range(0.72, 1.12) * (1 + wind * 0.45 * cos(a)), e = random.range(-0.3, 0.3);
      const d = [cos(a), sin(a)], lift = rise * l * (0.4 + 1.2 * t) + random.range(-0.1, 0.25);
      const tip = [s[0] + d[0] * l, s[1] + lift, s[2] + d[1] * l], knee = [s[0] + d[0] * l * 0.42 - d[1] * e * l * 0.5, s[1] + lift * 0.1 - 0.05 * l, s[2] + d[1] * l * 0.42 + d[0] * e * l * 0.5];
      const hip = [s[0] + d[0] * l * 0.74 + d[1] * e * l * 0.3, s[1] + lift * 0.75, s[2] + d[1] * l * 0.74 - d[0] * e * l * 0.3], thickLimb = Math.min(s[3] * 0.62, 0.035 + 0.026 * l);
      tree.wood(winding([s.slice(0, 3), knee, hip, tip], 2, (u) => thickLimb * (1 - 0.82 * u)), { sides: 4, ao: 0.75, red: [0.45, 0.6] });
      const R = pad * (1.12 - 0.42 * t) * random.range(0.82, 1.14) * (0.72 + 0.28 * Math.min(1, l / 2.2));
      cloud(tree, random, [tip[0] - d[0] * R * 0.25, tip[1] + 0.06, tip[2] - d[1] * R * 0.25], a, R, { from: hip, thick, size, light: light * (0.8 + 0.25 * t), sparse });
      if (l > 1.5) {
        // A side shoot halfway.
        const w = (e > 0 ? 1 : -1) * random.range(0.55, 0.95), g = l * random.range(0.42, 0.55), b = a + w, o = [knee[0] + cos(b) * g, knee[1] + lift * 0.5 + random.range(0.1, 0.4), knee[2] + sin(b) * g];
        tree.wood([[...knee, thickLimb * 0.5], [(knee[0] + o[0]) / 2, (knee[1] + o[1]) / 2 - 0.06, (knee[2] + o[2]) / 2, thickLimb * 0.34], [...o, 0.014]], { sides: 4, ao: 0.7, detail: i % 2 === 1, red: 0.5 });
        cloud(tree, random, [o[0], o[1] + 0.05, o[2]], b, R * random.range(0.62, 0.8), { from: knee.map((v, q) => (v + o[q]) / 2), thick, size, light: light * (0.74 + 0.25 * t), sparse });
      }
    }
    // The top is the closest cloud of all.
    const s = along(1);
    cloud(tree, random, [s[0], s[1] - 0.12, s[2]], 0, pad * 0.8 * (0.6 + 0.4 * share), { from: along(0.93).slice(0, 3), thick: thick * 1.25, size, light: light * 1.05, sparse });
    for (let k = 0; k < snags; k++) {
      const q = along(start * random.range(0.62, 0.95)), a = random() * TAU, l = random.range(0.4, 1.1);
      tree.wood([[q[0], q[1], q[2], 0.05], [q[0] + cos(a) * l * 0.6, q[1] + 0.02, q[2] + sin(a) * l * 0.6, 0.03], [q[0] + cos(a) * l, q[1] + 0.22 * l, q[2] + sin(a + 0.3) * l, 0.008]], { sides: 4, detail: true, ao: 0.85, red: 0.05 });
    }
  };
  const at = ([h, x, z]) => [x * H, h * H, z * H];
  grow([[0, -0.6, 0], ...stem.map(at)], r0, limbs, 1, from);
  if (twin) grow(twin.stem.map(at), r0 * 0.72, twin.limbs, twin.share ?? 0.8, twin.from ?? 0.4);
  return tree;
}

// A clump of bamboo culms, arching over at the top.
function bamboo(seed, { height, culms, radius }) {
  const random = rng(seed), tree = new Tree();
  for (let c = 0; c < culms; c++) {
    const a = c * GOLDEN + random.range(-0.4, 0.4), q = radius * sqrt((c + 0.4) / culms), H = height * random.range(0.78, 1.05);
    const x = cos(a) * q, z = sin(a) * q, b = a + random.range(-0.9, 0.9), arch = H * random.range(0.1, 0.24), path = [];
    const at = (t) => [x + cos(b) * arch * Math.pow(t, 2.6), H * (t - 0.1 * Math.pow(t, 5)), z + sin(b) * arch * Math.pow(t, 2.6)];
    for (const t of [-0.04, 0.2, 0.42, 0.64, 0.84, 1]) path.push([...(t < 0 ? [x, t * H, z] : at(t)), 0.052 * (1 - 0.8 * Math.max(0, t) ** 1.5)]);
    tree.wood(path, { bark: 'culm', sides: 4, foot: 0.5, ao: 0.75 });
    const n = 6, m = 15;
    for (let k = 0; k < n + m; k++) {
      const isDetail = k >= n, u = isDetail ? (k - n + 0.5) / m : (k + 0.5) / n, t = 0.4 + 0.6 * Math.pow(u, 0.8), p = at(t);
      const e = k * GOLDEN + c, o = random.range(0.25, 0.85) * (1.15 - 0.65 * u), s = random.range(1.05, 1.5) * (1.05 - 0.25 * u);
      const up = unit(cos(e) * 0.65, 0.72, sin(e) * 0.65);
      const face = unit(...cross(up, [-sin(e + random.range(-0.8, 0.8)), 0.1, cos(e)]));
      const cc = [p[0] + cos(e) * o, p[1] + 0.12, p[2] + sin(e) * o];
      tree.card('bamboo', cc, up, face, s, s, unit(cos(e) + x * 0.3, 0.6 + 0.4 * u, sin(e) + z * 0.3), { detail: isDetail, ao: 0.42 + 0.58 * u, glow: 0.55, flex: 1, flip: random.chance(0.5) });
    }
  }
  return tree;
}

// Low round crown on a short stem: citrus and roadside shrubs.
function bush(seed, { height, radius, lobes: count, tile, size, simple, detail, stems = 1, clear = 0.18, glow = 0.8, low = 0.26 }) {
  const random = rng(seed), tree = new Tree(), lobes = [];
  for (let i = 0; i < count; i++) {
    const a = i * GOLDEN + random.range(-0.3, 0.3), q = i ? radius * random.range(0.42, 0.66) : 0, r = radius * (i ? random.range(0.44, 0.62) : 0.72);
    lobes.push([cos(a) * q, Math.max(clear * height + r * 0.5, (i ? random.range(0.42, 0.68) : 0.66) * height), sin(a) * q, Math.min(r, height * 0.42), 0.85]);
  }
  for (let i = 0; i < Math.max(stems, 1); i++) {
    const l = lobes[i % count], f = stems > 1 ? 0.12 : 0;
    tree.wood([[l[0] * f, -0.25, l[2] * f, 0.03 * height + 0.02], [l[0] * 0.35, height * 0.3, l[2] * 0.35, 0.02 * height + 0.01], [l[0] * 0.8, l[1], l[2] * 0.8, 0.01]], { sides: 5, foot: 0.5, ao: 0.6, detail: i > 1 });
  }
  foliage(tree, random, lobes, { tile, simple, detail, size, glow, floor: size * 0.3, dark: low });
  return tree;
}

// Shrubs cut flat by the sea wind: a closed low cushion lying on the ground, higher to lee.
function mat(seed, { height, radius, size, simple, detail }) {
  const random = rng(seed), tree = new Tree();
  for (let k = 0; k < simple + detail; k++) {
    const isDetail = k >= simple, u = isDetail ? (k - simple + 0.5) / detail : (k + 0.5) / simple, a = k * GOLDEN, q = sqrt(u) * radius * (1 + 0.14 * sin(3 * a + seed));
    const x = cos(a) * q, z = sin(a) * q, h = height * (1 - 0.8 * u * u) * (0.84 + 0.22 * x / radius) * random.range(0.85, 1.1), s = size * random.range(0.85, 1.15);
    const up = unit(cos(a) * u * 0.8 + 0.25 + random.range(-0.25, 0.25), 1, sin(a) * u * 0.8 + random.range(-0.25, 0.25)), b = random() * TAU;
    const face = unit(...cross(up, cross([cos(b), 0.35, sin(b)], up)));
    tree.card('scrub', [x, Math.max(-0.08, h - s), z], up, face, s, s, unit(cos(a) * u * 0.8, 1, sin(a) * u * 0.8), { detail: isDetail, ao: Math.min(1, (0.62 + 0.3 * u) * random.range(0.85, 1.15)), glow: 0.6, flex: 0.35, flip: random.chance(0.5), swell: 0.45 });
  }
  tree.wood([[0, -0.2, 0, 0.03], [0.05, 0.2, 0, 0.02]], { sides: 3 });
  return tree;
}

// Tall grass in a clump some steps wide. It has a far picture, so whole hillsides of it
// cost two triangles a clump.
function tussock(seed, { height, radius, simple, detail }) {
  const random = rng(seed), tree = new Tree();
  for (let k = 0; k < simple + detail; k++) {
    const isDetail = k >= simple, u = isDetail ? (k - simple + 0.5) / detail : (k + 0.5) / simple, a = k * GOLDEN + seed, q = sqrt(u) * radius * 0.82;
    const h = height * (1.04 - 0.4 * u) * random.range(0.75, 1.1), w = h * random.range(1.0, 1.35), b = random() * TAU, x = cos(a) * q, z = sin(a) * q;
    const up = unit(cos(a) * u * 0.55 + 0.2, 1, sin(a) * u * 0.55), face = unit(...cross(up, cross([cos(b), 0.2, sin(b)], up)));
    tree.card('grass', [x, h * 0.46, z], up, face, w, h, unit(cos(a) * u * 0.6, 1, sin(a) * u * 0.6), { detail: isDetail, ao: random.range(0.8, 1), glow: 0.8, flex: 0.8, flip: random.chance(0.5), swell: 0.35 });
  }
  tree.wood([[0, -0.2, 0, 0.02], [0.03, 0.1, 0, 0.01]], { sides: 3 });
  return tree;
}

// What grows waist high on a slope nobody mows: brambles, ferns, dwarf bamboo, grass, all
// through each other and leaning downhill to every side. tiles: [name, share, height, glow].
function thicket(seed, { height, radius, tiles, simple, detail }) {
  const random = rng(seed), tree = new Tree();
  for (let k = 0; k < simple + detail; k++) {
    const isDetail = k >= simple, u = isDetail ? (k - simple + 0.5) / detail : (k + 0.5) / simple, a = k * GOLDEN + seed, q = sqrt(u) * radius * (0.9 + 0.12 * sin(2 * a + seed));
    let pick = random(), t = 0;
    while (t < tiles.length - 1 && (pick -= tiles[t][1]) > 0) t++;
    const [tile, , tall, glow] = tiles[t], h = height * tall * (1.08 - 0.42 * u) * random.range(0.78, 1.15), w = Math.max(h, 0.62 * height) * random.range(1.05, 1.4), b = random() * TAU, x = cos(a) * q, z = sin(a) * q;
    const out = u * random.range(0.35, 0.9), up = unit(cos(a) * out + 0.12, 1, sin(a) * out), face = unit(...cross(up, cross([cos(b), 0.25, sin(b)], up)));
    tree.card(tile, [x, h * 0.42, z], up, face, w, h, unit(cos(a) * u * 0.9, 0.9, sin(a) * u * 0.9), { detail: isDetail, ao: random.range(0.72, 1), glow, flex: 0.6, flip: random.chance(0.5), swell: 0.4, foot: 0.45 });
  }
  tree.wood([[0, -0.2, 0, 0.02], [0.03, 0.1, 0, 0.01]], { sides: 3 });
  return tree;
}

// Small autumn trees by the houses: the branches show through thin leaves.
function garden(seed, { height, spread, limbs, tile, size, leaves, glow = 0.65, clear = 0.24 }) {
  const random = rng(seed), tree = new Tree(), H = height, r0 = 0.024 * H;
  tree.wood([[0, -0.4, 0, r0 * 1.4], [0.04 * H, clear * H * 0.6, -0.02 * H, r0], [0.02 * H, clear * H, 0.02 * H, r0 * 0.85]], { sides: 7, foot: 0.6 });
  for (let i = 0; i < limbs; i++) {
    const t = (i + 0.5) / limbs, a = i * GOLDEN + random.range(-0.3, 0.3), out = spread * (1 - 0.72 * t * t) * random.range(0.8, 1.05), y = H * (0.52 + 0.42 * t);
    const from = [0.02 * H, clear * H * (0.92 + 0.2 * t), 0.02 * H], tip = [cos(a) * out, y, sin(a) * out], mid = [cos(a) * out * 0.42, clear * H + (y - clear * H) * 0.62, sin(a) * out * 0.42];
    tree.wood(limb(from, mid, tip, r0 * 0.5, 0.012, 4), { sides: 5, ao: 0.9 });
    for (let k = 0; k < 4; k++) {
      const u = 0.35 + 0.17 * k, p = bezier(from, mid, tip, u), b = a + (k % 2 ? 1 : -1) * random.range(0.5, 1.1), l = spread * 0.36 * random.range(0.7, 1.1);
      const e = [p[0] + cos(b) * l, p[1] + l * random.range(0.25, 0.75), p[2] + sin(b) * l];
      tree.wood([[...p, 0.02], [...e, 0.006]], { sides: 3, detail: true, ao: 0.9 });
      for (let q = 0; q < leaves; q++) {
        const f = (q + random()) / leaves, c = [0, 1, 2].map((v) => p[v] + (e[v] - p[v]) * f + random.range(-0.22, 0.22)), s = size * random.range(0.8, 1.2);
        const up = unit(e[0] - p[0], (e[1] - p[1]) + 0.25, e[2] - p[2]), face = unit(...cross(up, [random.range(-1, 1), random.range(-1, 1), random.range(-1, 1)]));
        tree.card(tile, c, up, face, s, s, unit(c[0] * 0.5, 1 + (c[1] - 0.6 * H) * 0.3, c[2] * 0.5), { detail: q > 0, ao: 0.72 + 0.28 * t, glow, flex: 1, flip: random.chance(0.5) });
      }
    }
  }
  return tree;
}

// kind, builder, and for some the [height, radius, crown base] by which their places along
// the lap were chosen (plan in planting.js): keep these when a tree gets a new look, or the
// woods and their colliders move. The order is the variant number used everywhere else.
const SPECIES = [
  ['cedar', () => conifer(11, { height: 17.5, clear: 0.34, radius: 2.7, tile: 'sugi', tiers: 13 }), [17.2, 3.27508, 3.17511]],
  ['cedar', () => conifer(12, { height: 20, clear: 0.5, radius: 2.45, tile: 'sugi', tiers: 11, dead: 14, round: 0.6 }), [18.85653, 2.9423, 7.00674]],
  ['cedar', () => conifer(13, { height: 13, clear: 0.12, radius: 2.7, tile: 'sugi', tiers: 13, round: 0.85, wild: 0.28 }), [13.49051, 2.97786, -0.2855]],
  ['cypress', () => conifer(21, { height: 15, clear: 0.24, radius: 2.5, tile: 'hinoki', tiers: 13, round: 0.6, hang: 0.75, glow: 0.5 }), [15.69885, 3.62454, 1.71051]],
  ['cypress', () => conifer(22, { height: 16.5, clear: 0.44, radius: 2.25, tile: 'hinoki', tiers: 11, round: 0.55, hang: 0.8, dead: 14, glow: 0.5 }), [16.76997, 2.77589, 5.46947]],
  ['broad', () => broadleaf(31, { height: 10.5, spread: 4.3, clear: 0.2, limbs: 9, tile: 'shii' })],
  ['broad', () => broadleaf(32, { height: 12.5, spread: 4.0, clear: 0.3, limbs: 10, tile: 'shii', dome: 0.8 })],
  ['broad', () => broadleaf(33, { height: 8.5, spread: 3.7, clear: 0.14, limbs: 8, tile: 'shii', lean: 0.12 })],
  ['broad', () => broadleaf(34, { height: 11, spread: 4.5, clear: 0.24, limbs: 9, tile: 'konara', glow: 1 })],
  ['broad', () => broadleaf(35, { height: 6.2, spread: 2.9, clear: 0.06, limbs: 8, tile: 'konara', size: 1.05, simple: 4, detail: 9, glow: 1 })],
  // Leaning over the sea; tall and old with a high umbrella; bent double by the wind.
  ['pine', () => blackPine(41, { height: 9, stem: [[0.14, 0.03, 0.02], [0.34, 0.17, 0.07], [0.56, 0.3, 0.02], [0.78, 0.36, -0.05], [0.97, 0.5, -0.02]], limbs: 11, from: 0.4, reach: 3.3, pad: 1.2 }), [8.92568, 6.61978, 3.27777]],
  ['pine', () => blackPine(42, { height: 12.4, stem: [[0.16, 0.02, -0.015], [0.38, 0.0, 0.05], [0.6, 0.09, 0.03], [0.8, 0.1, -0.03], [0.97, 0.17, 0.0]], limbs: 12, from: 0.52, reach: 3.9, pad: 1.3, wind: 0.3, shape: 0.55, trunk: 0.024, snags: 3 }), [11.38024, 5.95296, 4.06779]],
  ['pine', () => blackPine(43, { height: 6.4, stem: [[0.18, 0.02, 0.03], [0.42, 0.2, 0.1], [0.62, 0.46, 0.05], [0.8, 0.72, 0.0], [0.95, 0.98, 0.04]], limbs: 10, from: 0.32, reach: 2.7, pad: 1.05, wind: 0.8, trunk: 0.034 }), [6.65735, 6.47037, 1.85993]],
  ['bamboo', () => bamboo(51, { height: 11, culms: 7, radius: 1.35 })],
  ['bamboo', () => bamboo(52, { height: 9.2, culms: 6, radius: 1.2 })],
  ['citrus', () => bush(61, { height: 2.7, radius: 1.45, lobes: 6, tile: 'citrus', size: 0.78, simple: 9, detail: 21 })],
  ['citrus', () => bush(62, { height: 2.3, radius: 1.3, lobes: 5, tile: 'citrus', size: 0.74, simple: 10, detail: 24 })],
  ['camphor', () => broadleaf(71, { height: 17, spread: 10.5, clear: 0.17, limbs: 20, tile: 'shii', size: 1.6, simple: 2.0, detail: 5.5, puff: 0.3, trunk: 0.062, dome: 0.55, lean: 0.03 })],
  ['persimmon', () => garden(81, { height: 5.4, spread: 2.5, limbs: 7, tile: 'persimmon', size: 0.95, leaves: 2, clear: 0.28 })],
  ['cherry', () => garden(82, { height: 6.4, spread: 3.7, limbs: 9, tile: 'cherry', size: 1.05, leaves: 4 })],
  ['shrub', () => bush(91, { height: 1.7, radius: 1.15, lobes: 4, tile: 'shii', size: 0.8, simple: 7, detail: 14, stems: 3, clear: 0.05 })],
  ['shrub', () => bush(92, { height: 1.25, radius: 1.25, lobes: 5, tile: 'konara', size: 0.72, simple: 7, detail: 14, stems: 3, clear: 0.02, glow: 1 })],
  ['dome', () => broadleaf(36, { height: 7.6, spread: 4.9, clear: 0.08, limbs: 11, tile: 'shii', dome: 0.5, wind: 0.8, size: 1.15, simple: 4, detail: 7 })],
  ['dome', () => broadleaf(37, { height: 5.4, spread: 4.0, clear: 0.05, limbs: 9, tile: 'scrub', dome: 0.45, wind: 1, size: 0.95, simple: 5, detail: 9 })],
  ['scrub', () => mat(93, { height: 1.2, radius: 2.1, size: 0.66, simple: 30, detail: 34 })],
  ['scrub', () => mat(94, { height: 0.8, radius: 1.7, size: 0.56, simple: 24, detail: 28 })],
  ['maple', () => broadleaf(38, { height: 6.8, spread: 3.6, clear: 0.17, limbs: 9, tile: 'maple', size: 1.0, simple: 4.2, detail: 8, glow: 1, trunk: 0.022, dome: 0.7 })],
  ['ginkgo', () => broadleaf(39, { height: 13, spread: 3.1, clear: 0.14, limbs: 20, tile: 'ginkgo', size: 0.95, simple: 5, detail: 10, glow: 1, trunk: 0.026, dome: 0.95, puff: 0.46 })],
  ['tussock', () => tussock(95, { height: 1.25, radius: 1.9, simple: 13, detail: 13 })],
  // More pines: two stems from one foot; a young one, close and pointed; a very old one with
  // heavy low limbs.
  ['pine', () => blackPine(44, { height: 9.6, stem: [[0.12, 0.03, 0.03], [0.34, 0.15, 0.1], [0.58, 0.24, 0.13], [0.8, 0.27, 0.1], [0.97, 0.36, 0.14]], twin: { stem: [[-0.05, 0.02, 0.0], [0.12, 0.0, -0.05], [0.32, -0.05, -0.15], [0.55, 0.05, -0.2], [0.76, 0.12, -0.24]], limbs: 6, share: 0.75, from: 0.46 }, limbs: 8, from: 0.48, reach: 3.1, pad: 1.15 })],
  ['pine', () => blackPine(45, { height: 5.6, stem: [[0.2, 0.01, 0.01], [0.45, 0.04, -0.02], [0.7, 0.07, 0.01], [0.98, 0.12, 0.0]], limbs: 15, from: 0.14, reach: 2.1, pad: 0.8, wind: 0.25, rise: 0.34, shape: 0.85, thick: 0.6, trunk: 0.02, light: 1.1, snags: 0 })],
  ['pine', () => blackPine(46, { height: 9.4, stem: [[0.12, 0.05, -0.03], [0.28, 0.02, 0.06], [0.48, 0.14, 0.1], [0.66, 0.13, 0.0], [0.82, 0.24, -0.04], [0.96, 0.31, 0.0]], limbs: 13, from: 0.28, reach: 4.4, pad: 1.4, wind: 0.42, rise: 0.05, shape: 0.62, trunk: 0.036, snags: 3 })],
  // An old cedar, ragged and wide, and a young one, green to the ground.
  ['cedar', () => conifer(14, { height: 18.5, clear: 0.3, radius: 3.4, tile: 'sugi', tiers: 13, round: 0.5, gaps: 0.26, wild: 0.36, lean: 0.03 })],
  ['cedar', () => conifer(15, { height: 6.2, clear: 0.02, radius: 1.75, tile: 'sugi', tiers: 9, round: 0.8, size: 0.8, dead: 0, light: 1.12 })],
  // Cover for open slopes: leafy, grassy, and silver grass that lights up against the sun.
  ['cover', () => thicket(96, { height: 1.15, radius: 1.75, simple: 17, detail: 19, tiles: [['shii', 0.3, 1.05, 0.8], ['konara', 0.2, 1, 1], ['fern', 0.25, 0.75, 0.8], ['kudzu', 0.13, 0.8, 0.8], ['sasa', 0.12, 0.85, 0.7]] })],
  ['cover', () => thicket(97, { height: 1.1, radius: 1.8, simple: 16, detail: 18, tiles: [['grass', 0.5, 1.1, 0.8], ['sasa', 0.16, 0.8, 0.7], ['weed', 0.14, 0.7, 0.8], ['fern', 0.12, 0.7, 0.8], ['goldenrod', 0.08, 1.15, 0.7]] })],
  ['susuki', () => thicket(98, { height: 1.75, radius: 1.35, simple: 12, detail: 12, tiles: [['pampas', 0.68, 1, 1.5], ['grass', 0.32, 0.62, 0.8]] })],
];

export function growTrees() {
  const kinds = {};
  const variants = SPECIES.map(([kind, build, plan], id) => {
    const tree = build(), geometry = tree.geometry();
    (kinds[kind] ??= []).push(id);
    return {
      id, kind, geometry, height: tree.height, radius: tree.radius, crown: tree.crown, plan,
      simple: tree.simple.length, total: tree.simple.length + tree.detail.length,
    };
  });
  return { variants, kinds };
}
