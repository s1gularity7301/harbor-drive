// What belongs to the retaining walls and cuts of a Japanese hill road, medium and high only:
// concrete ribs and footings in the block walls, the gutter at the foot, ferns in the joints,
// the rockfall fence on top, the power supply of the tunnel, signs, reflectors, and the two
// lamps of the bend below the net. Small things show from near only and none of them can be hit.
import { hash2 } from '../core/math.js';
import { now } from '../core/daytime.js';
import { LAMP, addLamp } from '../fx/lamps.js';
import { HARD, HOLDS, below } from './roadMesher.js';
import { BAY, WEEP } from './roadMaterials.js';
import { wallTops } from './roadBarriers.js';
import { SIGN } from './roadTextures.js';
import { LEFT, RIGHT } from './trackProfile.js';

const CONCRETE = [0.97, 0.96, 0.92], ZINC = [0.56, 0.58, 0.57], STEP = 2.7;
// Side, from, to. The fences end a little before the portals, whose parapets take over.
const FENCES = [[LEFT, 2378, 2460], [RIGHT, 2434, 2460], [LEFT, 2763.5, 2788], [RIGHT, 2763.5, 2784]];
const SUPPLY = { side: RIGHT, s: 2437.4, to: 2460.8, high: 3.05 };
// Reflectors on the walls either side of the tunnel, and on low posts under the cliff in the bend.
const MARKED = [[LEFT, 2345, 2460], [RIGHT, 2430, 2460], [LEFT, 2764, 2800], [RIGHT, 2764, 2790]], POSTS = [LEFT, 3388, 3560, 12];
const LAMPS = [[RIGHT, 3407], [RIGHT, 3452]];
const STONES = [[RIGHT, 2399, 'km24'], [RIGHT, 3400.5, 'km34']]; // kilometre posts

export function buildWallWorks({ plan, profile, stations, field, meshers }) {
  const tops = wallTops({ profile, stations }), fine = plan.tier === 'high', UP = [0, 1, 0];
  const mesher = (s, run = 'near') => meshers.for(stations.chunkAt(s)).only(run);
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  // Axes of something mounted on a wall: along it, up, and out of it.
  const axes = (wall) => [cross(UP, wall.out), UP, wall.out];
  const open = (s) => stations.chunkAt(s).kind === 'open';

  // Flat faces along a wall over a section of points [out of the wall, height], from its foot upwards.
  const strip = (side, s0, s1, section, dress, run) => {
    const n = Math.max(1, Math.round((s1 - s0) / STEP));
    let a = tops.face(side, s0), sa = s0;
    for (let i = 1; i <= n; i++) {
      const sb = s0 + ((s1 - s0) * i) / n, b = tops.face(side, sb);
      if (a && b && open((sa + sb) / 2)) {
        const m = mesher((sa + sb) / 2, run), p = section(a), q = section(b);
        for (let k = 0; k + 1 < p.length; k++) {
          dress(m, k, a);
          const [c, d, e, f] = side === LEFT ? [a, b, p, q] : [b, a, q, p], u = side === LEFT ? [sa, sb] : [sb, sa];
          const corners = [c.at(e[k][1], e[k][0]), d.at(f[k][1], f[k][0]), d.at(f[k + 1][1], f[k + 1][0]), c.at(e[k + 1][1], e[k + 1][0])], wide = Math.hypot(p[k + 1][0] - p[k][0], p[k + 1][1] - p[k][1]);
          if (m.layer === HARD.lid) m.face(...corners.slice(1), corners[0], [0, wide], [u[1], u[0]]); // its pattern runs the other way
          else m.face(...corners, u, [p[k][1], p[k][1] + wide]);
        }
        m.only();
      }
      a = b; sa = sb;
    }
  };
  // Stretches of a side where `is(s)` holds, found in steps of a metre.
  const stretches = (from, to, is) => {
    const list = [];
    for (let s = from, start = null; s <= to; s++) {
      const yes = s < to && is(s);
      if (yes && start === null) start = s;
      if (!yes && start !== null) { if (s - start > 2) list.push([start, s - 1]); start = null; }
    }
    return list;
  };

  for (const side of [LEFT, RIGHT]) {
    const blocks = (s) => open(s) && tops.holds(side, s) && tops.stone(side, s) === HARD.diamond && tops.at(side, s) > 0.5;
    for (const [from, to] of stretches(1500, 2461, blocks)) {
      // The footing the blocks stand on.
      strip(side, from, to, () => [[0.10, -0.3], [0.10, 0.09], [0.06, 0.13], [-0.01, 0.13]], (m) => m.style(HARD.concrete, [0.72, 0.72, 0.66]));
      // A band of concrete across the wall where it grows too high for one pile of blocks.
      for (const [a, b] of stretches(from, to, (s) => tops.at(side, s) > 5.3)) strip(side, a, b + 0.9, () => [[-0.01, 4.42], [0.045, 4.42], [0.045, 4.78], [-0.01, 4.78]], (m, k, wall) => m.style(HARD.concrete + (k === 1 ? HOLDS : 0), k ? CONCRETE : [0.6, 0.6, 0.57], k === 1 ? below(wall.height - 4.3) : 0));
      // Upright ribs part the blocks into bays, each with a filled joint down its middle.
      for (let k = Math.ceil(from / BAY); k * BAY < to; k++) rib(side, k * BAY);
    }
    // The gutter at the foot of the walls that stand behind bare paving, partly lidded.
    for (const [from, to] of stretches(1250, 3420, (s) => open(s) && profile.vergeAt(side, s) === 'bare' && tops.face(side, s))) {
      strip(side, from, to, () => [[0.50, -0.06], [0.50, 0.075], [0.42, 0.075], [0.41, 0.012], [0.03, 0.012]], (m, k) => m.style(HARD.concrete, k < 2 ? [0.96, 0.95, 0.91] : [0.46, 0.45, 0.38]), 'close');
      for (let k = Math.ceil(from / BAY); k * BAY + 4.8 < to; k++) {
        const s = k * BAY + 1.8 + 1.2 * Math.floor(2 * hash2(k, side + 5));
        strip(side, s, s + 1.8, () => [[0.425, 0.03], [0.425, 0.088], [0.035, 0.088]], (m, q) => m.style(q ? HARD.lid : HARD.concrete, q ? [0.95, 0.95, 0.92] : [0.5, 0.5, 0.47]), 'close');
      }
    }
    if (fine) ferns(side);
  }
  for (const f of FENCES) fence(...f);
  for (const [side, from, to] of MARKED) for (let s = Math.ceil(from / BAY) * BAY + BAY / 2; s < to; s += BAY) {
    const wall = tops.face(side, s);
    if (!wall || wall.height < 1.15) continue;
    const m = mesher(s), [X, Y, Z] = axes(wall);
    m.style(HARD.steel, ZINC).box(wall.at(0.95, 0.025), X, Y, Z, 0.016, 0.03, 0.03);
    eyes(m, wall.st, wall.at(0.95, 0.098), side);
    m.only();
  }
  supply();
  warnings();
  for (const [side, s, name] of STONES) milestone(side, s, name);
  for (let [side, s, to, gap] = POSTS; s < to; s += gap) {
    const st = stations.station(s), p = stations.beside(st, side, profile.valueAt('shelf', side, s) - 0.1), m = mesher(s);
    m.style(HARD.steel, [1.02, 1.02, 1]).post(p[0], p[1] - 0.15, p[2], 0.03, 0.97, 6);
    eyes(m, st, [p[0], p[1] + 0.72, p[2]], side, 0.036);
    m.only();
  }
  for (const [side, s] of LAMPS) lamp(side, s);

  function rib(side, s) {
    const [a, b, c, d] = [-0.2, -0.012, 0.012, 0.2].map((o) => tops.face(side, s + o));
    if (!a || !b || !c || !d) return;
    const m = mesher(s, null), O = 0.05, top = a.height + 0.06;
    const put = (p, q, op, oq, tint, holds) => { // two uprights, the left one first as seen from the road
      const [l, r, ol, or] = side === LEFT ? [p, q, op, oq] : [q, p, oq, op];
      m.style(HARD.concrete + (holds ? HOLDS : 0), tint, holds ? below(top) : 0);
      m.face(l.at(-0.3, ol), r.at(-0.3, or), r.at(top, or), l.at(top, ol), [l.st.s, r.st.s], [-0.3, top]);
    };
    put(a, a, -0.02, O, [0.9, 0.89, 0.85]);
    put(a, b, O, O, CONCRETE, true);
    put(b, c, 0.02, 0.02, [0.25, 0.24, 0.22]);
    put(c, d, O, O, CONCRETE, true);
    put(d, d, O, -0.02, [0.9, 0.89, 0.85]);
    m.only();
  }

  // Ferns and grass that have found a hold: in drains, in joints and at the foot of the ribs.
  function ferns(side) {
    const tuft = (m, p, wall, size, seed) => {
      const [X, , Z] = axes(wall), green = hash2(seed, 5) < 0.25 ? [0.42, 0.42, 0.16] : [0.20, 0.31, 0.09], n = 11 + Math.floor(4 * hash2(seed, 1));
      for (let i = 0; i < n; i++) {
        // A few broad leaves at the root, and blades of every length that hang over them.
        const broad = i < 4, a = 2.8 * (hash2(seed, i + 9) - 0.5), long = size * (broad ? 0.35 + 0.25 * hash2(seed, i + 20) : 0.5 + 0.5 * hash2(seed, i + 20));
        const c = Math.cos(a), q = Math.sin(a), w = broad ? 0.22 * long : 0.0035 + 0.012 * long, v = 0.65 + 0.7 * hash2(seed, i + 40), rise = 0.02 + 0.3 * hash2(seed, i + 60), fall = rise - 0.35 - 0.45 * hash2(seed, i + 80);
        const at = (out, up, wide) => [0, 1, 2].map((k) => p[k] + (X[k] * q * 0.55 + Z[k] * (0.12 + 0.4 * c)) * out * long + UP[k] * up * long + (X[k] * c - Z[k] * q) * wide);
        const N = [0, 1, 2].map((k) => 0.6 * Z[k] + 0.7 * UP[k] + 0.4 * X[k] * q), l = 1 / Math.hypot(...N);
        const put = (r, z) => m.style(HARD.concrete, green.map((g) => g * v * z)).vertex(...r, N[0] * l, N[1] * l, N[2] * l, 0.3 + 0.05 * i, 0.3);
        const ids = [put(at(0.02, 0, -w * 0.5), 0.45), put(at(0.02, 0, w * 0.5), 0.45), put(at(0.6, rise, w), 1), put(at(0.6, rise, -w), 1), put(at(1, fall, 0), 1.25)];
        m.quad(ids[0], ids[1], ids[2], ids[3]);
        m.tri(ids[3], ids[2], ids[4]);
      }
    };
    for (let k = Math.ceil(1250 / WEEP.gap); (k + 0.5) * WEEP.gap < 3420; k++) for (let row = 0; row < 2; row++) {
      const seed = k * 5 + row * 7919 + side * 104729, s = (k + 0.5) * WEEP.gap + WEEP.shift * row;
      if (hash2(seed, 3) > 0.24 - 0.1 * row || !open(s)) continue;
      const wall = tops.face(side, s), h = WEEP.height + row * WEEP.rise;
      if (!wall || wall.height < h + 0.35) continue;
      const m = mesher(s, 'close');
      tuft(m, wall.at(h - 0.055, 0.0), wall, 0.2 + 0.2 * hash2(seed, 4), seed);
      m.only();
    }
    for (let k = Math.ceil(1250 / BAY); k * BAY < 3420; k++) for (let i = 0; i < 3; i++) {
      const seed = k * 11 + i * 331 + side * 7001, s = k * BAY, wall = open(s) && tops.holds(side, s) && tops.stone(side, s) !== HARD.stone ? tops.face(side, s) : null;
      const h = 0.1 + 4.2 * hash2(seed, 2) * i * 0.5;
      if (!wall || hash2(seed, 6) > 0.4 || wall.height < h + 0.3) continue;
      const m = mesher(s, 'close');
      tuft(m, wall.at(h, 0.0), wall, 0.16 + 0.16 * hash2(seed, 7), seed);
      m.only();
    }
  }

  // Posts of rolled steel and four ropes: what comes down the slope stays up there.
  function fence(side, from, to) {
    const n = Math.round((to - from) / 2.7), high = 1.3;
    let before = null;
    for (let i = 0; i <= n; i++) {
      const s = from + ((to - from) * i) / n, wall = tops.face(side, s);
      if (!wall || !open(s)) { before = null; continue; }
      const m = mesher(s), [X, Y, Z] = axes(wall), o = wall.at(wall.height + 0.24, -0.2), at = (x, y, z) => [0, 1, 2].map((k) => o[k] + X[k] * x + Y[k] * y + Z[k] * z);
      m.style(HARD.steel, ZINC);
      // An H seen from five metres at the least, so sheets will do; the coping hides its foot.
      for (const z of [0.05, -0.05]) m.face(at(-0.05, 0, z), at(0.05, 0, z), at(0.05, high, z), at(-0.05, high, z));
      m.face(at(0, 0, -0.05), at(0, 0, 0.05), at(0, high, 0.05), at(0, high, -0.05));
      const here = [0.28, 0.58, 0.88, 1.18].map((y) => at(0, y, 0.06));
      if (before) {
        m.style(HARD.concrete, [0.34, 0.35, 0.34]);
        // Each rope is a flat strip that faces the road from below, which is where it is seen from.
        const t = [0, 1, 2].map((k) => 0.011 * (0.8 * Y[k] + 0.6 * Z[k]));
        here.forEach((p, k) => {
          const q = before[k], w = [[q, -1], [p, -1], [p, 1], [q, 1]].map(([r, f]) => r.map((v, j) => v + f * t[j]));
          if (side === LEFT) m.face(...w); else m.face(w[1], w[0], w[3], w[2]);
        });
        if (fine) {
          // A flat bar halfway keeps the ropes apart.
          const mid = (k, x) => here[k].map((v, j) => (v + before[k][j]) / 2 + X[j] * x + Z[j] * 0.012);
          m.style(HARD.steel, ZINC).face(mid(0, -0.02), mid(0, 0.02), mid(3, 0.02), mid(3, -0.02));
        }
      }
      m.only();
      before = here;
    }
  }

  // Half a pipe against a wall, or a whole one: a line of points with its two sideways axes.
  function pipe(m, points, U, V, r, from = 0, to = 6, sides = 6) {
    let last = null;
    for (const [p, run] of points) {
      const ring = [];
      for (let i = from; i <= to; i++) {
        const a = (i / sides) * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), n = [0, 1, 2].map((k) => U[k] * c + V[k] * q);
        ring.push(m.vertex(p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r, ...n, run, a * r));
      }
      if (last) for (let i = 0; i + 1 < ring.length; i++) m.quad(last[i], last[i + 1], ring[i + 1], ring[i]);
      last = ring;
    }
  }

  // Power for the tunnel: a cabinet on the wall and two conduits from it to the portal.
  function supply() {
    const { side, s, to, high } = SUPPLY, wall = tops.face(side, s), m = mesher(s);
    if (!wall) return;
    const [X, Y, Z] = axes(wall), o = wall.at(1.95, 0.13), at = (x, y, z) => [0, 1, 2].map((k) => o[k] + X[k] * x + Y[k] * y + Z[k] * z), GREY = [0.80, 0.81, 0.76];
    m.style(HARD.steel, GREY).box(o, X, Y, Z, 0.44, 0.62, 0.15);
    m.style(HARD.steel, [0.72, 0.73, 0.69]).box(at(0, 0.645, 0.02), X, Y, Z, 0.48, 0.022, 0.19);
    for (const f of [-1, 1]) {
      m.style(HARD.steel, GREY).box(at(f * 0.213, 0, 0.156), X, Y, Z, 0.198, 0.565, 0.009);
      m.style(HARD.steel, [0.42, 0.43, 0.41]);
      for (let k = 0; k < (fine ? 4 : 0); k++) m.box(at(f * 0.213, 0.42 - k * 0.035, 0.168), X, Y, Z, 0.11, 0.008, 0.006, 'b');
      for (const y of [-0.4, 0.4]) m.box(at(f * 0.425, y, 0.16), X, Y, Z, 0.012, 0.05, 0.014);
    }
    m.box(at(0.045, 0.02, 0.18), X, Y, Z, 0.014, 0.075, 0.014);
    m.style(HARD.steel, [0.45, 0.46, 0.44]).box(at(0, -0.65, -0.03), X, Y, Z, 0.36, 0.03, 0.1);
    // Down into the ground, and up to the run along the wall.
    m.style(HARD.steel, [0.62, 0.63, 0.61]);
    for (const x of [-0.22, -0.1]) pipe(m, [[wall.at(-0.1, 0.08).map((v, k) => v + X[k] * x), 0], [at(x, -0.62, -0.05), 1.4]], Z, X, 0.032, 0, 5, 5);
    const ahead = Math.sign(X[0] * wall.st.hx + X[2] * wall.st.hz);
    m.only();
    const lines = [0, 0.1].map((dy) => {
      const points = [];
      for (let q = s - 0.1 + dy, k = 0; ; k++) {
        const w = tops.face(side, Math.min(q, to));
        if (w) points.push([w.at(high + dy, 0.055), q]);
        if (q >= to) break;
        q += STEP;
      }
      return points;
    });
    const run = mesher(s).style(HARD.steel, [0.62, 0.63, 0.61]);
    for (const [k, points] of lines.entries()) {
      pipe(run, [[at(ahead * (-0.1 + 0.1 * k), 0.66, -0.075), 0], [points[0][0], 0.5]], Z, X, 0.032, 0, 5, 5);
      pipe(run, points, ahead > 0 ? Y : Z, ahead > 0 ? Z : Y, 0.032, ahead > 0 ? -1 : -2, ahead > 0 ? 4 : 2, 6);
    }
    run.style(HARD.steel, [0.5, 0.51, 0.5]);
    for (const [p] of lines[0].slice(1, -1)) run.box([p[0], p[1] + 0.05, p[2]], X, Y, Z, 0.025, 0.12, 0.045);
    run.only();
  }

  function warnings() {
    // How high a load may be, and lights on, before the tunnel: on two arms from the wall.
    const s = 2438.8, wall = tops.face(LEFT, s), m = mesher(s);
    if (!wall) return;
    const { st } = wall, N = [-st.hx, 0, -st.hz], R = [N[2], 0, -N[0]], [X, Y, Z] = axes(wall), c = wall.at(2.75, 0.58);
    disc(m, c, N, 0.31, SIGN.high, [1, 1, 1], 0.05, 24);
    const y = c[1] - 0.5, face = (n, r, f) => [[c[0] - r[0] * 0.42 + n[0] * f, y - 0.14, c[2] - r[2] * 0.42 + n[2] * f], [c[0] + r[0] * 0.42 + n[0] * f, y - 0.14, c[2] + r[2] * 0.42 + n[2] * f], [c[0] + r[0] * 0.42 + n[0] * f, y + 0.14, c[2] + r[2] * 0.42 + n[2] * f], [c[0] - r[0] * 0.42 + n[0] * f, y + 0.14, c[2] - r[2] * 0.42 + n[2] * f]];
    const [u0, v0, u1, v1] = SIGN.lights;
    m.style(HARD.signs, [1, 1, 1], 0.05).face(...face(N, R, 0), [u0, u1], [v0, v1]);
    m.style(HARD.steel, ZINC).face(...face(N, R.map((v) => -v), -0.014));
    disc(m, c.map((v, k) => v - N[k] * 0.014), N.map((v) => -v), 0.31, null, ZINC, 0, 24);
    for (const dy of [0.12, -0.5]) m.box([(c[0] + wall.at(2.75 + dy, 0)[0]) / 2 + st.hx * 0.035, c[1] + dy, (c[2] + wall.at(2.75 + dy, 0)[2]) / 2 + st.hz * 0.035], X, Y, Z, 0.02, 0.025, 0.36);
    m.box([c[0] + st.hx * 0.035, c[1] - 0.18, c[2] + st.hz * 0.035], X, Y, Z, 0.022, 0.52, 0.022);
    m.only();
  }

  // A round plate that looks along N; without a sign on it, plain steel.
  function disc(m, c, N, r, rect, tint, glow, sides) {
    const R = [N[2], 0, -N[0]], rim = [];
    m.style(rect ? HARD.signs : HARD.steel, tint, glow);
    const put = (a, k) => {
      const x = Math.cos(a) * k, y = Math.sin(a) * k;
      return m.vertex(c[0] + R[0] * x * r, c[1] + y * r, c[2] + R[2] * x * r, ...N, rect ? rect[0] + (rect[2] - rect[0]) * (0.5 + 0.5 * x) : x * r, rect ? rect[1] + (rect[3] - rect[1]) * (0.5 + 0.5 * y) : y * r);
    };
    const middle = put(0, 0);
    for (let i = 0; i < sides; i++) rim.push(put((i / sides) * Math.PI * 2, 1));
    for (let i = 0; i < sides; i++) m.tri(middle, rim[i], rim[(i + 1) % sides]);
  }

  // Glass eyes for the traffic of both directions: white on the left, amber on the right.
  function eyes(m, st, c, side, r = 0.045) {
    for (const f of [-1, 1]) {
      const N = [st.hx * f, 0, st.hz * f], white = (side === LEFT) === (f < 0);
      disc(m, c.map((v, k) => v + N[k] * 0.012), N, r, white ? SIGN.lamp : SIGN.reflector, white ? [1.05, 1.05, 1.05] : [1.1, 1.05, 1], 0.12, 10);
    }
  }

  function milestone(side, s, name) {
    const st = stations.station(s), sign = side === LEFT ? 1 : -1, d = field.readStrip(side, st.at.i, st.at.f).width + 0.85, p = stations.beside(st, side, d), m = mesher(s);
    const N = [-st.hx, 0, -st.hz], a = [(N[0] - st.lx * sign * 0.35) / 1.06, 0, (N[2] - st.lz * sign * 0.35) / 1.06], R = [a[2], 0, -a[0]], [u0, v0, u1, v1] = SIGN[name];
    m.style(HARD.steel, [0.9, 0.9, 0.88]).post(p[0], p[1] - 0.2, p[2], 0.03, 1.55, 7);
    const y = p[1] + 1.12, w = 0.11, h = 0.22;
    for (const f of [1, -1]) {
      const o = f > 0 ? 0.04 : 0.032, at = (i, j) => [p[0] + a[0] * o + R[0] * i * w * f, y + j * h, p[2] + a[2] * o + R[2] * i * w * f];
      m.style(f > 0 ? HARD.signs : HARD.steel, f > 0 ? [1, 1, 1] : ZINC, f > 0 ? 0.04 : 0);
      if (f > 0) m.face(at(-1, -1), at(1, -1), at(1, 1), at(-1, 1), [u0, u1], [v0, v1]); else m.face(at(-1, -1), at(1, -1), at(1, 1), at(-1, 1));
    }
    m.only();
  }

  // A sodium lamp on a tapering mast behind the rail, its arm over the road.
  function lamp(side, s) {
    const st = stations.station(s), sign = side === LEFT ? 1 : -1, d = field.readStrip(side, st.at.i, st.at.f).width + 0.95, p = stations.beside(st, side, d), H = 8.2;
    const m = mesher(s, null), I = [-st.lx * sign, 0, -st.lz * sign], T = [st.hx, 0, st.hz], base = p[1] - 0.3;
    m.style(HARD.steel, [0.62, 0.64, 0.63]);
    const at = (out, y) => [p[0] + I[0] * out, base + y, p[2] + I[2] * out];
    // Rings along the mast and round the curve into the arm; the frame turns with it.
    const curve = [[0, 0, 0.09], [0, 0.55, 0.09], [0, 0.62, 0.07], [0, 6.9, 0.05], [0.12, 7.5, 0.045], [0.42, 7.98, 0.042], [0.9, 8.25, 0.04], [2.1, H + 0.3, 0.035]];
    let last = null;
    curve.forEach(([out, y, r], i) => {
      const a = curve[Math.max(0, i - 1)], b = curve[Math.min(curve.length - 1, i + 1)], l = 1 / Math.hypot(b[0] - a[0], b[1] - a[1]), U = [0, 1, 2].map((k) => I[k] * (b[1] - a[1]) * l - UP[k] * (b[0] - a[0]) * l), c = at(out, y), ring = [];
      for (let k = 0; k <= 7; k++) {
        const q = (k / 7) * Math.PI * 2, n = [0, 1, 2].map((j) => U[j] * Math.cos(q) + T[j] * Math.sin(q));
        ring.push(m.vertex(c[0] + n[0] * r, c[1] + n[1] * r, c[2] + n[2] * r, ...n, q * r, y));
      }
      if (last) for (let k = 0; k < 7; k++) if (sign > 0) m.quad(last[k], last[k + 1], ring[k + 1], ring[k]); else m.quad(last[k], ring[k], ring[k + 1], last[k + 1]);
      last = ring;
    });
    m.pole(p[0], base, p[2], 0.055, H);
    // The head: a housing that narrows to its ends, with the glass underneath.
    const c = at(2.45, H + 0.3), O = (x, y, z) => [0, 1, 2].map((k) => c[k] + T[k] * x + UP[k] * y + I[k] * z), cut = [[-0.4, 0.07, 0.05], [-0.25, 0.14, 0.1], [0.15, 0.15, 0.11], [0.4, 0.09, 0.06]];
    for (let i = 0; i + 1 < cut.length; i++) {
      const [z0, w0, h0] = cut[i], [z1, w1, h1] = cut[i + 1], a = [O(-w0, 0, z0), O(-w0 * 0.6, h0, z0), O(w0 * 0.6, h0, z0), O(w0, 0, z0)], b = [O(-w1, 0, z1), O(-w1 * 0.6, h1, z1), O(w1 * 0.6, h1, z1), O(w1, 0, z1)];
      m.style(HARD.steel, [0.66, 0.67, 0.65]);
      for (let k = 0; k < 3; k++) if (sign < 0) m.face(b[k], a[k], a[k + 1], b[k + 1]); else m.face(a[k], b[k], b[k + 1], a[k + 1]);
      m.style(HARD.signs, [1, 0.72, 0.40], now.lamps * 5);
      const u = [SIGN.lamp[0], SIGN.lamp[2]], v = [SIGN.lamp[1], SIGN.lamp[3]];
      if (sign < 0) m.face(a[0], b[0], b[3], a[3], u, v); else m.face(b[0], a[0], a[3], b[3], u, v);
    }
    m.only();
    const [x, y, z] = O(0, -0.12, 0);
    addLamp({ x, y, z, color: LAMP.sodium, power: 34, reach: 19, glow: 0.45, glare: 6 });
  }
}
