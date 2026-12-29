// Which parts of the world hide behind a hill. What can be seen from every stretch of the
// course is worked out by a worker while the game loads and the title is up; until a
// stretch is known, and away from the road, everything is shown.
import { CELL, findSeen, N, X0, Z0 } from './roadSightLines.js';

const SPAN = 12, SAMPLE = 32;
const SLICE = 1; // ms per frame, where there is no worker

export function createSight({ track, tunnel, heightAt, least = 0 }) {
  const parts = [], count = Math.ceil(track.length / SPAN), seen = [];
  let last = null, worker = null, slices = null;
  // What lies inside the tunnel is seen when a mouth of it is.
  const axis = [], mouths = [];
  for (let s = tunnel.s0 + 1; s < tunnel.s1; s += 6) { const { pos } = track.sample(s, {}); axis.push(pos.x, pos.y, pos.z); }
  for (const s of [tunnel.s0 - 8, tunnel.s1 + 8]) { const { pos } = track.sample(s, {}); mouths.push(pos.x, pos.y + 5, pos.z); }
  const inside = (x, y, z) => { for (let i = 0; i < axis.length; i += 3) if (Math.hypot(axis[i] - x, axis[i + 2] - z) < 8.5 && y < axis[i + 1] + 7.6) return true; return false; };

  // Lowest ground in each square, so that no hill counts for more than it is.
  function map() {
    const land = new Float32Array(N * N), row = N + 1, corner = new Float32Array(row * row);
    for (let r = 0; r < row; r++) for (let c = 0; c < row; c++) corner[r * row + c] = heightAt(X0 + c * CELL, Z0 + r * CELL);
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) land[r * N + c] = Math.min(corner[r * row + c], corner[r * row + c + 1], corner[(r + 1) * row + c], corner[(r + 1) * row + c + 1]) - 0.5;
    return land;
  }

  // The highest point of a part in every square of 32 m stands for the rest.
  function add(mesh) {
    const { array } = mesh.geometry.attributes.position, tops = new Map();
    for (let i = 0; i < array.length; i += 3) {
      const key = Math.floor(array[i] / SAMPLE) * 4096 + Math.floor(array[i + 2] / SAMPLE), k = tops.get(key);
      if (k === undefined || array[k + 1] < array[i + 1]) tops.set(key, i);
    }
    const points = [];
    let bore = false;
    for (const i of tops.values()) if (inside(array[i], array[i + 1], array[i + 2])) bore = true; else points.push(array[i], array[i + 1] + 3, array[i + 2]);
    if (bore) points.push(...mouths);
    parts.push({ mesh, points, centre: mesh.geometry.boundingSphere.center, radius: mesh.geometry.boundingSphere.radius });
  }

  // Where the eyes are on stretch k: 5 m to either side of its middle.
  function span(k) {
    const s = Math.min(k * SPAN + SPAN / 2, track.length - 0.1), { pos: { x, y, z }, tangent } = track.sample(s, {});
    if (s <= tunnel.s0 || s >= tunnel.s1) {
      const q = 5 / Math.hypot(tangent.x, tangent.z);
      return { x, y: y + 5, z, eyes: [x + tangent.z * q, z - tangent.x * q, x - tangent.z * q, z + tangent.x * q] };
    }
    const open = [], spot = {};
    for (const [mouth, beyond] of [[tunnel.s0, -SPAN], [tunnel.s1, SPAN]]) {
      const b = track.sample(mouth, {}).pos, run = Math.hypot(b.x - x, b.z - z);
      let bow = 0;
      for (let q = Math.min(s, mouth); q < Math.max(s, mouth); q += 10) { track.sample(q, spot); bow = Math.max(bow, Math.abs((spot.pos.x - x) * (b.z - z) - (spot.pos.z - z) * (b.x - x)) / run); }
      if (bow < 9) open.push(Math.floor((mouth + beyond) / SPAN));
    }
    return { x, z, mouths: open };
  }

  // Once all parts are added.
  function begin() {
    const starts = [0], points = [];
    for (const part of parts) { points.push(...part.points); starts.push(points.length); delete part.points; }
    const data = {
      land: map(), spans: Array.from({ length: count }, (_, k) => span(k)), points: new Float32Array(points), starts: Uint32Array.from(starts),
      spheres: Float32Array.from(parts.flatMap(({ centre, radius }) => [centre.x, centre.z, radius])),
      order: Array.from({ length: count }, (_, i) => (i + count - 3) % count), // from just behind the start
    };
    const alone = () => { stop(); slices = findSeen(data, data.order.filter((k) => !seen[k])); };
    if (typeof Worker === 'undefined') { alone(); return; }
    let missing = count;
    worker = new Worker(new URL('./roadSightWorker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data: { k, out } }) => { seen[k] = out; if (!--missing) stop(); };
    worker.onerror = alone;
    worker.postMessage(data);
  }
  function stop() { worker?.terminate(); worker = slices = null; }
  function advance() {
    for (const end = performance.now() + SLICE; performance.now() < end;) {
      const { done, value } = slices.next();
      if (done) { slices = null; return; }
      if (value) seen[value.k] = value.out;
    }
  }
  const all = () => { for (const p of parts) p.mesh.visible = true; };

  return {
    add, begin, dispose: stop,
    // Share of the course that is known.
    ready: () => { let n = 0; for (let k = 0; k < count; k++) if (seen[k]) n++; return n / count; },
    // x, y, z is where the picture was taken from last, one frame ago.
    update({ 12: x, 13: y, 14: z }) {
      if (slices) advance();
      const jumped = !last || Math.hypot(x - last.x, z - last.z) > 9;
      last ??= { x, z };
      last.x = x; last.z = z;
      const here = track.locate(x, z, -1);
      if (jumped || Math.abs(here.l) > 13 || y - here.y > 5.5) { all(); return; }
      const k = Math.floor(here.s / SPAN), a = seen[(k + count - 1) % count], b = seen[k % count], c = seen[(k + 1) % count];
      if (!a || !b || !c) { all(); return; }
      for (let i = 0; i < parts.length; i++) {
        const { mesh, centre, radius } = parts[i];
        mesh.visible = !!(a[i] || b[i] || c[i]) || (least > 0 && Math.hypot(centre.x - x, centre.z - z) - radius < least);
      }
    },
  };
}
