// One growing mesh of hard surfaces per road chunk, all in a single material.
import * as THREE from 'three';
import { HARD, HOLDS, Mesher } from './roadMesher.js';
import { indexInRuns } from './roadShade.js';

const CLOSE = 30; // metres from a chunk within which its smallest things are drawn

// Cheap tiers put several chunks and everything else beside the road into one mesh.
export function createHardscape(stations, track, sun, { cheap, block, near }) {
  const byChunk = new Map();
  const keyOf = (chunk) => (cheap ? Math.min(Math.floor((chunk.s0 + chunk.s1) / 2 / block), Math.floor(track.length / block) - 1) : chunk.index);
  const forChunk = (chunk) => {
    const key = keyOf(chunk);
    if (!byChunk.has(key)) byChunk.set(key, new Mesher(sun));
    return byChunk.get(key);
  };
  return {
    for: forChunk,
    chunkNear: (x, z) => stations.chunkAt(track.locate(x, z, -1).s),
    all: () => byChunk.values(),

    // Dry-stone terrace wall through plan points, from the lower field to the upper.
    stoneWall(points, low, high, groundAt) {
      const mid = points[points.length >> 1];
      const m = forChunk(stations.chunkAt(track.locate(mid[0], mid[1], -1).s));
      m.style(HARD.stone + (cheap ? 0 : HOLDS), [0.78, 0.79, 0.74]).casts(); // old, damp and grey
      let run = 0, previous = -1;
      const thick = 0.28;
      for (let i = 0; i < points.length; i++) {
        const a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)], [x, z] = points[i];
        let nx = b[1] - a[1], nz = -(b[0] - a[0]);
        const k = 1 / (Math.hypot(nx, nz) || 1);
        nx *= k; nz *= k;
        // Face downhill.
        if (groundAt(x + nx * 2.5, z + nz * 2.5) > groundAt(x - nx * 2.5, z - nz * 2.5)) { nx = -nx; nz = -nz; }
        if (i) run += Math.hypot(x - points[i - 1][0], z - points[i - 1][1]);
        const top = Math.max(high, groundAt(x - nx * 1.2, z - nz * 1.2)) + 0.1, foot = Math.min(low, groundAt(x + nx * 1.6, z + nz * 1.6)) - 0.35;
        const start = m.count, f = thick + 0.75;
        m.vertex(x + nx * (f + 0.12), foot, z + nz * (f + 0.12), nx, 0.08, nz, run, 0);
        m.vertex(x + nx * f, top, z + nz * f, nx, 0.08, nz, run, top - foot);
        m.vertex(x + nx * f, top, z + nz * f, 0, 1, 0, run, 0);
        m.vertex(x - nx * thick, top, z - nz * thick, 0, 1, 0, run, f + thick);
        m.vertex(x - nx * thick, top, z - nz * thick, -nx, 0, -nz, run, 0);
        m.vertex(x - nx * thick, top - 0.7, z - nz * thick, -nx, 0, -nz, run, 0.7);
        if (previous >= 0) for (let q = 0; q < 6; q += 2) m.quad(previous + q, start + q, start + q + 1, previous + q + 1);
        previous = start;
      }
      m.casts(false);
    },

    finish(material) {
      const object3d = new THREE.Group();
      object3d.name = 'hardscape';
      let triangles = 0, shade = 0;
      for (const [key, mesher] of byChunk) {
        if (mesher.empty) continue;
        const mesh = new THREE.Mesh(mesher.geometry(cheap ? 'tint4' : 'tint'), material);
        mesh.name = `hardscape-${key}`;
        mesh.matrixAutoUpdate = false;
        mesh.receiveShadow = true;
        const { close } = mesher;
        indexInRuns(mesh, { near: close.length ? close.concat(mesher.near) : mesher.near, both: mesher.index, far: mesher.far, shade: mesher.shade }, near);
        if (close.length) leaveOut(mesh, close.length);
        object3d.add(mesh);
        triangles += (mesher.index.length + mesher.near.length + close.length) / 3;
        shade += mesher.shade.length / 3;
      }
      byChunk.clear();
      return { object3d, triangles, shade };
    },
  };
}

// The first `count` entries of the index belong to things that only show close by.
function leaveOut(mesh, count) {
  const { geometry, onBeforeRender } = mesh, { center, radius } = geometry.boundingSphere;
  mesh.onBeforeRender = (renderer, scene, camera) => {
    onBeforeRender(renderer, scene, camera);
    const { start, count: all } = geometry.drawRange, e = camera.matrixWorld.elements;
    if (start === 0 && Math.hypot(center.x - e[12], center.y - e[13], center.z - e[14]) > CLOSE + radius) geometry.setDrawRange(count, all - count);
  };
}
