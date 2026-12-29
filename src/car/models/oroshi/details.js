// The small things of the Oroshi: mirrors, wipers, pipes in their surround, number plate, and
// the end of the deck, which lifts out of the tail as a thin blade.
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../../core/math.js';
import { box, loft, Part, place, rectSection, Sheet, skin } from '../../exterior/mesher.js';
import { superellipse } from '../../exterior/pieces.js';
import { BONE } from '../../exterior/rig.js';
import { beltAt, topY } from './surface.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const range = (a, b, n) => Array.from({ length: n + 1 }, (_, k) => a + ((b - a) * k) / n);

export const SHELF = 0.25; // what lies flat in the tail must not flare up in the sun
// The weave leans to one side, and the car is mirrored: at the middle line two halves meet that
// shine differently. Where that shows, the cloth lies turned by half a right angle.
export const turned = (part, sign, draw) => {
  const from = part.count;
  draw();
  for (let k = from * 2; k < part.count * 2; k += 2) { const u = part.t[k], v = part.t[k + 1]; part.t[k] = (u - sign * v) * Math.SQRT1_2; part.t[k + 1] = (sign * u + v) * Math.SQRT1_2; }
};

// ---------------------------------------------------------------- mirrors
// A drop on a stalk, all in one piece: a flat blade grows out of the belt, turns outwards and
// swells into the housing. Along it t; its back is flat where the glass is.
export const MIRROR = { inner: 0.845, outer: 1.040, y: 0.892, z: 0.700, turn: 0.17 };
export function buildMirror({ gloss, mirror, indicator, black }, q = 1) {
  const M = MIRROR, fine = q >= 0.5 ? Math.max(q, 0.75) : q, n = Math.max(8, Math.round(34 * fine)), m = Math.max(5, Math.round(12 * fine)), foot = V(0.791, topY(0.791, 0.745) - 0.014, 0.712);
  const path = new THREE.CatmullRomCurve3([foot, V(0.801, 0.808, 0.711), V(0.818, 0.850, 0.709), V(0.852, 0.8810, 0.706), V(0.905, 0.8930, 0.702), V(0.970, 0.8965, 0.700), V(M.outer, 0.8985, 0.700)], false, 'centripetal');
  const xs = range(0, 1, n).map((k) => 0.5 - 0.5 * Math.cos(Math.PI * k));
  const rows = xs.map((t) => {
    const p = path.getPoint(t), w = smoothstep(0.30, 0.56, t), f = clamp((p.x - M.inner) / (M.outer - M.inner), 0, 1), end = Math.sqrt(Math.max(1 - Math.max((f - 0.70) / 0.30, 0) ** 2.2, 0));
    const tall = lerp(0.0125 * (1 + 0.9 * smoothstep(0.10, 0, t)), 0.070 * lerp(0.72, 1, smoothstep(0, 0.62, f)), w) * lerp(0.03, 1, end), deep = lerp(0.066 * (1 + 0.45 * smoothstep(0.13, 0, t)), 0.094, w) * lerp(0.04, 1, end);
    const back = lerp(p.z - 0.004, M.z - (p.x - M.inner) * M.turn, w), lean = lerp(0.80, 0, smoothstep(0.12, 0.50, t));
    // Round it: over the front from the upper to the lower edge, then across the back
    const at = (dz, dy) => [p.x - dy * lean, p.y + dy * Math.sqrt(1 - lean * lean), back + dz];
    const front = range(0, Math.PI, m).map((a) => at(deep * Math.sin(a) ** lerp(0.8, 1.12, w), tall * 0.5 * Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** lerp(0.9, 0.72, w) + 0.006 * w * Math.sin(a)));
    const rear = range(-0.5, 0.5, 4).map((h) => at(-0.010 * (1 - w) * (1 - (2 * h) ** 2) - 0.0002, tall * h));
    return { front, rear, tall, mid: p.y, x: p.x, back, deep };
  });
  skin(gloss, rows.map((r) => r.front), { closed: false, caps: false });
  skin(gloss, rows.map((r) => r.rear), { closed: false, caps: false });
  // A seal where it leaves the belt
  if (q === 1) skin(black, [0.05, 0.075, 0.095].map((t, k) => { const p = path.getPoint(t), w = [1.18, 1.16, 0.98][k]; return range(0, 1, 20).map((a) => { const c = Math.cos(a * Math.PI * 2), s = Math.sin(a * Math.PI * 2); return [p.x + s * 0.0105 * w * 0.8, p.y - s * 0.0105 * w * 0.6, p.z + 0.030 + c * 0.040 * w]; }); }), { closed: false, caps: false, ao: 0.8 });
  // Glass: a dark seal, then the mirror
  const from = M.inner + 0.018, cols = range(-1, 1, Math.max(6, Math.round(24 * q))).map((f) => lerp(from, M.outer - 0.011, 0.5 + 0.5 * Math.sin((f * Math.PI) / 2))), near = (x) => { let k = 1; while (k < rows.length - 1 && rows[k].x < x) k++; const a = rows[k - 1], b = rows[k], f = clamp((x - a.x) / (b.x - a.x || 1), 0, 1); return { mid: lerp(a.mid, b.mid, f), tall: lerp(a.tall, b.tall, f), back: lerp(a.back, b.back, f) }; };
  const pane = (part, k, lift) => {
    const ids = cols.map((x0) => {
      const c = (cols[0] + cols.at(-1)) / 2, x = c + (x0 - c) * (k > 0.85 ? 1.035 : 1), r = near(x), e = Math.sqrt(Math.max(1 - Math.abs((x0 - c) / (cols.at(-1) - c)) ** 5, 0));
      return [0.5, 0.25, 0, -0.25, -0.5].map((h) => part.vert(x, r.mid + h * r.tall * k * lerp(0.05, 1, e), r.back - lift, ...V(-0.17 + 0.10 * ((x - c) / 0.2), 0.055 + 0.20 * h, -1).normalize().toArray(), 0, 0, part === mirror ? 1 : 0.3));
    });
    for (let i = 1; i < ids.length; i++) for (let j = 0; j < 4; j++) part.quad(ids[i - 1][j], ids[i][j], ids[i][j + 1], ids[i - 1][j + 1]);
  };
  pane(black, 0.88, 0.0007);
  pane(mirror, 0.80, 0.0014);
  // Turn signal: a line along the front edge
  const lit = rows.filter((r) => r.x > 0.915 && r.x < 1.026);
  if (lit.length > 1) loft(indicator, rectSection(0.004, 0.0045), lit.map((r, k) => ({ sy: k % (lit.length - 1) ? 1 : 0.4, o: V(r.x, r.mid + 0.006, r.back + r.deep - 0.0006), x: V(0, 0, 1), y: V(0, -1, 0) })), { hard: true });
}

// ---------------------------------------------------------------- pipes and plate
export const PLATE_AT = { y: 0.477, z: -2.394, tilt: 0.06 };
export function buildPlateHolder({ satin, gloss, darkMetal, low }) {
  const { y, z } = PLATE_AT;
  box(satin, 0.30, 0.13, 0.010, place(0, y, z + 0.011, 0.06), 0.003, 0.7);
  for (const x of [0.10, -0.10]) {
    box(darkMetal, 0.022, 0.022, 0.050, place(x, y, z + 0.036), 0.003, 0.5);
    box(gloss, 0.046, 0.008, 0.020, place(x, y + 0.0895, z - 0.012), 0.002); // lights the plate
    box(low, 0.028, 0.0022, 0.010, place(x, y + 0.0848, z - 0.0145)); // its glass, on with the headlamps
  }
}

// Two flat ovals in one dark metal surround that lies on the blade across the tail
export const EXHAUST = { x: 0.150, y: 0.641, z: -2.436 };
export const SURROUND = { w: 0.270, h: 0.0525, z: -2.398 };
export function buildExhaust({ titanium, black, darkMetal, cast }, q = 1) { // `cast` only for q 1
  const { x, y, z } = EXHAUST, n = q < 1 ? 26 : 44, oval = superellipse(n, 0.086, 0.034), at = (dz, s, r = s) => ({ o: V(x, y, z + dz), x: V(1, 0, 0), y: V(0, -1, 0), sx: s, sy: r });
  loft(titanium, oval, [at(0.085, 0.97), at(0.014, 1), at(0.004, 1), at(0.001, 0.994, 0.985), at(0, 0.980, 0.955), at(0.0006, 0.962, 0.915), at(0.004, 0.950, 0.885), at(0.050, 0.935, 0.855)], { caps: false });
  // Inside: a step, a second pipe, a wall between its two halves
  loft(darkMetal, oval, [at(0.050, 0.935, 0.855), at(0.052, 0.86, 0.72), at(0.082, 0.85, 0.70)], { caps: false, ao: 0.35 });
  loft(black, oval, [at(0.078, 0.86, 0.72), at(0.079, 0.02)], { caps: false, ao: 0.05 });
  if (q === 1) loft(darkMetal, rectSection(0.003, 0.050), [0.034, 0.076].map((d) => ({ o: V(x, y, z + d), x: V(1, 0, 0), y: V(0, -1, 0) })), { hard: true, ao: 0.5 });
  // The surround, from the middle of the car: rays from the middle of the pipe to its outline
  const S = SURROUND, N = q < 1 ? 30 : 68, angle = (k) => (k / N) * Math.PI * 2;
  const corner = [1, -1].map((s) => { let best = 0; for (let k = 0; k < N; k++) if (Math.hypot(Math.cos(angle(k)) + x / Math.hypot(x, S.h), Math.sin(angle(k)) - (s * S.h) / Math.hypot(x, S.h)) < Math.hypot(Math.cos(angle(best)) + x / Math.hypot(x, S.h), Math.sin(angle(best)) - (s * S.h) / Math.hypot(x, S.h))) best = k; return best; });
  const outer = (inset, zz) => range(0, N - 1, N - 1).map((k) => {
    if (corner.includes(k)) return [0, y + (k === corner[0] ? 1 : -1) * (S.h - inset), zz];
    const c = Math.cos(angle(k)), s = Math.sin(angle(k)), w = S.w - inset, h = S.h - inset; let a = 0, b = 0.5;
    for (let i = 0; i < 24; i++) { const r = (a + b) / 2, px = x + c * r; if (px > 0 && (px / w) ** 5 + Math.abs((s * r) / h) ** 5 < 1) a = r; else b = r; }
    return [x + c * a, y + s * a, zz];
  });
  const hole = (g, zz) => range(0, N - 1, N - 1).map((k) => { const c = Math.cos(angle(k)), s = Math.sin(angle(k)); return [x + Math.sign(c) * Math.abs(c) ** (2 / 2.6) * (0.086 + g), y + Math.sign(s) * Math.abs(s) ** (2 / 2.6) * (0.034 + g), zz]; });
  // The outside is open at the middle line, where the two halves meet: only from corner to corner
  const rim = (inset, zz) => { const all = outer(inset, zz), from = corner[1]; return range(0, (corner[0] - from + N) % N, (corner[0] - from + N) % N).map((k) => all[(Math.round(from + k)) % N]).reverse(); };
  const face = [outer(0.0045, S.z), hole(0.0085, S.z), hole(0.0055, S.z + 0.0015), hole(0.0042, S.z + 0.005), hole(0.0042, S.z + 0.060)];
  skin(darkMetal, [rim(0, S.z + 0.062), rim(0, S.z + 0.005)], { closed: false, caps: false });
  skin(q < 1 ? darkMetal : cast, [rim(0, S.z + 0.005), rim(0.0012, S.z + 0.0016), rim(0.0045, S.z)], { closed: false, caps: false });
  skin(darkMetal, face.map((r) => [...r].reverse()), { caps: false, ao: (p) => (p[2] > S.z + 0.02 ? 0.1 : 0.95) });
}

// ---------------------------------------------------------------- the end of the deck
// + within the blade, which is cut out of the skin itself; it ends above the light.
const FLAP = { x: 0.612, z: -2.436, r: 0.028 };
export const flapField = (p) => {
  if (p.z > -2.35 || p.u > 8) return -0.05;
  const a = p.x - FLAP.x + FLAP.r, b = p.z - FLAP.z + FLAP.r;
  return Math.min(FLAP.r - Math.hypot(Math.max(a, 0), Math.max(b, 0)) - Math.min(Math.max(a, b), 0), (6.96 - p.u) * 0.015);
};
const PIVOT = [0.797, FLAP.z];
// lift and tilt go from 0 to 1: it opens like an eyelid at speed, and stands up as a brake.
// A narrow slot opens ahead of it.
export function moveTail(bones, lift, tilt) {
  bones[BONE.wing].makeRotationX(0.20 * lift + 0.32 * tilt).setPosition(0, PIVOT[0] + 0.008 * lift, PIVOT[1] - 0.004 * lift);
}
export function buildTail({ satin, darkMetal }, wing, { belt }, q = 1) {
  // Its lower side, and the bed it lies in: the plan of the skin, but flat underneath
  const low = (drop, back) => (u, v, o) => {
    beltAt(u, v, o); o.u = u; o.v = v;
    const y = Math.min(o.y - 0.0012, lerp(0.7935, 0.7752, clamp((FLAP.z - o.z) / 0.124, 0, 1))) - drop;
    o.x = Math.max(o.x - o.nx * back, 0); o.z -= o.nz * back; o.y = y; o.nx = 0; o.ny = 0.988; o.nz = 0.153;
    return o;
  };
  const part = { paint: new Part(), satin: new Part(), shell: new Part(), darkMetal: new Part() }, us = range(0, 7, Math.round(14 * q)), vs = range(37, 45, Math.round(26 * q)), plan = (p) => [p.x, p.z];
  belt.panel([[flapField, 1, 0.0016]], part.paint, { wall: part.shell, depth: 0.005, floor: 0, wallAo: 0.7 });
  new Sheet(low(0, 0), us, vs, plan).panel([[flapField, 1, 0.0030]], part.satin, { flip: true, edges: false, ao: 0.8 });
  turned(satin, 1, () => new Sheet(low(0.0045, 0.004), us, vs, plan).panel([[flapField, 1, -0.007]], satin, { edges: false, ao: SHELF }));
  // Its struts: a pin that stands on the bed, inside the blade when that is down, and a shoe
  // round it that hangs from the blade; they still overlap when the blade stands up
  if (q >= 0.5) for (const x of [0.17, 0.45]) {
    box(darkMetal, 0.0055, 0.030, 0.018, place(x, 0.7815, -2.468), 0.0015, 0.9);
    for (const s of [1, -1]) box(part.darkMetal, 0.010, 0.022, 0.028, place(s * x, 0.7765, -2.466), 0.002, 0.8);
  }
  for (const [name, p] of Object.entries(part)) {
    for (let k = 0; k < p.p.length; k += 3) { p.p[k + 1] -= PIVOT[0]; p.p[k + 2] -= PIVOT[1]; }
    if (name === 'darkMetal') wing[name].add(p); else wing[name].both(p);
  }
}
