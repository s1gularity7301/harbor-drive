// Static oriented boxes in a uniform grid. Yaw turns the box about +y so that
// its local +z points along (sin yaw, 0, cos yaw); hx is across, hz along.
const CELL = 16;
const SPAN = 1024; // cells per axis, centred on the origin: 16 km
const clampCell = (v) => (v < 0 ? 0 : v >= SPAN ? SPAN - 1 : v);
const cellOf = (v) => clampCell(Math.floor(v / CELL) + SPAN / 2);

export function createColliders() {
  const cells = new Map(), all = [];
  let stamp = 0;

  const eachCell = (box, fn) => {
    const c = Math.abs(Math.cos(box.yaw)), s = Math.abs(Math.sin(box.yaw));
    const ex = c * box.hx + s * box.hz, ez = s * box.hx + c * box.hz;
    for (let i = cellOf(box.cx - ex); i <= cellOf(box.cx + ex); i++) {
      for (let j = cellOf(box.cz - ez); j <= cellOf(box.cz + ez); j++) fn(i * SPAN + j);
    }
  };

  return {
    all,
    add(box) {
      box.yaw ??= 0;
      box.kind ??= 'prop';
      box.dynamic ??= false;
      // Bookkeeping for query(), kept out of the enumerable fields.
      Object.defineProperty(box, '_seen', { value: 0, writable: true });
      Object.defineProperty(box, '_reach', { value: Math.hypot(box.hx, box.hz), writable: true });
      all.push(box);
      eachCell(box, (k) => {
        const list = cells.get(k);
        if (list) list.push(box); else cells.set(k, [box]);
      });
      return box;
    },
    remove(box) {
      const at = all.indexOf(box);
      if (at < 0) return false;
      all.splice(at, 1);
      eachCell(box, (k) => {
        const list = cells.get(k), i = list ? list.indexOf(box) : -1;
        if (i >= 0) list.splice(i, 1);
      });
      return true;
    },
    // Boxes whose footprint may touch the circle. Fills `out` and returns the count.
    query(x, z, r, out) {
      const c0 = cellOf(x - r), c1 = cellOf(x + r), r0 = cellOf(z - r), r1 = cellOf(z + r);
      let n = 0;
      stamp++;
      for (let c = c0; c <= c1; c++) {
        for (let q = r0; q <= r1; q++) {
          const list = cells.get(c * SPAN + q);
          if (list === undefined) continue;
          for (let i = 0; i < list.length; i++) {
            const box = list[i];
            if (box._seen === stamp) continue;
            box._seen = stamp;
            const dx = box.cx - x, dz = box.cz - z, reach = r + box._reach;
            if (dx * dx + dz * dz <= reach * reach) out[n++] = box;
          }
        }
      }
      if (out.length > n) out.length = n;
      return n;
    },
  };
}
