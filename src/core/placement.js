// Shared register of what stands where, so buildings, boats, trees and people
// built by different departments never overlap. Axis: yaw about +Y.
const CELL = 16;

export function createPlacement(world) {
  const grid = new Map();
  const key = (i, j) => i * 73856093 ^ j * 19349663;
  const spots = [];
  const walkways = [];

  const boxesNear = (x, z, r, visit) => {
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) {
      for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
        const cell = grid.get(key(i, j));
        if (cell) for (const box of cell) if (visit(box)) return true;
      }
    }
    return false;
  };

  return {
    // Things people use: { kind, x, y, z, yaw }. Kinds: shop, bench, quay, boat,
    // market, shrine, busstop, stairs, window, cat, perch.
    spots,
    // Where people walk: { points: [{x, y, z}, ...], width, kind: 'footway'|'lane'|'quay'|'steps' }.
    walkways,

    // Footprint { x, z, hx, hz, yaw, kind }: half extents along the box's own axes.
    claim(box) {
      const r = Math.hypot(box.hx, box.hz);
      for (let i = Math.floor((box.x - r) / CELL); i <= Math.floor((box.x + r) / CELL); i++) {
        for (let j = Math.floor((box.z - r) / CELL); j <= Math.floor((box.z + r) / CELL); j++) {
          const k = key(i, j);
          if (!grid.has(k)) grid.set(k, []);
          grid.get(k).push(box);
        }
      }
      return box;
    },

    // True when a circle clears every claimed footprint and the road itself.
    isFree(x, z, radius, roadMargin = 1) {
      if (world?.isRoad(x, z, roadMargin + radius)) return false;
      return !boxesNear(x, z, radius, (box) => {
        const c = Math.cos(box.yaw ?? 0), s = Math.sin(box.yaw ?? 0);
        const dx = x - box.x, dz = z - box.z;
        const lx = Math.max(Math.abs(c * dx - s * dz) - box.hx, 0);
        const lz = Math.max(Math.abs(s * dx + c * dz) - box.hz, 0);
        return lx * lx + lz * lz < radius * radius;
      });
    },
  };
}
