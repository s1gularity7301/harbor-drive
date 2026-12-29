// Overhead cables. Each span is a hanging curve drawn as a ribbon that turns to the
// eye in the shader; everything ends up in a few meshes along the road.
import * as THREE from 'three';

export function createWires() {
  const spans = [];

  return {
    // From a to b (world points), hanging `sag` metres below the straight line.
    span(a, b, sag, radius = 0.012, steps = 0) {
      const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
      spans.push({ a, b, sag, radius, n: steps || Math.max(3, Math.min(12, Math.round(len / 3.2))) });
    },
    // Aerial bundle: a messenger with a thicker cable lashed under it.
    bundle(a, b, sag) {
      this.span(a, b, sag, 0.022);
      this.span([a[0], a[1] - 0.06, a[2]], [b[0], b[1] - 0.06, b[2]], sag + 0.05, 0.014);
    },
    // `lines`: bare one pixel lines instead of ribbons, for the main runs only.
    // `steps`: share of the usual pieces per span.
    finish(material, { parts = 3, lines = false, steps = 1 } = {}) {
      const group = new THREE.Group();
      group.name = 'town-wires';
      spans.sort((p, q) => p.a[0] - q.a[0]);
      let triangles = 0;
      if (lines) {
        const P = [];
        for (const { a, b, sag, radius } of spans) {
          if (radius < 0.0105 || Math.hypot(b[0] - a[0], b[2] - a[2]) < 16) continue;
          const n = 3, at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 4 * sag * t * (1 - t), a[2] + (b[2] - a[2]) * t];
          for (let i = 0; i < n; i++) P.push(...at(i / n), ...at((i + 1) / n));
        }
        const count = P.length / 3, g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
        g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(count * 4).map((_, i) => (i % 4 === 1 ? 127 : 0)), 4, true));
        g.setAttribute('light', new THREE.BufferAttribute(new Uint8Array(count * 4).map((_, i) => (i % 4 < 2 ? 255 : 0)), 4, true));
        const mesh = new THREE.LineSegments(g, material);
        mesh.name = 'wires';
        mesh.matrixAutoUpdate = false;
        group.add(mesh);
        return { group, triangles: 0, spans: count / 6 };
      }
      if (steps < 1) for (const s of spans) s.n = Math.max(3, Math.round(s.n * steps));
      for (let k = 0; k < parts; k++) {
        const list = spans.slice(Math.floor((k * spans.length) / parts), Math.floor(((k + 1) * spans.length) / parts));
        const verts = list.reduce((n, s) => n + (s.n + 1) * 2, 0);
        if (!verts) continue;
        const P = new Float32Array(verts * 3), A = new Float32Array(verts * 4), I = [];
        let v = 0;
        for (const { a, b, sag, radius, n } of list) {
          for (let i = 0; i <= n; i++) {
            const t = i / n, hang = 4 * sag * t * (1 - t);
            const dx = b[0] - a[0], dy = b[1] - a[1] - 4 * sag * (1 - 2 * t), dz = b[2] - a[2], len = Math.hypot(dx, dy, dz) || 1;
            for (const side of [1, -1]) {
              P.set([a[0] + dx * t, a[1] + (b[1] - a[1]) * t - hang, a[2] + dz * t], v * 3);
              A.set([dx / len, dy / len, dz / len, side * radius], v * 4);
              v++;
            }
            if (i < n) { const q = v - 2; I.push(q, q + 1, q + 3, q, q + 3, q + 2); }
          }
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(P, 3));
        g.setAttribute('along', new THREE.BufferAttribute(A, 4));
        g.setIndex(I);
        g.computeBoundingSphere();
        const mesh = new THREE.Mesh(g, material);
        mesh.name = `wires ${k}`;
        mesh.renderOrder = 2;
        mesh.layers.set(1);
        mesh.onBeforeRender = material.userData.measure;
        mesh.matrixAutoUpdate = false;
        triangles += I.length / 3;
        group.add(mesh);
      }
      return { group, triangles, spans: spans.length };
    },
  };
}
