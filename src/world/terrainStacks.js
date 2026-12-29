// Rocks standing free of the land: sea stacks, and the fallen blocks at the foot
// of the cliffs. Both are closed shapes, since a height field can neither
// overhang nor stand straight. Numbers only; terrain.js draws them.
import { clamp, hash2, noise2, rng, saturate, smoothstep } from '../core/math.js';
import { ROOT } from './terrainTiles.js';

// [x, z, radius, height]
const STACKS = [
  [98, -392, 11, 36], [76, -414, 7, 19], [120, -404, 5, 6], [36, -302, 7, 9],
  [-150, -386, 12, 33], [-177, -402, 7, 17], [-197, -392, 4, 5], [-214, -292, 6, 7],
  [-446, -306, 10, 25], [-469, -294, 5, 8], [-664, -114, 9, 19], [-691, -98, 5, 6],
  [-902, 70, 10, 25], [-928, 93, 7, 15], [-946, 80, 4, 5], [-888, 126, 5, 7],
  [-822, 264, 8, 15], [-841, 246, 5, 6], [-842, 528, 9, 18], [-867, 545, 5, 8],
  [842, 486, 11, 8], [1010, 452, 7, 3],
];
const FLOOR = -6;
const DEEP = -1.8; // nothing below this shows through the water

// Outline of a stack at a height share v (0 sea bed, 1 top) and an angle.
function radiusAt(k, R, tall, a, v) {
  const c = Math.cos(a), s = Math.sin(a);
  const lobes = noise2(c * 1.3 + k * 7.7, s * 1.3 - k * 3.1) - 0.5;
  const joints = noise2(c * 3.6 + k * 2.3, s * 3.6 + k * 5.9 + v * 0.6) - 0.5;
  // Beds stand out or lie back one above the other.
  // The beds dip to one side, and the swell has cut a notch at the waterline.
  const y = FLOOR + (tall - FLOOR) * v, dip = 0.16 * R * Math.cos(a - k * 1.9), notch = tall > 12 ? 0.2 * smoothstep(-1.5, 1, y) * (1 - smoothstep(1.6, 5, y)) : 0;
  const bed = (y - FLOOR + dip) / 3.6 + 0.8 * lobes, i = Math.floor(bed), f = bed - i;
  const ledge = (hash2(i, k * 31) - 0.5) * smoothstep(0, 0.22, f) + (hash2(i - 1, k * 31) - 0.5) * (1 - smoothstep(0, 0.22, f));
  const body = 1.18 - 0.42 * smoothstep(0, 0.34, v) - 0.16 * v + 0.12 * smoothstep(0.55, 0.8, v);
  return R * (body + 0.62 * lobes + 0.34 * joints + 0.3 * ledge - notch) * (1 - 0.16 * smoothstep(0.9, 1, v));
}

// Faces fill `out` { P, N, W, seen, shade }; W is soil, rock, canopy, gravel.
function pushMesh(out, points, faces, weigh, sun, creased) {
  const base = out.P.length / 3, n = points.length / 3, N = new Float32Array(points.length);
  const cross = (a, b, c) => {
    const ax = points[a * 3], ay = points[a * 3 + 1], az = points[a * 3 + 2];
    const ux = points[b * 3] - ax, uy = points[b * 3 + 1] - ay, uz = points[b * 3 + 2] - az;
    const vx = points[c * 3] - ax, vy = points[c * 3 + 1] - ay, vz = points[c * 3 + 2] - az;
    return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
  };
  const put = (k, nx, ny, nz) => {
    const l = 1 / (Math.hypot(nx, ny, nz) || 1);
    out.P.push(points[k * 3], points[k * 3 + 1], points[k * 3 + 2]);
    out.N.push(nx * l, ny * l, nz * l);
    for (const w of weigh(points[k * 3 + 1], ny * l)) out.W.push(Math.round(saturate(w) * 255));
    return out.P.length / 3 - 1;
  };
  if (!creased) {
    for (const f of faces) { const m = cross(...f); for (const k of f) for (let q = 0; q < 3; q++) N[k * 3 + q] += m[q]; }
    for (let k = 0; k < n; k++) put(k, N[k * 3], N[k * 3 + 1], N[k * 3 + 2]);
  }
  for (const f of faces) {
    if (f.every((k) => points[k * 3 + 1] < DEEP)) continue;
    const m = cross(...f), t = creased ? f.map((k) => put(k, ...m)) : f.map((k) => base + k);
    out.seen.push(...t);
    if (m[0] * sun.x + m[1] * sun.y + m[2] * sun.z < 0) out.shade.push(...t);
  }
}

function stackMesh(out, k, sun) {
  const [x, z, R, top] = STACKS[k], around = clamp(Math.round(R * 2.6), 14, 28), levels = clamp(Math.round((top - FLOOR) / 1.7), 6, 20);
  const points = [], faces = [], lean = (hash2(k, 5) - 0.5) * 0.16 * top, turn = hash2(k, 9) * 6.28;
  for (let j = 0; j <= levels; j++) {
    const v = j / levels;
    for (let i = 0; i < around; i++) {
      const a = (i / around) * Math.PI * 2, r = radiusAt(k, R, top, a, v);
      // The top slopes with the beds and is broken, never level.
      const y = FLOOR + (top - FLOOR) * v + smoothstep(0.7, 1, v) * (0.2 * R * Math.cos(a - turn) + 0.45 * R * (noise2(Math.cos(a) * 2 + k, Math.sin(a) * 2) - 0.5));
      points.push(x + Math.cos(turn) * lean * v + Math.cos(a) * r, y, z + Math.sin(turn) * lean * v + Math.sin(a) * r);
      if (j < levels) {
        const p = j * around + i, q = j * around + ((i + 1) % around);
        faces.push([p, p + around, q], [q, p + around, q + around]);
      }
    }
  }
  const c = points.length / 3, rim = levels * around;
  let sx = 0, sy = 0, sz = 0;
  for (let i = 0; i < around; i++) { sx += points[(rim + i) * 3]; sy += points[(rim + i) * 3 + 1]; sz += points[(rim + i) * 3 + 2]; }
  points.push(sx / around, sy / around + 0.1 * R, sz / around);
  for (let i = 0; i < around; i++) faces.push([rim + i, c, rim + ((i + 1) % around)]);
  // Scrub holds on where the top is flat enough and out of the spray.
  pushMesh(out, points, faces, (y, up) => {
    const green = top > 8 ? smoothstep(0.55, 0.8, up) * smoothstep(5, 9, y) : 0;
    return [0.35 * green, 1 - green, 0, 0];
  }, sun, false);
}

// The same stacks with few sides, straight into a mesher, for the cheap tiers.
export function liteStacks(around, mesherAt, layer) {
  // The knob of the cape is a rock of its own here: the coarse ground makes a cone of it.
  [...STACKS, [-785, 519, 7, 14]].forEach(([x, z, R, top], k) => {
    if (top < 6) return;
    // Rings where the outline turns: sea bed, notch, overhang, then evenly to the top.
    const m = mesherAt(x, z), rest = clamp(Math.round(top / 8), 1, 4), rings = [], turn = hash2(k, 9) * 6.28;
    const at = [0, ...(top > 12 ? [1.2, 5] : [1.2]).map((y) => (y - FLOOR) / (top - FLOOR))];
    for (let j = 1, from = at.at(-1); j <= rest; j++) at.push(from + ((1 - from) * j) / rest);
    const levels = at.length - 1;
    m.layer = layer; m.rgb = [0.98, 0.96, 0.93]; m.glow = 0;
    m.casts();
    for (let j = 0; j <= levels; j++) {
      const v = at[j], ring = [];
      for (let i = 0; i <= around; i++) {
        const a = (i / around) * Math.PI * 2, r = radiusAt(k, R, top, a % (Math.PI * 2), v);
        const lift = v > 0.7 ? smoothstep(0.7, 1, v) * (0.2 * R * Math.cos(a - turn) + 0.45 * R * (noise2(Math.cos(a) * 2 + k, Math.sin(a) * 2) - 0.5)) : 0;
        ring.push(m.vertex(x + Math.cos(a) * r, FLOOR + (top - FLOOR) * v + lift, z + Math.sin(a) * r, Math.cos(a) * 0.97, 0.24, Math.sin(a) * 0.97, (i / around) * Math.max(2, Math.round(R / 1.4)), (FLOOR + (top - FLOOR) * v) / 8));
      }
      if (j) for (let i = 0; i < around; i++) m.quad(rings[j - 1][i], ring[i], ring[i + 1], rings[j - 1][i + 1]);
      rings.push(ring);
    }
    const c = m.vertex(x, top + 0.12 * R, z, 0, 1, 0, 0.5, 0.5), rim = rings[levels];
    for (let i = 0; i < around; i++) m.tri(rim[i], c, rim[i + 1]);
    m.casts(false);
  });
}

// An angular block: a rough ball cut by a few planes, with hard edges.
const BALL = (() => {
  const t = (1 + Math.sqrt(5)) / 2, k = 1 / Math.hypot(1, t);
  const v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map((p) => p.map((q) => q * k));
  const f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
    [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const mids = new Map(), fine = [];
  const mid = (a, b) => {
    const key = a < b ? a * 64 + b : b * 64 + a;
    if (!mids.has(key)) {
      const p = v[a].map((q, i) => q + v[b][i]), l = 1 / Math.hypot(...p);
      mids.set(key, v.push(p.map((q) => q * l)) - 1);
    }
    return mids.get(key);
  };
  for (const [a, b, c] of f) { const d = mid(a, b), e = mid(b, c), g = mid(c, a); fine.push([a, d, g], [d, b, e], [g, e, c], [d, e, g]); }
  return { v, coarse: f, fine };
})();

function boulder(out, x, y, z, size, random, sun) {
  const big = size > 1.9, faces = big ? BALL.fine : BALL.coarse, n = big ? BALL.v.length : 12;
  const sx = size * random.range(0.8, 1.35), sy = size * random.range(0.55, 0.95), sz = size * random.range(0.8, 1.25), yaw = random() * 6.28;
  const planes = Array.from({ length: 5 }, () => {
    const a = random() * 6.28, h = random.range(-0.2, 0.9), r = Math.sqrt(1 - h * h);
    return [Math.cos(a) * r, h, Math.sin(a) * r, random.range(0.5, 0.82)];
  });
  const c = Math.cos(yaw), s = Math.sin(yaw), points = [];
  for (let i = 0; i < n; i++) {
    let [px, py, pz] = BALL.v[i];
    const g = 1 + random.range(-0.1, 0.1);
    px *= g; py *= g; pz *= g;
    for (const [a, b, d, reach] of planes) {
      const over = px * a + py * b + pz * d - reach;
      if (over > 0) { px -= a * over; py -= b * over; pz -= d * over; }
    }
    px *= sx; py *= sy; pz *= sz;
    points.push(x + c * px + s * pz, y + py, z - s * px + c * pz);
  }
  pushMesh(out, points, faces, () => [0, 1, 0, 0], sun, true);
}

// Everything, sorted into the square blocks of the terrain meshes.
export function buildRocks({ field, sun }) {
  const byKey = new Map();
  const blockAt = (x, z) => {
    const key = `${Math.floor((x - ROOT.x) / 256)},${Math.floor((z - ROOT.z) / 256)}`;
    if (!byKey.has(key)) byKey.set(key, { x, z, P: [], N: [], W: [], seen: [], shade: [] });
    return byKey.get(key);
  };
  STACKS.forEach(([x, z], k) => stackMesh(blockAt(x, z), k, sun));
  const random = rng(71177), { info } = field;
  let blocks = 0;
  // Walk the shoreline and drop rock where the cliff above is steep.
  for (const { x, z, nx, nz, steep } of field.shoreline(3.4)) {
    if (steep < 1.7 || noise2(x / 24 + 3, z / 24 + 8) < 0.36) continue;
    for (let i = random.int(0, 2); i > 0; i--) {
      // From the water's edge outwards: smaller and lower the farther out it lies.
      const size = 0.8 + 2.9 * random() ** 2.4;
      let d = 10;
      while (d > -14 && field.height(x + nx * d, z + nz * d) > 0.7) d -= 1.5; // towards the sea
      d -= random.range(-2.5, 6.5);
      const px = x + nx * d + nz * random.range(-2, 2), pz = z + nz * d - nx * random.range(-2, 2);
      const h = field.height(px, pz);
      if (h > 3.5 || h < -4.5 || info.d < 14) continue;
      boulder(blockAt(px, pz), px, Math.max(h, -1.3) + size * random.range(0.05, 0.3), pz, size, random, sun);
      blocks++;
    }
  }
  for (const [x, z, R] of STACKS) {
    for (let i = random.int(3, 6); i > 0; i--) {
      const a = random() * 6.28, r = R * random.range(1.05, 1.7), size = random.range(0.9, 0.9 + R * 0.24);
      boulder(blockAt(x, z), x + Math.cos(a) * r, random.range(-0.9, 0.3), z + Math.sin(a) * r, size, random, sun);
      blocks++;
    }
  }
  const packed = Array.from(byKey.values(), ({ x, z, P, N, W, seen, shade }) => ({
    x, z, P: new Float32Array(P), N: new Float32Array(N), W: new Uint8Array(W), seen: new Uint32Array(seen), shade: new Uint32Array(shade),
  }));
  return { blocks: packed, stats: { stacks: STACKS.length, blocks } };
}

// Top of the stack standing here, or the ground given. Slightly inside the rock,
// so whatever is planted there has its foot in it.
export function stackTop(x, z, h) {
  for (let k = 0; k < STACKS.length; k++) {
    const [sx, sz, R, top] = STACKS[k], dx = x - sx, dz = z - sz, q = dx * dx + dz * dz;
    if (q > R * R) continue;
    const r = Math.sqrt(q) / R;
    h = Math.max(h, FLOOR + (0.93 * top - FLOOR) * (1 - smoothstep(0.55, 1, r)));
  }
  return h;
}
