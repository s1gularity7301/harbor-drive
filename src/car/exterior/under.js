// The dark parts under and behind the skin that every car has: wheel wells with their
// suspension, the flat floor, bars that follow the skin.
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../core/math.js';
import { box, loft, place, skin, tube } from './mesher.js';
import { pt } from './shape.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const FLOOR = 0.116;

// Bar that follows the skin: `at(t)` gives {s, a, depth}; section is [outward, down].
export function beltBar({ beltPoint }, part, row, at, section, n, opts = {}) {
  const pts = [], frames = [];
  for (let k = 0; k <= n; k++) {
    const { s, a, depth, scale } = at(k / n);
    pts.push({ ...beltPoint(row, s, a, depth), scale });
  }
  for (let k = 0; k <= n; k++) {
    const p = pts[k], q = pts[Math.min(k + 1, n)], r = pts[Math.max(k - 1, 0)];
    const t = V(q.x - r.x, q.y - r.y, q.z - r.z).normalize();
    const N = V(p.nx, p.ny, p.nz);
    if (Math.abs(p.x) < 1e-4) { N.x = 0; t.set(Math.sign(t.x), 0, 0); }
    N.addScaledVector(t, -N.dot(t)).normalize();
    frames.push({ o: V(p.x, p.y, p.z), x: N, y: V().crossVectors(t, N), sx: p.scale ?? 1, sy: p.scale ?? 1 });
  }
  return loft(part, section, frames, opts);
}

// Half width of the flank at a height and station
export function skinX({ beltAt, beltV, NU }, z, y) {
  const p = pt();
  let lo = 5, hi = NU - 1.1;
  for (let k = 0; k < 14; k++) {
    const m = (lo + hi) / 2;
    if (beltAt(m, beltV(m, { z }), p).y > y) lo = m; else hi = m;
  }
  return p.x;
}

// a: the arch opening { z, y, r }; inner: how far in the well goes; front: closed at both
// ends; roof: [at the wheel, further out], how high it may reach; hubs: x of the upright
export function wheelWell(shape, part, metal, a, inner, front, q, { roof = front ? [0.652, 0.77] : [0.80, 0.80], hubX = front ? 0.755 : 0.72, floor = FLOOR } = {}) {
  // The rear ones end high behind the wheel: from there the tyre is in plain view
  const t0 = -Math.asin((a.y - floor) * 0.62 / a.r), t1 = Math.PI - (front ? t0 : 0), n = Math.round(40 * q);
  const rows = [];
  const edge = [];
  for (let k = 0; k <= n; k++) {
    const t = lerp(t0, t1, k / n), c = Math.cos(t), d = Math.sin(t), R = a.r + 0.004;
    const z = a.z + R * c, y = a.y + (d > 0 ? R * d : (R * d) / 0.62);
    const xo = skinX(shape, z, clamp(y, 0.14, 0.72)) - 0.022;
    const row = [];
    for (const f of [0, 0.25, 0.5, 0.75, 1]) {
      const x = lerp(xo, inner, f);
      const top = lerp(roof[0], roof[1], clamp((x - 0.5) / 0.24, 0, 1));
      row.push([x, Math.min(y + 0.012 * f, top), z + 0.01 * f * c]);
    }
    rows.push(row);
    edge.push(row.at(-1));
  }
  // Skin faces the wheel: rows run front to back, points outboard to inboard. A
  // second skin faces the cabin and engine bay.
  skin(part, rows.map((r) => [r[0], r[2], r[4]].reverse()), { closed: false, caps: false, ao: 0.15 });
  skin(part, rows, { closed: false, caps: false, ao: (p) => 0.18 + 0.5 * smoothstep(0.72, 0.99, p[0]) });
  const mid = part.vert(inner, a.y, a.z, 1, 0, 0, 0, 0, 0.25);
  const ids = edge.map((p) => part.vert(p[0], p[1], p[2], 1, 0, 0, 0, 0, 0.12));
  for (let k = 0; k < n; k++) part.tri(mid, ids[k + 1], ids[k]);
  part.tri(mid, ids[0], ids[n]);
  const back = part.vert(inner - 0.001, a.y, a.z, -1, 0, 0, 0, 0, 0.15);
  const bids = edge.map((p) => part.vert(p[0] - 0.001, p[1], p[2], -1, 0, 0, 0, 0, 0.15));
  for (let k = 0; k < n; k++) part.tri(back, bids[k], bids[k + 1]);
  part.tri(back, bids[n], bids[0]);

  // Double wishbones, upright and coil-over, seen between the spokes.
  const hub = [hubX, a.y, a.z];
  const arm = (y, spread, tip) => {
    for (const s of [-1, 1]) tube(metal, [V(inner - 0.02, y + 0.01, a.z + s * spread), V(hub[0] + 0.02, tip, a.z)], 0.012, 8, { ao: 0.6 });
  };
  arm(0.225, 0.17, 0.215);
  arm(0.475, 0.13, 0.485);
  box(metal, 0.035, 0.29, 0.07, place(hub[0] + 0.02, a.y, a.z), 0.006, 0.6);
  tube(metal, [V(inner + 0.02, 0.60, a.z + 0.05), V(hub[0] - 0.02, 0.25, a.z + 0.05)], 0.018, 10, { ao: 0.6 });
  if (q < 1) return;
  const coil = [];
  for (let k = 0; k <= 60; k++) {
    const u = k / 60, w = u * Math.PI * 2 * 6;
    coil.push(V(lerp(inner + 0.03, hub[0] - 0.05, u) + Math.cos(w) * 0.032, lerp(0.585, 0.36, u), a.z + 0.05 + Math.sin(w) * 0.032));
  }
  tube(metal, coil, 0.0055, 5, { ao: 0.7 });
}

const wellZ = (a, floor) => a.r * Math.cos(Math.asin((a.y - floor) * 0.62 / a.r)) + 0.012;

// arches: front and rear; wells: how far in they go; row: the belt row of the edge
export function floorPan({ beltAt, beltV, NU }, part, arches, { wells = [0.50, 0.47], end = -1.5, floor = FLOOR, row = NU - 1 } = {}) {
  const p = pt();
  const edge = (z) => beltAt(row, beltV(row, { z }), p).x;
  const nose = beltAt(row, 0, p).z - 0.002;
  const wf = wellZ(arches[0], floor), wr = wellZ(arches[1], floor);
  const cuts = [];
  for (let k = 0; k <= 10; k++) { // nose, where the edge curves round
    const v = lerp(0, 4.6, k / 10);
    beltAt(row, v, p);
    cuts.push([Math.min(p.z, nose), p.x]);
  }
  const zs = (a, b, n, f) => { for (let k = 0; k <= n; k++) { const z = lerp(a, b, k / n); cuts.push([z, f ?? edge(z)]); } };
  zs(1.9, arches[0].z + wf, 2);
  zs(arches[0].z + wf, arches[0].z - wf, 1, wells[0]);
  zs(arches[0].z - wf, arches[1].z + wr, 12);
  zs(arches[1].z + wr, end, 1, wells[1]);
  const ids = cuts.map(([z, x]) => [part.vert(0, floor, z, 0, -1, 0, 0, z, 0.35), part.vert(x, floor, z, 0, -1, 0, x, z, 0.35)]);
  for (let k = 1; k < ids.length; k++) {
    const [a, b] = ids[k - 1], [c, d] = ids[k];
    part.quad(a, c, d, b);
  }
}
