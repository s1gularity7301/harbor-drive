// Small things that every tier shows beside the road: the paved strip or covered drain
// at the foot of a wall, the plates on the walls, and the sign that names the bay.
import { HARD } from './roadMesher.js';
import { SIGN } from './roadTextures.js';
import { LEFT, RIGHT } from './trackProfile.js';
import { buildWallWorks } from './roadWallWorks.js';

// Plates on retaining walls: side, place, sign, half width, half height, metres above the road.
const PLATES = [[LEFT, 2428, 'port', 0.7, 0.36, 2.1], [LEFT, 2834, 'height', 0.45, 0.24, 1.75]];
const BAY = { s: 4052, side: RIGHT, beyond: 2.0, half: 1.25, tall: 0.43, foot: 1.9 };

export function buildFittings(parts) {
  const { field, profile, stations, meshers, plan } = parts;
  if (!plan.cheap) buildWallWorks(parts);
  for (const side of [LEFT, RIGHT]) for (const { s0, s1, kind } of profile.vergeRuns(side)) {
    if (kind !== 'bare' && kind !== 'drain') continue;
    for (const chunk of stations.chunks) {
      if (chunk.kind !== 'open') continue;
      const rows = chunk.stations.filter((st) => st.s >= s0 - 0.01 && st.s <= s1 + 0.01);
      if (rows.length < 2) continue;
      const m = meshers.for(chunk);
      const line = (d, lift, tint, layer, v) => rows.map((st) => {
        const p = stations.beside(st, side, d(st));
        return m.style(layer, tint).vertex(p[0], p[1] + lift, p[2], 0, 1, 0, layer === HARD.lid ? v : st.s, layer === HARD.lid ? st.s : v);
      });
      const inner = (st) => field.readStrip(side, st.at.i, st.at.f).width + 0.01, outer = (st) => Math.max(inner(st) + 0.06, profile.valueAt('shelf', side, st.s) - 0.03);
      const grey = [0.74, 0.73, 0.69], flip = side === LEFT;
      const lay = (from, to, lift, tint, layer, width) => m.ribbon(line(from, lift, tint, layer, 0), line(to, lift, tint, layer, width), rows, flip);
      if (kind === 'bare') lay(inner, outer, 0.03, grey, HARD.concrete, 1.3);
      else {
        const lip = (st) => Math.max(inner(st), outer(st) - 0.62);
        lay(lip, outer, 0.045, [0.86, 0.86, 0.83], HARD.lid, 0.45);
      }
    }
  }

  const board = (m, [x, y, z], nx, nz, w, h, [u0, v0, u1, v1]) => {
    const rx = nz, rz = -nx;
    m.style(HARD.signs, null, 0.32).face([x - rx * w, y - h, z - rz * w], [x + rx * w, y - h, z + rz * w], [x + rx * w, y + h, z + rz * w], [x - rx * w, y + h, z - rz * w], [u0, u1], [v0, v1]);
    // The back a finger behind the front: in one plane it showed through the sign.
    x -= nx * 0.012; z -= nz * 0.012;
    m.style(HARD.steel, [0.6, 0.6, 0.6]).face([x + rx * w, y - h, z + rz * w], [x - rx * w, y - h, z - rz * w], [x - rx * w, y + h, z - rz * w], [x + rx * w, y + h, z + rz * w]);
  };
  for (const [side, s, sign, w, h, up] of PLATES) {
    const st = stations.station(s), k = side === LEFT ? 1 : -1, l = k * (st.hw + profile.valueAt('shelf', side, s) - 0.17 + up / 9);
    board(meshers.for(stations.chunkAt(s)).only('near'), [st.x + st.lx * l, st.y + up, st.z + st.lz * l], -st.lx * k, -st.lz * k, w, h, SIGN[sign]);
    meshers.for(stations.chunkAt(s)).only();
  }
  {
    const st = stations.station(BAY.s), k = BAY.side === LEFT ? 1 : -1, m = meshers.for(stations.chunkAt(BAY.s)), foot = stations.beside(st, BAY.side, BAY.beyond)[1] - 0.2, l = k * (st.hw + BAY.beyond);
    const y = st.y + BAY.foot + BAY.tall;
    m.casts();
    for (const o of [-0.8, 0.8]) m.style(HARD.steel, [0.66, 0.67, 0.67]).box([st.x + st.lx * (l + o) + st.hx * 0.05, (foot + y + BAY.tall) / 2, st.z + st.lz * (l + o) + st.hz * 0.05], [st.lx, 0, st.lz], [0, 1, 0], [st.hx, 0, st.hz], 0.035, (y + BAY.tall - foot) / 2, 0.035, 'b');
    board(m, [st.x + st.lx * l, y, st.z + st.lz * l], -st.hx, -st.hz, BAY.half, BAY.tall, SIGN.bay);
    m.casts(false);
  }
}
