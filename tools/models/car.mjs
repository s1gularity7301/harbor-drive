// Everything the small Japanese cars, vans and trucks have in common. A car is drawn like on
// paper: outlines from the side (z, y), cross sections (x, y), and curves for the plan view.
import { flipX, join, lathe } from './bake.mjs';
import { box, clamp, curve, drum, mix, pipe, rod, shape, smax, smin, union } from './sdf.mjs';

// Right half of a cross section, from the bottom in the middle up to the top in the middle.
export function section(points) {
  const back = [];
  for (let i = points.length - 1; i >= 0; i--) if (points[i][0] > 1e-6) back.push([-points[i][0], points[i][1], points[i][2] || 0, i > 0 ? points[i - 1][3] || 0 : 0]);
  return shape([...points, ...back], 0.005, 0.5);
}

// spec: side, cabin (outlines z, y), section, cabinSection (x, y), plan, cabinPlan (z -> share of the
// width), bow [front, rear], cabinBow (how much ends curve in plan, 1/m), crown (roof), edge (roundings)
export function skin(spec) {
  const side = shape(spec.side), sec = section(spec.section), plan = curve(spec.plan), bow = spec.bow ?? [0.12, 0.08], k = spec.edge ?? 0.05;
  const cabin = spec.cabin && shape(spec.cabin), csec = spec.cabin && section(spec.cabinSection), cplan = spec.cabin && curve(spec.cabinPlan ?? spec.plan), cbow = spec.cabinBow ?? [0.22, 0.12], ck = spec.cabinEdge ?? 0.06, crown = spec.crown ?? 0.03, mid = spec.middle ?? 0;
  const bend = (z, x, [f, r]) => { const w = clamp((z - mid) / 0.7, -1, 1); return z + (w > 0 ? w * f : w * r) * x * x; };
  const lower = once((x, y, z) => smax(side(bend(z, x, bow), y), sec(Math.abs(x) / plan(z), y) * 0.97, k));
  const upper = cabin ? (x, y, z) => smax(cabin(bend(z, x, cbow), y + crown * x * x), csec(Math.abs(x) / cplan(z), y) * 0.97, ck) : () => 9;
  const lips = (d, y, z) => { for (const a of spec.arches) { const r = Math.hypot(y - spec.wheelY - (spec.lift ?? 0), z - a), t = (r - spec.arch - 0.014) / 0.02; if (Math.abs(t) < 3) d -= (spec.lip ?? 0.006) * Math.exp(-t * t); } return d; };
  const join0 = spec.join ?? 0.03;
  const outer = once((x, y, z) => smin(lips(lower(x, y, z), y, z), upper(x, y, z), join0));
  return { lower, upper, outer };
}
// The same point is asked for several times in a row.
function once(f) { let a, b, c, v; return (x, y, z) => { if (x !== a || y !== b || z !== c) { v = f(x, y, z); a = x; b = y; c = z; } return v; }; }
const front = (s) => (x, y) => s(Math.abs(x), y);

// Finds the skin from outside: along z at (x, y), or along y at (x, z), or along x at (y, z).
export const onFront = (f, x, y, from = 2.6, dir = -1) => { let z = from; for (let i = 0; i < 400; i++) { const d = f(x, y, z); if (d < 0.0004) break; z += dir * Math.max(0.0005, d * 0.6); } return z; };
export const onSide = (f, y, z) => { let x = 1.2; for (let i = 0; i < 400; i++) { const d = f(x, y, z); if (d < 0.0004) break; x -= Math.max(0.0005, d * 0.6); } return x; };
export const onTop = (f, x, z) => { let y = 2.4; for (let i = 0; i < 400; i++) { const d = f(x, y, z); if (d < 0.0004) break; y -= Math.max(0.0005, d * 0.6); } return y; };

export function car(spec) {
  const { lower, outer } = skin(spec), parts = [], [X, Y0, Y1, Z0, Z1] = spec.room, cell = spec.cell ?? 0.013, belt = spec.belt;
  const slab = (x, y, z, out, inn) => { const d = outer(x, y, z); return Math.max(d - out, -inn - d); };
  const sides = (spec.windows ?? []).map((w) => shape(w, 0.004, 0.2)), glassF = spec.windscreen && section(spec.windscreen), glassR = spec.rearWindow && section(spec.rearWindow), daylight = spec.daylight && shape(spec.daylight, 0.004, 0.2);
  const zMid = spec.middle ?? 0;
  const panes = (x, y, z) => { let d = 9; if (x > 0.25) for (const w of sides) d = Math.min(d, Math.max(w(z, y), 0.3 - x)); if (glassF && z > zMid) d = Math.min(d, Math.max(front(glassF)(x, y), zMid + 0.1 - z, 0.012 - lower(x, y, z))); if (glassR && z < zMid) d = Math.min(d, Math.max(front(glassR)(x, y), z - zMid + 0.1)); return d; };
  const lamps = (spec.lamps ?? []).map((l) => ({ ...l, s: section2(l.shape) })), grilles = (spec.grilles ?? []).map((g) => ({ ...g, s: section2(g.shape) }));
  const where = (l, z) => (l.rear ? z - (l.z ?? -zEnd(spec) + 0.5) : (l.z ?? zEnd(spec) - 0.5) - z);
    const arch = (x, y, z) => { let d = 9; for (const a of spec.arches) d = Math.min(d, Math.max(Math.hypot(y - spec.wheelY - (spec.lift ?? 0), z - a) - spec.arch, (spec.archIn ?? 0.42) - x)); return d; };
  // Behind the glass of a headlamp: a shallow tray with a round bowl for each bulb.
  const pocket = (l, x, y, z) => { let p = Math.max(l.s(x, y), where(l, z), -outer(x, y, z) - (l.bowls ? 0.03 : l.deep)); for (const [bx, by, r] of l.bowls ?? []) { const c = bowl(l, bx, by); p = smin(p, Math.max(Math.hypot(x - bx, y - by, (z - c) * 1.1) - r, l.s(x, y)), 0.004); } return p; };
  const bowl = (l, x, y) => ((l.deepAt ??= {})[`${x},${y}`] ??= (() => { let z = l.rear ? Z0 : Z1; for (let i = 0; i < 300; i++) { const d = outer(x, y, z); if (d < 0.0005) break; z += (l.rear ? 1 : -1) * Math.max(0.0005, d * 0.6); } return z; })());
  // The room inside; it keeps clear of the wheel housings.
  const cavity = (x, y, z) => { const c = spec.cavity; return c ? Math.max(smax(outer(x, y, z) + 0.032, Math.max(c.y - y, c.z0 - z, z - c.z1), 0.03), 0.025 - arch(x, y, z)) : 9; };
  const shell = (x, y, z) => {
    x = Math.abs(x);
    let d = outer(x, y, z);
    if (d > 0.08 || d < -0.3) return d;
    d = smax(d, -cavity(x, y, z), 0);
    d = smax(d, -arch(x, y, z), 0.006);
    d = Math.max(d, -panes(x, y, z));
    for (const l of lamps) if (l.deep) d = Math.max(d, -pocket(l, x, y, z));
    for (const g of grilles) d = Math.max(d, -Math.max(g.s(x, y), where(g, z), -outer(x, y, z) - (g.deep ?? 0.05)));
    for (const q of spec.cuts ?? []) d = smax(d, -q(x, y, z), 0.004);
    return d;
  };
  const all = [0, Y0, Z0, X, Y1, Z1];
  // The plainer versions are one closed skin that carries paint, panes and lamps.
  const bumpers = spec.bumpers ?? [], bump = (b, y, z) => Math.max(Math.abs(y - (b.y0 + b.y1) / 2) - (b.y1 - b.y0) / 2, b.rear ? z - b.z : b.z - z), wheelAt = (x, y, z) => { let d = 9; for (const a of spec.arches) d = Math.min(d, Math.hypot(y - spec.wheelY - (spec.lift ?? 0), z - a) - spec.arch); return Math.max(d, 0.5 - x); };
  const dark = (x, y, z) => { let d = panes(x, y, z); if (daylight && x > 0.3) d = Math.min(d, daylight(z, y)); return d; }, inLamp = (l) => (x, y, z) => Math.max(l.s(x, y), where(l, z)), fold = (f) => (x, y, z) => f(Math.abs(x), y, z);
  parts.push({ name: 'skin', near: 0, far: spec.far ?? 430, least: spec.least ?? 230, cell: 0.019, box: all, limit: [1, 1], crease: 40,
    f: fold((x, y, z) => { let d = outer(x, y, z); if (d < 0.05) for (const b of bumpers) d = Math.min(d, Math.max(d - b.out, bump(b, y, z))); return d; }),
    snap: [dark, wheelAt, ...lamps.map(inLamp), ...grilles.map(inLamp), ...bumpers.map((b) => (x, y, z) => bump(b, y, z))].map(fold),
    kinds: (x, y, z, n) => { x = Math.abs(x); if (n[1] < -0.75 && y < spec.low + 0.12) return ''; if (wheelAt(x, y, z) < 0) return 'under'; if (dark(x, y, z) < 0) return 'glass'; for (const l of lamps) if (inLamp(l)(x, y, z) < 0) return l.deep ? 'reflector' : l.cls; for (const g of grilles) if (inLamp(g)(x, y, z) < 0) return 'under'; for (const b of bumpers) if (bump(b, y, z) < 0) return b.cls ?? 'trim'; return 'paint'; } });
  parts.push({ name: 'body', f: shell, box: all, cell, near: spec.near ?? 4600, far: 0, uv: true, limit: [0.02, 1],
    cls: ([x, y, z], n) => { const d = outer(x, y, z); if (d < -0.011) { for (const l of lamps) if (l.deep && pocket(l, Math.abs(x), y, z) < 0.014) return 'reflector'; if (y > (spec.cavity?.y ?? 9) - 0.02) return 'dash'; return 'under'; } return n[1] < -0.7 && y < spec.low + 0.06 ? 'under' : 'paint'; } });
  // Black frames, then the panes a little behind the skin.
  if (daylight || sides.length || glassF) parts.push({ name: 'frames', box: [0, belt - 0.1, Z0, X, Y1, Z1], cell: 0.009, near: spec.framesNear ?? 900, far: 0, cls: 'rubber', limit: [0.006, 1],
    f: (x, y, z) => {
      x = Math.abs(x); let band = 9; const ring = (d, off) => { band = Math.min(band, Math.max(Math.abs(d + 0.002) - 0.011, off)); };
      for (const w of sides) ring(w(z, y), 0.3 - x); if (glassF) ring(front(glassF)(x, y), Math.max(zMid + 0.1 - z, 0.006 - lower(x, y, z))); if (glassR) ring(front(glassR)(x, y), Math.max(z - zMid + 0.1, 0.006 - lower(x, y, z)));
      if (daylight) band = Math.min(band, Math.max(daylight(z, y), 0.3 - x));
      return Math.max(slab(x, y, z, 0.0025, 0.02), band, -panes(x, y, z) - 0.013);
    } });
  const outward = (n, p) => { const e = 0.004, a = outer(p[0] + n[0] * e, p[1] + n[1] * e, p[2] + n[2] * e) - outer(...p); return a > e * 0.4; };
  parts.push({ name: 'panes', box: [0, belt - 0.1, Z0, X, Y1, Z1], cell: 0.012, near: 640, far: 0, cls: 'glass', ghost: true, keep: outward, f: (x, y, z) => { x = Math.abs(x); return Math.max(slab(x, y, z, -0.006, 0.05), panes(x, y, z) - 0.003); } });
  for (const l of lamps) {
    if (l.deep) parts.push({ name: 'lens', box: [0, l.y0, l.rear ? Z0 : 0, X, l.y1, l.rear ? 0 : Z1], cell: 0.008, near: 200, far: 0, cls: 'lens', ghost: true, keep: outward, f: (x, y, z) => { x = Math.abs(x); return Math.max(slab(x, y, z, 0.001, 0.04), l.s(x, y) - 0.001, where(l, z)); } });
    parts.push({ name: l.deep ? 'bezel' : 'lamp', box: [0, l.y0, l.rear ? Z0 : 0, X, l.y1, l.rear ? 0 : Z1], cell: 0.007, near: l.deep ? 160 : 140, far: 0, cls: l.cls ?? 'chrome', uv: !l.deep, limit: [0.004, 1],
      f: l.deep ? (x, y, z) => { x = Math.abs(x); return Math.max(slab(x, y, z, 0.003, 0.03), Math.abs(l.s(x, y)) - 0.006, where(l, z)); } : (x, y, z) => { x = Math.abs(x); return smax(Math.max(slab(x, y, z, l.out ?? 0.004, 0.02), where(l, z)), l.s(x, y), 0.004); } });
  }
  for (const g of grilles) if (g.bars) parts.push({ name: 'grille', box: [0, g.y0, g.rear ? Z0 : 0, X, g.y1, g.rear ? 0 : Z1], cell: 0.006, near: 60 * g.bars, far: 0, cls: g.cls ?? 'trim', limit: [0.004, 1],
    f: (x, y, z) => { x = Math.abs(x); const p = (g.y1 - g.y0) / (g.bars + 1), t = Math.round((y - g.y0) / p); return Math.max(slab(x, y, z, -0.004, 0.022), g.s(x, y) - 0.003, where(g, z), Math.abs(y - g.y0 - clamp(t, 1, g.bars) * p) - (g.thick ?? 0.004)); } });
  for (const b of spec.bumpers ?? []) parts.push({ name: 'bumper', box: [0, b.y0 - 0.05, b.rear ? Z0 : b.z - 0.05, X, b.y1 + 0.05, b.rear ? b.z + 0.05 : Z1], cell: 0.011, near: b.near ?? 520, far: 0, cls: b.cls ?? 'trim', uv: true, limit: [0.006, 1],
    f: (x, y, z) => { x = Math.abs(x); let d = smax(lower(x, y, z) - b.out, Math.abs(y - (b.y0 + b.y1) / 2) - (b.y1 - b.y0) / 2, b.round ?? 0.03); d = smax(d, b.rear ? z - b.z : b.z - z, 0.02); d = Math.max(d, -lower(x, y, z) - 0.03, -arch(x, y, z)); for (const g of b.holes ?? []) d = smax(d, -Math.max(g(x, y), -lower(x, y, z) + b.out - 0.03), 0.006); return d; } });
  // Where the plain wheels must stand to be seen in front of the closed skin.
  const face = (z) => Math.max(onSide(outer, spec.wheelY, z), onSide(outer, spec.wheelY + spec.arch * 0.7, z)) + 0.006;
  return { parts, outer, lower, slab, arch, face };
}
const zEnd = (s) => s.room[4];
// Outline on the left half only: a lamp, a grille that may reach over the middle.
function section2(points) { const s = shape(points, 0.003, 0.25); return (x, y) => s(x, y); }

// Wheels: tyre with a rounded shoulder, a pressed steel rim with holes or a plastic cover.
export function wheel({ r, w, x, z, y = r, rim = r * 0.62, style = 'steel', face }) {
  const o = x, tw = w, wx = face ?? x, side = 0.012, tyre = [[rim, -tw * 0.92], [r - 0.028, -tw - side * 0.2], [r - 0.006, -tw * 0.9], [r, -tw * 0.72], [r, -tw * 0.28], [r - 0.006, -tw * 0.1], [r - 0.026, side * 0.9], [mix(rim, r, 0.45), side], [rim + 0.004, -0.004]];
  const hub = style === 'steel'
    ? [[rim + 0.004, -0.004], [rim - 0.004, 0.002], [rim - 0.014, -0.006], [rim - 0.022, -0.03], [rim * 0.74, -0.034], [rim * 0.52, -0.012], [rim * 0.36, -0.008], [rim * 0.33, 0.004], [rim * 0.2, 0.012], [0, 0.014]]
    : [[rim + 0.004, -0.004], [rim - 0.004, 0.004], [rim - 0.012, -0.004], [rim * 0.8, -0.006], [rim * 0.42, 0.004], [rim * 0.3, 0.002], [rim * 0.24, 0.010], [0, 0.014]];
  const make = (n, m) => { const a = lathe(tyre.map(([q, s]) => [q, s]), y, z, n, o), b = lathe(hub, y, z, m, o); return [a, b]; };
  const [a, b] = make(30, 24), far = { far: [lathe([[r, -tw], [r, -tw * 0.06], [rim * 1.04, 0.004]], y, z, 11, wx), lathe([[rim * 1.04, 0.004], [0, 0.004]], y, z, 11, wx)], least: [lathe([[r, -tw * 0.8], [r, -0.01], [rim * 1.04, 0.002]], y, z, 8, wx), lathe([[rim * 1.04, 0.002], [0, 0.002]], y, z, 8, wx)] };
  // Dark openings: ventilation holes of a steel wheel, or slots of a cover.
  const holes = [], count = style === 'steel' ? 8 : 9, at = style === 'steel' ? rim * 0.63 : rim * 0.66;
  for (let i = 0; i < count; i++) {
    const q = ((i + 0.5) / count) * Math.PI * 2, len = style === 'steel' ? 0.013 : rim * 0.16, wide = style === 'steel' ? 0.019 : rim * 0.1, P = [], T = [], N = 8, dx = style === 'steel' ? -0.0245 + 0.004 : 0.0005;
    for (let k = 0; k < N; k++) { const t = (k / N) * Math.PI * 2, u = at + Math.sign(Math.cos(t)) * Math.abs(Math.cos(t)) ** 0.7 * len, v = Math.sign(Math.sin(t)) * Math.abs(Math.sin(t)) ** 0.7 * wide; P.push(o + dx + (style === 'steel' ? (u - at) * -0.55 : 0), y + Math.sin(q) * u + Math.cos(q) * v, z + Math.cos(q) * u - Math.sin(q) * v); }
    for (let k = 1; k + 1 < N; k++) T.push(0, k + 1, k);
    holes.push({ P: Float64Array.from(P), T: Uint32Array.from(T) });
  }
  const both = (m) => join(m, flipX(m));
  return [
    { name: 'tyre', cls: 'tyre', near: 1, far: 1, mesh: (v) => both(far[v]?.[0] ?? a) },
    { name: 'rim', cls: style === 'steel' ? 'steel' : 'cover', near: 1, far: 1, mesh: (v) => both(far[v]?.[1] ?? b) },
    { name: 'holes', cls: 'under', near: 1, far: 0, mesh: () => both(join(...holes)) },
  ];
}

export function mirrors({ x, y, z, w = 0.085, h = 0.055, d = 0.045, cls = 'trim', foot }) {
  const cup = box(x, y, z, w, h, d, 0.035), arm = rod(foot, [x - w * 0.7, y - h * 0.5, z], 0.016, 0.014);
  return [
    { name: 'mirror', cls, near: 260, far: 20, cell: 0.007, box: [foot[0] - 0.05, y - h - 0.05, z - 0.12, x + w + 0.03, y + h + 0.03, z + 0.12], f: (a, b, c) => Math.max(smin(cup(a, b, c), arm(a, b, c), 0.02), -Math.max(cup(a, b, c) + 0.007, c - (z - d + 0.008))) },
    { name: 'mirror glass', cls: 'mirror', near: 24, far: 0, cell: 0.006, box: [x - w, y - h, z - d - 0.02, x + w, y + h, z], f: (a, b, c) => Math.max(cup(a, b, c) + 0.006, Math.abs(c - (z - d + 0.012)) - 0.004), keep: (n) => n[2] < -0.6 },
  ];
}

export function seats({ z, y, x = 0.33, back = 0.62, wide = 0.23, tilt = 0.2, head = true }) {
  const base = box(x, y, z, wide, 0.07, 0.24, 0.05), lean = box(x, y + back / 2, z - 0.24, wide, back / 2, 0.06, 0.05), rest = box(x, y + back + 0.1, z - 0.3, 0.12, 0.07, 0.04, 0.035);
  const s = Math.tan(tilt), f = (a, b, c) => { const k = c + (b - y) * s; return Math.min(base(a, b, c), lean(a, b, k), head ? rest(a, b, c + (b - y) * s * 0.55) : 9); };
  return { name: 'seats', cls: 'seat', near: 260, far: 0, cell: 0.018, box: [0, y - 0.1, z - 0.62, x + wide + 0.02, y + back + 0.25, z + 0.3], f };
}
export function dashboard({ z, y, w, x = -0.33, deep = 0.22, radius = 0.17 }) {
  const top = box(0, y, z, w, 0.09, deep, 0.05), n = 20, P = [], T = [], tilt = 0.55, m = 5;
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = (i / n) * Math.PI * 2, b = (j / m) * Math.PI * 2, q = radius + Math.cos(b) * 0.012, u = Math.cos(a) * q, v = Math.sin(a) * q, h = Math.sin(b) * 0.012; P.push(x + u, y + 0.1 + v * Math.cos(tilt) + h * Math.sin(tilt), z - deep - 0.14 + v * Math.sin(tilt) - h * Math.cos(tilt)); }
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const a = i * m + j, b = ((i + 1) % n) * m + j, c = i * m + ((j + 1) % m), d = ((i + 1) % n) * m + ((j + 1) % m); T.push(a, b, d, a, d, c); }
  const hub = lathe([[0.05, 0], [0, 0.03]], 0, 0, 8); void hub;
  return [
    { name: 'dash', cls: 'dash', near: 80, far: 0, cell: 0.02, box: [0, y - 0.12, z - deep - 0.03, w + 0.03, y + 0.12, z + deep + 0.03], f: (a, b, c) => top(a, b, c) },
    { name: 'steering wheel', cls: 'dash', near: 1, far: 0, mesh: { P: Float64Array.from(P), T: Uint32Array.from(T) } },
  ];
}
// Number plate, 330 x 165 mm, at the skin or on a bracket; its picture runs from 0 to 1.
export function plate({ y, z, rear = false, tilt = 0 }) {
  const w = 0.165, h = 0.0825, s = rear ? -1 : 1, P = [], T = [0, 1, 2, 0, 2, 3];
  for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) P.push(s * (u - 0.5) * 2 * w * 1, y - h + v * 2 * h, z - s * v * tilt);
  const back = { P: Float64Array.from(P.map((v, i) => (i % 3 === 2 ? v - s * 0.004 : i % 3 === 1 ? y + (v - y) * 1.07 : v * 1.04))), T: Uint32Array.from(T) };
  return [
    { name: 'plate', cls: 'plate', near: 1, far: 1, mesh: { P: Float64Array.from(P), T: Uint32Array.from(T) }, map: (p) => [s * p[0] / (2 * w) + 0.5, (p[1] - y + h) / (2 * h)] },
    { name: 'plate frame', cls: 'steel', near: 1, far: 0, mesh: back },
  ];
}
export function wipers(outer, { y, xs, len = 0.42, lean = 0.12 }) {
  const rods = xs.map(([x0, dir]) => { const a = [x0, y, onFront(outer, x0, y) + 0.012], x1 = x0 + dir * len, y1 = y + lean, b = [x1, y1, onFront(outer, x1, y1) + 0.012]; return rod(a, b, 0.007, 0.005); });
  return { name: 'wipers', cls: 'rubber', half: false, near: 90, far: 0, cell: 0.006, box: [-0.75, y - 0.03, 0, 0.75, y + lean + 0.03, 2.2], f: union(...rods) };
}
export const handles = (outer, list, cls = 'paint') => list.map(([y, z]) => { const x = onSide(outer, y, z); return { name: 'handle', cls, near: 90, far: 0, cell: 0.006, box: [x - 0.03, y - 0.04, z - 0.12, x + 0.05, y + 0.04, z + 0.12], f: box(x + 0.012, y, z, 0.012, 0.014, 0.085, 0.011) }; });
void drum; void pipe;
