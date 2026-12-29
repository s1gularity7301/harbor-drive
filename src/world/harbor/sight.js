// What the hills hide. From the bridge and the mountain road the quay lies inside the
// picture but behind a headland, and drawing it there would be for nothing. The quay is
// watched in cells along x, a few per frame; the boathouses are one more cell.
const CELL = 42, X0 = -500, CELLS = 20, TOP = 17, STEP = 13;

// Is the straight line from the eye to a point cut by the ground?
function cut(height, eye, x, y, z) {
  const dx = x - eye.x, dy = y - eye.y, dz = z - eye.z, d = Math.hypot(dx, dz);
  if (d < 70) return false;
  const step = STEP / d, end = 1 - 24 / d;
  for (let t = step; t < end; t += step) if (height(eye.x + dx * t, eye.z + dz * t) > eye.y + dy * t + 1.5) return true;
  return false;
}

export function createSight(world, spots) {
  const height = world?.terrainHeight, count = CELLS + spots.length, seen = new Uint8Array(count).fill(1);
  const eye = { x: 1e9, y: 0, z: 0 };
  let next = 0, version = 0;
  const look = (i) => {
    let open = false;
    if (i >= CELLS) open = spots[i - CELLS].some(([x, y, z]) => !cut(height, eye, x, y, z));
    else for (const x of [0.05, 0.5, 0.95]) for (const z of [612, 646]) if (!open && !cut(height, eye, X0 + (i + x) * CELL, TOP, z)) open = true;
    if (seen[i] !== +open) { seen[i] = +open; version++; }
  };
  return {
    // Changes whenever something came into sight or went out of it.
    get version() { return version; },
    update(p) {
      if (!height) return;
      const jump = Math.hypot(p.x - eye.x, p.z - eye.z) > 45;
      eye.x = p.x; eye.y = p.y; eye.z = p.z;
      if (jump) for (let i = 0; i < count; i++) look(i); else for (let q = 0; q < 2; q++) { look(next); next = (next + 1) % count; }
    },
    quay(x0, x1 = x0) {
      const a = Math.max(0, Math.min(CELLS - 1, Math.floor((x0 - X0) / CELL))), b = Math.max(0, Math.min(CELLS - 1, Math.floor((x1 - 0.01 - X0) / CELL)));
      for (let i = a; i <= b; i++) if (seen[i]) return true;
      return false;
    },
    spot: (i) => seen[CELLS + i] === 1,
  };
}
