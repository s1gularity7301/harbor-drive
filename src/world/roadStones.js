// Stones half sunk in the open slopes beside the road and over the tunnel portals,
// mostly where the turf has slipped. The same rock as the cuts, in the colour of its beds.
import { hash2 } from '../core/math.js';
import { HARD } from './roadMesher.js';
import { LEFT, RIGHT } from './trackProfile.js';

const TINTS = [[1, 0.97, 0.9], [0.9, 0.87, 0.82], [1.06, 0.95, 0.8]], MOSS = [0.62, 0.7, 0.36];

export function buildStones({ plan, track, profile, field, stations, meshers }) {
  if (plan.cheap) return;
  const { tunnel, bridge } = profile, { info } = field;

  // A lump of rock: two crooked rings and a tilted top. `r` is half its length.
  function stone(m, x, y, z, r, seed) {
    const yaw = 6.283 * hash2(seed, 3), long = 0.62 + 0.3 * hash2(seed, 4), high = r * (0.5 + 0.5 * hash2(seed, 5)), lean = 0.5 * (hash2(seed, 6) - 0.5);
    const c = Math.cos(yaw), s = Math.sin(yaw), tint = TINTS[Math.floor(hash2(seed, 8) * 3)];
    const ring = (h, wide, k) => Array.from({ length: 6 }, (_, i) => {
      const a = ((i + 0.55 * (hash2(seed + i, k) - 0.5)) / 6) * Math.PI * 2, q = r * wide * (0.78 + 0.42 * hash2(seed - i, k + 9));
      const u = Math.cos(a) * q, v = Math.sin(a) * q * long;
      return [x + u * c - v * s, y + high * h * (1 + lean * Math.cos(a)) + 0.12 * r * (hash2(seed + i, k + 20) - 0.5), z + u * s + v * c];
    });
    const foot = ring(-0.7, 1.12, 1), waist = ring(0.42, 1, 2), top = ring(1, 0.6, 3);
    m.style(HARD.rock, tint);
    for (let i = 0; i < 6; i++) {
      const j = (i + 1) % 6;
      m.face(foot[j], foot[i], waist[i], waist[j]);
      m.face(waist[j], waist[i], top[i], top[j]);
    }
    if (hash2(seed, 12) < 0.45) m.style(HARD.rock, MOSS);
    m.face(top[3], top[2], top[1], top[0]);
    m.face(top[0], top[5], top[4], top[3]);
  }

  // Where a stone may sit: the drawn ground cuts corners, so on the lower of here and round
  // about, and nowhere near an edge.
  const seat = (x, z, y) => {
    let sum = 0, least = y;
    for (const [a, b] of [[1.7, 0], [-1.7, 0], [0, 1.7], [0, -1.7], [2.6, 2.6], [-2.6, 2.6], [2.6, -2.6], [-2.6, -2.6]]) { const h = field.height(x + a, z + b); sum += h; least = Math.min(least, h); }
    return least < y - 2.2 ? null : Math.min(y, sum / 8) - 0.08;
  };
  const lay = (s, x, z, y, chance, seed, deeper = 0) => {
    const luck = hash2(seed, 1);
    if (y < 2.4 || info.cut > 0.3 || info.canopy > 0.1 || info.terrace > 0.2 || luck > chance + 0.85 * info.scar) return;
    const m = meshers.for(stations.chunkAt(s)).only('near'), r = 0.28 + 0.95 * hash2(seed, 2) ** 2.6;
    // A big one seldom lies alone.
    for (let k = 0; k < (r > 0.62 ? 3 : 1); k++) {
      const a = 6.283 * hash2(seed, 30 + k), q = k && r * 1.6, u = x + Math.cos(a) * q, v = z + Math.sin(a) * q, h = seat(u, v, k ? field.height(u, v) : y);
      if (h !== null) stone(m, u, h - deeper, v, k ? r * (0.25 + 0.2 * hash2(seed, 40 + k)) : r, seed + k * 501);
    }
    m.only();
  };

  for (const side of [LEFT, RIGHT]) for (let s = 1430, i = 0; s < 4060; s += 3.2, i++) {
    if (s > tunnel.s0 - 4 && s < tunnel.s1 + 4) continue;
    if (side === RIGHT && s > 3360 && s < 3385) continue; // the rim of the inlet is broken away here
    const seed = i * 7 + side * 40009;
    if (hash2(seed, 1) > 0.97) continue;
    const st = stations.station(s), near = Math.max(profile.valueAt('shelf', side, s) + 2.5, stations.crest(st, side, 2) + 1.5);
    const d = near + 34 * hash2(seed, 0) ** 1.5, [x, y, z] = stations.beside(st, side, d);
    // On the inside of a bend that may be beside another piece of road.
    const back = track.locate(x, z, -1);
    if (Math.abs(Math.abs(back.l) - back.hw - d) > 2 || (back.s > bridge.s0 - 10 && back.s < bridge.s1 + 10)) continue;
    lay(s, x, z, y, 0.12, seed);
  }
  for (const [from, dir] of [[tunnel.s0, 1], [tunnel.s1, -1]]) for (let i = 0; i < 34; i++) {
    const seed = 90001 + i * 11 + dir, s = from + dir * (2.2 + 30 * hash2(seed, 0)), st = stations.station(s), l = 44 * (hash2(seed, 7) - 0.5);
    const x = st.x + st.lx * l, z = st.z + st.lz * l;
    lay(from - dir, x, z, field.height(x, z), 0.3, seed, 0.3);
  }
}
