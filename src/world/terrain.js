// Headland terrain as meshes, put together from the tiles that terrainCrew.js
// brings in, plus the dry-stone walls of the citrus terraces.
import * as THREE from 'three';
import { indexWithShade, leeward } from './roadShade.js';
import { Refinement } from './terrainRefine.js';
import { stackTop } from './terrainStacks.js';
import { createCover, joinTiles, planTiles, ROOT } from './terrainTiles.js';

export function createTerrain({ track, profile, field, material, hardscape, sun, land, tiles }) {
  const group = new THREE.Group();
  group.name = 'terrain';
  const { covered, inQuay } = createCover(profile);
  const { leaves, leafAt } = planTiles({ track, field, tiles });
  const stats = { tiles: 0, triangles: 0, shade: 0, rocks: land.rocks.stats };

  const live = leaves.filter((leaf, i) => {
    const tile = land.tiles[i];
    if (!tile) return false;
    const { error, ...rest } = tile;
    leaf.grid = Object.assign(new Refinement(leaf.n, leaf.n, leaf.n), { error, mask: tile.mask });
    Object.assign(leaf, rest);
    return true;
  });
  joinTiles(live);

  // One mesh per 256 m block near the road, one per tile further out.
  const blocks = new Map(), place = new Int32Array((tiles.cells + 1) ** 2);
  const blockAt = (x, z) => {
    const key = `${Math.floor((x - ROOT.x) / 256)},${Math.floor((z - ROOT.z) / 256)}`;
    if (!blocks.has(key)) blocks.set(key, { leaves: [], rocks: null });
    return blocks.get(key);
  };
  for (const leaf of live) blockAt(leaf.x, leaf.z).leaves.push(leaf);
  for (const rocks of land.rocks.blocks) blockAt(rocks.x, rocks.z).rocks = rocks;
  // Rocks first, then what the tiles add to them.
  const join = (Kind, rocks, list) => {
    const out = new Kind((rocks?.length ?? 0) + list.length);
    if (rocks) out.set(rocks);
    out.set(list, rocks?.length ?? 0);
    return out;
  };
  for (const { leaves: block, rocks } of blocks.values()) {
    const P = [], N = [], W = [], seen = [], shade = [], base = (rocks?.P.length ?? 0) / 3;
    for (const leaf of block) {
      const { heights, mask, position, normal, weights, grid } = leaf;
      leaf.position = leaf.normal = leaf.weights = null;
      place.fill(-1);
      const put = (k) => {
        if (place[k] < 0) {
          place[k] = base + P.length / 3;
          for (let q = 0; q < 3; q++) { P.push(position[k * 3 + q]); N.push(normal[k * 3 + q]); }
          for (let q = 0; q < 4; q++) W.push(weights[k * 4 + q]);
        }
        return place[k];
      };
      const hidden = (a, b, c) => (mask[a] && mask[b] && mask[c]) || (heights[a] < -11 && heights[b] < -11 && heights[c] < -11);
      grid.triangles((a, b, c) => {
        if (hidden(a, b, c)) return;
        seen.push(put(a), put(b), put(c));
        if (leaf.cell <= 16 && leeward(position, a, b, c, sun)) shade.push(place[a], place[b], place[c]);
      });
    }
    if (!seen.length && !rocks) continue;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(join(Float32Array, rocks?.P, P), 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(join(Float32Array, rocks?.N, N), 3));
    geometry.setAttribute('ground', new THREE.BufferAttribute(join(Uint8Array, rocks?.W, W), 4, true));
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `terrain-${block[0]?.cell ?? 0}m`;
    mesh.matrixAutoUpdate = false;
    mesh.receiveShadow = true;
    const visible = join(Uint32Array, rocks?.seen, seen), dark = join(Uint32Array, rocks?.shade, shade);
    indexWithShade(mesh, visible, dark);
    group.add(mesh);
    stats.tiles++;
    stats.triangles += visible.length / 3;
    stats.shade += dark.length / 3;
  }

  // Height of the drawn tile triangles, so nothing built on them floats or sinks.
  function tileHeight(x, z) {
    const leaf = leafAt(x, z);
    const h = leaf?.grid ? leaf.grid.heightAt(leaf.heights, (x - leaf.x) / leaf.cell, (z - leaf.z) / leaf.cell) : field.height(x, z);
    return h < 0 ? stackTop(x, z, h) : h;
  }

  // The same where another mesh covers the ground: tiles still show there wherever
  // a border triangle stands above it.
  function borderHeight(x, z) {
    const leaf = leafAt(x, z);
    return leaf?.grid ? leaf.grid.heightAt(leaf.heights, (x - leaf.x) / leaf.cell, (z - leaf.z) / leaf.cell, true) : -Infinity;
  }

  if (hardscape) buildTerraceWalls(field, track, tileHeight, hardscape);

  return { object3d: group, tileHeight, borderHeight, covered, inQuay, stats };
}

// Trace the terrace contour lines and stand a stone wall along each riser.
export function buildTerraceWalls(field, track, tileHeight, hardscape, cell = 3) {
  const step = field.TERRACE_STEP;
  const x0 = 590, z0 = 92, nx = Math.ceil(262 / cell), nz = Math.ceil(232 / cell);
  const base = new Float32Array((nx + 1) * (nz + 1)), on = new Float32Array((nx + 1) * (nz + 1));
  for (let r = 0; r <= nz; r++) {
    for (let c = 0; c <= nx; c++) {
      const x = x0 + c * cell, z = z0 + r * cell;
      field.height(x, z);
      base[r * (nx + 1) + c] = field.info.terraceBase;
      on[r * (nx + 1) + c] = field.info.onRoad || field.info.cut > 0.3 ? 0 : field.info.terrace;
    }
  }
  const at = (c, r) => r * (nx + 1) + c;
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < base.length; i++) if (on[i] > 0.9) { lo = Math.min(lo, base[i]); hi = Math.max(hi, base[i]); }
  // The riser runs from 0.8 to 1.0 of each step: stand the wall at its middle.
  for (let level = Math.ceil(lo / step); level <= hi / step; level++) {
    const iso = (level - 0.1) * step, segments = new Map(), links = [];
    const crossing = (c, r, d, s) => { // edge key and point where the contour crosses it
      const a = at(c, r), b = at(d, s), t = (iso - base[a]) / (base[b] - base[a]);
      return { key: a < b ? `${a}:${b}` : `${b}:${a}`, x: x0 + (c + (d - c) * t) * cell, z: z0 + (r + (s - r) * t) * cell };
    };
    for (let r = 0; r < nz; r++) {
      for (let c = 0; c < nx; c++) {
        if (Math.min(on[at(c, r)], on[at(c + 1, r)], on[at(c, r + 1)], on[at(c + 1, r + 1)]) < 0.85) continue;
        const corners = [[c, r], [c + 1, r], [c + 1, r + 1], [c, r + 1]];
        const cuts = [];
        for (let k = 0; k < 4; k++) {
          const p = corners[k], q = corners[(k + 1) % 4];
          if ((base[at(...p)] < iso) !== (base[at(...q)] < iso)) cuts.push(crossing(...p, ...q));
        }
        for (let k = 0; k + 1 < cuts.length; k += 2) links.push([cuts[k], cuts[k + 1]]);
      }
    }
    for (const link of links) for (const end of link) {
      if (!segments.has(end.key)) segments.set(end.key, []);
      segments.get(end.key).push(link);
    }
    const used = new Set();
    for (const first of links) {
      if (used.has(first)) continue;
      used.add(first);
      const line = [first[0], first[1]];
      for (const forward of [true, false]) {
        for (;;) {
          const tip = forward ? line[line.length - 1] : line[0];
          const next = segments.get(tip.key).find((l) => !used.has(l));
          if (!next) break;
          used.add(next);
          const other = next[0].key === tip.key ? next[1] : next[0];
          if (forward) line.push(other); else line.unshift(other);
        }
      }
      if (line.length < 5 || line[0].key === line[line.length - 1].key) continue; // no walled rings
      let pts = line.map((p) => [p.x, p.z]);
      for (let k = 0; k < 2; k++) {
        pts = pts.map((p, i) => (i === 0 || i === pts.length - 1 ? p
          : [(pts[i - 1][0] + 2 * p[0] + pts[i + 1][0]) / 4, (pts[i - 1][1] + 2 * p[1] + pts[i + 1][1]) / 4]));
      }
      hardscape.stoneWall(pts, (level - 1) * step, level * step, tileHeight);
    }
  }
}
