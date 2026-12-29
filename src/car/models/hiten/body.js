// The painted skins and the canopy, each cut out of its surface (surface.js) with real
// gaps and returns, and what lies behind the openings.
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../../core/math.js';
import { loft, outline, Part, polyline, Sheet, skin } from '../../exterior/mesher.js';
import { pt, WHITE } from '../../exterior/shape.js';
import { SPEC } from './spec.js';
import { beltAt, beltUv, beltV, canopyAt, canopyGap, curve, leadZ, NU, NV, onTop, pillarBand, REAR, rearAt, RIB, ROW } from './surface.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const range = (a, b, n) => Array.from({ length: n + 1 }, (_, k) => a + ((b - a) * k) / n);
const G = 0.0022; // half gap plus lip: about 4 mm between panels
// Points of a line through a few places, close enough together to look curved
const curved = (keys, a, b, n) => { const f = curve(keys); return range(a, b, n).map((t) => [t, f(t)]); };

// ---------------------------------------------------------------- openings
export const ARCH = [{ z: SPEC.frontAxleZ, y: 0.345, r: 0.362 }, { z: SPEC.rearAxleZ, y: 0.362, r: 0.380 }];
// (deck and bonnet lie lower than the crest between them and the wheel: they do not count)
const archField = (a, u) => (p) => (p.u < u ? 0.1 : Math.hypot(p.z - a.z, p.y - a.y) - a.r);

// The hollow of the door, seen from the side: its upper edge is the crease of the door, its
// front edge the end of the front wing, from under which the air of the wheel comes out
const CREASE = [[-0.75, 0.790], [-0.60, 0.742], [-0.20, 0.662], [0.10, 0.625], [0.40, 0.604], [0.62, 0.598], [0.86, 0.602]];
const LEAVE = [[0.190, 0.600], [0.280, 0.628], [0.360, 0.660], [0.450, 0.708], [0.530, 0.775], [0.602, 0.860]]; // [y, z]
const hollow = outline([...curved(CREASE, -0.75, 0.86, 34), ...curved(LEAVE, 0.190, 0.602, 12).slice(0, -1).reverse().map(([y, z]) => [z, y]), [0.60, 0], [-0.75, 0]]);
// Seen from ahead
const MOUTH = [[-0.10, 0.395, 0], [0.26, 0.400, 0.02], [0.42, 0.455, 0.03], [0.82, 0.497, 0.03], [0.905, 0.450, 0.02], [0.899, 0.335, 0.004], [0.858, 0.305, 0.004], [0.818, 0.236, 0.015], [-0.10, 0.236, 0]];
// (a little smaller than the talons themselves, which lie on top: lamps.js)
const TALON = [[0.310, 0.440, 0], [0.400, 0.490, 0], [0.468, 0.418, 0.05], [0.592, 0.343, 0.05], [0.670, 0.327, 0], [0.780, 0.329, 0], [0.930, 0.343, 0], [0.930, 0.306, 0], [0.760, 0.287, 0], [0.625, 0.281, 0], [0.548, 0.287, 0.05]];
const LAMP = [[0.440, 0.526, 0.004], [0.620, 0.576, 0.15], [0.840, 0.681, 0.15], [0.948, 0.775, 0.006], [0.958, 0.735, 0.006], [0.870, 0.636, 0.15], [0.680, 0.546, 0.15], [0.500, 0.506, 0.01]];
// Seen from above: [z, x]
const OUTLET = [[1.365, -0.05, 0], [1.365, 0.325, 0.02], [1.695, 0.250, 0.025], [1.715, -0.05, 0]];
const SLITS = range(0, 4, 4).map((k) => { const z = 1.575 - 0.082 * k, x = 0.665 + 0.008 * k; return [[z, x, 0.006], [z - 0.045, x + 0.20, 0.008], [z - 0.069, x + 0.20, 0.008], [z - 0.024, x, 0.008]]; });
// In the hip a tall slit that follows the leading edge at a hand's breadth: z by height, f 0 at
// its front edge, 1 at the rear one
export const SLOT = [0.300, 0.780];
export const slotZ = (y, f) => leadZ(y) - 0.036 - f * 0.108 * Math.sin(Math.PI * clamp((y - SLOT[0]) / (SLOT[1] - SLOT[0]), 0, 1) ** 0.85) ** 0.62;
// Outlet of the rear wheel in the corner of the tail
const VENT = [[-2.060, 0.744, 0.004], [-2.088, 0.732, 0.006], [-1.990, 0.602, 0.300], [-1.838, 0.424, 0.012], [-1.790, 0.446, 0.016], [-1.930, 0.618, 0.300]];
// Flap of the filler, under the crease of the hip
const FLAP = [[-0.795, 0.806, 0.020], [-0.925, 0.832, 0.020], [-0.908, 0.744, 0.020], [-0.785, 0.722, 0.020]];

const mouth = outline(MOUTH), talon = outline(TALON), lamp = outline(LAMP), outlet = outline(OUTLET), slits = SLITS.map((s) => outline(s)), vent = outline(VENT), flap = outline(FLAP);
const intake = outline([...range(...SLOT, 26).map((y) => [slotZ(y, 0), y]), ...range(SLOT[1], SLOT[0], 26).slice(1, -1).map((y) => [slotZ(y, 1), y])]);
const doorFront = polyline(curved([[0.20, 0.52], [0.60, 0.700], [0.70, 0.716], [0.80, 0.700], [0.90, 0.670]], 0.2, 0.9, 16).map(([y, z]) => [z, y]));
// Nose and wings part along a line that runs just under the lamps
const seam = curve([[0, 0.4365], [2, 0.4415], [4, 0.4635], [5.6, 0.4935], [7.7, 0.5315], [9.1, 0.5675], [10.7, 0.6095], [12, 0.633], [13.5, 0.645]]);
export const F = {
  gap: (p) => (p.u > ROW.crest + 0.7 || p.z > 1.3 ? 1 : canopyGap(p.x, p.y, p.z)),
  rearGap: (p) => (p.u > RIB.crest || p.z < -2.1 ? 1 : canopyGap(p.x, p.y, p.z)),
  arch: archField(ARCH[0], ROW.crest), rearArch: archField(ARCH[1], RIB.crest),
  hollow: (p) => (p.u > ROW.crest && p.z < 1.0 ? hollow(p.z, p.y) : -1),
  mouth: (p) => (p.u > ROW.crease && p.z > 1.6 ? mouth(p.x, p.y) : -1),
  // + what stays painted there: the skin round the mouth, and the talons across it
  face: (p) => (p.u > ROW.crease && p.z > 1.6 ? Math.max(-mouth(p.x, p.y), talon(p.x, p.y)) : 1),
  lamp: (p) => (p.u > ROW.crest && p.z > 1.5 ? lamp(p.x, p.y) : -1),
  outlet: (p) => (p.u < ROW.fold && p.z > 1.2 ? outlet(p.z, p.x) : -1),
  slits: (p) => { let d = -1; if (p.u > ROW.fold && p.u < ROW.crease && p.z > 1.1 && p.z < 1.7) for (const s of slits) d = Math.max(d, s(p.z, p.x)); return d; },
  seam: (p) => Math.min(seam(p.v) - p.y, (p.u - ROW.crease - 0.6) * 0.02, (14.6 - p.v) * 0.05),                  // + the bumper
  door: (p) => (p.z > 1.0 ? -1 : -doorFront(p.z, p.y)),    // + the door
  intake: (p) => (p.u > RIB.crest && p.z > -0.9 ? intake(p.z, p.y) : -1),
  vent: (p) => (p.u > RIB.crease && p.z < -1.7 ? vent(p.z, p.y) : -1), // (rear)
  flap: (p) => (p.u > RIB.crest && p.z > -1 ? flap(p.z, p.y) : -1), // (rear)
};
const HOLES = [['arch', 1], ['lamp', -1], ['outlet', -1], ['slits', -1], ['face', 1], ['hollow', -1]];
const cuts = (holes) => holes.map(([name, sign]) => [F[name], sign, 0]);
// Depth of the headlamps: less at the outer end, where the wing turns sharply
export const lampDeep = (x) => lerp(0.052, 0.024, smoothstep(0.80, 0.93, x));
// The dark sides of an opening, from behind the painted edge down; f: + inside it
function sink(sheet, f, part, depth) {
  sheet.panel([[f, -1, 0], [f, 1, -0.05]], new Part(), { plain: true, wall: part, offset: -0.010, depth: (p) => (Math.abs(f(p)) < 0.004 ? (typeof depth === 'function' ? depth(p) : depth) : 0) });
}

// Towards the road less of the sky is seen
export const lowAo = (y) => 0.50 + 0.50 * smoothstep(0.14, 0.46, y);
const bodyAo = (p) => lowAo(p.y) * (p.u < ROW.crest + 0.7 && p.z < 1.3 ? 0.55 + 0.45 * smoothstep(-0.005, 0.07, canopyGap(p.x, p.y, p.z)) : 1);

// q: 1 for the full model, less for fewer triangles
export function buildBody(half, outer, q = 1) {
  const some = (n) => Math.max(1, Math.round(n * q)), { paint, shell, black, gloss, mesh, inside } = half;
  const steps = (list) => list.flatMap((c, i) => { const n = some(c); return range(i, i + 1 - 1 / n, n - 1 || 1).slice(0, n); });
  const us = [...steps([2, 5, 4, 2, 3, 2, 4, 5, 5, 4, 3, 2, 2, 4, 4, 2, 2, 5, 5, 4]), NU - 1];
  const vs = [...range(0, 13, some(88)), ...range(13, 16.8, some(76)).slice(1), ...range(16.8, 28.6, some(58)).slice(1)]; // narrow cells where the slits are
  const belt = new Sheet(beltAt, us, vs, beltUv);
  const S = { wall: shell, ao: bodyAo, uvOf: beltUv, depth: 0.012, floor: 0.003 }, all = [[F.gap, 1, 0.004], ...cuts(HOLES)];
  belt.panel([...all, [F.seam, 1, G + 0.0019]], paint, { ...S, lip: 0.0035 });     // bumper
  belt.panel([...all, [F.seam, -1, G], [F.door, -1, G]], paint, S);            // bonnet and wings, one piece
  belt.panel([...all, [F.door, 1, G], [(p) => (p.u < ROW.crease ? 28.5 - p.v : p.z + 0.735), 1, 0]], paint, S);  // door, a little way under the rear body
  // Behind the gaps and in the openings
  for (const [f, part, d] of [[F.lamp, gloss, (p) => lampDeep(p.x) - 0.006], [F.outlet, black, 0.082], [F.slits, black, 0.030]]) sink(belt, f, part, d);
  // Those of the mouth go in level: square to the skin they would come out in the lamps
  const level = (u, v, o) => { beltAt(u, v, o); const l = Math.hypot(o.nx, o.nz) || 1; o.nx /= l; o.nz /= l; o.ny = 0; return o; };
  sink(new Sheet(level, us.filter((u) => u >= ROW.crease), vs.filter((v) => v < 15)), (p) => -F.face(p), black, 0.104);
  const rough = new Sheet(beltAt, range(0, NU - 1, 45), range(0, 28.6, 170)), dark = { edges: false, ao: 0.10 };
  const near = (f) => (p) => 0.02 - Math.abs(f(p));
  rough.panel([[near(F.seam), 1, 0], [(p) => p.u - ROW.crease, 1, 0], [F.arch, 1, 0.004], [F.face, 1, 0]], black, { ...dark, offset: -0.012 });
  rough.panel([[near(F.door), 1, 0], [F.hollow, -1, 0], [F.gap, 1, 0]], black, { ...dark, offset: -0.012 });
  for (const [f, d] of [[F.slits, 0.036], [F.outlet, 0.090]]) rough.panel([[f, 1, -0.02]], black, { ...dark, offset: -d });
  buildRear(half, q);
  buildCanopy(half, outer, q);
  buildHollow(half, q);
  if (q === 1) buildHandle(half, q);
  buildOutlet(half, q);
  wells(half, q);
  return { belt };
}

// ---------------------------------------------------------------- rear body
const rim = pt();
// Point on one end of the rear skin, with its normal and the way out over the edge
export const edgeAt = (u, end) => { const v = end ? REAR.V : 0, p = rearAt(u, v, pt()), q = rearAt(u, end ? v - 0.05 : 0.05, rim), t = V(p.x - q.x, p.y - q.y, p.z - q.z).normalize(); return { p: V(p.x, p.y, p.z), n: V(p.nx, p.ny, p.nz), t }; };
// Inner edge of the painted frame round the dark tail, row by row: [x, y]
const FRAME = [[0, 0.852], [0.07, 0.852], [0.30, 0.854], [0.49, 0.858], [0.630, 0.862], [0.705, 0.860], [0.762, 0.852], [0.800, 0.836], [0.828, 0.810], [0.833, 0.804], [0.837, 0.796], [0.854, 0.745], [0.865, 0.680], [0.869, 0.592], [0.863, 0.500], [0.855, 0.415], [0.848, 0.340]];
const frameAt = (u) => { const i = Math.min(FRAME.length - 2, Math.floor(u)), t = u - i, k = (a) => { const f = (j) => FRAME[clamp(j, 0, FRAME.length - 1)][a]; const [p0, p1, p2, p3] = [f(i - 1), f(i), f(i + 1), f(i + 2)]; return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3); }; return [k(0), k(1)]; };
export function frame(u, deep = 0) { const e = edgeAt(u, 1), [x, y] = frameAt(u); return V(x, y, e.p.z + 0.026 + deep); }

function buildRear(half, q) {
  const { shell, black, satin } = half, some = (n) => Math.max(1, Math.round(n * q)), us = [];
  [2, 3, 3, 3, 3, 3, 4, 3, 2, 4, 6, 6, 3, 3, 3, 3].forEach((c, i) => { const n = some(c); for (let k = 0; k < n; k++) us.push(i + k / n); });
  us.push(REAR.U);
  const sheet = new Sheet(rearAt, us, [...range(0, 2, some(13)), ...range(2, 4.4, some(30)).slice(1), ...range(4.4, REAR.V, some(92)).slice(1)] /* narrow cells for the flap */, () => WHITE);
  const ao = (p) => (0.55 + 0.45 * smoothstep(0.14, 0.46, p.y)) * (p.u < RIB.crest && p.z > -2.1 ? 0.55 + 0.45 * smoothstep(-0.005, 0.07, canopyGap(p.x, p.y, p.z)) : 1);
  const holes = [[F.rearGap, 1, 0.004], [F.rearArch, 1, 0], [F.intake, -1, 0], [F.vent, -1, 0]];
  // (its own ends are rolled over below: there only a trace of a wall)
  const inner = (a, b) => (p) => (p.v < 0.01 || p.v > REAR.V - 0.01 ? a : b), R = { wall: shell, ao, depth: inner(0.002, 0.012), floor: inner(0, 0.003), lip: 0.0035, wallAo: 0.45 };
  sheet.panel([...holes, [F.flap, -1, 0.0026]], shell, R);
  sheet.panel([[F.flap, 1, 0.0026]], shell, { ...R, lip: 0.0016 });
  new Sheet(rearAt, range(RIB.crest, RIB.side, 14), range(1, 9, 24)).panel([[F.flap, 1, -0.02]], black, { offset: -0.012, edges: false, ao: 0.1 });
  buildIntake(half, q);
  sink(sheet, F.vent, black, 0.055);
  const back = new Sheet(rearAt, range(RIB.crease, REAR.U, 20), range(12, REAR.V, 24));
  for (const flip of [false, true]) back.panel([[F.vent, 1, -0.02]], black, { offset: flip ? -0.063 : -0.062, flip, edges: false, ao: 0.12 }); // (seen from the tail too)
  // Louvres in the outlet, their outer edges just below the skin
  if (q === 1) for (const y of range(0.480, 0.690, 6)) {
    const f = (y - 0.424) / 0.32, a = lerp(-1.785, -2.068, f), b = lerp(-1.815, -2.095, f), at = (z, h, deep) => { const p = onSide(rearAt, z, h, RIB.side, 15, [RIB.crest, REAR.U], REAR.V); return [p.x - deep, h, z]; };
    skin(satin, range(a + 0.012, b - 0.012, 4).map((z) => [at(z, y + 0.012, 0.050), at(z, y + 0.001, 0.007), at(z, y - 0.002, 0.006), at(z, y - 0.003, 0.009), at(z, y + 0.006, 0.050)]), { closed: false, caps: false, ao: (p, t, k) => 0.3 + 0.7 * (1 - Math.abs(2 * k - 0.8)) });
  }
  // Leading edge: rolled over, then a dark wall going in
  const nose = us.filter((u) => u >= 3.6).map((u) => ({ u, ...edgeAt(u, 0) }));
  const roll = (list, steps) => steps.map(([a, b]) => list.map(({ p, n, t }) => V().copy(p).addScaledVector(t, a).addScaledVector(n, -b).toArray()));
  skin(shell, roll(nose, [[0, 0], [0.0045, 0.0016], [0.0075, 0.0060], [0.0078, 0.0120], [0.0050, 0.0170]]).reverse(), { closed: false, caps: false });
  // (and across to the hollow of the door, ahead of the duct of the intake)
  const inwards = (d) => nose.map(({ p }) => [d ? p.x - d : 0.60, p.y, p.z - 0.020]);
  skin(black, [...roll(nose, [[0.0050, 0.0170], [0, 0.030]]), inwards(0.055), inwards(0)].reverse(), { closed: false, caps: false, ao: (p, t) => 0.08 + 0.4 * t * t });
  // Tail: the skin turns inwards in a painted frame, inside it all is dark
  const tail = us.map((u) => { const e = edgeAt(u, 1), i = frame(u), d = V().copy(i).sub(e.p); return { e, i, d }; });
  const loops = [
    ...[[-0.0030, 0.0005], [0.0018, 0.0003], [0.0052, -0.0014], [0.0070, -0.0050]].map(([a, b]) => tail.map(({ e }) => V().copy(e.p).addScaledVector(e.t, a).addScaledVector(e.n, b).toArray())),
    tail.map(({ e, i }) => V().copy(e.p).lerp(i, 0.55).addScaledVector(e.t, 0.004).toArray()), tail.map(({ i }) => i.toArray()), tail.map(({ i }) => [i.x + 0.001, i.y + 0.001, i.z + 0.006]),
  ];
  skin(shell, loops, { closed: false, caps: false, ao: 0.95 });
  const deep = (d, s) => tail.map(({ i }) => [i.x * s, lerp(0.60, i.y, s), i.z + d]);
  skin(black, [loops.at(-1), deep(0.050, 1), deep(0.085, 0.96)], { closed: false, caps: false, ao: (p, t) => 0.6 - 0.4 * t });
}

// Behind the slit in the hip a duct with a mesh across it, and one painted vane that floats in it
function buildIntake({ satin, black, shell, mesh }, q) {
  const n = Math.round(30 * q), at = (y, f, d) => { const z = slotZ(y, f), p = onSide(rearAt, z, y, 12, 3, [RIB.crest, REAR.U], REAR.V); return V(p.x - d, y, z); };
  const ys = range(SLOT[0], SLOT[1], n), ring = [...ys.map((y) => at(y, 0, 0)), ...ys.slice(1, -1).reverse().map((y) => at(y, 1, 0))];
  const ends = [0.118, 0.080, 0.040, 0.011];
  skin(satin, ends.map((d) => ring.map((p) => [p.x - d, p.y, p.z])), { caps: false, ao: (p, t) => 0.14 + 0.62 * t * t });
  const across = (part, d, ao) => skin(part, ys.map((y) => [0, 0.5, 1].map((f) => at(y, f, d).toArray())), { closed: false, caps: false, ao });
  across(mesh, 0.074, 0.8); across(black, 0.116, 0.1);
  loft(shell, [[0.5, 0], [0.42, 0.36], [0.20, 0.5], [-0.5, 0.12], [-0.5, -0.12], [0.20, -0.5], [0.42, -0.36]], range(SLOT[0] + 0.012, SLOT[1] - 0.012, n).map((y) => {
    const x = V(0.97, 0, 0.24).normalize();
    return { o: at(y, 0.50, 0.034), x, y: V().crossVectors(V(0, 1, 0), x), sx: 0.052, sy: 0.0085 };
  }), { ao: 0.9 });
}

// ---------------------------------------------------------------- hollow of the door
const creaseY = curve(CREASE);
// Section of the hollow: from under the crease in and down, over an edge that climbs from the
// sill behind the wheel to the intake, and out again
export const hollowAt = (z) => {
  const top = z > 0.80 ? lerp(creaseY(z), 0.60, smoothstep(0.80, 0.9, z)) : creaseY(z), p = pt(), v = beltV(ROW.edge, { z });
  let lo = ROW.crest, hi = ROW.mouth + 1;
  for (let k = 0; k < 18; k++) { const m = (lo + hi) / 2; if (beltAt(m, v, p).y > top) lo = m; else hi = m; }
  const x = Math.min(0.875, p.x), t = smoothstep(0.95, -0.55, z), deep = lerp(0.690, 0.700, smoothstep(1.0, 0.55, z)) - 0.055 * smoothstep(-0.20, -0.60, z), yb = lerp(0.252, 0.400, t), xb = lerp(0.850, 0.745, t);
  const under = 0.055 * smoothstep(-0.33, -0.40, z); // it ends below the rear body
  return [[x - 0.012, top + 0.020], [x - 0.020, top - 0.010], [lerp(x, deep, 0.62), top - 0.045], [deep + 0.010, top - 0.100], [lerp(deep, xb, 0.30), lerp(yb, top - 0.1, 0.42)], [lerp(deep, xb, 0.90), yb + 0.016], [xb + 0.002, yb], [lerp(xb, 0.92, 0.12), yb - 0.014], [lerp(xb, 0.92, 0.55), lerp(yb, 0.200, 0.62)], [0.915 - under, 0.203], [0.955 - 1.6 * under, 0.194]].map(([a, b]) => [a, b, z]);
};
// The painted blade that runs through it and holds front wing and rear body together: z, x, y
// and height; one section of it, t from 0 at the wing to 1
const BLADE = [[0.745, 0.868, 0.425, 0.110], [0.62, 0.866, 0.427, 0.066], [0.40, 0.858, 0.433, 0.045], [0.10, 0.853, 0.443, 0.040], [-0.14, 0.862, 0.454, 0.046], [-0.27, 0.879, 0.462, 0.064], [-0.335, 0.887, 0.466, 0.082]];
const bladeBy = [1, 2, 3].map((k) => curve(BLADE.map((b) => [b[0], b[k]])));
export const bladeLoop = (t) => {
  const z = lerp(BLADE[0][0], BLADE.at(-1)[0], t), [x, y, h] = bladeBy.map((f) => f(z));
  return [[-0.24, 0.47], [-0.40, 0.36], [-0.40, 0], [-0.12, -0.44], [0.04, -0.50], [0.20, -0.30], [0.42, 0.10], [0.50, 0.36], [0.34, 0.46], [0, 0.50]].map(([a, b]) => [x + a * 0.024 + b * h * 0.18, y + b * h, z]);
};
// Door handle, flush: a leaf in a dark joint
function buildHandle({ shell, black }, q) {
  const leaf = (part, grow, up) => skin(part, range(-1, 1, Math.round(18 * q)).map((t) => Math.sin((t * Math.PI) / 2)).map((a) => range(-1, 1, 4).map((b) => {
    const h = (0.0085 + grow) * Math.sqrt(Math.max(0, 1 - Math.abs(a) ** 5)), p = onSide(beltAt, -0.235 - a * (0.070 + grow), 0.752 - 0.006 * a + b * h, ROW.crease + 1, 25, [ROW.crest, ROW.mouth], NV - 1), d = up * (1 - 0.5 * b * b);
    return [p.x + p.nx * d, p.y + p.ny * d, p.z + p.nz * d];
  }).reverse()), { closed: false, caps: false, ao: up > 0.001 ? 1 : 0.1 });
  leaf(black, 0.0028, 0.0007); leaf(shell, 0, 0.0024);
}
function buildHollow({ carbon, black, shell }, q) {
  const rows = range(1.02, -0.80, Math.round(46 * q)).map(hollowAt), n = Math.max(3, Math.round(5 * q));
  // Rounded through its points
  const fine = rows.map((e) => { const out = []; for (let k = 0; k < e.length - 1; k++) for (let i = 0; i < n; i++) { const t = i / n, g = (j) => e[clamp(j, 0, e.length - 1)]; out.push([0, 1, 2].map((a) => { const [p0, p1, p2, p3] = [g(k - 1)[a], g(k)[a], g(k + 1)[a], g(k + 2)[a]]; return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3); })); } return [...out, e.at(-1)]; });
  skin(carbon, fine, { closed: false, caps: false, ao: (p) => (0.55 + 0.45 * smoothstep(0.70, 0.86, p[0])) * (1 - 0.55 * smoothstep(0.62, 0.95, p[2])) * (1 - 0.7 * smoothstep(-0.38, -0.72, p[2])) * (1 - 0.45 * smoothstep(0.46, 0.66, p[1])) });
  for (const [e, side] of [[fine[0], 1], [fine.at(-1), -1]]) { const mid = black.vert(side > 0 ? 0.95 : 0.80, 0.45, e[0][2], 0, 0, -side, 0, 0, 0.05), ids = e.map((p) => black.vert(...p, 0, 0, -side, 0, 0, 0.05)); for (let k = 1; k < ids.length; k++) black.tri(...(side > 0 ? [mid, ids[k], ids[k - 1]] : [mid, ids[k - 1], ids[k]])); }
  skin(shell, range(1, 0, Math.round(40 * q)).map(bladeLoop), { caps: false, ao: 0.95 });
}

// ---------------------------------------------------------------- wheel wells
// Place on a skin by what is seen from the side
export function onSide(at, z, y, u, v, [u0, u1], v1) {
  const p = pt(), a = pt(), b = pt(), e = 0.01;
  for (let k = 0; k < 24; k++) {
    at(u, v, p); at(Math.min(u + e, u1), v, a); at(u, v + e, b);
    const zu = (a.z - p.z) / e, yu = (a.y - p.y) / e, zv = (b.z - p.z) / e, yv = (b.y - p.y) / e, dz = z - p.z, dy = y - p.y, d = zu * yv - zv * yu || 1e-6;
    u = clamp(u + clamp((dz * yv - dy * zv) / d, -0.7, 0.7), u0, u1 - e); v = clamp(v + clamp((dy * zu - dz * yu) / d, -1, 1), 0, v1 - e);
  }
  return at(u, v, p);
}
function wells({ black }, q) {
  const n = Math.round(44 * q);
  for (const [k, a] of ARCH.entries()) {
    const xi = k ? 0.600 : 0.655, rows = [];
    for (let i = 0; i <= n; i++) {
      const t = lerp(-0.70, Math.PI + 0.70, i / n), y = a.y + (a.r + 0.004) * Math.sin(t), z = a.z + (a.r + 0.004) * Math.cos(t);
      const p = k ? onSide(rearAt, z, y, 13, 8, [RIB.crest, REAR.U], REAR.V) : onSide(beltAt, z, y, ROW.edge, 14, [ROW.crest, NU - 1], NV - 1);
      const xo = p.x - 0.010;
      rows.push([[xo, y, z], [lerp(xi, xo, 0.5), y, z], [xi, y, z]]);
    }
    skin(black, rows, { closed: false, caps: false, ao: (p) => 0.12 + 0.45 * smoothstep(0.86, 0.97, p[0]) });
    const mid = black.vert(xi, a.y, a.z, 1, 0, 0, 0, 0, 0.12), ids = rows.map((r) => black.vert(...r[2], 1, 0, 0, 0, 0, 0.12));
    for (let i = 1; i < ids.length; i++) black.tri(mid, ids[i], ids[i - 1]);
  }
}

// ---------------------------------------------------------------- canopy
const rail = pt();
const railDrop = (p) => {
  canopyAt(3, p.z, rail);
  return Math.sign(p.u - 3) * Math.hypot(p.x - rail.x, p.y - rail.y);
};
const HEADER = (x) => 0.105 - 0.34 * x * x;
// The side glass is a blade that runs out in a point
const VISOR = [[-0.76, 0.930], [-0.62, 1.000], [-0.46, 1.062], [-0.30, 1.120]];
const visor = polyline(VISOR);
const OUT_Z = [1.700, 1.362];
// Floor of the outlet: from deep below its front edge up to the bonnet at its rear edge
function buildOutlet({ satin }, q) {
  const at = (t, x) => { const z = lerp(...OUT_Z, t), p = onTop(x, z, pt()); return [x, p.y - 0.004 - 0.082 * (1 - smoothstep(0.05, 1, t)), z]; }, rows = range(0, 1, Math.round(12 * q));
  skin(satin, rows.map((t) => range(0, 0.34, 6).map((x) => at(t, x))), { closed: false, caps: false, ao: (p, t) => 0.12 + 0.75 * t * t });
  // Lip along the front edge: it lifts the air over the opening and so draws the other out
  skin(satin, range(0, 0.262, 10).map((x) => { const z = 1.719 - 0.020 * (x / 0.25) ** 2, h = 0.011 * smoothstep(0.262, 0.215, x) + 0.0005; return [[0.002, -0.004], [-0.001, h * 0.6], [-0.005, h], [-0.008, h], [-0.011, h * 0.6], [-0.013, -0.010]].map(([d, up]) => [x, onTop(x, z + d, pt()).y + up, z + d]); }).reverse(), { closed: false, caps: false });
  for (const x of [0.105, 0.210]) skin(satin, rows.slice(0, -1).map((t) => { const z = lerp(...OUT_Z, t), lean = x * (1 - 0.10 * (1 - t)), top = onTop(lean, z, pt()).y - 0.006, y = at(t, lean)[1]; return [[lean - 0.002, y, z], [lean - 0.002, top, z], [lean + 0.002, top, z], [lean + 0.002, y, z]]; }), { ao: 0.5 });
}

export const canopyFields = {
  in: (p) => -railDrop(p) - pillarBand(p.z)[0],   // + inboard of the post
  out: (p) => railDrop(p) - pillarBand(p.z)[1],   // + outboard of it
  head: (p) => p.z - HEADER(p.x),                 // + windscreen side
  rearSide: (p) => visor(p.z, p.y),               // + above and behind the side glass
  cover: (p) => -0.60 - 0.22 * (p.y - 1.0) - p.z, // + engine cover, behind the doors
  hidden: (p) => (p.z > 0.66 && p.u < 5.5 ? p.y - onTop(Math.min(p.x, 0.80), Math.min(p.z, 1.34), rail).y + 0.012 : 1),
};
// The lower of two fields, the corner between them rounded over k
const both = (a, b, k) => Math.min(a, b) - Math.max(0, k - Math.abs(a - b)) ** 2 / (4 * k);
const sideGlass = (p) => both(canopyFields.out(p), -canopyFields.rearSide(p), 0.050); // + outboard of the post, ahead of the blade
const screen = (p) => both(canopyFields.in(p), canopyFields.head(p), 0.040);          // + windscreen
function buildCanopy({ inside }, outer, q) {
  const n = (k) => Math.round(k * q), us = [...range(0, 2, n(14)), ...range(2, 4, n(18)).slice(1), ...range(4, 7, n(14)).slice(1)];
  const can = new Sheet(canopyAt, us, range(1.24, -2.02, n(112)), () => WHITE), C = canopyFields, g = 0.0022, lid = 0.0034;
  const S = { wall: outer.black, depth: 0.010, floor: 0.008, ao: (p) => 0.6 + 0.4 * smoothstep(0.76, 0.90, p.y) };
  const { glass, gloss, frit } = outer;
  can.panel([[screen, 1, g], [C.hidden, 1, 0]], glass, { offset: -0.002, edges: false });
  can.panel([[sideGlass, 1, g], [C.cover, -1, g], [C.hidden, 1, 0]], glass, { offset: -0.002, edges: false });
  can.panel([[screen, -1, 0], [sideGlass, -1, 0], [C.cover, -1, lid], [C.hidden, 1, 0]], gloss, S); // roof and posts, one piece
  can.panel([[C.cover, 1, lid]], gloss, S);                                                        // engine cover
  const E = { offset: -0.0045, edges: false }, wide = 0.012;
  can.panel([[screen, 1, -0.004], [(p) => Math.min(C.in(p) - wide, C.head(p) - 0.045), -1, 0], [C.hidden, 1, 0]], frit, E);
  // Seen from the seat the foot of the screen goes on, dark, under the bonnet
  can.panel([[C.hidden, -1, -0.004], [(p) => C.hidden(p) + 0.130, 1, 0]], inside, { offset: -0.004, edges: false, flip: true, ao: 0.4 });
  can.panel([[sideGlass, 1, -0.004], [(p) => sideGlass(p) - 0.016, -1, 0], [C.cover, -1, 0]], frit, E);
  new Sheet(canopyAt, range(0, 6.6, 26), range(0.12, -0.9, 34)).panel([[C.head, -1, 0], [(p) => Math.min(Math.abs(C.cover(p)), p.u > 3 && p.z > -0.8 ? Math.abs(sideGlass(p)) : 1, Math.abs(C.head(p))) - 0.02, -1, 0]], outer.black, { offset: -0.013, edges: false, ao: 0.1 });
}
