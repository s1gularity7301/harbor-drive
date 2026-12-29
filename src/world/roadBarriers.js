// Guardrails, parapets, retaining walls, framed slopes and chevron boards, and
// the collision boxes that stand in for them.
import { HARD, HOLDS, below } from './roadMesher.js';
import { BAY, WEEP } from './roadMaterials.js';
import { SIGN } from './roadTextures.js';
import { LEFT, RIGHT } from './trackProfile.js';

const WHITE = [1.02, 1.02, 1.0], POST = [0.86, 0.86, 0.85];
// W-beam section: [outward from the road, height], 0.35 deep.
const BEAM = [
  [0.02, -0.175], [0.0, -0.152], [-0.078, -0.108], [-0.078, -0.062], [0.0, -0.016],
  [0.0, 0.016], [-0.078, 0.062], [-0.078, 0.108], [0.0, 0.152], [0.02, 0.175],
];
const RAIL_HEIGHT = 0.57, RAIL_OFFSET = 0.42;

// Openings in the harbour parapet where the quay can be reached.
export const QUAY_GAPS = [[58, 70], [206, 220], [338, 350], [502, 516], [628, 640], [4536, 4548]];

// Where that line is still the old solid wall: before the sheds, and at odd ends.
// Everywhere else it was replaced by pipes, so the boats show from the road.
export const SOLID = [[44, 58], [84, 102], [158, 196], [226, 244], [384, 416], [470, 480], [568, 590], [708, 744], [4436, 4442]];
const STUB = 0.7; // concrete pier left standing at each opening

const signUv = (rect) => [[rect[0], rect[2]], [rect[1], rect[3]]];

// Which walls hold back the foot of a cut, how high, and what they are made of.
export function wallTops({ profile, stations }) {
  const known = [new Map(), new Map()];
  // Height a toe wall must hold back, evened out so its coping runs in long lines.
  const held = (side, k) => {
    let h = known[side].get(k);
    if (h !== undefined) return h;
    const s = k * 2, st = stations.station(s), shelf = profile.valueAt('shelf', side, s), wall = profile.valueAt('wall', side, s);
    h = 0;
    if (wall > 0.05) {
      const toe = stations.beside(st, side, shelf - 0.02)[1];
      h = Math.max(0, stations.beside(st, side, shelf + wall / 9 + 0.03)[1] - toe);
    }
    known[side].set(k, h);
    return h;
  };
  const tops = {
    holds: (side, s) => profile.valueAt('wall', side, s) > 0.3 && profile.valueAt('shelf', side, s) < 20,
    // The leaning face at one place: `at(h, o)` is the point h metres above its foot and o
    // metres out of it towards the road. Null where there is no wall to speak of.
    face(side, s) {
      const height = tops.holds(side, s) ? tops.at(side, s) : 0;
      if (height < 0.35) return null;
      const st = stations.station(s), sign = side === LEFT ? 1 : -1, shelf = profile.valueAt('shelf', side, s), foot = stations.beside(st, side, shelf - 0.02)[1];
      return {
        st, sign, height, foot, out: [-st.lx * sign, 0, -st.lz * sign],
        at(h, o = 0) { const l = sign * (st.hw + shelf - 0.12 + ((height / 9) * (h + 0.3)) / (height + 0.42) - o); return [st.x + st.lx * l, foot + h, st.z + st.lz * l]; },
      };
    },
    at(side, s) {
      if (profile.valueAt('wall', side, s) < 0.02 && profile.valueAt('wall', side, s + 10) < 0.02 && profile.valueAt('wall', side, s - 10) < 0.02) return 0;
      const c = s / 2;
      let sum = 0, total = 0;
      for (let k = Math.ceil(c - 4); k <= c + 4; k++) {
        const w = 1 - Math.abs(k - c) / 4.001;
        sum += w * Math.max(held(side, k - 1), held(side, k), held(side, k + 1));
        total += w;
      }
      return sum / total;
    },
    // Two old ways of building in stone, and concrete where the state built the road.
    stone(side, s) {
      if (side === RIGHT ? s < 1800 : s > 2330 && s < 2440) return HARD.diamond;
      return profile.faceAt(side, s) === 'frame' || profile.valueAt('wall', side, s) > 3 || s > 2330 ? HARD.concrete : HARD.stone;
    },
  };
  return tops;
}

// Where the boards stand that warn of a tight bend: place, whether it turns left, and
// the way the board faces.
export function chevronBoards({ track, profile, field, stations }) {
  const boards = [];
  for (let s = 0; s < track.length;) {
    const k = track.curvatureAt(s), sharp = Math.abs(k), side = k > 0 ? RIGHT : LEFT, kind = profile.barrierAt(side, s);
    if (sharp < 1 / 78 || (kind !== 'rail' && kind !== 'cut')) { s += 4; continue; }
    const st = stations.station(s), sign = side === LEFT ? 1 : -1;
    const d = kind === 'rail' ? field.readStrip(side, st.at.i, st.at.f).width + 1.05 : Math.max(0.75, profile.valueAt('shelf', side, s) - 0.45);
    // Each turns a little towards the traffic it faces first.
    const a = Math.hypot(1, 0.3);
    boards.push({ s, st, side, left: k > 0, p: stations.beside(st, side, d), face: [(-st.hx - st.lx * sign * 0.3) / a, (-st.hz - st.lz * sign * 0.3) / a] });
    s += sharp > 1 / 40 ? 6 : 10;
  }
  return boards;
}

export function buildBarriers({ track, profile, field, stations, meshers, colliders, plan }) {
  const draw = !plan.cheap; // else roadLite.js does, and only the solid boxes are made here
  const add = (a, b, side, offsetA, offsetB, halfWidth, height, low, kind, back = 0) => {
    // Box spanning two stations, lying along the barrier's face.
    const p = stations.beside(a, side, offsetA), q = stations.beside(b, side, offsetB);
    const dx = q[0] - p[0], dz = q[2] - p[2], len = Math.hypot(dx, dz);
    if (len < 0.01) return;
    const y = (p[1] + q[1]) / 2, away = side === LEFT ? back : -back;
    colliders.add({
      cx: (p[0] + q[0]) / 2 + a.lx * away, cy: y + (height + low) / 2, cz: (p[2] + q[2]) / 2 + a.lz * away,
      hx: halfWidth, hy: (height - low) / 2 + Math.abs(q[1] - p[1]) / 2, hz: len / 2 + 0.06,
      yaw: Math.atan2(dx, dz), kind, dynamic: false,
    });
  };
  // Pairs of stations about `pitch` metres apart, whole-run ends included.
  const spans = (s0, s1, pitch) => {
    const n = Math.max(1, Math.round((s1 - s0) / pitch)), list = [];
    for (let i = 0; i <= n; i++) list.push(stations.station(s0 + ((s1 - s0) * i) / n));
    list.forEach((st, i) => { st.s = s0 + ((s1 - s0) * i) / n; });
    return list;
  };
  const tops = wallTops({ profile, stations });
  const middle = (st, l, foot, h) => [st.x + st.lx * l, foot + h, st.z + st.lz * l];
  const tight = (s) => Math.abs(track.curvatureAt(s));
  const stripWidth = (st, side) => field.readStrip(side, st.at.i, st.at.f).width;

  for (const side of [LEFT, RIGHT]) {
    const sign = side === LEFT ? 1 : -1;
    for (const { s0, s1, kind } of profile.barrierRuns(side)) {
      if (kind === 'rail') guardrail(side, sign, s0, s1);
      else if (kind === 'parapet') parapet(side, sign, s0, s1);
      else if (kind === 'cut') cutToe(side, s0, s1);
    }
    if (draw) { walls(side, sign); drains(side); frames(side, sign); }
  }
  if (draw) chevrons();

  function guardrail(side, sign, s0, s1) {
    const railD = (st) => stripWidth(st, side) + RAIL_OFFSET;
    const joints = s0 + 0.6 - 4 * Math.round(s0 / 4); // panels of 4 m meet at every post
    // Beam, on the shared stations so it bends as smoothly as the road.
    for (const chunk of draw ? stations.chunks : []) {
      const a = Math.max(s0, chunk.s0), b = Math.min(s1, chunk.s1);
      if (b - a < 0.3) continue;
      const m = meshers.for(chunk);
      const list = [stations.station(a), ...chunk.stations.filter((q) => q.s > a + 0.2 && q.s < b - 0.2), stations.station(b)];
      list[0].s = a; list[list.length - 1].s = b;
      m.style(HARD.rail, WHITE);
      let previous = -1;
      for (const st of list) {
        const d = railD(st);
        // Ends sink away from the road, as buried terminals do.
        const end = Math.min(st.s - s0, s1 - st.s), sink = Math.max(0, 1 - end / 4.5);
        const flare = d + 0.55 * sink * sink, foot = stations.beside(st, side, flare)[1];
        const y = foot + RAIL_HEIGHT - 0.78 * sink * sink;
        const start = m.count;
        for (let i = 0; i < BEAM.length; i++) {
          const [o, h] = BEAM[i], p = BEAM[Math.max(0, i - 1)], n = BEAM[Math.min(BEAM.length - 1, i + 1)];
          const ox = n[1] - p[1], oy = -(n[0] - p[0]), k = 1 / Math.hypot(ox, oy);
          const l = sign * (st.hw + flare + o);
          // Normal faces the road: minus the outward direction.
          m.vertex(st.x + st.lx * l, y + h, st.z + st.lz * l, -st.lx * sign * ox * k, -oy * k, -st.lz * sign * ox * k, st.s - joints, h + 0.175);
        }
        if (previous >= 0) {
          for (let i = 0; i + 1 < BEAM.length; i++) {
            const p = previous + i, q = start + i;
            if (side === LEFT) m.quad(p, p + 1, q + 1, q); else m.quad(p, q, q + 1, p + 1);
          }
          // The sun sees a plain strip between the beam's two lips.
          const top = BEAM.length - 1;
          m.shade.push(previous, start, start + top, previous, start + top, previous + top);
        }
        previous = start;
      }
    }
    // Posts, closer together on bends and beside drops.
    for (let s = s0 + 0.6, k = 0; s < s1 - 0.4 && draw; k++) {
      const st = stations.station(s), m = meshers.for(stations.chunkAt(s)).only('near');
      const end = Math.min(s - s0, s1 - s), sink = Math.max(0, 1 - end / 4.5);
      const p = stations.beside(st, side, railD(st) + 0.55 * sink * sink + 0.1);
      const top = 0.76 - 0.78 * sink * sink;
      if (sink > 0.7) { s += 2; k--; m.only(); continue; }
      m.style(HARD.steel, POST).post(p[0], p[1] - 0.25, p[2], 0.057, top + 0.25, 7).pole(p[0], p[1] - 0.05, p[2], 0.057, top + 0.05);
      const y = p[1] + RAIL_HEIGHT - 0.78 * sink * sink;
      m.box([p[0] - st.lx * sign * 0.075, y, p[2] - st.lz * sign * 0.075], [st.lx, 0, st.lz], [0, 1, 0], [st.hx, 0, st.hz], 0.035, 0.09, 0.04, 'x');
      if (k % 4 === 0 && sink === 0) reflector(m, st, [p[0], p[1] + top + 0.09, p[2]]);
      m.only();
      s += tight(s) > 1 / 70 ? 2 : 4;
    }
    const list = spans(s0, s1, 4);
    for (let i = 1; i < list.length; i++) {
      if (tight(list[i].s) > 1 / 70) {
        const mid = stations.station((list[i - 1].s + list[i].s) / 2);
        add(list[i - 1], mid, side, railD(list[i - 1]) + 0.03, railD(mid) + 0.03, 0.12, 0.85, -0.3, 'barrier');
        add(mid, list[i], side, railD(mid) + 0.03, railD(list[i]) + 0.03, 0.12, 0.85, -0.3, 'barrier');
      } else add(list[i - 1], list[i], side, railD(list[i - 1]) + 0.03, railD(list[i]) + 0.03, 0.12, 0.85, -0.3, 'barrier');
    }
  }

  function reflector(m, st, [x, y, z]) {
    // Orange disc towards the traffic on either side.
    const [[u0, u1], [v0, v1]] = signUv(SIGN.reflector), R = 0.055;
    m.style(HARD.signs, [1.1, 1.05, 1], 0.25);
    for (const f of [-1, 1]) {
      const N = [st.hx * f, 0, st.hz * f], corner = (a, r) => {
        const c = Math.cos(a) * r, q = Math.sin(a) * r;
        return m.vertex(x + N[0] * 0.012 + N[2] * c * R, y + q * R, z + N[2] * 0.012 - N[0] * c * R, ...N, u0 + (u1 - u0) * (0.5 + 0.5 * c), v0 + (v1 - v0) * (0.5 + 0.5 * q));
      };
      const middle = corner(0, 0), rim = [];
      for (let k = 0; k < 10; k++) rim.push(corner((k / 10) * Math.PI * 2, 1));
      for (let k = 0; k < 10; k++) m.tri(middle, rim[k], rim[(k + 1) % 10]);
    }
    m.style(HARD.steel, [0.8, 0.8, 0.8]);
    m.box([x, y - 0.06, z], [st.lx, 0, st.lz], [0, 1, 0], [st.hx, 0, st.hz], 0.012, 0.07, 0.006, 'b');
  }

  function parapet(side, sign, s0, s1) {
    const section = [[-0.18, -0.4], [-0.18, 0.1], [-0.15, 0.72], [-0.11, 0.77], [0.11, 0.77], [0.15, 0.72], [0.18, -0.4]];
    const gaps = QUAY_GAPS.filter(([a, b]) => a > s0 && b < s1);
    let from = s0;
    const runs = [];
    for (const [a, b] of gaps) { runs.push([from, a]); from = b; }
    runs.push([from, s1]);
    const D = (st) => stripWidth(st, side) + 0.32;
    for (const [a, b] of runs) {
      // Cut the run into solid stretches and the pipes between them.
      const loop = [0, track.length].map((q) => Math.min(Math.abs(q - a), Math.abs(q - b)) < 0.1);
      const cuts = [...(loop[0] ? [] : [[a, a + STUB]]), ...SOLID.filter(([p, q]) => q > a && p < b).map(([p, q]) => [Math.max(p, a), Math.min(q, b)]), ...(loop[1] ? [] : [[b - STUB, b]])];
      let done = a;
      for (const [p, q] of cuts) {
        if (!draw) break;
        if (p > done + 0.1) pipes(side, sign, done, p, D);
        if (q > done) solid(side, sign, Math.max(p, done), q, D, [a, b], section, gaps);
        done = Math.max(done, q);
      }
      if (draw && b > done + 0.1) pipes(side, sign, done, b, D);
      const list = spans(a, b, 6);
      for (let i = 1; i < list.length; i++) add(list[i - 1], list[i], side, D(list[i - 1]), D(list[i]), 0.18, 0.77, -0.4, 'barrier');
    }
  }

  // Three painted pipes on round posts, set in a low kerb.
  function pipes(side, sign, s0, s1, D) {
    const PIPES = [[0.36, 0.03], [0.6, 0.03], [0.84, 0.038]], SIDES = 6;
    // The newer half of the line is cream, the older white and rusting.
    const paint = s0 > 340 && s0 < 640 ? [0.98, 0.95, 0.84] : [1.02, 1.02, 1.0];
    const kerb = [[-0.15, -0.35], [-0.13, 0.14], [0.13, 0.14], [0.15, -0.35]];
    for (const chunk of stations.chunks) {
      const from = Math.max(s0, chunk.s0), to = Math.min(s1, chunk.s1);
      if (to - from < 0.05) continue;
      const m = meshers.for(chunk), n = Math.max(1, Math.ceil((to - from) / (tight((from + to) / 2) > 1 / 400 ? 2.5 : 5)));
      let before = null;
      for (let i = 0; i <= n; i++) {
        const s = from + ((to - from) * i) / n, st = stations.station(s), d = D(st), foot = stations.beside(st, side, d)[1];
        const at = (o, h) => { const l = sign * (st.hw + d + o); return [st.x + st.lx * l, foot + h, st.z + st.lz * l]; };
        const here = { s, foot, at, rings: [] };
        for (const [h, r] of PIPES) {
          const ring = [];
          m.style(HARD.steel, paint);
          for (let k = 0; k <= SIDES; k++) {
            const a = (k / SIDES) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a);
            ring.push(m.vertex(...at(c * r, h + q * r), st.lx * sign * c, q, st.lz * sign * c, s, a * r));
          }
          here.rings.push(ring);
        }
        if (before) {
          PIPES.forEach(([h, r], p) => {
            const u = before.rings[p], v = here.rings[p];
            for (let k = 0; k < SIDES; k++) if (side === LEFT) m.quad(u[k], v[k], v[k + 1], u[k + 1]); else m.quad(u[k], u[k + 1], v[k + 1], v[k]);
            m.screen(before.at(0, h - r), at(0, h - r), at(0, h + r), before.at(0, h + r));
          });
          m.style(HARD.concrete, [0.98, 0.97, 0.93]);
          for (let k = 0; k + 1 < kerb.length; k++) {
            const [p, q] = [kerb[k], kerb[k + 1]], w = [before.at(...p), at(...p), at(...q), before.at(...q)];
            if (side === LEFT) m.face(w[1], w[0], w[3], w[2], [here.s, before.s]); else m.face(...w, [before.s, here.s]);
          }
        }
        before = here;
      }
    }
    const count = Math.max(1, Math.round((s1 - s0) / 3));
    for (let i = 0; i < count; i++) {
      const s = s0 + ((i + 0.5) * (s1 - s0)) / count, st = stations.station(s), p = stations.beside(st, side, D(st));
      meshers.for(stations.chunkAt(s)).style(HARD.steel, paint).post(p[0], p[1] + 0.1, p[2], 0.055, 0.78, 7).pole(p[0], p[1] + 0.1, p[2], 0.055, 0.78);
    }
  }

  // The old wall. `whole` is the stretch between two openings it belongs to.
  function solid(side, sign, a, b, D, whole, section, gaps) {
    for (const chunk of stations.chunks) {
      const p = Math.max(a, chunk.s0), q = Math.min(b, chunk.s1);
      if (q - p < 0.1) continue;
      const m = meshers.for(chunk).style(HARD.concrete, [1.04, 1.03, 1.0]);
      const n = Math.max(1, Math.round((q - p) / 2));
      let previous = -1, core = null;
      for (let i = 0; i <= n; i++) {
        const s = p + ((q - p) * i) / n, st = stations.station(s), d = D(st), foot = stations.beside(st, side, d)[1];
        const start = m.count;
        let run = 0;
        for (let k = 0; k + 1 < section.length; k++) {
          const [o0, h0] = section[k], [o1, h1] = section[k + 1], len = Math.hypot(o1 - o0, h1 - h0);
          const no = -(h1 - h0) / len, nh = (o1 - o0) / len;
          for (const [o, h, u] of [[o0, h0, run], [o1, h1, run + len]]) {
            const l = sign * (st.hw + d + o);
            m.vertex(st.x + st.lx * l, foot + h, st.z + st.lz * l, st.lx * sign * no, nh, st.lz * sign * no, s, u);
          }
          run += len;
        }
        if (previous >= 0) {
          for (let k = 0; k < (section.length - 1) * 2; k += 2) {
            const e = previous + k, f = start + k;
            if (side === LEFT) m.quad(e, f, f + 1, e + 1); else m.quad(e, e + 1, f + 1, f);
          }
          m.screen(...core, middle(st, sign * (st.hw + d), foot, 0.76), middle(st, sign * (st.hw + d), foot, -0.1));
        }
        core = [middle(st, sign * (st.hw + d), foot, -0.1), middle(st, sign * (st.hw + d), foot, 0.76)];
        previous = start;
        // Close the ends at each gap.
        if ((i === 0 && Math.abs(s - a) < 1e-6) || (i === n && Math.abs(s - b) < 1e-6)) {
          const opening = Math.abs(s - whole[0]) < 1e-6 || Math.abs(s - whole[1]) < 1e-6;
          const f = i === 0 ? -1 : 1, c = m.count;
          for (const [o, h] of section) {
            const l = sign * (st.hw + d + o);
            m.vertex(st.x + st.lx * l, foot + h, st.z + st.lz * l, st.hx * f, 0, st.hz * f, o, h);
          }
          for (let k = 1; k + 1 < section.length; k++) m.tri(c, c + k, c + k + 1);
          if (gaps.length && opening) {
            const uv = signUv(SIGN.stripe), l0 = sign * (st.hw + d - 0.15), l1 = sign * (st.hw + d + 0.15);
            const o = 0.012 * f, X = st.x + st.hx * o, Z = st.z + st.hz * o;
            m.style(HARD.signs);
            const A = [X + st.lx * l0, foot + 0.12, Z + st.lz * l0], B = [X + st.lx * l1, foot + 0.12, Z + st.lz * l1];
            const C = [B[0], foot + 0.66, B[2]], E = [A[0], foot + 0.66, A[2]];
            if (f * sign < 0) m.face(A, B, C, E, [uv[0][0], uv[0][1] * 0.5], uv[1]); else m.face(B, A, E, C, [uv[0][0], uv[0][1] * 0.5], uv[1]);
            m.style(HARD.concrete, [1.04, 1.03, 1.0]);
          }
        }
      }
    }
  }

  // The foot of a cut stops a car even where no rail stands before it.
  function cutToe(side, s0, s1) {
    const list = spans(s0, s1, 4);
    // Heights are taken on the shelf, just before the ground starts to climb.
    const D = (st) => profile.valueAt('shelf', side, st.s) - 0.02;
    for (let i = 1; i < list.length; i++) add(list[i - 1], list[i], side, D(list[i - 1]), D(list[i]), 0.3, 1.6, -0.6, 'wall', 0.2);
  }

  // Retaining walls: a leaning face under a coping that stands out over it and throws a line
  // of shade. Cast ones are parted every BAY metres by a joint filled with dark sealant.
  function walls(side, sign) {
    const GAP = 0.036, DEEP = 0.034; // half of what a joint takes from the face, and how far in the sealant sits
    for (const chunk of stations.chunks) {
      if (chunk.kind !== 'open') continue;
      const m = meshers.for(chunk), joints = [];
      for (let k = Math.ceil((chunk.s0 + 0.3) / BAY); k * BAY < chunk.s1 - 0.3; k++) if (tops.holds(side, k * BAY) && tops.stone(side, k * BAY) === HARD.concrete) joints.push(k * BAY);
      const rows = [
        ...chunk.stations.filter((st, i, all) => i === 0 || i === all.length - 1 || !joints.some((s) => Math.abs(st.s - s) < 0.15)),
        ...joints.flatMap((s) => [stations.station(s - GAP), stations.station(s + GAP)]),
      ].sort((a, b) => a.s - b.s);
      let previous = -1, before = false, last = null;
      for (const st of rows) {
        const wall = profile.valueAt('wall', side, st.s), shelf = profile.valueAt('shelf', side, st.s);
        const toe = wall > 0.3 && shelf < 20 ? stations.beside(st, side, shelf - 0.02) : null;
        const height = toe ? tops.at(side, st.s) : 0;
        if (!toe || height < 0.35) { previous = -1; continue; }
        const stone = tops.stone(side, st.s);
        const rise = toe[1] + height + 0.12, lean = height / 9;
        const at = (o, y) => { const l = sign * (st.hw + shelf + o); return [st.x + st.lx * l, y, st.z + st.lz * l]; };
        const nx = -st.lx * sign, nz = -st.lz * sign, sky = 1 - 0.26 * Math.min(1, height / 7); // the foot of a deep cut sees less of the sky
        const ring = (rock) => {
          m.style(rock + HOLDS, rock === HARD.concrete ? [0.98, 0.97, 0.94] : rock === HARD.stone ? [0.9, 0.9, 0.87] : [1, 0.99, 0.96], below(height + 0.42));
          m.lit = [1, sky, 0, 0];
          const first = m.vertex(...at(-0.12, toe[1] - 0.3), nx, 0.11, nz, st.s, -0.3);
          m.lit = [1, 1, 0, 0];
          m.glow = 0;
          m.vertex(...at(-0.12 + lean, rise), nx, 0.11, nz, st.s, height + 0.12);
          // The coping: underside, front, broken edge, top, back.
          m.style(HARD.concrete, [1.04, 1.03, 0.99]);
          const strip = (o0, y0, o1, y1, nh, ny, v0, v1) => { m.vertex(...at(o0 + lean, y0), nx * nh, ny, nz * nh, st.s, v0); m.vertex(...at(o1 + lean, y1), nx * nh, ny, nz * nh, st.s, v1); };
          m.lit = [1, 0.6, 0, 0];
          strip(-0.13, rise - 0.1, -0.2, rise - 0.1, 0, -1, 0, 0.07);
          m.lit = [1, 1, 0, 0];
          strip(-0.2, rise - 0.1, -0.2, rise + 0.09, 1, 0, 0.1, 0.29);
          strip(-0.2, rise + 0.09, -0.165, rise + 0.12, 0.65, 0.76, 0.29, 0.33);
          strip(-0.165, rise + 0.12, 0.32, rise + 0.12, 0, 1, 0.33, 0.82);
          strip(0.32, rise + 0.12, 0.34, rise - 0.5, -1, 0, 0, 0.62);
          return first;
        };
        // Finish the old material here before the next one starts.
        const start = ring(previous >= 0 ? before : stone);
        if (previous >= 0) {
          const parted = last.cut && joints.some((s) => Math.abs(st.s - GAP - s) < 1e-3);
          for (let k = parted ? 2 : 0; k < 12; k += 2) {
            const e = previous + k, f = start + k;
            m.casts(k === 0 || k > 7); // the lip under the coping is too fine for a shadow map
            if (side === LEFT) m.quad(e, f, f + 1, e + 1); else m.quad(e, e + 1, f + 1, f);
          }
          m.casts(false);
          if (parted) {
            // Two slanting cheeks and the sealant between them.
            const lines = [last.at, last.at, at, at].map((p, i) => {
              const along = i === 1 ? GAP - 0.013 : i === 2 ? 0.013 - GAP : 0, inwards = i === 1 || i === 2 ? DEEP : 0;
              return [p(-0.12 + inwards, toe[1] - 0.3), p(-0.12 + lean + inwards, rise)].map((q) => [q[0] + st.hx * along, q[1], q[2] + st.hz * along]);
            });
            for (let i = 0; i < 3; i++) {
              const [p, q] = side === LEFT ? [lines[i], lines[i + 1]] : [lines[i + 1], lines[i]];
              if (i === 1) m.style(HARD.concrete, [0.25, 0.24, 0.22]); else m.style(HARD.concrete, [0.86, 0.85, 0.81]);
              m.face(p[0], q[0], q[1], p[1], [st.s, st.s + 0.03], [-0.3, height + 0.12]);
            }
          }
        }
        last = { at, cut: joints.some((s) => Math.abs(st.s + GAP - s) < 1e-3) };
        previous = previous >= 0 && before !== stone ? ring(stone) : start;
        before = stone;
      }
      m.lit = [1, 1, 0, 0];
    }
  }

  // Drain pipes through the walls, at the places where the shader lets them weep. Only the
  // row at hand height is built; the shader paints the ones above it.
  function drains(side) {
    const R = 0.05, sides = plan.tier === 'high' ? 7 : 6;
    for (let k = 0; (k + 0.5) * WEEP.gap < track.length; k++) {
      const s = (k + 0.5) * WEEP.gap, h = WEEP.height;
      if (!tops.holds(side, s) || stations.chunkAt(s).kind !== 'open') continue;
      const wall = tops.face(side, s);
      if (!wall || wall.height < h + 0.35) continue;
      const { st, out: N } = wall, m = meshers.for(stations.chunkAt(s)).only('close'), back = [], front = [], edge = [], hole = [];
      for (let i = 0; i <= sides; i++) {
        const a = (i / sides) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a);
        const p = (o, r) => { const e = wall.at(h, o); return [e[0] + st.hx * c * r, e[1] + q * r, e[2] + st.hz * c * r]; };
        // Grey pipe, a thickness to its lip, and darkness inside.
        m.style(HARD.concrete, [0.55, 0.55, 0.52]);
        back.push(m.vertex(...p(-0.02, R), st.hx * c, q, st.hz * c, 0.3, 0.3));
        front.push(m.vertex(...p(0.055, R), st.hx * c, q, st.hz * c, 0.3, 0.3));
        edge.push(m.style(HARD.concrete, [0.66, 0.66, 0.62]).vertex(...p(0.055, R), ...N, 0.3, 0.3), m.vertex(...p(0.055, R * 0.8), ...N, 0.3, 0.3));
        hole.push(m.style(HARD.concrete, [0.05, 0.05, 0.05]).vertex(...p(0.045, R * 0.82), ...N, 0.3, 0.3));
      }
      const quad = (a, b, c, d) => (side === LEFT ? m.quad(a, b, c, d) : m.quad(d, c, b, a));
      for (let i = 0; i < sides; i++) {
        if (i > 0 && i < sides - 1) m.tri(hole[0], hole[side === LEFT ? i : i + 1], hole[side === LEFT ? i + 1 : i]);
        quad(front[i], front[i + 1], back[i + 1], back[i]);
        quad(edge[2 * i + 1], edge[2 * i], edge[2 * i + 2], edge[2 * i + 3]);
      }
      m.only();
    }
  }

  // Cast concrete lattice pinned over the soft cuts, standard on Japanese hill roads. Its
  // nodes are measured on the slope, so it bends with the ground, and a beam closes the top.
  function frames(side, sign) {
    const pitch = 2.4;
    const beam = (m, p, q, n, w, h, proud) => {
      const along = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], l = Math.hypot(...along);
      if (l < 0.3) return;
      for (let i = 0; i < 3; i++) along[i] /= l;
      const dot = n[0] * along[0] + n[1] * along[1] + n[2] * along[2], up = n.map((v, i) => v - along[i] * dot), k = Math.hypot(...up);
      const Y = up.map((v) => v / k), X = [Y[1] * along[2] - Y[2] * along[1], Y[2] * along[0] - Y[0] * along[2], Y[0] * along[1] - Y[1] * along[0]];
      m.box([0, 1, 2].map((i) => (p[i] + q[i]) / 2 + Y[i] * proud), X, Y, along, w, h, l / 2, 'bz');
    };
    for (const { s0, s1, kind } of profile.faceRuns(side)) {
      if (kind !== 'frame') continue;
      let before = null;
      for (let s = s0 + 5; s < s1 - 4; s += pitch) {
        const st = stations.station(s), m = meshers.for(stations.chunkAt(s)).style(HARD.concrete, [1.0, 0.99, 0.95]);
        const from = profile.valueAt('shelf', side, s) + profile.valueAt('wall', side, s) / 9 + 0.35, to = stations.crest(st, side) - 0.1;
        if (to - from < 1.2) { before = null; continue; }
        // Up the slope in equal strides; the last one ends at the crest.
        const nodes = [stations.beside(st, side, from)];
        let last = nodes[0], gone = 0;
        for (let d = from + 0.3; ; d += 0.3) {
          const here = stations.beside(st, side, Math.min(d, to));
          gone += Math.hypot(here[0] - last[0], here[1] - last[1], here[2] - last[2]);
          last = here;
          if (d >= to) { if (gone < 0.45 * pitch && nodes.length > 1) nodes[nodes.length - 1] = here; else nodes.push(here); break; }
          if (gone >= pitch - 0.2) { nodes.push(here); gone = 0; }
        }
        // Out of the slope at every node.
        const normals = nodes.map((_, k) => {
          const a = nodes[Math.max(0, k - 1)], b = nodes[Math.min(nodes.length - 1, k + 1)], u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
          const n = [u[1] * st.hz, u[2] * st.hx - u[0] * st.hz, -u[1] * st.hx], l = Math.hypot(...n) * (n[1] < 0 ? -1 : 1);
          return n.map((v) => v / l);
        });
        for (let k = 1; k < nodes.length; k++) beam(m, nodes[k - 1], nodes[k], normals[k], 0.16, 0.2, 0.03);
        if (before) {
          for (let k = 0; k < Math.min(nodes.length, before.length) - 1; k++) beam(m, before[k], nodes[k], normals[k], 0.13, 0.18, 0.02);
          beam(m, before[before.length - 1], nodes[nodes.length - 1], normals[nodes.length - 1], 0.17, 0.24, 0.03);
        }
        before = nodes;
      }
    }
  }

  function chevrons() {
    for (const { s, st, p, left, face: [bx, bz] } of chevronBoards({ track, profile, field, stations })) {
      const m = meshers.for(stations.chunkAt(s));
      m.style(HARD.steel, POST).post(p[0], p[1] - 0.2, p[2], 0.032, 2.0, 6).pole(p[0], p[1] - 0.05, p[2], 0.032, 1.1);
      const w = 0.38, y = p[1] + 1.38;
      for (const f of [-1, 1]) {
        const nx = -bx * f, nz = -bz * f;
        const ux = nz, uz = -nx; // viewer's right when facing the board
        const cx = p[0] + nx * 0.045, cz = p[2] + nz * 0.045;
        const uv = signUv((f < 0) === left ? SIGN.chevronL : SIGN.chevronR);
        m.style(HARD.signs, [1, 1, 1], 0.04).casts();
        m.face([cx - ux * w, y - w, cz - uz * w], [cx + ux * w, y - w, cz + uz * w], [cx + ux * w, y + w, cz + uz * w], [cx - ux * w, y + w, cz - uz * w], uv[0], uv[1]);
        m.casts(false);
      }
    }
  }
}
