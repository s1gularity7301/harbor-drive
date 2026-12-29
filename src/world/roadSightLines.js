// Which parts of the world can be seen from each stretch of the course, by following
// lines of sight over a coarse map of the land. Plain numbers in, plain numbers out, so
// that a worker can do it.
export const CELL = 16, X0 = -1400, Z0 = -1400, N = 200; // map: 3.2 km square around the course

// land     lowest ground in each square of the map
// spheres  x, z, radius of every part; its points are points[starts[i]] to points[starts[i + 1]]
// spans    { x, y, z, eyes: [x, z, x, z] }, or inside the tunnel { x, z, mouths: [span, ...] }
// Yields { k, out } for each span in `order`, out[i] being 1 where part i is seen, and
// null in between, about every tenth of a millisecond.
export function* findSeen({ land, spans, spheres, starts, points }, order) {
  const count = starts.length - 1, done = [];
  function blocked(ex, ey, ez, x, y, z) {
    const dx = x - ex, dy = y - ey, dz = z - ez, steps = Math.floor(Math.hypot(dx, dz) / 12);
    for (let i = 2; i < steps - 1; i++) {
      const t = i / steps, c = Math.floor((ex + dx * t - X0) / CELL), r = Math.floor((ez + dz * t - Z0) / CELL);
      if (c >= 0 && r >= 0 && c < N && r < N && land[r * N + c] > ey + dy * t) return true;
    }
    return false;
  }
  function visible(i, y, eyes) {
    for (let j = starts[i]; j < starts[i + 1]; j += 3) for (let e = 0; e < 4; e += 2) if (!blocked(eyes[e], y, eyes[e + 1], points[j], points[j + 1], points[j + 2])) return 1;
    return 0;
  }
  function* look(k) {
    if (done[k]) return done[k];
    const { x, y, z, eyes, mouths } = spans[k], out = new Uint8Array(count);
    for (let i = 0; i < count; i++) {
      const near = Math.hypot(spheres[i * 3] - x, spheres[i * 3 + 1] - z) - spheres[i * 3 + 2];
      if (near < (mouths ? 0 : 40)) out[i] = 1;
      else if (!mouths) { out[i] = visible(i, y, eyes); yield null; }
    }
    // From inside the tunnel the world is what shows through a mouth that is in sight.
    if (mouths) for (const mouth of mouths) { const beyond = yield* look(mouth); for (let i = 0; i < count; i++) out[i] |= beyond[i]; }
    return (done[k] = out);
  }
  for (const k of order) yield { k, out: yield* look(k) };
}
