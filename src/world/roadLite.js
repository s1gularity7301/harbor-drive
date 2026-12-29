// The road and everything hard beside it for the cheap tiers: the same places, heights
// and colours as the full version, in a fraction of the triangles and a single material.
// Solid boxes come from the full builders, so that every tier drives the same.
import { now } from '../core/daytime.js';
import { HARD } from './roadMesher.js';
import { LITE, ROAD_REPEAT, ROAD_U } from './roadLiteTextures.js';
import { chevronBoards, QUAY_GAPS, SOLID, wallTops } from './roadBarriers.js';
import { SIGN } from './roadTextures.js';
import { pigeonhole } from './roadVergeShape.js';
import { groundWeights, PORTAL_ROOF } from './terrainTiles.js';
import { BRIDGE_LAMP, bridgeLamp } from './roadBridge.js';
import { LAMP_L, LAMP_Y, tunnelSection } from './roadTunnel.js';
import { BRIDGE, LEFT, QUAY, RIGHT, TUNNEL } from './trackProfile.js';

// Average colours of the full ground textures, over that of the cheap one.
const EARTH = [[0.46, 0.62, 0.2], [0.66, 0.49, 0.30], [0.98, 0.86, 0.68], [0.25, 0.36, 0.14], [1.16, 0.98, 0.74]];
const w4 = [0, 0, 0, 0];

// Colour of open ground out of its cover weights: soil, rock, canopy, gravel, rest grass.
export function groundTint([soil, rock, canopy, gravel], shade, out) {
  const grass = Math.max(0, 1 - soil - rock - canopy - gravel);
  for (let k = 0; k < 3; k++) out[k] = (grass * EARTH[0][k] + soil * EARTH[1][k] + rock * EARTH[2][k] + canopy * EARTH[3][k] + gravel * EARTH[4][k]) * shade;
  return out;
}

export function buildLiteRoad({ plan, track, profile, field, stations, marks, meshers, tunnelLight, rects, layMarkings }) {
  const { info } = field, out = { x: 0, y: 0, z: 0 }, shapes = [];
  // By night warm stone under blue light turns a grey that the tone curve takes to black, so bare
  // rock gets the colour an eye used to the dark sees (see nightLight in roadMaterials.js). Lite
  // has no such curve and needs only the hue.
  const ROCK = !now.stars ? [1, 1, 1] : plan.stored ? [0.88, 1, 1.22] : [1.3, 1.6, 1.98];
  const tops = wallTops({ profile, stations });
  const own = (chunk) => chunk.stations;
  const at = (st, l, y) => [st.x + st.lx * l, y, st.z + st.lz * l];
  const edge = (st, sign) => st.y + sign * st.hw * st.tb;

  // A strip between two lines that follow the road, lit from the side `normal` points to.
  function band(m, rows, lower, upper, normal, v0, v1, far = true) {
    const a = [], b = [];
    for (const st of rows) {
      const p = lower(st), q = upper(st);
      if (!p || !q) { a.push(-1); b.push(-1); continue; }
      const n = normal(st);
      a.push(m.vertex(...p, ...n, st.s, v0)); b.push(m.vertex(...q, ...n, st.s, typeof v1 === 'function' ? v1(st) : v1));
    }
    const i = a.findIndex((k, j) => k >= 0 && a[j + 1] >= 0);
    if (i < 0) return;
    m.ribbon(a, b, rows, turned(m, a[i], b[i], b[i + 1]), far);
  }
  const turned = (m, i, j, k) => {
    const P = m.p, [a, b, c] = [i * 3, j * 3, k * 3];
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    return (uy * vz - uz * vy) * m.n[a] + (uz * vx - ux * vz) * m.n[a + 1] + (ux * vy - uy * vx) * m.n[a + 2] < 0;
  };
  // Rows of a chunk between two places, with one exactly at either end.
  const between = (chunk, s0, s1) => {
    const a = Math.max(s0, chunk.s0), b = Math.min(s1, chunk.s1);
    if (b - a < 0.3) return [];
    const list = [stations.station(a), ...own(chunk).filter((q) => q.s > a + 0.3 && q.s < b - 0.3), stations.station(b)];
    list[0].s = a; list[list.length - 1].s = b;
    return list;
  };
  // Stretches of rows where something stays the same: [first, last, what].
  const runs = (rows, of) => {
    const list = [];
    for (let i = 0; i + 1 < rows.length; i++) {
      const what = of((rows[i].s + rows[i + 1].s) / 2), last = list[list.length - 1];
      if (last && last[2] === what) last[1] = i + 1; else list.push([i, i + 1, what]);
    }
    return list;
  };
  // An upright post as two faces: one to the road, one to the traffic on this side.
  function peg(m, st, [x, y, z], r, height, sign) {
    const nx = -st.lx * sign, nz = -st.lz * sign, tx = -st.hx * sign, tz = -st.hz * sign;
    for (const [ax, az, bx, bz] of [[nx, nz, tx, tz], [tx, tz, nx, nz]]) {
      const c = [x + ax * r, z + az * r], w = Math.sign(bx * az - bz * ax) || 1;
      m.face([c[0] - bx * r * w, y, c[1] - bz * r * w], [c[0] + bx * r * w, y, c[1] + bz * r * w], [c[0] + bx * r * w, y + height, c[1] + bz * r * w], [c[0] - bx * r * w, y + height, c[1] - bz * r * w]);
    }
    m.pole(x, y, z, r, height);
  }

  for (const chunk of stations.chunks) {
    const m = meshers.for(chunk);
    m.lightAt = chunk.kind === 'tunnel' ? tunnelLight : null;
    m.lit = [1, 1, 0, 0];
    carriageway(chunk, m);
    if (chunk.kind === 'tunnel') bore(chunk, m);
    m.lightAt = null;
    m.lit = [1, 1, 0, 0];
    if (chunk.kind === 'open') for (const side of [LEFT, RIGHT]) roadside(chunk, m, side);
    if (chunk.kind === 'bridge') deck(chunk, m);
  }
  for (const side of [LEFT, RIGHT]) barriers(side);
  chevrons();
  lamps();
  roof();
  piers();
  layMarkings(lay);

  function carriageway(chunk, m) {
    const rows = own(chunk), code = (i) => { const s = (rows[i].s + rows[i + 1].s) / 2; return marks.centre(s) * 2 + marks.grit(s); };
    for (let from = 0; from + 1 < rows.length;) {
      let to = from + 1;
      while (to + 1 < rows.length && code(to) === code(from)) to++;
      const grit = code(from) & 1, lines = [[], [], [], [], []], piece = rows.slice(from, to + 1);
      m.layer = LITE.dashed + (code(from) >> 1);
      m.glow = 0;
      for (const st of piece) {
        const line = st.hw - marks.inset(Math.max(0, st.s)) - 0.08, skid = marks.skid(st.s), tone = marks.tone(st.s);
        [st.hw, line, 0, -line, -st.hw].forEach((l, k) => {
          const p = stations.onRoad(st, l), n = stations.normal(st, l, out), t = tone * (k % 4 ? 1 - 0.2 * skid : 1);
          m.rgb = grit && k % 4 ? [t * 1.28, t * 1.04, t * 0.72] : [t, t, t];
          lines[k].push(m.vertex(...p, n.x, n.y, n.z, ROAD_U[k], st.s / ROAD_REPEAT));
        });
      }
      for (let k = 0; k < 4; k++) m.ribbon(lines[k], lines[k + 1], piece, false);
      from = to;
    }
  }

  function roadside(chunk, m, side) {
    const sign = side === LEFT ? 1 : -1, rows = own(chunk), s = (chunk.s0 + chunk.s1) / 2;
    const strip = new Map(rows.map((st) => [st, { ...field.readStrip(side, st.at.i, st.at.f) }]));
    const up = () => [0, 1, 0], out3 = (st) => [-st.lx * sign, 0, -st.lz * sign];
    const p = (d, h) => (st) => { const q = strip.get(st); return at(st, sign * (st.hw + d(q)), edge(st, sign) + h(q)); };
    const lids = (s > 792 && s < 1290) || (side === LEFT && (s < 792 || s > 4465));
    const kerbed = rows.some((st) => strip.get(st).kerb > 0.02), walk = rows.some((st) => strip.get(st).width - strip.get(st).top > 0.5);
    const end = (q) => q.end + 0.012 * (q.width - q.top);
    m.style(lids ? HARD.lid : HARD.concrete, [0.9, 0.9, 0.88]);
    if (kerbed) {
      band(m, rows, p(() => 0, () => 0), p((q) => q.gutter, (q) => q.dip), up, 0, 0.45, false);
      m.style(HARD.concrete, [0.82, 0.82, 0.8]);
      band(m, rows, p((q) => q.gutter, (q) => q.dip), p((q) => q.gutter + 0.04, (q) => q.kerb), out3, 0, 0.14, false);
      m.style(HARD.concrete, [1.06, 1.05, 1.02]);
      band(m, rows, p((q) => q.gutter + 0.04, (q) => q.kerb), walk ? p((q) => q.top, (q) => q.kerb) : p((q) => q.width, end), up, 0, 0.16, false);
      if (walk) { m.style(HARD.paving); band(m, rows, p((q) => q.top, (q) => q.kerb), p((q) => q.width, end), up, 0, 2.6, false); }
    } else band(m, rows, p(() => 0, () => 0), p((q) => q.width, end), up, 0, 0.45, false);
    // From afar one strip is enough.
    const near = m.near;
    m.near = [];
    m.style(walk ? HARD.paving : HARD.concrete, walk ? null : [0.95, 0.95, 0.92]);
    band(m, rows, p(() => 0, () => 0), p((q) => q.width, end), up, 0, walk ? 3 : 0.5);
    m.near = near;

    verge(chunk, m, side, sign, rows, strip);
  }

  // The ground beside the road, out to where the land's own mesh takes over.
  function verge(chunk, m, side, sign, rows, strip) {
    const L = 7, lines = Array.from({ length: L }, () => []), toe = [], cap = [], capEnd = [], hide = [], rgb = [0, 0, 0], stats = [];
    const first = m.near.length;
    rows.forEach((st) => {
      const v = (key) => profile.valueAt(key, side, st.s), width = strip.get(st).width, reach = v('reach'), wall = v('wall');
      const level = Math.min(Math.max(v('shelf'), width + 0.05), reach - 3), foot = Math.min(level + wall / 9, reach - 2.5) + 0.01;
      const cut = wall > 0.05 || v('near') > 2 || profile.barrierAt(side, st.s) === 'cut';
      const top = Math.min(Math.max(cut ? stations.crest(st, side, 1.3) : 0, foot + 0.6), reach - 1.2);
      const flat = level - width, d = [width, flat > 2 ? width + Math.min(1.6, 0.4 * flat) : level, level, foot, foot + 0.5 * (top - foot), top, reach];
      let quay = 0, last = null;
      const points = d.map((q) => {
        const p = stations.beside(st, side, q), run = last ? Math.max(q - last.d, 0.02) : 1, rise = last ? p[1] - last.p[1] : 0;
        quay += info.quay ? 1 : 0;
        if (q === foot) info.d += 1.6; // from here a long face starts: not in the gravel of the kerb
        last = { p, d: q, cover: [...groundWeights(profile, info, run / Math.hypot(run, rise), p[0], p[2], p[1], w4)], cut: info.cut };
        return last;
      });
      hide.push(quay >= L - 2);
      stats.push({ foot: points[2].p[1], wall: tops.at(side, st.s), points });
      points.forEach(({ p, cover }, k) => {
        const a = points[Math.max(0, k - 1)], b = points[Math.min(L - 1, k + 1)], run = b.d - a.d || 1, rise = b.p[1] - a.p[1], q = 1 / Math.hypot(run, rise);
        m.layer = LITE.ground;
        m.rgb = groundTint(cover, 0.9 + 0.2 * Math.abs(Math.sin(p[0] * 0.31 + p[2] * 0.17)), rgb).slice();
        lines[k].push(m.vertex(...p, -st.lx * sign * rise * q, run * q, -st.lz * sign * rise * q, p[0] / 3.1, p[2] / 3.1));
      });
    });
    const flip = side === LEFT, seen = m.near;
    const drop = (line) => line.map((v, i) => (hide[i] && (i === 0 || hide[i - 1]) && (i === rows.length - 1 || hide[i + 1]) ? -1 : v));
    const kept = lines.map(drop);
    const join = (a, b, far = true) => m.ribbon(a, b, rows, flip, far);
    m.casts();
    // Upright faces in their own dress: rock or lattice.
    const dressed = (k, layer, tall, lay, i0, i1) => {
      const a = [], b = [];
      m.layer = layer;
      m.rgb = layer === LITE.rock ? ROCK : [1, 1, 1];
      for (let i = i0; i <= i1; i++) {
        const { points } = stats[i], p = points[k].p, q = points[k + 1].p, n = kept[k][i] * 3, o = kept[k + 1][i] * 3;
        if (kept[k][i] < 0) { a.push(-1); b.push(-1); continue; }
        const [v0, v1] = lay(p, q);
        a.push(m.vertex(...p, m.n[n], m.n[n + 1], m.n[n + 2], rows[i].s / tall, v0 / tall));
        b.push(m.vertex(...q, m.n[o], m.n[o + 1], m.n[o + 2], rows[i].s / tall, v1 / tall));
      }
      m.ribbon(a, b, rows.slice(i0, i1 + 1), flip);
    };
    const length = ([, , , p, , q]) => Math.hypot(q.d - p.d, q.p[1] - p.p[1]);
    join(kept[0], kept[1]); join(kept[1], kept[2]); join(kept[2], kept[3]);
    for (const [i0, i1, face] of runs(rows, (s) => profile.faceAt(side, s))) {
      const some = (f) => stats.slice(i0, i1 + 1).some(f);
      if (face === 'rock' && some((q) => q.points[3].cut > 0.5)) for (const k of [3, 4]) dressed(k, LITE.rock, 8, (p, q) => [p[1], q[1]], i0, i1);
      else if (face === 'frame' && some((q) => length(q.points) > 3)) for (const k of [3, 4]) dressed(k, LITE.frame, 8.64, (p, q) => [0, Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2])], i0, i1);
      else for (const k of [3, 4]) m.ribbon(kept[k].slice(i0, i1 + 1), kept[k + 1].slice(i0, i1 + 1), rows.slice(i0, i1 + 1), flip);
    }
    join(kept[5], kept[6]);
    // Where the strip ends on broken ground, the wide cells of the land do not meet its edge
    // everywhere: a skirt closes the gap.
    const hem = stats.map(({ points }, i) => {
      const { p } = points[L - 1], next = stats[i + 1]?.points[L - 1].p ?? p, prior = stats[i - 1]?.points[L - 1].p ?? p;
      if (kept[L - 1][i] < 0 || !(field.terraceMask(p[0], p[2]) > 0.05 || Math.abs(next[1] - p[1]) > 1 || Math.abs(prior[1] - p[1]) > 1)) return -1;
      m.layer = LITE.ground; m.rgb = [0.4, 0.44, 0.22];
      return m.vertex(p[0], p[1] - 2.4, p[2], -rows[i].lx * sign, 0.3, -rows[i].lz * sign, p[0] / 3.1, p[2] / 3.1);
    });
    if (hem.some((v) => v >= 0)) join(kept[6], hem);
    shapes.push({ chunk: chunk.index, m, from: first, to: seen.length });
    // At the ends of the bridge the strip stops above the wide cells of the bank, and one
    // would look in under it: earth closes its open end.
    for (const [i, out, end] of [[0, -1, profile.bridge.s1], [rows.length - 1, 1, profile.bridge.s0]]) {
      const st = rows[i], foot = [];
      if (Math.abs(st.s - end) > 0.6) continue;
      stats[i].points.forEach(({ p, cover }) => {
        m.layer = LITE.ground; m.rgb = groundTint(cover, 0.8, rgb).slice();
        foot.push([p[1], p[1] - 4.5].map((y) => m.vertex(p[0], y, p[2], st.hx * out * 0.7, 0.7, st.hz * out * 0.7, p[0] / 3.1 + p[2] / 3.1, y / 3.1)));
      });
      for (let k = 1; k < L; k++) {
        const [a, b] = foot[k - 1], [c, d] = foot[k];
        if (sign * out > 0) m.quad(a, b, d, c); else m.quad(a, c, d, b);
      }
    }

    // The wall at the toe of a cut, in front of the step in the ground.
    const { stone, holds } = tops, walled = rows.map((st, i) => holds(side, st.s) && stats[i].wall > 0.35 && !hide[i]);
    if (walled.some(Boolean)) {
      const level = (st) => Math.max(profile.valueAt('shelf', side, st.s), 0), of = (st) => stats[rows.indexOf(st)];
      const crown = (st) => of(st).foot + of(st).wall + 0.22, lean = (st) => of(st).wall / 9;
      const pick = (f) => (st) => (walled[rows.indexOf(st)] ? f(st) : null);
      for (const [i0, i1, kind] of runs(rows, (s) => stone(side, s))) {
        m.style(kind, kind === HARD.concrete ? [0.98, 0.97, 0.94] : [1.05, 1.03, 1]);
        band(m, rows.slice(i0, i1 + 1), pick((st) => at(st, sign * (st.hw + level(st) - 0.12), of(st).foot - 0.3)), pick((st) => at(st, sign * (st.hw + level(st) - 0.12 + lean(st)), crown(st))), (st) => [-st.lx * sign, 0.11, -st.lz * sign], -0.3, (st) => of(st).wall + 0.22);
      }
      m.style(HARD.concrete, [1.08, 1.07, 1.03]);
      band(m, rows, pick((st) => at(st, sign * (st.hw + level(st) - 0.13 + lean(st)), crown(st) + 0.01)), pick((st) => at(st, sign * (st.hw + level(st) + 0.18 + lean(st)), crown(st) + 0.01)), () => [0, 1, 0], 0, 0.3);
      band(m, rows, pick((st) => at(st, sign * (st.hw + level(st) - 0.135 + lean(st) * 0.97), crown(st) - 0.14)), pick((st) => at(st, sign * (st.hw + level(st) - 0.135 + lean(st)), crown(st) + 0.01)), (st) => [-st.lx * sign, 0.11, -st.lz * sign], 0, 0.15, false);
    }
    m.casts(false);
  }

  function barriers(side) {
    const sign = side === LEFT ? 1 : -1, wide = (st) => field.readStrip(side, st.at.i, st.at.f).width;
    const facing = (st) => [-st.lx * sign, 0.12, -st.lz * sign], away = (st) => [st.lx * sign, 0.12, st.lz * sign];
    for (const { s0, s1, kind } of profile.barrierRuns(side)) {
      if (kind === 'rail') {
        const sunk = (st) => Math.max(0, 1 - Math.min(st.s - s0, s1 - st.s) / 4.5), D = (st) => wide(st) + 0.42 + 0.55 * sunk(st) ** 2;
        const foot = new Map(), ground = (st) => { if (!foot.has(st)) foot.set(st, stations.beside(st, side, D(st))[1] - 0.78 * sunk(st) ** 2); return foot.get(st); };
        const line = (o, h) => (st) => at(st, sign * (st.hw + D(st) + o), ground(st) + h);
        for (const chunk of stations.chunks) {
          const rows = between(chunk, s0, s1), m = meshers.for(chunk);
          if (!rows.length) continue;
          const strip = chunk.index % 4 ? 0 : 0.35;
          m.style(HARD.rail, [0.92, 0.92, 0.91]);
          band(m, rows, line(-0.04, 0.395), line(-0.04, 0.745), facing, strip, strip + 0.35);
          m.style(HARD.rail, [0.72, 0.72, 0.72]);
          band(m, rows, line(0.0, 0.395), line(0.0, 0.745), away, 0, 0.35);
          for (let i = 0; i + 1 < rows.length; i++) m.screen(line(0, 0.4)(rows[i]), line(0, 0.4)(rows[i + 1]), line(0, 0.74)(rows[i + 1]), line(0, 0.74)(rows[i]));
          m.only('near');
          for (let s = Math.ceil(rows[0].s / plan.posts) * plan.posts, k = Math.round(s / plan.posts); s < rows[rows.length - 1].s; s += plan.posts, k++) {
            const st = stations.station(s);
            if (sunk(st) > 0.6) continue;
            const p = line(0.1, -0.05)(st);
            m.style(HARD.steel, [0.78, 0.78, 0.77]);
            peg(m, st, p, 0.057, 0.81, sign);
            if (k % Math.round(16 / plan.posts) === 0) board(m, [p[0], p[1] + 0.87, p[2]], [-st.hx * sign, 0, -st.hz * sign], 0.06, 0.06, SIGN.reflector, 0.3);
          }
          m.only();
        }
      } else if (kind === 'parapet') {
        const D = (st) => wide(st) + 0.32, foot = new Map(), ground = (st) => { if (!foot.has(st)) foot.set(st, stations.beside(st, side, D(st))[1]); return foot.get(st); };
        const line = (o, h) => (st) => at(st, sign * (st.hw + D(st) + o), ground(st) + h);
        const gaps = QUAY_GAPS.filter(([a, b]) => a > s0 && b < s1), runs = [];
        let from = s0;
        for (const [a, b] of [...gaps, [s1, s1]]) { runs.push([from, a]); from = b; }
        for (const [a, b] of runs) for (const chunk of stations.chunks) {
          const m = meshers.for(chunk), solid = SOLID.filter(([p, q]) => q > a && p < b).map(([p, q]) => [Math.max(p, a), Math.min(q, b)]);
          for (const [p, q] of solid) {
            const rows = between(chunk, p, q);
            if (!rows.length) continue;
            m.style(HARD.concrete, [1.04, 1.03, 1]);
            band(m, rows, line(-0.18, 0), line(-0.13, 0.77), facing, 0, 0.77);
            band(m, rows, line(-0.13, 0.77), line(0.13, 0.77), () => [0, 1, 0], 0, 0.26);
            band(m, rows, line(0.18, -0.3), line(0.13, 0.77), away, 0, 1);
            m.only('near');
            for (const [st, f] of [[rows[0], -1], [rows[rows.length - 1], 1]]) if (Math.abs(st.s - (f < 0 ? p : q)) < 0.01) board(m, at(st, sign * (st.hw + D(st)), ground(st) + 0.38).map((v, i) => v + [st.hx, 0, st.hz][i] * 0.02 * f), [st.hx * f, 0, st.hz * f], 0.15, 0.38, SIGN.stripe, 0);
            m.only();
          }
          const cuts = [a, ...solid.flat(), b];
          for (let i = 0; i < cuts.length; i += 2) {
            const rows = between(chunk, cuts[i], cuts[i + 1]);
            if (!rows.length) continue;
            const paint = cuts[i] > 340 && cuts[i] < 640 ? [0.98, 0.95, 0.84] : [1.02, 1.02, 1];
            m.style(HARD.steel, paint);
            for (const h of [0.36, 0.6, 0.84]) { band(m, rows, line(0, h - 0.035), line(0, h + 0.035), facing, 0, 0.07); band(m, rows, line(0, h - 0.035), line(0, h + 0.035), away, 0, 0.07, false); }
            m.style(HARD.concrete, [0.98, 0.97, 0.93]);
            band(m, rows, line(-0.14, 0), line(-0.14, 0.14), facing, 0, 0.14, false);
            band(m, rows, line(-0.14, 0.14), line(0.14, 0.14), () => [0, 1, 0], 0, 0.28);
            m.only('near').style(HARD.steel, paint);
            for (let s = Math.ceil(rows[0].s / 4) * 4; s < rows[rows.length - 1].s; s += Math.max(4, plan.posts / 2)) { const st = stations.station(s); peg(m, st, line(0, 0.1)(st), 0.055, 0.78, sign); }
            m.only();
          }
        }
      }
    }
  }

  // A flat plate facing one way, w and h being half its size.
  function board(m, [x, y, z], [nx, , nz], w, h, [u0, v0, u1, v1], glow, rgb = null) {
    const rx = nz, rz = -nx;
    m.style(HARD.signs, rgb, glow);
    m.face([x - rx * w, y - h, z - rz * w], [x + rx * w, y - h, z + rz * w], [x + rx * w, y + h, z + rz * w], [x - rx * w, y + h, z - rz * w], [u0, u1], [v0, v1]);
    m.glow = 0;
  }

  function chevrons() {
    for (const c of chevronBoards({ track, profile, field, stations })) {
      const m = meshers.for(stations.chunkAt(c.st.s));
      m.style(HARD.steel, [0.8, 0.8, 0.79]);
      m.only('near');
      peg(m, c.st, [c.p[0], c.p[1] - 0.1, c.p[2]], 0.035, 1.2, c.side === LEFT ? 1 : -1);
      m.only();
      for (const f of [-1, 1]) {
        const n = [-c.face[0] * f, 0, -c.face[1] * f];
        board(m, [c.p[0] + n[0] * 0.045, c.p[1] + 1.38, c.p[2] + n[2] * 0.045], n, 0.38, 0.38, (f < 0) === c.left ? SIGN.chevronL : SIGN.chevronR, 0.06);
      }
    }
  }

  function bore(chunk, m) {
    const rows = own(chunk), section = tunnelSection(7), lines = section.map(() => []), sooty = section.map(() => []);
    for (const st of rows) section.forEach(([l, h, nl, nh, run], i) => {
      m.style(HARD.lining, [1, 0.99, 0.95]);
      lines[i].push(m.vertex(st.x + st.lx * l, st.y + h, st.z + st.lz * l, st.lx * nl, nh, st.lz * nl, st.s, run));
      m.style(HARD.concrete, [0.62, 0.6, 0.56]);
      sooty[i].push(m.vertex(st.x + st.lx * l, st.y + h, st.z + st.lz * l, st.lx * nl, nh, st.lz * nl, st.s, run));
    });
    for (let i = 0; i + 1 < section.length; i++) { const low = Math.max(section[i][1], section[i + 1][1]) <= TUNNEL.wallHeight + 0.01, set = low ? lines : sooty; m.ribbon(set[i], set[i + 1], rows, true); }
    for (let r = 0; r + 1 < rows.length; r++) for (let i = 1; i < section.length; i++) {
      const q = (st, k) => [st.x + st.lx * section[k][0], st.y + section[k][1], st.z + st.lz * section[k][0]];
      m.screen(q(rows[r], i - 1), q(rows[r], i), q(rows[r + 1], i), q(rows[r + 1], i - 1));
    }
    for (const side of [LEFT, RIGHT]) {
      const sign = side === LEFT ? 1 : -1, walk = side === TUNNEL.walkSide ? TUNNEL.walkHeight : 0.12, g = TUNNEL.gutter;
      const line = (d, h) => (st) => at(st, sign * (d < 0 ? TUNNEL.half + 0.05 : st.hw + d), edge(st, sign) + h);
      m.style(HARD.concrete, [0.95, 0.94, 0.9]);
      band(m, rows, line(0, 0), line(g, -0.02), () => [0, 1, 0], 0, 0.35);
      m.style(HARD.concrete, [1.15, 1.12, 1]);
      band(m, rows, line(g, -0.02), line(g, walk), (st) => [-st.lx * sign, 0, -st.lz * sign], 0, 0.35);
      m.style(HARD.concrete, [0.95, 0.94, 0.9]);
      band(m, rows, line(g, walk), line(-1, walk), () => [0, 1, 0], 0, 1);
      // The kerb inside is higher than the one outside: close its end.
      for (const [st, mouth, out] of [[rows[0], profile.tunnel.s0, -1], [rows.at(-1), profile.tunnel.s1, 1]]) {
        if (Math.abs(st.s - mouth) > 0.1) continue;
        const ends = [line(g, -0.1), line(-1, -0.1), line(-1, walk), line(g, walk)].map((f) => f(st));
        m.face(...(sign === out ? ends : [ends[1], ends[0], ends[3], ends[2]]));
      }
    }
  }

  // The ground over either mouth of the tunnel.
  function roof() {
    const rgb = [0, 0, 0];
    for (const [from, dir] of [[profile.tunnel.s0, 1], [profile.tunnel.s1, -1]]) {
      const m = meshers.for(stations.chunkAt(from + dir)), lines = [0.02, 0.5 * PORTAL_ROOF, PORTAL_ROOF].map((d) => {
        const st = stations.station(from + dir * d), line = [];
        for (let l = -28; l <= 28; l += 7) {
          const x = st.x + st.lx * l, z = st.z + st.lz * l;
          const hem = d < 1 && Math.abs(l) <= TUNNEL.faceHalf, y = field.roadside({ ...st.at, l }, x, z) - (hem ? 0.9 : 0), back = hem ? -0.3 * dir : 0; // in under the coping
          m.layer = LITE.ground;
          m.rgb = groundTint(groundWeights(profile, info, 0.95, x, z, y, w4), 1, rgb).slice();
          line.push(m.vertex(x + st.hx * back, y, z + st.hz * back, 0, 1, 0, x / 3.1, z / 3.1));
        }
        return line;
      });
      // An apron in front, down to the slopes beside the mouth.
      const front = stations.station(from), N = [-front.hx * dir, 0, -front.hz * dir];
      lines.unshift(lines[0].map((v) => { const [x, y, z] = [m.p[v * 3] - N[0] * 0.31, m.p[v * 3 + 1], m.p[v * 3 + 2] - N[2] * 0.31]; return m.vertex(x, Math.max(y - 6, front.y + 8.3), z, ...N, x / 3.1, y / 3.1); }));
      for (let r = 0; r < 3; r++) for (let i = 0; i < 8; i++) {
        const [a, b, c, d] = [lines[r][i], lines[r][i + 1], lines[r + 1][i + 1], lines[r + 1][i]];
        if (dir > 0) m.quad(a, d, c, b); else m.quad(a, b, c, d);
      }
    }
  }

  function lamps() {
    const { s0, s1 } = profile.tunnel, uv = SIGN.lamp;
    for (let s = Math.ceil(s0 / TUNNEL.lampSpacing) * TUNNEL.lampSpacing + 2; s < s1 - 1; s += TUNNEL.lampSpacing) {
      const st = stations.station(s), m = meshers.for(stations.chunkAt(s));
      for (const l of [-LAMP_L, LAMP_L]) {
        const o = [st.x + st.lx * l, st.y + LAMP_Y, st.z + st.lz * l], q = (i, j) => [o[0] + st.lx * 0.15 * i + st.hx * 0.6 * j, o[1], o[2] + st.lz * 0.15 * i + st.hz * 0.6 * j];
        m.style(HARD.signs, [1, 0.84, 0.6], 6).face(q(-1, -1), q(1, -1), q(1, 1), q(-1, 1), [uv[0], uv[2]], [uv[1], uv[3]]);
      }
    }
    for (let s = s0 + 25, k = 0; s < s1 - 10; s += 25, k++) {
      const st = stations.station(s), m = meshers.for(stations.chunkAt(s)), sign = k & 1 ? 1 : -1, l = sign * (TUNNEL.half - 0.12), exit = !(k & 1);
      m.lit = [0, 0.05, 0.25, 0];
      m.only('near');
      board(m, at(st, l, st.y + (exit ? 1.9 : 1.05)), [-st.lx * sign, 0, -st.lz * sign], exit ? 0.45 : 0.32, exit ? 0.225 : 0.32, exit ? SIGN.exit : SIGN.hydrant, exit ? 1.3 : 0.12);
      m.only();
      m.lit = [1, 1, 0, 0];
    }
  }

  function deck(chunk, m) {
    const rows = own(chunk), { edge: wide, curb, depth } = BRIDGE, PAINT = [0.42, 0.6, 0.63], RAIL = [0.7, 0.74, 0.74], CONCRETE = [1, 0.99, 0.95];
    const mid = (l, h) => (st) => at(st, l, st.y + l * st.tb + h);
    for (const sign of [1, -1]) {
      const line = (d, h) => (st) => at(st, sign * (st.hw + d), edge(st, sign) + h);
      const inward = (st) => [-st.lx * sign, 0, -st.lz * sign], outward = (st) => [st.lx * sign, 0, st.lz * sign], up = () => [0, 1, 0], down = () => [0, -1, 0];
      m.style(HARD.concrete, CONCRETE);
      band(m, rows, line(0, 0), line(0.12, curb), inward, 0, curb);
      band(m, rows, line(0.12, curb), line(wide, curb), up, 0, 0.5);
      band(m, rows, line(wide, -0.42), line(wide, curb), outward, 0, 0.66);
      m.style(HARD.concrete, [0.7, 0.7, 0.68]);
      band(m, rows, (st) => at(st, 0, st.y - 0.3), line(wide, -0.42), down, 0, 4);
      m.style(HARD.steel, PAINT);
      band(m, rows, mid(sign * 3.2, -depth), mid(sign * 3.2, -0.4), outward, 0, 1.9);
      band(m, rows, mid(sign * 2.7, -depth), mid(sign * 3.3, -depth), down, 0, 0.6);
      m.style(HARD.steel, RAIL);
      for (const [h, r] of [[1.06, 0.034], [0.76, 0.013], [0.48, 0.013]]) {
        if (r < 0.02) m.only('near');
        band(m, rows, line(wide - 0.26, h - r), line(wide - 0.26, h + r), inward, 0, 0.1);
        band(m, rows, line(wide - 0.26, h - r), line(wide - 0.26, h + r), outward, 0, 0.1);
        m.only();
      }
      if (BRIDGE_LAMP.side === (sign > 0 ? LEFT : RIGHT)) for (let s = profile.bridge.s0 + 12; s < profile.bridge.s1 - 6; s += BRIDGE_LAMP.gap) {
        if (s < chunk.s0 || s >= chunk.s1) continue;
        const st = stations.station(s), p = line(wide + 0.07, -0.3)(st), k = -sign * 0.55, H = BRIDGE_LAMP.height;
        bridgeLamp(st, sign * (st.hw + wide + 0.07) + k, p[1] + 0.3);
        m.only('near').style(HARD.steel, [0.5, 0.53, 0.54]);
        peg(m, st, p, plan.small < 1 ? 0.12 : 0.07, H + 0.3, sign); // thinner ones break up at a distance
        m.box([p[0] + st.lx * k, p[1] + H + 0.32, p[2] + st.lz * k], [st.lx, 0, st.lz], [0, 1, 0], [st.hx, 0, st.hz], 0.62, plan.small < 1 ? 0.07 : 0.03, 0.075);
        m.only();
      }
      for (let i = 1; i < rows.length; i++) m.screen(mid(0, -0.3)(rows[i - 1]), mid(0, -0.3)(rows[i]), line(wide, -0.3)(rows[i]), line(wide, -0.3)(rows[i - 1]));
      m.only('near');
      for (let s = Math.ceil(chunk.s0 / plan.posts) * plan.posts; s < chunk.s1; s += plan.posts) { const st = stations.station(s); peg(m, st, line(wide - 0.26, curb)(st), 0.03, 0.82, sign); }
      m.only();
    }
  }

  function piers() {
    const { s0, s1 } = profile.bridge, { depth, pierSpacing } = BRIDGE, CONCRETE = [1, 0.99, 0.95];
    for (let s = s0 + pierSpacing; s < s1 - 20; s += pierSpacing) {
      const st = stations.station(s), m = meshers.for(stations.chunkAt(s)).style(HARD.concrete, CONCRETE).casts();
      const X = [st.lx, 0, st.lz], Y = [0, 1, 0], Z = [st.hx, 0, st.hz], top = st.y - depth;
      m.box([st.x, top - 0.6, st.z], X, Y, Z, 4.7, 0.6, 1);
      m.box([st.x, (top - 4) / 2, st.z], X, Y, Z, 1.55, (top + 4) / 2, 0.8, 'b');
      m.casts(false);
    }
    for (const [s, dir] of [[s0, 1], [s1, -1]]) {
      const st = stations.station(s), m = meshers.for(stations.chunkAt(s + dir)), X = [st.lx, 0, st.lz], Z = [st.hx, 0, st.hz];
      const o = (l, y, z) => [st.x + st.lx * l + st.hx * z * dir, st.y + y, st.z + st.lz * l + st.hz * z * dir];
      m.style(HARD.concrete, CONCRETE).box(o(0, -2.75, 0.55), X, [0, 1, 0], Z, st.hw + 1.1, 2.4, 0.5, 'b');
      for (const sign of [1, -1]) m.style(HARD.stone, [1.08, 1.06, 1.02]).box(o(sign * (st.hw + 0.75), 0.45, 0.25), X, [0, 1, 0], Z, 0.27, 0.95, 0.27, 'b');
    }
  }

  // Letters and bars on the road, as thin plates just above it.
  function lay(name, s0, s1, l0, l1, { back = false, raw = false, repeat = 1 } = {}) {
    if (raw && name !== 'joint') return; // ironwork is too small to be missed
    if (s0 < 0) { s0 += track.length; s1 += track.length; }
    const chunk = stations.chunkAt((s0 + s1) / 2), m = meshers.for(chunk), [u0, v0, u1, v1, layer] = rects[name];
    const cuts = [stations.station(s0), ...own(chunk).filter((q) => q.s > s0 + 0.2 && q.s < s1 - 0.2), stations.station(s1)], S = [s0, ...cuts.slice(1, -1).map((q) => q.s), s1];
    m.layer = layer; m.glow = 0;
    if (name !== 'chequer' && name !== 'white') m.only('near');
    for (let r = 0; r < repeat; r++) {
      const la = l0 + ((l1 - l0) * r) / repeat, lb = l0 + ((l1 - l0) * (r + 1)) / repeat, a = [], b = [];
      cuts.forEach((st, i) => {
        let t = (S[i] - s0) / (s1 - s0);
        if (back) t = 1 - t;
        const tone = marks.tone(st.s) * (name === 'white' ? 0.96 : 1);
        m.rgb = [tone, tone, tone];
        const n = stations.normal(st, la, out), p = stations.onRoad(st, la, 0.012), q = stations.onRoad(st, lb, 0.012);
        a.push(m.vertex(...p, n.x, n.y, n.z, back ? u1 : u0, v0 + (v1 - v0) * t));
        b.push(m.vertex(...q, n.x, n.y, n.z, back ? u0 : u1, v0 + (v1 - v0) * t));
      });
      const flip = lb > la;
      for (let i = 0; i + 1 < a.length; i++) if (flip) m.quad(a[i], a[i + 1], b[i + 1], b[i]); else m.quad(a[i], b[i], b[i + 1], a[i + 1]);
    }
    m.only();
  }

  // The strips beside the road again as a list of triangles by place, to find the ground under a point.
  const byChunk = [];
  for (const { chunk, m, from, to } of shapes) {
    const known = byChunk[chunk] ??= { P: m.p, seen: [], ground: [] };
    for (let i = from; i < to; i += 3) { known.ground.push(known.seen.length); known.seen.push(m.near[i], m.near[i + 1], m.near[i + 2]); }
  }
  for (const shape of byChunk) if (shape) { shape.P = Float64Array.from(shape.P); shape.holes = pigeonhole(shape, 3); }
  return { byChunk };
}
