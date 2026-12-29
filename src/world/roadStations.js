// The lap cut into chunks of cross-section stations. Every mesh along the road
// is built on these same stations, so neighbouring surfaces share their edges.
import { LEFT } from './trackProfile.js';

const CHUNK = 125;

// `plan` thins them out for the cheap tiers: rows at most `row` metres apart, with `far`
// marking the few that are left for a distant look, and one at each of `must`.
export function createStations(track, profile, field, plan = {}, must = []) {
  const { tunnel, bridge } = profile;
  const breaks = [0, tunnel.s0, tunnel.s1, bridge.s0, bridge.s1, track.length];
  const kinds = ['open', 'tunnel', 'open', 'bridge', 'open'];
  const chunks = [];

  const station = (s) => {
    const o = track.sample(s, {});
    // The end of the lap must land on table index 0 or count, never fall between.
    const at = { ...track.locate(o.pos.x, o.pos.z, s) };
    const st = { s, at, x: o.pos.x, y: o.pos.y, z: o.pos.z, hx: at.hx, hz: at.hz, lx: at.hz, lz: -at.hx, hw: at.hw, tb: at.tb };
    at.l = 0;
    at.s = s;
    return st;
  };

  // How far the road's edges stray when station m between a and c is left out.
  const stray = (a, m, c) => {
    const t = (m.s - a.s) / (c.s - a.s);
    let worst = 0;
    for (const l of [-1, 1]) {
      const at = (st) => [st.x + st.lx * st.hw * l, st.y + st.tb * st.hw * l, st.z + st.lz * st.hw * l];
      const p = at(a), q = at(m), r = at(c);
      worst = Math.max(worst, Math.hypot(q[0] - p[0] - (r[0] - p[0]) * t, q[1] - p[1] - (r[1] - p[1]) * t, q[2] - p[2] - (r[2] - p[2]) * t));
    }
    return worst;
  };

  for (let b = 0; b + 1 < breaks.length; b++) {
    const n = Math.max(1, Math.round((breaks[b + 1] - breaks[b]) / CHUNK));
    for (let k = 0; k < n; k++) {
      const s0 = breaks[b] + ((breaks[b + 1] - breaks[b]) * k) / n;
      const s1 = breaks[b] + ((breaks[b + 1] - breaks[b]) * (k + 1)) / n;
      let bend = 0;
      for (let s = s0; s <= s1; s += 5) bend = Math.max(bend, Math.abs(track.curvatureAt(s)));
      const steps = 16 * Math.ceil((s1 - s0) / (bend > 1 / 45 ? 0.6 : 1) / 16);
      // One ghost station at each end gives seamless normals across chunks.
      const list = [];
      for (let i = -1; i <= steps + 1; i++) list.push(station(s0 + ((s1 - s0) * i) / steps));
      // The road skips every other station where that moves its edges by no more
      // than a few millimetres. The ground beside it gets them all.
      const fine = list.slice(1, -1);
      fine.forEach((st, i) => { st.own = i % 2 === 0 || stray(fine[i - 1], st, fine[i + 1]) > 0.004; });
      if (plan.cheap) {
        const thin = (from, reach, slack, mark) => {
          let a = 0;
          mark(from[0]);
          for (let j = 1; j < from.length; j++) {
            let fits = from[j].s - from[a].s <= reach && !from[j - 1].must;
            for (let m = a + 1; fits && m < j; m++) fits = stray(from[a], from[m], from[j]) <= slack;
            if (!fits) { a = j - 1; mark(from[a]); }
          }
          mark(from[from.length - 1]);
        };
        fine.forEach((st) => { st.own = false; });
        for (const s of must) if (s > s0 && s < s1) fine[Math.round(((s - s0) / (s1 - s0)) * steps)].must = true;
        fine[0].must = false;
        thin(fine, kinds[b] === 'tunnel' ? 5 : plan.row, plan.stray, (st) => { st.own = true; });
        fine.forEach((st) => { st.must = false; });
        thin(fine.filter((st) => st.own), plan.farRow, plan.farStray, (st) => { st.far = true; });
      }
      const own = fine.filter((st) => st.own);
      // A banked road twists: enough columns that its flat triangles never show.
      let twist = 0;
      for (let i = 1; i < own.length; i++) twist = Math.max(twist, Math.abs(own[i].tb - own[i - 1].tb) * own[i].hw * 0.5);
      const columns = kinds[b] === 'tunnel' ? 12 : [4, 6, 8].find((c) => twist / c < 0.0012) ?? 12;
      chunks.push({ index: chunks.length, kind: kinds[b], s0, s1, stations: own, columns, ghosts: list });
    }
  }

  const probe = { s: 0, l: 0, i: 0, f: 0, hx: 1, hz: 0, y: 0, tb: 0, hw: 0 };
  const aim = (at, l) => {
    probe.s = at.s; probe.i = at.i; probe.f = at.f; probe.hx = at.hx; probe.hz = at.hz;
    probe.y = at.y; probe.tb = at.tb; probe.hw = at.hw;
    probe.l = l;
    return probe;
  };
  const util = {
    chunks,
    chunkAt: (s) => {
      const u = ((s % track.length) + track.length) % track.length;
      return chunks.find((c) => u >= c.s0 && u < c.s1) ?? chunks[0];
    },
    station,
    // Point on the road plane at plan lateral l, raised by h.
    onRoad: (st, l, h = 0) => [st.x + st.lx * l, st.y + l * st.tb + h, st.z + st.lz * l],
    // Ground point d metres beyond the road edge; the field's info is left filled.
    beside: (st, side, d, lift = 0) => {
      const l = (side === LEFT ? 1 : -1) * (st.hw + d);
      const x = st.x + st.lx * l, z = st.z + st.lz * l;
      return [x, field.roadside(aim(st.at, l), x, z) + lift, z];
    },
    // Same plan point with a height measured from the road edge instead.
    beyond: (st, side, d, h) => {
      const sign = side === LEFT ? 1 : -1, l = sign * (st.hw + d);
      return [st.x + st.lx * l, st.y + sign * st.hw * st.tb + h, st.z + st.lz * l];
    },
    normal: (st, l, out) => track.normalAt(aim(st.at, l), out),
    // Distance beyond the road edge at which the cut meets the natural hillside.
    crest: (st, side, step = 0.45) => {
      const reach = profile.valueAt('reach', side, st.s), wall = profile.valueAt('wall', side, st.s);
      const from = Math.max(profile.valueAt('shelf', side, st.s), 0.2) + wall / 9;
      let last = from;
      for (let d = from + 0.05; d < reach - 2.5; d += step) {
        util.beside(st, side, d);
        if (field.info.cut < 0.42) break;
        last = d;
      }
      return last;
    },
  };
  return util;
}
