// The land for the cheap tiers: the same height field on far fewer triangles, coloured
// at the vertices. Where the strips beside the road take over, the edge of the land is
// drawn in to meet them instead of running on underneath.
import * as THREE from 'three';
import { HARD } from './roadMesher.js';
import { groundTint } from './roadLite.js';
import { LITE } from './roadLiteTextures.js';
import { indexInRuns, leeward } from './roadShade.js';
import { buildTerraceWalls } from './terrain.js';
import { Refinement } from './terrainRefine.js';
import { liteStacks, stackTop } from './terrainStacks.js';
import { createCover, createTileShaper, joinTiles, PORTAL_ROOF, planTiles, ROOT } from './terrainTiles.js';
import { LEFT, QUAY, RIGHT } from './trackProfile.js';

export function createLiteTerrain({ plan, track, profile, field, hardscape, sun, material }) {
  const { tiles } = plan, { covered, inQuay } = createCover(profile), { leaves, leafAt } = planTiles({ track, field, tiles });
  const shape = createTileShaper({ profile, field, tiles }), group = new THREE.Group();
  group.name = 'terrain';
  const live = leaves.filter((leaf) => {
    const tile = shape(leaf);
    if (!tile) return false;
    const { error, ...rest } = tile;
    leaf.grid = Object.assign(new Refinement(leaf.n, leaf.n, leaf.n), { error });
    Object.assign(leaf, rest);
    return true;
  });
  joinTiles(live);
  const stats = { tiles: 0, triangles: 0, shade: 0 };

  // Where a covered corner of the land goes: to the nearest edge of what covers it.
  const spot = {}, across = {};
  function drawnIn(x, z) {
    const at = { ...track.locate(x, z, -1) }, { s } = at, { tunnel, bridge } = profile, side = at.l > 0 ? LEFT : RIGHT, sign = at.l > 0 ? 1 : -1;
    const go = (s1, l, deck = false) => {
      track.sample(s1, spot);
      const k = 1 / Math.hypot(spot.tangent.x, spot.tangent.z), px = spot.pos.x + spot.tangent.z * k * l, pz = spot.pos.z - spot.tangent.x * k * l;
      // Under the ends of the bridge the bank stays below the deck.
      const h = field.height(px, pz) - 0.03;
      return [px, deck && Math.abs(l) < 8 ? Math.min(h, spot.pos.y - 1.6) : h, pz];
    };
    if (s > tunnel.s0 && s < tunnel.s1) {
      const first = s - tunnel.s0 < tunnel.s1 - s, inwards = first ? tunnel.s0 + PORTAL_ROOF - 0.3 : tunnel.s1 - PORTAL_ROOF + 0.3;
      return Math.abs(inwards - s) < 27.7 - Math.abs(at.l) ? go(inwards, at.l) : go(s, sign * 27.7);
    }
    const reach = at.hw + profile.at('reach', side, at.i, at.f) - 0.25, past = Math.min(Math.abs(s - bridge.s0), Math.abs(s - bridge.s1));
    if (past < reach - Math.abs(at.l)) return go(s < (bridge.s0 + bridge.s1) / 2 ? bridge.s0 + 0.1 : bridge.s1 - 0.1, at.l, true);
    return go(s, sign * reach);
  }

  // One mesh for each square of 512 m near the course, and four for all the rest.
  const blocks = new Map(), rgb = [0, 0, 0];
  for (const leaf of live) {
    const cx = leaf.x + leaf.size / 2, cz = leaf.z + leaf.size / 2, near = leaf.size <= 256 && Math.abs(cx - 200) < 1000 && Math.abs(cz - 150) < 900;
    const key = near ? `${Math.floor((leaf.x - ROOT.x) / 512)},${Math.floor((leaf.z - ROOT.z) / 512)}` : `far ${cx > 200},${cz > 150}`;
    if (!blocks.has(key)) blocks.set(key, []);
    blocks.get(key).push(leaf);
  }
  for (const [key, block] of blocks) {
    const P = [], N = [], T = [], U = [], seen = [], shade = [];
    for (const leaf of block) {
      const { heights, mask, position, normal, weights, grid } = leaf, V = leaf.n + 1, moved = new Set(), place = new Map();
      // Draw the rim in, then forget that it was covered.
      if (leaf.cell <= tiles.wanted(0)) for (let k = 0; k < V * V; k++) {
        if (mask[k] !== 1) continue;
        const c = k % V, r = (k / V) | 0;
        let rim = false;
        for (let q = Math.max(0, r - 1); q <= Math.min(leaf.n, r + 1); q++) for (let p = Math.max(0, c - 1); p <= Math.min(leaf.n, c + 1); p++) if (!mask[q * V + p]) rim = true;
        if (!rim && c > 0 && r > 0 && c < leaf.n && r < leaf.n) continue;
        moved.add(k);
        const p = drawnIn(position[k * 3], position[k * 3 + 2]);
        position[k * 3] = p[0]; position[k * 3 + 1] = p[1]; position[k * 3 + 2] = p[2];
      }
      // Each vertex once per way of being painted.
      const put = (k, dress) => {
        const id = k * 4 + dress;
        if (place.has(id)) return place.get(id);
        const x = position[k * 3], y = position[k * 3 + 1], z = position[k * 3 + 2], i = P.length / 3;
        P.push(x, y, z);
        N.push(normal[k * 3], normal[k * 3 + 1], normal[k * 3 + 2]);
        const w = [weights[k * 4] / 255, weights[k * 4 + 1] / 255, weights[k * 4 + 2] / 255, weights[k * 4 + 3] / 255];
        const patch = Math.sin(x * 0.021 + 2 * Math.sin(z * 0.013)) * Math.cos(z * 0.024 + 1.3 * Math.sin(x * 0.017));
        if (dress === 0) { groundTint(w, 0.96 + 0.12 * patch, rgb); T.push(rgb[0], rgb[1], rgb[2], LITE.ground); U.push(x / 3.1, z / 3.1); }
        else if (dress === 1) { // a wood: dark cedar blocks, lighter mixed ones
          const cedar = patch > 0.15 ? 1 : 0;
          T.push(cedar ? 0.66 : 1.12, cedar ? 0.86 : 1.1, cedar ? 0.84 : 0.88, LITE.canopy); U.push(x / 24, z / 24 + y / 30);
        } else { T.push(1.02 + 0.1 * patch, 1, 0.97 - 0.05 * patch, LITE.rock); U.push((dress === 2 ? z : x) / 8, y / 8); }
        place.set(id, i);
        return i;
      };
      const hidden = (a, b, c) => (mask[a] && mask[b] && mask[c]) || (heights[a] < -3 && heights[b] < -3 && heights[c] < -3);
      grid.triangles((a, b, c) => {
        if (hidden(a, b, c)) return;
        const sum = (q) => weights[a * 4 + q] + weights[b * 4 + q] + weights[c * 4 + q];
        let dress = sum(2) > 380 ? 1 : 0;
        if (!dress && sum(1) > 360) { const nx = normal[a * 3] + normal[b * 3] + normal[c * 3], nz = normal[a * 3 + 2] + normal[b * 3 + 2] + normal[c * 3 + 2]; dress = Math.abs(nx) > Math.abs(nz) ? 2 : 3; }
        // A corner that was drawn in may have turned a sliver over.
        if (moved.size) { const [ax, az, bx, bz, qx, qz] = [a, b, c].flatMap((k) => [position[k * 3], position[k * 3 + 2]]); if ((bz - az) * (qx - ax) - (bx - ax) * (qz - az) < 0.02) return; }
        const t = [put(a, dress), put(b, dress), put(c, dress)];
        seen.push(...t);
        // Between two corners at the rim the strip may dip: a curtain hangs there, facing the road.
        for (const [e, f] of [[a, b], [b, c], [c, a]]) {
          if (!moved.has(e) || !moved.has(f)) continue;
          const [x0, y0, z0, x1, y1, z1] = [...position.subarray(e * 3, e * 3 + 3), ...position.subarray(f * 3, f * 3 + 3)];
          let gap = -Infinity;
          for (const q of [0.25, 0.5, 0.75]) gap = Math.max(gap, y0 + (y1 - y0) * q - field.height(x0 + (x1 - x0) * q, z0 + (z1 - z0) * q));
          if (gap < -0.3) continue;
          gap = Math.max(gap, 0.1);
          const i = P.length / 3, k = 1 / (Math.hypot(x1 - x0, z1 - z0) || 1), w = [0.1, 0, 0, 0];
          groundTint(w, 0.72, rgb);
          for (const [x, y, z] of [[x0, y0 - gap - 0.4, z0], [x1, y1 - gap - 0.4, z1], [x1, y1, z1], [x0, y0, z0]]) {
            P.push(x, y, z); N.push(-(z1 - z0) * k * 0.7, 0.7, (x1 - x0) * k * 0.7); T.push(rgb[0], rgb[1], rgb[2], LITE.ground); U.push((x + y) / 3.1, z / 3.1);
          }
          seen.push(i, i + 1, i + 2, i, i + 2, i + 3);
        }
        if (leaf.cell <= 32 && leeward(position, a, b, c, sun)) shade.push(...t);
      });
      leaf.position = leaf.normal = leaf.weights = null;
    }
    if (!seen.length) continue;
    const count = P.length / 3, geometry = new THREE.BufferGeometry(), light = new Uint8Array(count * 4);
    for (let i = 0; i < count; i++) { light[i * 4] = light[i * 4 + 1] = 255; for (let k = 0; k < 3; k++) T[i * 4 + k] = Math.min(255, Math.max(0, T[i * 4 + k] * 127.5)); }
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(Int16Array.from(N, (v) => v * 32767), 3, true));
    geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(U), 2));
    geometry.setAttribute('tint4', new THREE.BufferAttribute(Uint8Array.from(T), 4));
    geometry.setAttribute('light', new THREE.BufferAttribute(light, 4, true));
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = `terrain ${key}`;
    mesh.matrixAutoUpdate = false;
    indexInRuns(mesh, { both: seen, shade });
    group.add(mesh);
    stats.tiles++;
    stats.triangles += seen.length / 3;
    stats.shade += shade.length / 3;
  }

  function tileHeight(x, z) {
    const leaf = leafAt(x, z);
    const h = leaf?.grid ? leaf.grid.heightAt(leaf.heights, (x - leaf.x) / leaf.cell, (z - leaf.z) / leaf.cell) : field.height(x, z);
    return h < 0 ? stackTop(x, z, h) : h;
  }
  if (hardscape) {
    buildTerraceWalls(field, track, tileHeight, hardscape, plan.small < 1 ? 7 : 5);
    liteStacks(plan.small < 1 ? 7 : 11, (x, z) => hardscape.for(hardscape.chunkNear(x, z)), LITE.rock);
  }
  // Nothing of the land stands above what covers it here.
  return { object3d: group, tileHeight, borderHeight: () => -Infinity, covered, inQuay, stats };
}
