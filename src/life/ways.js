// Where people walk: the walkways left by town and harbour, plus footways worked
// out from the road itself, joined into one graph. Nodes lie a few metres apart.
import * as THREE from 'three';
import { clamp } from '../core/math.js';
import { CROSSINGS, CROSSING_LENGTH } from '../world/roadMarks.js';

const STEP = 3;

export function createWays(ctx) {
  const { world, track, placement } = ctx;
  const nodes = [], boxes = [], ground = { height: 0, normal: new THREE.Vector3(), surface: '' }, at = {};
  const heightAt = (x, z, y) => world.ground(x, z, y, ground).height;

  const solid = (x, y, z, r) => {
    const n = world.colliders.query(x, z, r + 0.2, boxes);
    for (let i = 0; i < n; i++) {
      const b = boxes[i];
      if (b.cy + b.hy < y + 0.25 || b.cy - b.hy > y + 1.7) continue;
      const c = Math.cos(b.yaw), s = Math.sin(b.yaw), dx = x - b.cx, dz = z - b.cz;
      const lx = Math.max(Math.abs(c * dx - s * dz) - b.hx, 0), lz = Math.max(Math.abs(s * dx + c * dz) - b.hz, 0);
      if (lx * lx + lz * lz < r * r) return true;
    }
    return false;
  };

  const add = (x, y, z, room, way) => { nodes.push({ id: nodes.length, x, y, z, room, way, links: [], gate: null }); return nodes[nodes.length - 1]; };
  const join = (a, b, gate = null) => {
    if (a === b || a.links.some((l) => l.to === b)) return;
    const length = Math.max(0.01, Math.hypot(a.x - b.x, a.z - b.z));
    a.links.push({ to: b, length, gate }); b.links.push({ to: a, length, gate });
  };

  // A line of points already known to be walkable, resampled.
  const lay = (points, width, way) => {
    let last = null;
    for (let i = 0; i + 1 < points.length; i++) {
      const a = points[i], b = points[i + 1], l = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.round(l / STEP));
      for (let k = i ? 1 : 0; k <= n; k++) {
        const t = k / n, node = add(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t, clamp(width / 2 - 0.35, 0.05, 1.2), way);
        if (last) join(last, node);
        last = node;
      }
    }
  };
  placement?.walkways.forEach((w, i) => lay(w.points, w.width ?? 1.4, `${w.kind ?? 'way'}${i}`));
  const given = nodes.length;

  // Beside the road at arc length s; side +1 is the left. Nudged clear of whatever stands there.
  const beside = (s, side, wish, room, way, y0) => {
    track.sample(s, at);
    const hw = track.widthAt(s) / 2;
    for (const more of [0, 0.35, -0.35, 0.7, -0.6, 1.05]) {
      const d = side * (hw + wish + more), x = at.pos.x - at.right.x * d, z = at.pos.z - at.right.z * d;
      if (wish + more < 0.55) continue;
      const y = heightAt(x, z, at.pos.y);
      if (Math.abs(y - (y0 ?? at.pos.y)) > (y0 === undefined ? 0.6 : 0.35)) continue;
      if (placement && !placement.isFree(x, z, 0.32, 0.1)) continue;
      if (solid(x, y, z, 0.32)) continue;
      return add(x, y, z, room, way);
    }
    return null;
  };
  const along = (from, to, side, wish, room, way) => {
    let last = null, misses = 0;
    const L = track.length, span = (to - from + L) % L, n = Math.round(span / STEP);
    for (let i = 0; i <= n; i++) {
      const node = beside((from + (span * i) / n) % L, side, wish, room, way, last?.y);
      if (!node) { misses++; if (misses > 1) last = null; continue; }
      // A step round one obstacle is fine; the straight line must be clear too.
      if (last && Math.hypot(node.x - last.x, node.z - last.z) < STEP * 2.6 && !solid((node.x + last.x) / 2, node.y, (node.z + last.z) / 2, 0.28)) join(last, node);
      node.s = (from + (span * i) / n) % L;
      node.side = side;
      last = node; misses = 0;
    }
  };
  along(4482, 780, 1, 1.75, 0.75, 'footway');
  along(806, 1284, 1, 1.15, 0.3, 'villageLeft');
  along(806, 1164, -1, 1.15, 0.3, 'villageRight');
  if (!nodes.slice(0, given).some((n) => n.way.startsWith('quay'))) {
    const { edgeZ, deckY, x0, x1 } = world.quay;
    for (const z of [edgeZ - 3.2, 610.4]) {
      let last = null;
      for (let x = x0 + 12; x < x1 - 8; x += STEP) {
        if (placement && !placement.isFree(x, z, 0.35, 0.2) || solid(x, deckY, z, 0.35)) { last = null; continue; }
        const node = add(x, deckY, z, 0.5, 'quay');
        if (last) join(last, node);
        last = node;
      }
    }
  }

  const near = (x, z, y, reach, ok) => {
    let best = null, d = reach;
    for (const n of nodes) {
      const dx = n.x - x, dz = n.z - z, q = Math.sqrt(dx * dx + dz * dz);
      if (q < d && Math.abs(n.y - y) < 0.9 && (!ok || ok(n))) { d = q; best = n; }
    }
    return best;
  };
  const clear = (a, b) => {
    const l = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(l / 0.6);
    for (let i = 1; i < n; i++) {
      const t = i / n, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t, y = a.y + (b.y - a.y) * t;
      if (solid(x, y, z, 0.25) || world.isRoad(x, z, 0.2)) return false;
    }
    return true;
  };

  // Loose ends reach for the nearest other way.
  for (const n of [...nodes]) {
    if (n.links.length > 1) continue;
    const other = near(n.x, n.z, n.y, 5, (m) => m.way !== n.way && clear(n, m));
    if (other) join(n, other);
  }

  // Zebra crossings: a kerb node on each side and the way across between them.
  const crossings = CROSSINGS.map((s0) => {
    const s = s0 + CROSSING_LENGTH / 2, hw = track.widthAt(s) / 2, gate = { s, s0, hw, waiting: 0, walking: 0, ends: [] };
    for (const side of [1, -1]) {
      track.sample(s, at);
      const d = side * (hw + 0.75), x = at.pos.x - at.right.x * d, z = at.pos.z - at.right.z * d, y = heightAt(x, z, at.pos.y);
      if (Math.abs(y - at.pos.y) > 0.7 || solid(x, y, z, 0.25)) continue;
      const kerb = add(x, y, z, 0.5, `kerb${s0}`);
      kerb.gate = gate;
      const tries = nodes.map((m) => [Math.hypot(m.x - x, m.z - z), m])
        .filter(([l, m]) => l < 32 && m !== kerb && !m.gate && !world.isRoad(m.x, m.z, 0.1) && Math.sign(track.project(m, s).lateral) === side).sort((a, b) => a[0] - b[0]);
      const hit = tries.find(([, m]) => Math.abs(m.y - y) < 0.9 && clear(kerb, m));
      if (hit) { join(kerb, hit[1]); gate.ends.push(kerb); }
    }
    if (gate.ends.length === 2) join(gate.ends[0], gate.ends[1], gate);
    return gate;
  }).filter((g) => g.ends.length === 2);

  // Only the large connected parts are worth walking on.
  const part = new Map();
  let parts = 0;
  for (const n of nodes) {
    if (part.has(n)) continue;
    const list = [n];
    part.set(n, parts);
    for (let i = 0; i < list.length; i++) for (const l of list[i].links) if (!part.has(l.to)) { part.set(l.to, parts); list.push(l.to); }
    for (const m of list) m.size = list.length;
    parts++;
  }
  const open = nodes.filter((n) => n.size >= 6);
  return { nodes, open, crossings, solid, heightAt, near: (x, z, y, reach, ok) => near(x, z, y, reach, ok ?? ((n) => n.size >= 6)), stats: { nodes: nodes.length, open: open.length, given, crossings: crossings.length } };
}
