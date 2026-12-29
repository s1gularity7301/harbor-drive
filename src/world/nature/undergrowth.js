// Everything below knee and shoulder height: verges, slopes, wall tops, terraces, the
// reeds by the inlet, and leaves lying in the gutters.
import * as THREE from 'three';
import { creeping, heightLimit, underNet } from './planting.js';
import { noise2, rng, TAU } from '../../core/math.js';
import { TILE } from './leaves.js';

const LEFT = 1, RIGHT = -1;
const FRAMED = [[1290, 1404], [2150, 2330], [3262, 3398]]; // left side only

// tile, width, height, how far the cards lean out, tint.
const PLANTS = {
  turf: ['turf', [0.55, 0.95], [0.16, 0.34], [0.5, 1], [0.35, 0.9]],
  grass: ['grass', [0.7, 1.15], [0.45, 0.85], [0.35, 0.8], [0.35, 0.95]],
  tall: ['grass', [0.9, 1.4], [0.85, 1.35], [0.3, 0.6], [0.4, 0.99]],
  weed: ['weed', [0.45, 0.8], [0.3, 0.75], [0.3, 0.8], [0.2, 0.75]],
  fern: ['fern', [0.85, 1.25], [0.5, 0.8], [0.4, 0.8], [0.1, 0.55]],
  kudzu: ['kudzu', [0.9, 1.4], [0.5, 0.85], [0.5, 0.9], [0.05, 0.4]],
  shrub: ['shii', [0.9, 1.5], [0.7, 1.2], [0.4, 0.7], [0.1, 0.7]],
  scrub: ['scrub', [0.7, 1.1], [0.4, 0.8], [0.5, 0.9], [0.2, 0.7]],
  sasa: ['sasa', [0.8, 1.3], [0.45, 0.85], [0.4, 0.8], [0.2, 0.7]],
  maple: ['maple', [0.9, 1.4], [0.8, 1.4], [0.3, 0.6], [0.4, 0.7]],
  pampas: ['pampas', [1.0, 1.45], [1.3, 1.9], [0.1, 0.25], [0.4, 0.8]],
  goldenrod: ['goldenrod', [0.7, 1.0], [0.9, 1.35], [0.15, 0.3], [0.35, 0.6]],
  cosmos: ['cosmos', [0.6, 0.9], [0.65, 1.0], [0.2, 0.4], [0.4, 0.6]],
  lily: ['lily', [0.45, 0.6], [0.4, 0.55], [0.15, 0.35], [0.4, 0.6]],
  reed: ['reed', [1.2, 1.7], [1.5, 2.2], [0.08, 0.22], [0.35, 0.8]],
};
// What grows beside the asphalt changes along the lap. Each kind lists
// [plant, from, to, plants per half metre of road, size]; distances from the road edge.
const VERGE = {
  grass: [['turf', 0.6, 1.3, 1.5, 1.1], ['grass', 0.72, 1.9, 1.5, 0.9], ['tall', 1.6, 3.6, 0.8, 1], ['weed', 0.7, 2, 0.3, 1]],
  bank: [['turf', 0.6, 1.1, 1.2, 1], ['tall', 1.2, 3.4, 1.3, 1], ['goldenrod', 1.5, 3, 0.22, 0.9], ['grass', 0.9, 2.4, 0.8, 1], ['lily', 1.1, 2, 0.12, 1]],
  forest: [['fern', 0.85, 2.6, 0.9, 0.85], ['sasa', 1.5, 3.6, 0.6, 1], ['turf', 0.6, 1.2, 0.5, 0.8], ['fern', 0.62, 1, 0.2, 0.5]],
  coast: [['turf', 0.6, 1.6, 0.9, 1], ['scrub', 1.6, 3.4, 0.6, 0.9], ['grass', 0.8, 2, 0.5, 0.9], ['tall', 1.7, 3.4, 0.4, 0.9]],
  pampas: [['turf', 0.6, 1.3, 0.8, 1], ['pampas', 1.65, 4, 0.42, 1], ['tall', 1.4, 3, 0.8, 1], ['grass', 0.8, 1.8, 0.7, 1]],
  bare: [['turf', 0.62, 1.7, 0.16, 0.6], ['weed', 0.7, 1.7, 0.1, 0.6]],
  drain: [['weed', 1, 1.8, 0.3, 0.7], ['fern', 1.2, 1.8, 0.25, 0.7], ['turf', 0.62, 1.7, 0.35, 0.8]],
  grove: [['turf', 0.6, 1.8, 0.7, 0.9], ['scrub', 1.7, 3, 0.25, 0.8], ['grass', 0.7, 2.6, 0.5, 0.8]],
};
const ALONG = [
  [[1290, 'bare'], [1404, 'grass'], [1520, 'bank'], [1660, 'grass'], [1800, 'bank'], [1936, 'forest'], [2150, 'bare'], [2332, 'forest'], [2762, 'bare'],
    [2900, 'drain'], [3080, 'coast'], [3262, 'bare'], [3398, 'drain'], [3560, 'grass'], [3720, 'pampas'], [3850, 'grass'], [3936, 'coast'], [4330, 'grove']],
  [[1196, 'grass'], [1330, 'bank'], [1450, 'grass'], [1556, 'bare'], [1778, 'grass'], [1936, 'forest'], [2110, 'bank'], [2230, 'forest'], [2422, 'bare'],
    [2798, 'coast'], [2920, 'pampas'], [3060, 'coast'], [3220, 'grass'], [3360, 'pampas'], [3500, 'coast'], [3680, 'bank'], [3800, 'pampas'], [3920, 'coast'], [4330, 'grove']],
];
export const TILES = [...new Set(Object.values(PLANTS).map((p) => p[0])), 'ivy'];
// How much sun shines through the upper part of each: silver plumes light up.
export const PLANT_GLOW = TILES.map((name) => ({ pampas: 1.5, reed: 1, maple: 1 })[name] ?? 0.7);
export const PLANT_TILES = TILES.map((name) => { const [a, b, c, d] = TILE[name]; return new THREE.Vector4(a, b, c - a, d - b); });

// Three cards round the root, each in two steps so that it can curl over.
export function tuftGeometry() {
  const position = [], uv = [], blade = [], index = [];
  for (let k = 0; k < 3; k++) {
    const a = (k / 3) * TAU, first = k * 6;
    for (let r = 0; r < 3; r++) for (const x of [-1, 1]) {
      position.push(x, r / 2, 0); uv.push((x + 1) / 2, r / 2); blade.push(Math.cos(a), Math.sin(a));
    }
    for (const r of [0, 2]) index.push(first + r, first + r + 1, first + r + 3, first + r, first + r + 3, first + r + 2);
  }
  return build(position, uv, blade, index);
}
// One curtain, for what hangs over walls.
export function curtainGeometry() {
  const position = [], uv = [], blade = [], index = [];
  const rows = [0, 0.45, 0.82, 1];
  for (const y of rows) for (const x of [-1, 1]) { position.push(x, y, 0); uv.push((x + 1) / 2, y); blade.push(1, 0); }
  for (const r of [0, 2, 4]) index.push(r, r + 1, r + 3, r, r + 3, r + 2);
  return build(position, uv, blade, index);
}
function build(position, uv, blade, index) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(position), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
  g.setAttribute('blade', new THREE.BufferAttribute(new Float32Array(blade), 2));
  // Never read, but without normals the renderer would switch to flat shading.
  g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(position.length).fill(127), 3, true));
  g.setIndex(index);
  return g;
}

// Vegetables, by the number of the crop: leaf cabbage, leeks, sweet potato, daikon.
const CROPS = [['weed', 0.5, 0.32], ['turf', 0.34, 0.45], ['kudzu', 0.62, 0.3], ['fern', 0.5, 0.34]];

export function plantUndergrowth(ctx, fields, beds = [], density = ctx.quality?.density ?? 1) {
  const { world, placement } = ctx, { track } = world, random = rng(60613);
  const tufts = [], curtains = []; // [x, y, z, yaw, width, height, lean, tile + tint]
  const o = {};
  let ox = 0, oz = 0, half = 0, lx = 0, lz = 0, roadY = 0;
  // Stand at s on one side; then X(d), Z(d) is a point d metres beyond the road edge.
  const go = (s, side) => {
    track.sample(s, o);
    const k = side / Math.hypot(o.tangent.x, o.tangent.z);
    ox = o.pos.x; oz = o.pos.z; half = o.width / 2; lx = o.tangent.z * k; lz = -o.tangent.x * k; roadY = o.pos.y;
  };
  const X = (d) => ox + lx * (half + d), Z = (d) => oz + lz * (half + d);
  const pick = (range) => random.range(range[0], range[1]);

  // steep: the slope may be a rock face, where only ledges carry anything.
  function put(kind, x, z, { size = 1, top = Infinity, y = world.terrainHeight(x, z), tint = 0, steep = false, never = false } = {}) {
    const [tile, w, h, lean, tone] = PLANTS[kind];
    const width = pick(w) * size;
    let height = pick(h) * size;
    if (y < 0.25) return;
    height = Math.min(height, heightLimit(x, z));
    if (steep) {
      const slope = Math.hypot(world.terrainHeight(x + 0.45, z) - y, world.terrainHeight(x, z + 0.45) - y) / 0.45;
      if (slope > 1.5) return;
      if (slope > 0.9) { height *= 0.7; y -= 0.06; }
    }
    if (y + height > top) { height = top - y; if (height < 0.25) return; }
    if (placement ? !placement.isFree(x, z, 0.12, 0.42) : world.isRoad(x, z, 0.54)) return;
    const row = [x, y - 0.04, z, random() * TAU, width, height, pick(lean), TILES.indexOf(tile) + Math.min(0.98, Math.max(0.01, pick(tone) + tint))];
    if (!never) tufts.push(row);
  }
  const any = (table) => { let r = random(); for (const [kind, share] of table) if ((r -= share) < 0) return kind; return table[0][0]; };

  const { tunnel, bridge, sections } = world, end = track.length ?? sections[sections.length - 1].s1;
  const beside = (side, s) => { let kind = 'grass'; for (const [from, name] of ALONG[side === LEFT ? 0 : 1]) if (s >= from) kind = name; else break; return VERGE[kind]; };
  // The turning cards of the weak tiers have to stay below the rail that they pass through.
  const flat = density < 0.4;
  const verge = (side, s, top, limit) => {
    const under = flat && limit === Infinity ? roadY + 0.4 : Infinity;
    // Clumps with gaps, not an even carpet; and long tufts where the mower can not get
    // near, at the posts of the rail.
    for (const [plant, from, to, count, size] of beside(side, s)) {
      for (let n = Math.floor(count * 1.7 + random()); n > 0; n--) {
        const d = from + (Math.min(to, limit) - from) * random();
        if (d > limit || d < from || noise2(X(d) / 2.6, Z(d) / 2.6) < 0.4) continue;
        put(plant, X(d), Z(d), { top: d > (flat ? 2.2 : 1.5) ? top : under, size: size * (d < 0.8 ? 0.8 : 1) });
      }
    }
    if (limit === Infinity && !flat && s % 4 < step * 1.01) for (let i = 0; i < 4; i++) { const d = random.range(0.78, 1.15), along = random.range(-0.3, 0.3); put(i ? 'grass' : 'tall', X(d) + lz * along, Z(d) - lx * along, { size: random.range(0.6, 0.85) }); }
  };
  const step = 0.5 / density, harbour = 800, wall = { s: -9, side: 0, face: 0, base: 0, top: 0 };

  // Verges and slopes, half a metre of road at a time.
  for (const side of [LEFT, RIGHT]) {
    const name = side === LEFT ? 'left' : 'right';
    for (let s = harbour; s < end - 120; s += step) {
      if ((s > tunnel.s0 - 1 && s < tunnel.s1 + 1) || (s > bridge.s0 - 1 && s < bridge.s1 + 1)) continue;
      go(s, side);
      const barrier = world.barrierAt(name, s), shelf = world.shelfAt(name, s);
      const patch = noise2(s / 9 + side * 40, side * 7), wide = noise2(s / 38 + 90, side * 13);
      const net = (d) => !flat && side === LEFT && underNet(s, d);
      const cliff = s > tunnel.s1, sea = cliff && side === RIGHT, high = s > 1936 && s < tunnel.s0;
      if (barrier === 'none') {
        // Village: the shelf belongs to houses; plants keep to its two edges and corners.
        if (patch > 0.52 && random.chance(0.6)) { const d = random.range(0.62, 1.0); put(any([['turf', 0.75], ['weed', 0.25]]), X(d), Z(d), { size: random.range(0.6, 1) }); }
        for (let i = 0; i < 4; i++) {
          const d = shelf + (i < 2 ? random.range(-1.6, 3.5) : random.range(1, 11));
          if (noise2(X(d) / 7, Z(d) / 7) < (i < 2 ? 0.38 : 0.3)) continue;
          const flowers = i > 1 ? 'fern' : wide > 0.6 ? 'cosmos' : wide < 0.36 ? 'goldenrod' : 'tall';
          put(any([['grass', 0.46], [flowers, 0.2], ['weed', 0.16], ['tall', 0.1], ['shrub', 0.08]]), X(d), Z(d));
        }
        const d = random.range(1.6, shelf);
        if (noise2(X(d) / 5 + 20, Z(d) / 5) > 0.66) put(any([['turf', 0.6], ['weed', 0.25], ['grass', 0.15]]), X(d), Z(d));
      } else if (barrier === 'rail') {
        const top = sea || side === LEFT ? roadY + 0.95 : roadY + 1.25;
        verge(side, s, beside(side, s) === VERGE.pampas ? roadY + 1.5 : top, Infinity);
        const table = sea ? [['grass', 0.34], ['tall', 0.3], ['weed', 0.1], ['kudzu', 0.06], ['scrub', 0.2]]
          : high ? [['fern', 0.3], ['grass', 0.4], ['weed', 0.15], ['shrub', 0.15]]
            : [['grass', 0.38], ['tall', 0.24], ['kudzu', 0.12], ['weed', 0.14], ['shrub', 0.12]];
        for (let i = 0; i < 2; i++) { const d = random.range(flat ? 3 : 2.4, 3.4 + 6 * random()); put(any(table), X(d), Z(d), { top }); }
      } else if (barrier === 'cut') {
        verge(side, s, Infinity, shelf - 0.12);
        // The foot of the wall or slope, with its crack of dirt.
        if (patch > 0.5 && random.chance(0.45)) { const d = shelf - random.range(0.05, 0.3); if (d > 0.62) put(any([['weed', 0.5], ['turf', 0.3], ['fern', 0.2]]), X(d), Z(d), { size: 0.6 }); }
        // Find the top of the toe wall by its jump.
        // The wall changes slowly along the road, so one look every two metres is enough.
        if (Math.abs(s - wall.s) > 2 || wall.side !== side) {
          let y0 = world.terrainHeight(X(shelf - 0.1), Z(shelf - 0.1));
          wall.s = s; wall.side = side; wall.face = 0; wall.base = y0 - roadY;
          for (let d = shelf; d < shelf + 0.75; d += 0.1) { const y = world.terrainHeight(X(d), Z(d)); if (y - y0 > 0.2) wall.face = d; y0 = y; }
          wall.top = wall.face ? world.terrainHeight(X(wall.face + 0.12), Z(wall.face + 0.12)) - roadY : wall.base;
        }
        const { face } = wall, base = wall.base + roadY, wallTop = wall.top + roadY, from = (face || shelf) + 0.25;
        for (let i = 0; i < 2; i++) {
          const d = from + random.range(0, 1.1);
          if (noise2(X(d) / 4, Z(d) / 4) > 0.32) put(any(high ? [['fern', 0.42], ['grass', 0.36], ['weed', 0.22]] : [['grass', 0.44], ['tall', 0.12], ['fern', 0.2], ['weed', 0.18], ['kudzu', 0.06]]), X(d), Z(d), { steep: cliff, never: net(d) });
        }
        // Between the beams of a framed slope only low plants find a hold.
        const framed = FRAMED.some(([a, b]) => s > a && s < b);
        for (let i = 0; i < (high ? 6 : 3); i++) {
          const d = from + (high ? 0.4 : 1) + 10 * random() * random();
          if (framed && d < from + 7) { if (noise2(X(d) / 3, Z(d) / 3) > 0.42) put(any([['turf', 0.45], ['fern', 0.3], ['grass', 0.25]]), X(d), Z(d), { size: 0.75 }); continue; }
          put(any(cliff ? [['grass', 0.34], ['tall', 0.2], ['scrub', 0.3], ['fern', 0.12], ['kudzu', 0.04]] : [['fern', 0.36], ['grass', 0.18], ['shrub', 0.16], ['sasa', 0.2], ['weed', 0.1]]), X(d), Z(d), { steep: cliff, never: net(d) });
        }
        if (cliff && patch > 0.6 && random.chance(0.35)) { const d = from + random.range(0.2, 2.5); put('pampas', X(d), Z(d), { steep: true, never: net(d) }); }
        // Ivy and vines over the wall, in long uneven stretches.
        const tall = wallTop - base;
        if (face && !framed && (s < 2890 || (s > 3262 && s < 3400)) && tall > 0.8 && noise2(s / 14 + 7, side * 3) > 0.5 && random.chance((0.75 * step) / 0.5)) {
          const w = random.range(1.3, 2.2), h = Math.min(tall - 0.15, random.range(0.55, 1.7) * (0.6 + noise2(s / 5, 9)));
          const row = [0, 0, 0, Math.atan2(-lz, -lx), w, h, -1, TILES.indexOf('ivy') + random.range(0.1, 0.8)];
          // It hangs from the edge as that rises or falls. High walls lean back, so the edge
          // is where the last steep step ends. Where the wall ends, none.
          const edge = [s - 0.8, s, s + 0.8].map((q) => {
            go(q, side);
            let y0 = world.terrainHeight(X(face - 0.1), Z(face - 0.1)), at = 0, top = y0;
            for (let d = face; d < face + 1.9; d += 0.1) { const y = world.terrainHeight(X(d), Z(d)); if (y - y0 > 0.2) { at = d; top = y; } y0 = y; }
            return [top, at];
          }), rise = (edge[2][0] - edge[0][0]) / 1.6, [top, at] = edge[1];
          go(s, side);
          row[0] = X(at - 0.08); row[1] = top + 0.03; row[2] = Z(at - 0.08); row[6] = -1 + side * rise;
          // The wall right of the tunnel stands higher than the ground behind it: none there.
          if (at && !(side === RIGHT && s > 2330 && s < 2461) && Math.abs(rise) < 0.7 && Math.abs(edge[0][0] + edge[2][0] - 2 * top) < 0.3 && top - base > h) curtains.push(row);
        }
      }
    }
  }

  // Terraces: grass and red lilies on the banks, short turf under the citrus.
  for (const [x0, x1, z0, z1] of fields) {
    for (let i = 0, n = (x1 - x0) * (z1 - z0) * 0.3 * density; i < n; i++) {
      const x = random.range(x0, x1), z = random.range(z0, z1), y = world.terrainHeight(x, z);
      const bank = Math.abs(world.terrainHeight(x + 0.4, z + 0.4) - y) > 0.3;
      if (bank) put(any([['grass', 0.5], ['lily', 0.22], ['weed', 0.16], ['tall', 0.12]]), x, z, { y });
      else if (noise2(x / 6, z / 6) > 0.45) put(any([['turf', 0.8], ['weed', 0.15], ['lily', 0.05]]), x, z, { y });
    }
  }

  for (const [x, y, z, crop] of beds) {
    const [kind, wide, high] = CROPS[crop], k = random.range(0.85, 1.15);
    if (random.chance(density + 0.25)) tufts.push([x, y, z, random() * TAU, wide * k, high * k, 0.6, TILES.indexOf(PLANTS[kind][0]) + random.range(0.2, 0.5)]);
  }

  // Reeds in the shallows of the inlet.
  const [tile, w, h, lean, tone] = PLANTS.reed;
  for (let z = 300; z < 480; z += 4.4) for (let x = -720; x < -520; x += 4.4) {
    const middle = world.terrainHeight(x + 2.2, z + 2.2);
    if (middle < -3 || middle > 4) continue;
    for (let i = 0; i < 16; i++) {
      const px = x + ((i % 4) + random()) * 1.1, pz = z + ((i >> 2) + random()) * 1.1, y = world.terrainHeight(px, pz);
      if (y < -0.35 || y > 1.5 || noise2(px / 9, pz / 9) < 0.4 || (placement && !placement.isFree(px, pz, 0.2, 1))) continue;
      tufts.push([px, Math.max(y, -0.3) - 0.05, pz, random() * TAU, pick(w), pick(h) * (y > 0.9 ? 0.7 : 1), pick(lean), TILES.indexOf(tile) + pick(tone)]);
    }
  }
  return { tufts, curtains };
}

// The slope before the bridge over the bay: nothing on it may hide the village, so it is
// covered by what the wind keeps short. Rows as above, a plant every `gap` metres.
export function windCover(ctx, gap) {
  const { world, placement } = ctx, { track } = world, random = rng(4050), rows = [];
  for (let gz = 160; gz < 318; gz += gap) for (let gx = -752; gx < -628; gx += gap) {
    const x = gx + random.range(0, 1.3) * gap, z = gz + random.range(0, 1.3) * gap, pick = random(), a = random(), b = random(), c = random();
    const at = track.locate(x, z, -1);
    const d = at.l - at.hw;
    if (at.s < 3968 || at.s > 4150 || d < 2.5 || d > 58) continue;
    const y = world.terrainHeight(x, z), shrubs = creeping(x, z) > 0.5, dry = noise2(x / 5.5 + 30, z / 5.5 + 8);
    if (y < 2.4 || (placement && !placement.isFree(x, z, 0.12, 0.6)) || (shrubs && pick > 0.5)) continue;
    // [tile, width, height, lean, tone]
    const [tile, w, h, lean, tone] = dry > 0.66 && pick < 0.36 && !shrubs ? ['pampas', 0.42 + 0.2 * a, 0.58 + 0.12 * b, 0.35, 0.72 + 0.25 * c]
      : dry > 0.32 ? ['grass', 0.8 + 0.5 * a, 0.38 + 0.31 * b, 0.45 + 0.4 * c, 0.62 + 0.37 * c]
        : pick < 0.2 ? ['scrub', 0.8 + 0.5 * a, 0.26 + 0.2 * b, 0.9, 0.3 + 0.4 * c] : ['turf', 0.85 + 0.45 * a, 0.28 + 0.2 * b, 0.7, 0.5 + 0.45 * c];
    rows.push([x, y - 0.04, z, a * TAU, w, h, lean, TILES.indexOf(tile) + Math.min(0.98, tone)]);
  }
  return rows;
}

// Fallen leaves, blown together along the kerbs of the hill section.
export function layLitter(ctx, material, around) {
  const { world } = ctx, { track } = world, random = rng(777), o = {}, [u0, v0, u1, v1] = TILE.litter;
  const position = [], normal = [], uv = [], index = [], stretches = [[RIGHT, 1562, 1770], [LEFT, 1292, 1398], [LEFT, 1942, 2452], [LEFT, 2772, 3920]];
  const corner = (x, z, u, v) => { position.push(x, world.ground(x, z).height + 0.008, z); normal.push(0, 1, 0); uv.push(u0 + (u1 - u0) * u, v0 + (v1 - v0) * v); };
  // Loose heaps of different sizes, a few together, then nothing for a while; a closed band with straight
  // edges looks like a row of bricks from the car.
  for (const [side, s0, s1] of stretches) {
    for (let s = s0, L; s < s1; s += L * random.range(0.4, 1.3)) {
      L = random.range(0.3, 0.6) + 0.7 * random() ** 3;
      const drift = noise2(s / 11, side * 5 + 3) - (s > 2700 ? 0.58 : 0.43), gust = noise2(s / 5.5, side * 9 + 40);
      if (drift < 0 || gust < 0.52 || random.chance(0.3)) { L = 0.5; continue; }
      const first = position.length / 3, flip = random.chance(0.5), turn = random.chance(0.5) ? 1 : -1, wide = Math.min(0.46, 0.2 + drift * 0.7 + 0.25 * random()), out = 0.48 - (0.48 - wide) * random() * random();
      for (let k = 0; k < 2; k++) {
        track.sample(s + k * L, o);
        const q = side / Math.hypot(o.tangent.x, o.tangent.z);
        for (const e of [0, 1]) {
          // Never past the edge line, and not up the kerb.
          const d = e ? out : out - wide, r = o.width / 2 + d;
          corner(o.pos.x + o.tangent.z * q * r, o.pos.z - o.tangent.x * q * r, 0.5 + (e ? 0.5 : -0.5) * turn, flip ? 1 - k : k);
        }
      }
      if (side === LEFT) index.push(first, first + 2, first + 1, first + 1, first + 2, first + 3);
      else index.push(first, first + 1, first + 2, first + 1, first + 3, first + 2);
    }
  }
  // Round the feet of the coloured trees.
  for (const [x, z, r] of around) {
    for (let i = 0; i < 9; i++) {
      const a = random() * TAU, q = r * Math.sqrt(random()), px = x + Math.cos(a) * q, pz = z + Math.sin(a) * q, b = random() * TAU, h = random.range(0.4, 0.75);
      if (world.isRoad(px, pz, 1.3)) continue;
      const first = position.length / 3, c = Math.cos(b) * h, e = Math.sin(b) * h;
      corner(px - c + e, pz - e - c, 0, 0); corner(px + c + e, pz + e - c, 1, 0); corner(px + c - e, pz + e + c, 1, 1); corner(px - c - e, pz - e + c, 0, 1);
      index.push(first, first + 2, first + 1, first, first + 3, first + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(position), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(normal), 3));
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(index);
  g.computeBoundingSphere();
  const mesh = new THREE.Mesh(g, material);
  mesh.name = 'fallen-leaves';
  mesh.receiveShadow = true;
  mesh.matrixAutoUpdate = false;
  return mesh;
}
