// Headland terrain as numbers: a quadtree of height tiles, fine beside the road
// and coarse towards the horizon. Free of three.js, because workers shape the
// tiles (terrainWorker.js) while the main thread builds the road.
//
// Tiles leave a hole wherever the road-aligned verge mesh (roadVerge.js) or the
// quay covers the ground, so no terrain triangle can rise through the road.
// Within a tile, triangles are spent only where the ground needs them.
import { clamp, noise2, saturate, smoothstep } from '../core/math.js';
import { Refinement } from './terrainRefine.js';
import { LEFT, QUAY, RIGHT } from './trackProfile.js';

export const ROOT = { x: -3896, z: -4096, size: 8192 };

// Ground cover weights [soil, rock, canopy, gravel] from the field's last evaluation.
export function groundWeights(profile, info, ny, x, z, h, out) {
  const n = noise2(x / 17 + 3, z / 17 - 5), m = noise2(x / 6.3, z / 6.3);
  // It rains a lot here: open ground is green, and earth shows only in patches.
  let soil = 0.04 + 0.2 * smoothstep(0.66, 0.92, n), rock = 0, gravel = 0;
  const verge = info.onRoad ? '' : profile.vergeAt(info.side, info.s);
  const headland = info.s > 3900 && info.s < 4480 && info.d < 170 && info.coast < 60;
  const canopy = info.canopy > 0.12 ? 1 : 0; // a wood's edge is foliage, not a bank
  const crag = info.steep > 1.15 && info.coast < 60 && info.d > 14 ? 1 : 0; // the bank below the road is earth
  rock = crag ? smoothstep(0.9, 0.74, ny) : smoothstep(0.76, 0.56, ny + 0.12 * (m - 0.5));
  soil += 0.2 * smoothstep(0.93, 0.78, ny) * (info.terrace > 0.3 ? 0 : 1);
  if (info.cut > 0.45) {
    const face = profile.faceAt(info.side, info.s);
    if (face === 'rock') { rock = 1; soil = 0; }
    else if (face === 'frame') { soil = 0.55 + 0.3 * (m - 0.5); rock = 0; }
    else { soil = 0.1 + 0.4 * Math.max(0, n - 0.4); rock *= 0.35; }
  }
  if (!info.onRoad && info.cut < 0.45 && info.scar > 0) { soil = Math.max(soil, 0.92 * info.scar); rock = Math.max(rock, (info.s > profile.tunnel.s0 && info.s < profile.tunnel.s1 ? 0.95 : 0.55) * info.scar * smoothstep(0.5, 0.7, m)); }
  if (!info.onRoad) {
    const shelf = profile.valueAt('shelf', info.side, info.s);
    if (shelf > 11 && info.d < shelf + 1) gravel = 0.9 * smoothstep(shelf + 1, shelf - 1.5, info.d + 2 * (m - 0.5));
    else {
      // Turf creeps up to the kerb; the shore and the foot of a wall stay stony.
      const stony = verge === 'coast' || verge === 'bare' || verge === 'drain' || verge === 'town';
      if (verge === 'forest') soil = Math.max(soil, 0.88 * smoothstep(46, 24, info.d)); // litter under the trees
      const edge = profile.valueAt('gutter', info.side, info.s) + (stony ? 0.75 : 0.15) + 0.9 * (m - 0.3);
      gravel = (stony ? 0.92 : 0.8) * smoothstep(edge + 0.7, edge - 0.25, info.d) * (info.cut > 0.45 ? 0 : 1);
    }
  }
  if (info.terrace > 0.3) { soil = 0.06 + 0.5 * smoothstep(0.7, 0.95, m); rock = 0; }
  if (headland) { // turf and scrub down to the reach of the waves, then bare rock
    const low = smoothstep(3.3, 2.3, h + 1.4 * (m - 0.5));
    rock = Math.max(rock, low); soil = Math.min(soil, 0.12) * (1 - low);
  } else if (h < 2.2 && info.coast < 40) {
    const low = smoothstep(2.1, 1.1, h);
    if (crag) rock = Math.max(rock, low); else gravel = Math.max(gravel, low);
  }
  if (canopy < 0.5) soil += 0.1 * smoothstep(0.55, 0.8, n) * smoothstep(20, 34, info.d);
  // Low scrub in the rough grass.
  const wild = canopy ? 0 : smoothstep(0.62, 0.74, noise2(x / 8.5 + 71, z / 8.5 - 12) * 0.7 + 0.3 * n)
    * smoothstep(6, 11, info.d) * (1 - gravel) * (info.terrace > 0.2 ? 0 : 1) * (info.cut > 0.45 ? 0 : 1) * smoothstep(1.8, 3, h);
  let left = 1 - Math.max(canopy, wild * 0.62);
  out[2] = 1 - left;
  out[1] = clamp(rock, 0, 1) * left; left -= out[1];
  out[3] = clamp(gravel, 0, 1) * left; left -= out[3];
  out[0] = clamp(soil, 0, 0.95) * left;
  return out;
}

// How far the drawn surface may stray from the true one, d metres from the road:
// height in metres (twice that for foliage), and share of ground cover.
const heightSlack = (d, canopy) => (0.04 + 0.0035 * Math.max(0, d - 12)) * (canopy > 0.12 ? 2 : 1);
export const coverSlack = (d) => 0.3 + 0.006 * Math.max(0, d - 12);

// Which ground is drawn by another mesh (verge, road, quay, portal roof).
export const PORTAL_ROOF = 14;
export function createCover(profile) {
  const { tunnel, bridge } = profile;
  const inQuay = (x, z, side) => side === RIGHT && x > QUAY.x0 && x < QUAY.x1 && z > 560 && z < QUAY.edgeZ;
  function covered(at, x, z, margin) {
    const { s } = at, l = Math.abs(at.l), side = at.l > 0 ? LEFT : RIGHT;
    if (s > bridge.s0 && s < bridge.s1) return false;
    if (s > tunnel.s0 && s < tunnel.s1) {
      return Math.min(s - tunnel.s0, tunnel.s1 - s) < PORTAL_ROOF - margin && l < 28 - margin;
    }
    if (inQuay(x, z, side)) return true;
    return l - at.hw < profile.at('reach', side, at.i, at.f) - margin;
  }
  return { covered, inQuay };
}

// Cuts the land into tiles. Every thread that asks gets the same list. `tiles` comes
// from roadPlan.js: cells per side, the least side of a tile, and how fine to be where.
export function planTiles({ track, field, tiles: { cells: CELLS, least: LEAF_MIN, half: halves, wanted } }) {
  const { info } = field, finest = wanted(0);
  // Distance from a square to the road, on the coarse track table.
  const spots = [];
  for (let s = 0; s < track.length; s += 24) {
    const at = track.sample(s, {});
    spots.push(at.pos.x, at.pos.z);
  }
  const roadDistance = (x0, z0, size) => {
    let best = Infinity;
    for (let i = 0; i < spots.length; i += 2) {
      const dx = Math.max(x0 - spots[i], 0, spots[i] - x0 - size), dz = Math.max(z0 - spots[i + 1], 0, spots[i + 1] - z0 - size);
      best = Math.min(best, dx * dx + dz * dz);
    }
    return Math.sqrt(best);
  };
  // Cells of half the size only where the ground is broken: cliffs, terraces, the inlet.
  const broken = (x, z, size) => {
    for (let r = 0; r <= 4; r++) for (let c = 0; c <= 4; c++) {
      const px = x + (size * c) / 4, pz = z + (size * r) / 4;
      if (field.terraceMask(px, pz) > 0.5) return true;
      field.height(px, pz);
      if (info.steep > 1.1 && Math.abs(info.coast) < 45 && info.d < 230) return true;
    }
    return false;
  };

  let leaves = [];
  const span = ROOT.size / LEAF_MIN;
  const leafMap = new Array(span * span).fill(null);
  const leafAt = (x, z) => {
    const c = Math.floor((x - ROOT.x) / LEAF_MIN), r = Math.floor((z - ROOT.z) / LEAF_MIN);
    return c >= 0 && r >= 0 && c < span && r < span ? leafMap[r * span + c] : null;
  };
  const addLeaf = (x, z, size, cell = size / CELLS) => {
    const leaf = { x, z, size, cell, n: size / cell, dead: false };
    leaves.push(leaf);
    const c0 = (x - ROOT.x) / LEAF_MIN, r0 = (z - ROOT.z) / LEAF_MIN, k = size / LEAF_MIN;
    for (let r = 0; r < k; r++) for (let c = 0; c < k; c++) leafMap[(r0 + r) * span + c0 + c] = leaf;
  };
  const quarters = (x, z, h, visit) => { visit(x, z, h); visit(x + h, z, h); visit(x, z + h, h); visit(x + h, z + h, h); };
  (function split(x, z, size) {
    const cell = size / CELLS, d = roadDistance(x, z, size);
    if (cell > wanted(d)) quarters(x, z, size / 2, split);
    else if (cell === finest && d < 60) quarters(x, z, size / 2, (qx, qz, half) => addLeaf(qx, qz, half, halves && broken(qx, qz, half) ? cell / 2 : cell));
    else addLeaf(x, z, size);
  })(ROOT.x, ROOT.z, ROOT.size);
  // Neighbours differ by one step at most: the seams rely on it.
  const SIDES = [[0, -1], [0, 1], [-1, 0], [1, 0]];
  const beside = ({ x, z, size }, [dc, dr], along = 0.5) => leafAt(
    dc ? x + (dc > 0 ? size + 1 : -1) : x + size * along,
    dr ? z + (dr > 0 ? size + 1 : -1) : z + size * along,
  );
  for (let i = 0; i < leaves.length; i++) {
    const leaf = leaves[i];
    if (leaf.dead) continue;
    for (const side of SIDES) {
      const other = beside(leaf, side);
      if (!other || other.cell <= leaf.cell * 2) continue;
      other.dead = true;
      quarters(other.x, other.z, other.size / 2, addLeaf);
      leaves.push(leaf); // look at this one again
      break;
    }
  }
  leaves = [...new Set(leaves.filter((leaf) => !leaf.dead))];
  // Vertices along a coarser neighbour that it does not have must go: sides N S W E.
  for (const leaf of leaves) leaf.coarser = SIDES.map((side) => (beside(leaf, side)?.cell ?? leaf.cell) > leaf.cell);
  return { leaves, leafAt };
}

const KEPT = 9; // values of the field's info held for each vertex

// Works out one tile at a time: heights, ground cover, and how badly each vertex
// is needed. Null for open water.
export function createTileShaper({ profile, field, tiles }) {
  const { cells: CELLS, wanted } = tiles, rough = wanted(0);
  const { info } = field, { covered, inQuay } = createCover(profile), w4 = [0, 0, 0, 0];
  const H = new Float32Array((CELLS + 3) ** 2), kept = new Float32Array((CELLS + 1) ** 2 * KEPT);

  return ({ x: x0, z: z0, size, cell, n, coarser }) => {
    const V = n + 1, G = V + 2; // one ghost ring for normals
    // Open water, clear of every shore: nothing to draw.
    let wet = cell >= rough * 2;
    for (let r = 0; wet && r <= 8; r++) for (let c = 0; wet && c <= 8; c++) {
      wet = field.height(x0 + (size * c) / 8, z0 + (size * r) / 8) < -8;
    }
    if (wet) return null;
    const heights = new Float32Array(V * V), mask = new Uint8Array(V * V);
    let top = -Infinity;
    for (let r = -1; r <= V; r++) {
      for (let c = -1; c <= V; c++) {
        const x = x0 + c * cell, z = z0 + r * cell, h = field.height(x, z);
        H[(r + 1) * G + c + 1] = h;
        if (r < 0 || c < 0 || r === V || c === V) continue;
        const k = r * V + c;
        heights[k] = h;
        top = Math.max(top, h);
        if (cell <= rough && info.at && covered(info.at, x, z, 0.35)) mask[k] = inQuay(x, z, info.at.l > 0 ? LEFT : RIGHT) ? 2 : 1;
        // Ground cover needs the slope, known only once the whole tile is done.
        const o = k * KEPT;
        kept[o] = info.canopy; kept[o + 1] = info.cut; kept[o + 2] = info.terrace; kept[o + 3] = info.coast; kept[o + 4] = info.steep;
        kept[o + 5] = info.d; kept[o + 6] = info.side; kept[o + 7] = info.s; kept[o + 8] = info.onRoad ? 1 : 0;
      }
    }
    if (top < -8) return null;

    const position = new Float32Array(V * V * 3), normal = new Float32Array(V * V * 3);
    const weights = new Uint8Array(V * V * 4), slack = new Float32Array(V * V), loose = new Float32Array(V * V);
    for (let r = 0; r < V; r++) {
      for (let c = 0; c < V; c++) {
        const k = r * V + c, g = (r + 1) * G + c + 1;
        const gx = (H[g + 1] - H[g - 1]) / (2 * cell), gz = (H[g + G] - H[g - G]) / (2 * cell);
        const inv = 1 / Math.sqrt(gx * gx + gz * gz + 1);
        const x = x0 + c * cell, z = z0 + r * cell;
        let y = heights[k];
        const o = k * KEPT;
        info.canopy = kept[o]; info.cut = kept[o + 1]; info.terrace = kept[o + 2]; info.coast = kept[o + 3]; info.steep = kept[o + 4];
        info.d = kept[o + 5]; info.side = kept[o + 6]; info.s = kept[o + 7]; info.onRoad = kept[o + 8] > 0;
        groundWeights(profile, info, inv, x, z, y, w4);
        slack[k] = inv / (tiles.slack * heightSlack(info.d, info.canopy));
        loose[k] = 1 / (255 * tiles.cover * coverSlack(info.d));
        // Under a covering mesh the few remaining border triangles sit lower.
        if (mask[k] === 1) y -= 0.07 + 0.35 * cell * Math.max(0, Math.hypot(gx, gz) - 0.25);
        else if (mask[k] === 2) y = z < QUAY.edgeZ - 5 && Math.min(x - QUAY.x0, QUAY.x1 - x) < 4.5 ? y - 0.8 : -5;
        position[k * 3] = x; position[k * 3 + 1] = y; position[k * 3 + 2] = z;
        normal[k * 3] = -gx * inv; normal[k * 3 + 1] = inv; normal[k * 3 + 2] = -gz * inv;
        for (let q = 0; q < 4; q++) weights[k * 4 + q] = Math.round(saturate(w4[q]) * 255);
      }
    }

    const grid = new Refinement(n, n, n);
    grid.measure((k, a, b) => {
      const c = k % V, r = (k / V) | 0;
      if ((r === 0 && coarser[0] && c % 2) || (r === n && coarser[1] && c % 2)
        || (c === 0 && coarser[2] && r % 2) || (c === n && coarser[3] && r % 2)) return 0;
      // Full detail along the edge of the hole, none inside it.
      if (cell <= rough) {
        let holes = 0, seen = 0;
        for (let q = Math.max(0, r - 1); q <= Math.min(n, r + 1); q++) for (let p = Math.max(0, c - 1); p <= Math.min(n, c + 1); p++) {
          if (mask[q * V + p]) holes++; else seen++;
        }
        if (holes && seen) return Infinity;
        if (holes) return 0;
      }
      let e = Math.abs(heights[k] - (heights[a] + heights[b]) / 2) * slack[k];
      for (let q = 0; q < 4; q++) e = Math.max(e, Math.abs(weights[k * 4 + q] - (weights[a * 4 + q] + weights[b * 4 + q]) / 2) * loose[k]);
      return e;
    });
    // From here on the heights are those drawn, lowered border and all.
    for (let k = 0; k < V * V; k++) heights[k] = position[k * 3 + 1];
    return { heights, mask, position, normal, weights, error: grid.error };
  };
}

// Tiles must agree on every vertex they share: trade the larger error across
// each seam until nothing changes.
export function joinTiles(live) {
  const seam = new Map();
  for (let changed = true; changed;) {
    changed = false;
    for (const { x, z, cell, n, grid } of live) {
      let raised = false;
      for (let i = 1; i < n; i++) {
        for (const [c, r] of [[i, 0], [i, n], [0, i], [n, i]]) {
          const k = r * grid.w + c, key = ((x + c * cell - ROOT.x) / 2) * 4099 + (z + r * cell - ROOT.z) / 2;
          const e = grid.error[k], known = seam.get(key) ?? 0;
          if (e > known) { seam.set(key, e); changed = true; } else if (known > e) { grid.error[k] = known; raised = true; }
        }
      }
      if (raised) { grid.settle(); changed = true; }
    }
  }
}
