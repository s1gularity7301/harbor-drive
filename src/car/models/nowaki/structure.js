// Everything dark or carbon: wheel wells, flat floor, diffuser, splitter, skirts, ducts and
// grilles; and the painted blades that float before nose and tail.
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../../core/math.js';
import { box, loft, place, rectSection, Sheet, skin } from '../../exterior/mesher.js';
import { pt } from '../../exterior/shape.js';
import { beltBar as bar, FLOOR, floorPan, wheelWell } from '../../exterior/under.js';
import { ARCH, boxDepth, fields as F, LIP, onEnd, onFlank, range } from './body.js';
import { arcEnd, arcOf, beltAt, beltUv, beltV, doorAt, NU, shape, topAt, topY } from './surface.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const beltBar = (...a) => bar(shape, ...a);

// ---------------------------------------------------------------- blades
// A bar that follows nose or tail: at(t) -> { s, y, depth, w, h, tilt }, s round the outline
// from the middle, w and h its size, tilt lowers the outer edge. section: [outward, up].
export function endBar(part, section, at, n, { rear = false, ...opts } = {}) {
  const p = pt(), pts = range(0, 1, n).map((t) => {
    const a = at(t), o = onEnd(a.s, a.y, rear, p), l = Math.hypot(o.nx, o.nz) || 1;
    return { ...a, o: V(o.x - (o.nx / l) * a.depth, a.y, o.z - (o.nz / l) * a.depth) };
  });
  const frames = pts.map(({ o, w = 1, h = 1, tilt = 0, s }, k) => {
    const t = V().subVectors(pts[Math.min(k + 1, n)].o, pts[Math.max(k - 1, 0)].o).normalize();
    if (s < 1e-4) t.set(1, 0, 0);
    const x = V().crossVectors(V(0, 1, 0), t);
    if (!rear) x.negate();
    x.normalize().addScaledVector(V(0, 1, 0), -Math.tan(tilt)).normalize();
    return { o, x, y: V().crossVectors(t, x), sx: w, sy: h };
  });
  return loft(part, rear ? section : section.map(([a, b]) => [a, -b]).reverse(), frames, opts);
}
// Corners [a, b, radius, steps] in turn, each rounded with an arc of its own; without steps it stays sharp
export const rounded = (corners) => corners.flatMap(([x, y, r, n], k) => {
  if (!n) return [[x, y]];
  const [px, py] = corners.at(k - 1), [qx, qy] = corners[(k + 1) % corners.length], u = Math.hypot(px - x, py - y), v = Math.hypot(qx - x, qy - y);
  const p = [(px - x) / u, (py - y) / u], q = [(qx - x) / v, (qy - y) / v], half = Math.acos(clamp(p[0] * q[0] + p[1] * q[1], -1, 1)) / 2;
  const reach = Math.min(r / Math.tan(half), 0.45 * Math.min(u, v)), R = reach * Math.tan(half), l = Math.hypot(p[0] + q[0], p[1] + q[1]), away = R / Math.sin(half);
  const c = [x + ((p[0] + q[0]) / l) * away, y + ((p[1] + q[1]) / l) * away];
  const a0 = Math.atan2(y + p[1] * reach - c[1], x + p[0] * reach - c[0]), turn = Math.atan2(y + q[1] * reach - c[1], x + q[0] * reach - c[0]) - a0;
  const d = Math.atan2(Math.sin(turn), Math.cos(turn));
  return range(0, 1, n).map((t) => [c[0] + R * Math.cos(a0 + d * t), c[1] + R * Math.sin(a0 + d * t)]);
});
// An aerofoil of w by h: a flat upper face, a crisp edge on the outside, below it a face that
// runs down and back to the belly, thin towards the car
const foil = (w, h, m) => rounded([
  [w * 0.50, h * 0.50, 0.0035, Math.max(1, m >> 1)], [-w * 0.10, h * 0.50, h * 1.2, m >> 1], [-w * 0.50, h * 0.06, 0.0015, m >> 2],
  [-w * 0.50, -h * 0.10, 0.0015, m >> 2], [w * 0.10, -h * 0.50, h * 0.55, m >> 2], [w * 0.47, h * 0.26, 0.0025, m >> 2],
]);
// The three of the tail, from the top: how far they reach, their height in the middle, how
// much they droop to their ends
export const BLADES = [
  { end: 1.225, y: 0.836, rise: 0.020, h: 0.044, w: 0.105, depth: 0.040 },
  { end: 1.010, y: 0.748, rise: 0.006, h: 0.044, w: 0.105, depth: 0.044 },
  { end: 0.850, y: 0.660, rise: -0.004, h: 0.044, w: 0.105, depth: 0.050 },
];
export const bladeY = ({ y, rise, end }, s) => y - 0.006 * smoothstep(0, 0.6, s) + rise * smoothstep(0.55, 1, s / end);
export function buildBlades(part, n = 40, m = 8) {
  for (const b of BLADES) endBar(part, foil(b.w, b.h, m), (f) => {
    const t = 1 - (1 - f) ** 1.6, s = b.end * t;
    return { s, y: bladeY(b, s), depth: b.depth + 0.050 * smoothstep(0.84, 1.02, t), h: 1 - 0.62 * smoothstep(0.35, 1, t), tilt: 0.12 };
  }, n, { rear: true });
}

// Nose: one blade across the whole mouth, two short ones at each corner that end free
export const noseY = (s) => 0.282 + 0.030 * smoothstep(0.55, 1.05, s);
export const CORNERS = [[0.775, 1.03, 0.334, 0.352], [0.815, 1.00, 0.236, 0.262]];
export function buildNose(part, n = 36, m = 8) {
  const dark = { ao: 0.85 };
  endBar(part, foil(0.085, 0.032, m), (t) => { const s = 1.045 * t; return { s, y: noseY(s), depth: 0.030 + 0.030 * smoothstep(0.86, 1, t), tilt: 0.10 }; }, n, dark);
  for (const [s0, s1, y0, y1] of CORNERS) {
    endBar(part, foil(0.060, 0.022, m), (t) => { const tip = smoothstep(-0.10, 0.30, t); return { s: lerp(s0, s1, t), y: lerp(y0, y1, t), depth: 0.030, w: 0.55 + 0.45 * tip, h: 0.30 + 0.70 * tip, tilt: 0.10 }; }, Math.max(3, Math.round(n / 3)), dark);
  }
}

// ---------------------------------------------------------------- under the tail
const Z0 = -1.42, Z1 = -2.205, WIDE = 0.655, TRAY = 0.366;
const ramp = (t) => FLOOR + 0.245 * (t * t * (1.75 - 0.75 * t));
// Four fences, 10 mm thick, that reach down to the level of the floor
const FENCES = [0.225, 0.455];
export function diffuser(carbon, black, n = 16) {
  const p = pt(), edge = NU - 1.1, limit = (x) => beltAt(edge, beltV(edge, { rearX: Math.max(x, 0.02) }), p).z + 0.014;
  const rows = range(0, 1, n).map((t) => {
    const wide = lerp(0.47, WIDE, smoothstep(0.24, 0.45, t));
    // Beside the tyre its edge turns up as a wall
    return (n > 8 ? [0, 0.25, 0.5, 0.75, 0.955, 0.99, 1] : [0, 0.5, 0.97, 1]).map((f) => [wide * f, f === 1 ? Math.max(ramp(t), TRAY * smoothstep(0.2, 0.32, t)) : ramp(t), lerp(Z0, Math.max(Z1, limit(wide * f)), t)]).reverse();
  });
  skin(carbon, rows, { closed: false, caps: false, ao: (q) => 0.30 + 0.70 * smoothstep(-1.75, -2.2, q[2]) });
  const m = Math.max(2, n);
  for (const x of FENCES) {
    const end = limit(x) - 0.006, frames = range(0, 1, m).map((u) => {
      const z = lerp(end + 0.62, end, u), t = clamp((Z0 - z) / (Z0 - Z1), 0, 1), y1 = ramp(t) + 0.006, rise = 0.105 * smoothstep(0.35, 1, u) ** 1.6;
      const y0 = Math.min(y1 - 0.004, lerp(y1, FLOOR + 0.010, smoothstep(0, 0.30, u)) + rise);
      return { o: V(x + 0.012 * u, (y0 + y1) / 2, z), x: V(-1, 0, 0), y: V(0, 1, 0), sx: 1, sy: y1 - y0 };
    });
    loft(carbon, rectSection(0.010, 1), frames, { hard: true, ao: 0.75 });
  }
  // From the end of the ramp up to the edge of the tail, then a tray forward to the wheel
  const j = n > 8 ? 14 : 5, turn = beltV(edge, { rearX: WIDE }), last = shape.NV - 1;
  skin(black, range(0, 1, j).map((f) => {
    beltAt(edge, lerp(last, turn, f), p);
    return [[Math.min(p.x, WIDE), Math.max(ramp(1), TRAY * smoothstep(0.96, 1, p.x / WIDE)) - 0.002, Math.max(Z1, p.z + 0.016)], [p.x, p.y + 0.012, p.z + 0.004]];
  }), { closed: false, caps: false, ao: 0.4 });
  skin(black, range(0, 1, j).map((f) => {
    beltAt(edge, lerp(turn, 15.75, f), p);
    return [[lerp(WIDE, p.x - 0.01, f), TRAY + 0.002, Math.max(p.z + 0.01, -1.72)], [p.x, p.y + 0.006, p.z + 0.004]];
  }), { closed: false, caps: false, ao: 0.25 });
}

export function splitter(carbon, q = 1) {
  const blade = [[0.034, 0.002], [0.034, 0.0065], [0.030, 0.009], [-0.12, 0.010], [-0.12, -0.002], [0.026, -0.002]];
  beltBar(carbon, NU - 1.4, (t) => ({ s: lerp(0, 1.44, t), a: 0.008, depth: lerp(0, 0.022, smoothstep(0.8, 1, t)) }), blade, Math.round(40 * q), { hard: true });
  // Side skirt: a blade that turns up into a fin ahead of the rear wheel
  const p = pt(), row = NU - 1.7, frames = range(0.925, -0.935, Math.round(30 * q)).map((z) => {
    beltAt(row, beltV(row, { z }), p);
    const up = smoothstep(-0.50, -0.935, z), lift = 0.085 * up ** 1.4, lean = 0.55 * up;
    return { o: V(p.x + 0.030 * smoothstep(0.93, 0.5, z) - 0.05, 0.118 + lift, z), x: V(1, lean, 0).normalize(), y: V(lean, -1, 0).normalize() };
  });
  loft(carbon, q < 1 ? rectSection(0.115, 0.011) : rectSection(0.115, 0.011, 0.004, 2), frames, { hard: q < 1 });
}

// The skin moved level into the car, for what stands inside its openings
export const setBack = (depth, under) => (u, v, o) => {
  beltAt(u, v, o);
  o.u = u; o.v = v;
  const l = Math.hypot(o.nx, o.nz) || 1, d = depth.call ? depth(o) : depth;
  o.x = Math.max(0, o.x - (o.nx / l) * d); o.z -= (o.nz / l) * d;
  o.y = Math.min(o.y, topY(o.x, o.z) - under);
  return o;
};

// Deck and rear wings have a dark inner side, for a look up past the blades
export function buildInner(black, n, m, offset) {
  const inside = { offset, flip: true, edges: false, ao: 0.10 }, behind = [(p) => -1.45 - p.z, 1, 0];
  new Sheet(beltAt, range(1.2, 8, n), range(0, shape.NV - 1, m)).panel([[F.tail, -1, 0.004], [F.deck, -1, -0.01], [F.gap, 1, -0.01], behind, [(p) => p.y - 0.80, 1, 0]], black, inside);
  new Sheet(topAt, range(0, 0.84, n), range(-1.45, -2.24, n)).panel([[F.deck, 1, -0.012]], black, inside);
}

// ---------------------------------------------------------------- all of it
export function buildStructure(half, { belt, front }, q = 1) {
  const some = (n) => Math.max(2, Math.round(n * q)), { black, satin, mesh, shell, darkMetal, gloss, anodised } = half;
  wheelWell(shape, black, darkMetal, ARCH[0], 0.51, true, q, { roof: [0.590, 0.77] });
  wheelWell(shape, black, darkMetal, ARCH[1], 0.47, false, q);
  floorPan(shape, black, ARCH);
  diffuser(satin, black, some(18));
  splitter(satin, q);

  // Grilles: the skin's own shape, set back inside each opening, with a closed box behind
  const bare = { edges: false }, back = (d, n, under = 0.02) => new Sheet(setBack(d, under), range(4, 14, some(2 * n)), range(0, shape.NV - 1, some(6 * n)), beltUv);
  back(0.085, 24).panel([[F.mouth, 1, -0.003]], mesh, { ...bare, ao: 0.6 });
  back(0.14, 10).panel([[F.mouth, 1, -0.03]], black, { ...bare, ao: 0.10 });
  back(boxDepth(0.115), 24).panel([[F.tail, 1, -0.003], [F.bib, -1, 0], [(p) => arcEnd - arcOf(p.v) - 0.90, -1, 0]], mesh, { ...bare, ao: 0.55 });
  back(boxDepth(0.17), 32, 0.004).panel([[F.tail, 1, -0.08]], black, { ...bare, ao: 0.10 });
  buildInner(black, some(14), some(144), -0.012);
  // The carbon board that carries number plate and pipes
  belt.panel([[F.tail, 1, -0.003], [F.bib, 1, 0], [F.pipe, 1, 0]], satin, { offset: -0.030, depth: 0.05, wall: black, ao: 0.8, uvOf: (p) => [p.x, p.y] });
  front.panel([[F.handle, 1, -0.006]], black, { ...bare, offset: -0.017, ao: 0.4 });

  buildNose(shell, some(36), some(8));
  // Upright struts that carry its blades
  for (const [s, h] of [[0.34, 0.150], [0.74, 0.155]]) {
    const p = onEnd(s, 0.284), a = Math.atan2(p.nx, p.nz);
    box(satin, 0.007, h, 0.050, place(p.x - p.nx * 0.060, 0.284, p.z - p.nz * 0.060, 0, a, 0), 0.002, 0.6);
  }

  buildDuct(half, front, some);

  // Rear reflectors in the corners of the bumper
  endBar(anodised, rectSection(0.004, 0.012, 0.0015, 1), (t) => ({ s: lerp(0.60, 0.80, t), y: lerp(0.452, 0.458, t), depth: -0.0005 }), some(10), { rear: true });
  // Parking sensors
  for (const [s, y, rear] of [[0.62, 0.446, false], [1.16, 0.470, false], [0.56, 0.520, true], [0.98, 0.545, true]]) {
    const p = onEnd(s, y, rear), x = V(p.nx, p.ny, p.nz), z = V().crossVectors(x, V(0, 1, 0)).normalize(), m = new THREE.Matrix4().makeBasis(z, V().crossVectors(z, x).negate(), x).setPosition(p.x, p.y, p.z);
    ring(gloss, m, 0.0118, 0.0094, 0.0006, some(20));
    ring(shell, m, 0.0092, 0, 0.0008, some(20));
  }

  // Door-handle blade, flush in its recess
  const v0 = beltV(9, { z: 0.32 }), v1 = beltV(9, { z: 0.12 });
  new Sheet(doorAt, range(5, 9.5, some(44)), range(v0, v1, some(30))).panel([[F.handle, 1, 0.0032]], shell, { offset: -0.0025, ao: 0.95, wall: black, depth: 0.008 });
}
// A flat ring or disc lying on the skin, in the plane of the matrix
function ring(part, m, r1, r0, lift, n) {
  const at = (r, a) => { const p = V(Math.cos(a) * r, Math.sin(a) * r, lift).applyMatrix4(m), d = V(0, 0, 1).transformDirection(m); return part.vert(p.x, p.y, p.z, d.x, d.y, d.z); };
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2, b = ((k + 1) / n) * Math.PI * 2;
    part.quad(at(r1, a), at(r1, b), at(r0, b), at(r0, a));
  }
}

// ---------------------------------------------------------------- the box in the door
// Between the shell of the box and the door behind it: lining, a cross vane, a grille
const between = (z, y, f, inset) => [lerp(onFlank(z, y, doorAt).x - 0.045, onFlank(z, y).x - inset, f), y, z];
const lipZ = (y) => { for (let k = 0; k < LIP.length - 1; k++) if (LIP[k][1] >= y && LIP[k + 1][1] <= y) return lerp(LIP[k][0], LIP[k + 1][0], (LIP[k][1] - y) / (LIP[k][1] - LIP[k + 1][1])); return LIP.at(-1)[0]; };
function buildDuct({ black, satin, mesh }, front, some) {
  new Sheet(beltAt, range(3, 11.5, some(36)), range(beltV(8, { z: 0.10 }), beltV(8, { z: -0.48 }), some(26)), (p) => [p.z, p.y]).panel([[F.lip, 1, 0.006], [F.apart, 1, 0.014]], satin, { offset: -0.011, flip: true, edges: false, ao: (p) => 0.75 - 0.6 * smoothstep(0, 0.14, F.lip(p)) });
  front.panel([[F.scoop, 1, -0.02]], black, { offset: -0.050, edges: false, ao: (p) => 0.5 - 0.38 * smoothstep(-0.07, 0.06, F.lip(p)) });
  // Vane at half height, its nose just behind the lip
  const y = 0.672, z0 = lipZ(y) - 0.014, rows = range(0, 1, some(8)).map((t) => {
    const z = z0 - 0.17 * t, h = 0.0045 * Math.sin(Math.PI * (0.12 + 0.8 * t)) + 0.0006;
    return [z, h];
  });
  const loop = [...rows, ...rows.map(([z, h]) => [z, -h]).reverse()];
  const cols = range(0, 1, some(6)).map((f) => loop.map(([z, h]) => { const c = between(z, y + 0.02 * (z0 - z) / 0.17, f, 0.012); return [c[0], c[1] + h, c[2] + 0.050 * (1 - f)]; })); // swept back from the door
  skin(satin, cols, { caps: false, ao: (p) => 0.45 - 0.3 * smoothstep(z0, z0 - 0.17, p[2]) });
  // Grille across the duct
  const grid = range(0.785, 0.56, some(10)).map((h) => range(0, 1, some(8)).map((f) => between(lipZ(h) - 0.100, h, f, 0.012)));
  skin(mesh, grid, { closed: false, caps: false, ao: 0.75 });
}
