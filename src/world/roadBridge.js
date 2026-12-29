// The sea bridge (concrete deck on painted steel girders) and the harbour quay
// (deck slab, coping, wall face).
import { CAST, HARD, below } from './roadMesher.js';
import { SIGN } from './roadTextures.js';
import { LAMP, addLamp } from '../fx/lamps.js';
import { BRIDGE, LEFT, QUAY, RIGHT } from './trackProfile.js';
import { DECK_TILE } from './harbor/deck.js';

// Railing: a slim handrail and three cables, so that the bay shows through it. Heights
// above the road's edge and half thicknesses. Lamps stand on the open-sea side only.
export const RAILS = [[1.06, 0.028], [0.86, 0.008], [0.66, 0.008], [0.46, 0.008]], RAIL_POST = { gap: 4, half: 0.014, deep: 0.045 };
export const BRIDGE_LAMP = { gap: 25, side: RIGHT, height: 5.6 };
export const bridgeLamp = (st, l, y) => addLamp({ x: st.x + st.lx * l, y: y + BRIDGE_LAMP.height - 0.05, z: st.z + st.lz * l, color: LAMP.sodium, power: 80, reach: 21, glow: 0.5, glare: 7, sea: true });

const PAINT = [0.42, 0.6, 0.63], RAIL = [0.7, 0.74, 0.74], CONCRETE = [1.0, 0.99, 0.95], WALL = [0.98, 0.97, 0.92];

export function buildBridge(parts) {
  const { profile, stations, colliders, plan } = parts, { s0, s1 } = profile.bridge;
  if (!plan.cheap) drawBridge(parts); // else roadLite.js does

  // The railings stop a car.
  const n = Math.ceil((s1 - s0 + 2) / 5);
  for (let i = 0; i < n; i++) {
    const at = (k) => stations.station(s0 - 1 + ((s1 - s0 + 2) * k) / n), a = at(i), b = at(i + 1);
    for (const sign of [1, -1]) {
      const p = (st) => { const l = sign * (st.hw + BRIDGE.edge - 0.24); return [st.x + st.lx * l, st.y + sign * st.hw * st.tb, st.z + st.lz * l]; };
      const u = p(a), v = p(b);
      colliders.add({
        cx: (u[0] + v[0]) / 2, cy: (u[1] + v[1]) / 2 + 0.45, cz: (u[2] + v[2]) / 2, hx: 0.16, hy: 0.7 + Math.abs(u[1] - v[1]) / 2,
        hz: Math.hypot(v[0] - u[0], v[2] - u[2]) / 2 + 0.06, yaw: Math.atan2(v[0] - u[0], v[2] - u[2]), kind: 'barrier', dynamic: false,
      });
    }
  }
}

function drawBridge({ profile, stations, meshers, terrain }) {
  const { s0, s1 } = profile.bridge;
  const { edge, curb, depth, pierSpacing } = BRIDGE;

  for (const chunk of stations.chunks) {
    if (chunk.kind !== 'bridge') continue;
    const m = meshers.for(chunk);
    const rings = chunk.stations;

    // Closed section swept along the deck: [lateral beyond the edge, height, layer, tint].
    const sweep = (line, layer, tint, sides = [LEFT, RIGHT]) => {
      for (const side of sides) {
        const sign = side === LEFT ? 1 : -1;
        let previous = -1;
        m.style(layer, tint);
        for (const st of rings) {
          const start = m.count, e = st.y + sign * st.hw * st.tb;
          let run = 0;
          for (let i = 0; i + 1 < line.length; i++) {
            const [d0, h0] = line[i], [d1, h1] = line[i + 1], len = Math.hypot(d1 - d0, h1 - h0) || 1;
            const nl = (-(h1 - h0) / len) * sign, nh = (d1 - d0) / len;
            for (const [d, h, u] of [[d0, h0, run], [d1, h1, run + len]]) {
              const l = sign * (st.hw + d);
              m.vertex(st.x + st.lx * l, e + h, st.z + st.lz * l, st.lx * nl, nh, st.lz * nl, st.s, u);
            }
            run += len;
          }
          if (previous >= 0) {
            for (let k = 0; k < (line.length - 1) * 2; k += 2) {
              const a = previous + k, b = start + k;
              if (side === LEFT) m.quad(a, b, b + 1, a + 1); else m.quad(a, a + 1, b + 1, b);
            }
          }
          previous = start;
        }
      }
    };
    const hw = chunk.stations[0].hw;
    sweep([[0, 0], [0.1, -0.015], [0.13, curb], [edge, curb], [edge, -0.42], [edge - 0.12, -0.42], [edge - 0.12, -0.3], [-hw, -0.3]], HARD.concrete, CONCRETE);
    // Two plate girders with flanges, painted sea green.
    const g = -hw + 3.0;
    sweep([[g + 0.35, -0.3], [g + 0.35, -0.4], [g + 0.04, -0.4], [g + 0.04, -depth], [g + 0.4, -depth], [g + 0.4, -depth - 0.08],
      [g - 0.4, -depth - 0.08], [g - 0.4, -depth], [g - 0.04, -depth], [g - 0.04, -0.4], [g - 0.35, -0.4]], HARD.steel, PAINT);
    // Railing tubes.
    for (const [h, r] of RAILS) {
      const c = edge - 0.26;
      if (r < 0.02) m.only('near');
      sweep([[c - r, h - r], [c - r, h + r], [c + r, h + r], [c + r, h - r], [c - r, h - r]], HARD.steel, RAIL);
      m.only();
    }
    // Shadows of the deck, the girders and the rails, as plain strips.
    const on = (st, l, h) => [st.x + st.lx * l, st.y + l * st.tb + h, st.z + st.lz * l];
    const strip = (l0, h0, l1, h1) => {
      for (let i = 1; i < rings.length; i++) {
        const a = rings[i - 1], b = rings[i];
        m.screen(on(a, l0, h0), on(b, l0, h0), on(b, l1, h1), on(a, l1, h1));
      }
    };
    strip(-hw - edge, -0.3, hw + edge, -0.3);
    for (const sign of [1, -1]) {
      strip(sign * 3, -0.4, sign * 3, -depth - 0.08);
      strip(sign * (hw + edge), curb - 0.02, sign * (hw + edge), -0.42);
      for (const [h, r] of RAILS.slice(0, 1)) strip(sign * (hw + edge - 0.26), h - r, sign * (hw + edge - 0.26), h + r);
    }
  }

  // Railing posts, cross-frames and drainage outlets.
  for (let s = s0 + 0.7; s < s1 - 0.3; s += RAIL_POST.gap) {
    const st = stations.station(s), m = meshers.for(stations.chunkAt(s));
    const T = [st.hx, 0, st.hz];
    for (const sign of [1, -1]) {
      const l = sign * (st.hw + edge - 0.26), e = st.y + sign * st.hw * st.tb;
      m.style(HARD.steel, RAIL).box([st.x + st.lx * l, e + curb + 0.41, st.z + st.lz * l], [st.lx, 0, st.lz], [0, 1, 0], T, RAIL_POST.deep, 0.42, RAIL_POST.half, 'b');
      m.pole(st.x + st.lx * l, e + curb, st.z + st.lz * l, 0.035, 0.83);
    }
  }
  for (let s = s0 + 12; s < s1 - 6; s += BRIDGE_LAMP.gap) {
    const st = stations.station(s), m = meshers.for(stations.chunkAt(s)), sign = BRIDGE_LAMP.side === LEFT ? 1 : -1, l = sign * (st.hw + edge + 0.07), e = st.y + sign * st.hw * st.tb, T = [st.hx, 0, st.hz], X = [st.lx, 0, st.lz], Y = [0, 1, 0], H = BRIDGE_LAMP.height;
    m.style(HARD.steel, [0.5, 0.53, 0.54]).box([st.x + st.lx * l, e + H / 2 - 0.2, st.z + st.lz * l], X, Y, T, 0.045, H / 2 + 0.2, 0.045, 'b');
    const o = l - sign * 0.55; // the head reaches over the lane
    bridgeLamp(st, o, e);
    m.box([st.x + st.lx * o, e + H + 0.02, st.z + st.lz * o], X, Y, T, 0.62, 0.028, 0.075);
    m.pole(st.x + st.lx * l, e, st.z + st.lz * l, 0.045, H);
  }
  for (let s = s0 + 4; s < s1 - 3; s += 8) {
    const st = stations.station(s), m = meshers.for(stations.chunkAt(s)).style(HARD.steel, PAINT);
    m.box([st.x, st.y - depth + 0.55, st.z], [st.lx, 0, st.lz], [0, 1, 0], [st.hx, 0, st.hz], 3.0, 0.1, 0.09);
    m.box([st.x, st.y - 0.75, st.z], [st.lx, 0, st.lz], [0, 1, 0], [st.hx, 0, st.hz], 3.0, 0.1, 0.09);
    // Web stiffeners seen from the shore.
    for (const sign of [1, -1]) for (const q of [-4, -2, 0, 2]) {
      const w = stations.station(Math.min(s1 - 0.2, Math.max(s0 + 0.2, s + q))), l = sign * 3.13;
      m.box([w.x + w.lx * l, w.y - 0.4 - (depth - 0.4) / 2, w.z + w.lz * l], [w.lx, 0, w.lz], [0, 1, 0], [w.hx, 0, w.hz], 0.09, (depth - 0.4) / 2, 0.015, 'b');
    }
  }

  // Hammerhead piers down to footings in the water.
  for (let s = s0 + pierSpacing; s < s1 - 20; s += pierSpacing) {
    const st = stations.station(s), m = meshers.for(stations.chunkAt(s)).style(HARD.concrete, CONCRETE).casts();
    const X = [st.lx, 0, st.lz], Y = [0, 1, 0], Z = [st.hx, 0, st.hz];
    const top = st.y - depth - 0.12, bed = terrain.tileHeight(st.x, st.z);
    for (const l of [-3, 3]) m.box([st.x + st.lx * l, top - 0.02, st.z + st.lz * l], X, Y, Z, 0.45, 0.1, 0.45);
    m.box([st.x, top - 0.6, st.z], X, Y, Z, 4.7, 0.5, 1.0);
    m.box([st.x, top - 1.35, st.z], X, Y, Z, 3.3, 0.3, 0.95);
    const low = Math.min(bed - 1, -1), height = top - 1.6 - low;
    m.box([st.x, low + height / 2, st.z], X, Y, Z, 1.55, height / 2, 0.8, 'b');
    if (bed < 1.5) m.box([st.x, 0.1, st.z], X, Y, Z, 2.7, 0.95, 2.1);
    m.casts(false);
  }

  // Abutments and name pillars.
  for (const [s, dir] of [[s0, 1], [s1, -1]]) {
    const st = stations.station(s), m = meshers.for(stations.chunkAt(s + dir));
    const X = [st.lx, 0, st.lz], Y = [0, 1, 0], Z = [st.hx, 0, st.hz];
    const o = (l, y, z) => [st.x + st.lx * l + st.hx * z * dir, st.y + y, st.z + st.lz * l + st.hz * z * dir];
    m.style(HARD.concrete, CONCRETE).casts();
    m.box(o(0, -2.75, 0.55), X, Y, Z, st.hw + 1.1, 2.4, 0.5);
    for (const sign of [1, -1]) {
      m.style(HARD.stone, [1.08, 1.06, 1.02]).box(o(sign * (st.hw + 0.75), 0.45, 0.25), X, Y, Z, 0.27, 0.95, 0.27, 'b');
      const c = o(sign * (st.hw + 0.75), 1.0, -0.03), r = [-st.lx * dir, 0, -st.lz * dir], w = 0.24, h = 0.1;
      const rect = SIGN.bridge;
      m.style(HARD.signs).face([c[0] - r[0] * w, c[1] - h, c[2] - r[2] * w], [c[0] + r[0] * w, c[1] - h, c[2] + r[2] * w],
        [c[0] + r[0] * w, c[1] + h, c[2] + r[2] * w], [c[0] - r[0] * w, c[1] + h, c[2] - r[2] * w], [rect[0], rect[2]], [rect[1], rect[3]]);
    }
    m.casts(false);
  }
}

// A wheel stop, 3.8 m of cast concrete on two steel feet (src/world/harbor/seaworks.js), from
// its landward foot over the top. The last number is how bare of paint that edge is.
const STOP = [[-0.11, 0.022, 0.1], [-0.093, 0.13, 0.3], [-0.066, 0.16, 0.5], [0.066, 0.16, 0.5], [0.093, 0.13, 0.35], [0.11, 0.022, 0.1]];
const SLAB = 5 / DECK_TILE; // the mesher counts in slabs of five metres

function wheelStop(m, x, y, z, index) {
  const luck = (k) => { const v = Math.sin(index * 12.9898 + k * 78.233) * 43758.5453; return v - Math.floor(v); };
  // Cut off at the ends, and struck once in its life: along, how far in, bare or not, which edge.
  const at = 0.4 + 3 * luck(0), long = 0.03 + 0.07 * luck(1), deep = 0.014 + 0.026 * luck(2);
  const cuts = [[0, 0.022, 0.5], [0.024, 0, 0.45], [at - long, 0, 0], [at, deep, 1, luck(3) < 0.7 ? 1 : 3], [at + long * 0.8, 0, 0], [3.776, 0, 0.45], [3.8, 0.022, 0.5]];
  const ring = cuts.map(([along, deep, bare, where]) => STOP.map(([dz, dy, worn], j) => {
    const struck = where === undefined || j === where || j === where + 1 ? deep : 0;
    return [x + 0.1 + along, y + dy - (dy > 0.1 ? struck * 0.8 : 0), z + dz - Math.sign(dz) * struck, Math.min(1, worn + (struck || where === undefined ? bare : 0))];
  }));
  const put = ([px, py, pz, bare], n, v) => { m.style(HARD.slab, [1.4, 1, bare]); return m.vertex(px, py, pz, ...n, px * SLAB, (v + index * 0.37) * SLAB); };
  for (let j = 0, v = 0; j + 1 < STOP.length; j++) {
    const a = STOP[j], b = STOP[j + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = [0, (b[0] - a[0]) / l, (a[1] - b[1]) / l];
    const rows = ring.map((points) => [put(points[j], n, v), put(points[j + 1], n, v + l)]);
    for (let i = 0; i + 1 < rows.length; i++) m.quad(rows[i][0], rows[i][1], rows[i + 1][1], rows[i + 1][0]);
    v += l;
  }
  for (const [points, side] of [[ring[0], -1], [ring[ring.length - 1], 1]]) {
    const id = points.map((p) => put([p[0], p[1], p[2], p[3] * 0.6], [side, 0, 0], p[2] - z));
    for (let j = 1; j + 1 < id.length; j++) if (side > 0) m.tri(id[0], id[j + 1], id[j]); else m.tri(id[0], id[j], id[j + 1]);
  }
}

export function buildQuay({ track, field, meshers, stations, plan }) {
  const { edgeZ, deckY, x0, x1 } = QUAY;
  const probe = {};
  // Seaward edge of the paved strip at a given x.
  const inner = (x) => {
    let lo = 596, hi = 616;
    for (let i = 0; i < 26; i++) {
      const z = (lo + hi) / 2, at = track.locate(x, z, -1);
      const d = -at.l - at.hw;
      if (d < field.readStrip(RIGHT, at.i, at.f).width) lo = z; else hi = z;
    }
    return hi;
  };
  const height = (x, z) => {
    Object.assign(probe, track.locate(x, z, -1));
    return field.roadside(probe, x, z);
  };
  const lines = [], grain = plan.cheap ? 1 : SLAB;
  const step = plan.cheap ? 10 : 2.5, count = Math.round((x1 - x0) / step);
  for (let i = 0; i <= count; i++) {
    const x = x0 + ((x1 - x0) * i) / count, z = inner(x);
    lines.push({ x, z, rows: (plan.cheap ? [z, z + 1.25, z + 9, edgeZ] : [z, z + 0.3, z + 0.6, z + 0.9, z + 1.25, z + 9, edgeZ]).map((q) => [q, height(x, Math.min(q, edgeZ - 0.001))]) });
  }
  const pick = (x) => {
    const at = track.locate(x, 600, -1);
    return meshers.for(stations.chunkAt(at.s));
  };
  for (let i = 0; i < count; i++) {
    const a = lines[i], b = lines[i + 1], m = pick((a.x + b.x) / 2).style(HARD.slab, [1, 0.99, 0.96]);
    for (let r = 0; r + 1 < a.rows.length; r++) {
      const p = m.count;
      for (const line of [a, b]) for (const q of [r, r + 1]) m.vertex(line.x, line.rows[q][1], line.rows[q][0], 0, 1, 0, line.x * grain, line.rows[q][0] * grain);
      m.quad(p, p + 1, p + 3, p + 2);
    }
    // Wall face with a rounded coping, standing in the water.
    if (plan.cheap) {
      m.style(HARD.concrete, WALL).face([a.x, -5.6, edgeZ], [b.x, -5.6, edgeZ], [b.x, deckY - 0.35, edgeZ], [a.x, deckY - 0.35, edgeZ], [a.x, b.x], [-5.6, deckY - 0.35]);
      continue;
    }
    // Up behind the coping, which stands 9 cm proud of it, and shows in the gaps between its pieces.
    const p = m.count;
    for (const x of [a.x, b.x]) for (const y of [-5.6, deckY - 0.02]) m.style(HARD.concrete + CAST, WALL, below(deckY - y)).vertex(x, y, edgeZ, 0, 0, 1, x, y + 6.8);
    m.quad(p, p + 2, p + 3, p + 1);
    const cut = (x) => (Math.abs(x) % 10 === (x < 0 ? 7.5 : 2.5) ? 0.007 : 0), l = a.x + cut(a.x), r = b.x - cut(b.x), out = edgeZ + 0.09;
    m.style(HARD.concrete, [1.02, 1.0, 0.95]);
    m.face([l, deckY - 0.32, out], [r, deckY - 0.32, out], [r, deckY - 0.03, out], [l, deckY - 0.03, out], [l, r], [0.1, 0.39]);
    m.face([l, deckY - 0.03, out], [r, deckY - 0.03, out], [r, deckY, out - 0.03], [l, deckY, out - 0.03], [l, r], [0.39, 0.43]);
    m.face([l, deckY, out - 0.03], [r, deckY, out - 0.03], [r, deckY, edgeZ], [l, deckY, edgeZ], [l, r], [0.43, 0.49]);
    m.face([l, deckY - 0.35, out - 0.03], [r, deckY - 0.35, out - 0.03], [r, deckY - 0.32, out], [l, deckY - 0.32, out], [l, r], [0.06, 0.1]);
    m.face([r, deckY - 0.35, out - 0.03], [l, deckY - 0.35, out - 0.03], [l, deckY - 0.35, edgeZ], [r, deckY - 0.35, edgeZ]);
  }
  // Wheel stops along the edge, worn yellow.
  for (let x = x0 + 3; x < x1 - 4; x += 5) {
    if (plan.cheap) {
      const m = pick(x).only('near').style(HARD.concrete, [1.35, 1.02, 0.36]), z = edgeZ - 0.42;
      m.face([x + 3.9, deckY, z], [x + 0.1, deckY, z], [x + 0.1, deckY + 0.16, z], [x + 3.9, deckY + 0.16, z]);
      m.face([x + 3.9, deckY + 0.16, z], [x + 0.1, deckY + 0.16, z], [x + 0.1, deckY + 0.16, z + 0.22], [x + 3.9, deckY + 0.16, z + 0.22]);
      for (const [end, a, b] of [[x + 0.1, z, z + 0.22], [x + 3.9, z + 0.22, z]]) m.face([end, deckY, a], [end, deckY, b], [end, deckY + 0.16, b], [end, deckY + 0.16, a]);
      m.only();
      continue;
    }
    const m = pick(x), z = edgeZ - 0.32;
    m.only('near'); wheelStop(m, x, deckY, z, Math.round((x - x0) / 5));
    m.only('far').style(HARD.slab, [1.4, 1, 0.25]).box([x + 2, deckY + 0.075, z], [1, 0, 0], [0, 1, 0], [0, 0, 1], 1.9, 0.085, 0.1, 'b');
    m.only().screen([x + 0.1, deckY, z], [x + 3.9, deckY, z], [x + 3.9, deckY + 0.155, z], [x + 0.1, deckY + 0.155, z]);
  }
  // End walls.
  for (const [x, sign] of [[x0, -1], [x1, 1]]) {
    const z = inner(x), m = pick(x - sign).style(HARD.concrete, WALL);
    const a = [x, -5.6, sign > 0 ? edgeZ : z], b = [x, -5.6, sign > 0 ? z : edgeZ];
    m.face(a, b, [x, deckY, b[2]], [x, deckY, a[2]]);
  }
}
