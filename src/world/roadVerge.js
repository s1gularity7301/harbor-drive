// Draws the ground beside the road (roadVergeShape.js) and finds its height.
import * as THREE from 'three';
import { indexWithShade } from './roadShade.js';

export function buildVerges({ shapes, material }) {
  const group = new THREE.Group();
  group.name = 'verges';
  const stats = { meshes: 0, triangles: 0, shade: 0 };
  const byChunk = [];
  for (const shape of shapes) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(shape.P, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(shape.N, 3));
    g.setAttribute('ground', new THREE.BufferAttribute(shape.W, 4, true));
    g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, material);
    mesh.name = 'verge';
    mesh.matrixAutoUpdate = false;
    mesh.receiveShadow = true;
    indexWithShade(mesh, shape.seen, shape.shade);
    group.add(mesh);
    stats.meshes++;
    stats.triangles += shape.seen.length / 3;
    stats.shade += shape.shade.length / 3;
    if (shape.chunk >= 0) byChunk[shape.chunk] = shape;
  }

  return { object3d: group, stats, heightIn: heightsIn(byChunk) };
}

// Finds the ground in shapes made by roadVergeShape.js, one for each chunk of road.
export function heightsIn(byChunk) {
  // Height of the drawn triangle at a point beside the given chunk of road, or
  // NaN where there is none.
  return (chunk, x, z) => {
    const shape = byChunk[chunk];
    if (!shape) return NaN;
    const { P, seen, holes } = shape, { size, x0, z0, cols, rows, start, list } = holes;
    const c = Math.floor((x - x0) / size), r = Math.floor((z - z0) / size);
    let best = NaN;
    if (c < 0 || r < 0 || c >= cols || r >= rows) return best;
    const square = r * cols + c;
    for (let i = start[square], end = start[square + 1]; i < end; i++) {
      const t = list[i], a = seen[t] * 3, b = seen[t + 1] * 3, q = seen[t + 2] * 3;
      const ax = P[a], az = P[a + 2], ux = P[b] - ax, uz = P[b + 2] - az, vx = P[q] - ax, vz = P[q + 2] - az;
      const det = ux * vz - uz * vx;
      if (det === 0) continue;
      const px = x - ax, pz = z - az, u = (px * vz - pz * vx) / det, v = (ux * pz - uz * px) / det;
      if (u < -1e-4 || v < -1e-4 || u + v > 1.0001) continue;
      const y = P[a + 1] + u * (P[b + 1] - P[a + 1]) + v * (P[q + 1] - P[a + 1]);
      if (!(y <= best)) best = y;
    }
    return best;
  };
}
