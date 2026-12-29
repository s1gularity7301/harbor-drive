// Painted skin, canopy glass and the black shell behind the panel gaps.
import { clamp, lerp, smoothstep } from '../../../core/math.js';
import { Sheet, outline, polygon, polyline, skin } from '../../exterior/mesher.js';
import { pt, WHITE } from '../../exterior/shape.js';
import { SPEC as CAR } from './spec.js';
import { NU, NV, arcEnd, arcOf, below, beltAt, beltUv, beltV, canopyAt, canopyGap, pillarBand, topAt, topY } from './surface.js';

const range = (a, b, n) => Array.from({ length: n + 1 }, (_, k) => a + ((b - a) * k) / n);

// Arch openings: circular over the wheel, running down more steeply below the hub.
export const ARCH = [
  { z: CAR.frontAxleZ, y: CAR.tyre.front.radius + 0.004, r: CAR.tyre.front.radius + 0.030 },
  { z: CAR.rearAxleZ, y: CAR.tyre.rear.radius + 0.004, r: CAR.tyre.rear.radius + 0.030 },
];
const archField = (a) => (p) => {
  if (p.x < 0.8) return 1;
  const dy = p.y - a.y;
  return Math.hypot(p.z - a.z, dy > 0 ? dy : dy * 0.62) - a.r;
};

const probe = pt();

// ---------------------------------------------------------------- shut lines
export const uBonnet = (v) => lerp(1.72, 1.32, smoothstep(3.6, 7, v));
export const uDeck = 1.45;
const bonnetLine = [];
for (let k = 0; k <= 110; k++) {
  const v = (k / 110) * 9.4, p = beltAt(uBonnet(v), v, pt());
  bonnetLine.push([p.x, p.z]);
}
const inBonnet = polygon([[-0.4, bonnetLine[0][1]], ...bonnetLine, [-0.4, bonnetLine.at(-1)[1]]]);
const deckLine = [];
for (let k = 0; k <= 110; k++) {
  const v = 12.6 + (k / 110) * (NV - 1 - 12.6), p = beltAt(uDeck, v, pt());
  deckLine.push([p.x, p.z]);
}
const inDeck = polygon([[-0.4, deckLine[0][1]], ...deckLine, [-0.4, deckLine.at(-1)[1]]]);

export const DOOR = [[0.86, 1.1, 0], [0.80, 0.72, 0.1], [0.755, 0.40, 0.2], [0.70, 0.232, 0.055], [-0.37, 0.250, 0.07], [-0.465, 0.46, 0.15], [-0.455, 0.62, 0.15], [-0.36, 1.1, 0]];
const doorShape = outline(DOOR);
export const INTAKE = [[-0.565, 0.335, 0.03], [-0.520, 0.500, 0.05], [-0.665, 0.722, 0.05], [-0.815, 0.775, 0.012], [-0.800, 0.56, 0.2], [-0.745, 0.320, 0.03]];
const intakeShape = outline(INTAKE);
export const lines = {
  bumper: [[1.60, 0.40], [1.70, 0.475], [1.79, 0.56], [1.845, 0.66], [1.87, 0.76], [1.88, 0.9]],
  rear: [[-1.62, 0.40], [-1.74, 0.46], [-1.86, 0.55], [-1.94, 0.66], [-1.99, 0.78], [-2.01, 0.92], [-2.015, 1.1]],
  sill: [[1.1, 0.196], [0.3, 0.206], [-0.5, 0.222], [-1.1, 0.246]],
};
const bumperLine = polyline(lines.bumper), rearLine = polyline(lines.rear), sillLine = polyline(lines.sill);
export const MOUTH = [[-0.2, 0.383, 0], [0.45, 0.380, 0.3], [0.80, 0.408, 0.035], [0.855, 0.345, 0.04], [0.795, 0.212, 0.04], [0.45, 0.196, 0.3], [-0.2, 0.196, 0]];
const mouthShape = outline(MOUTH);
export const LAMP_ROW = 4.0;
export const LAMP = [[0.44, 0.022, 0.006], [0.60, 0.011, 0.2], [0.95, 0.011, 0.4], [1.245, 0.012, 0.006], [1.20, 0.040, 0.05], [1.03, 0.080, 0.05], [0.66, 0.070, 0.05]];
const lampShape = outline(LAMP);
// Rear lamps, mesh and plate recess are laid out in arc length from the tail centre.
export const TAIL_ROW = 5.45;
export const TAIL = [[-0.2, 0.0, 0], [0.55, 0.0, 0.3], [1.02, 0.006, 0.006], [0.98, 0.034, 0.012], [0.55, 0.036, 0.3], [-0.2, 0.036, 0]];
const tailShape = outline(TAIL);
export const MESH = [[-0.3, 0.768, 0], [0.45, 0.766, 0.1], [0.755, 0.752, 0.025], [0.69, 0.612, 0.03], [0.42, 0.602, 0.1], [0.232, 0.600, 0.02], [0.200, 0.398, 0.02], [-0.3, 0.398, 0]];
const meshShape = outline(MESH);
export const VENT = [[0.955, 0.660, 0.02], [1.055, 0.646, 0.02], [1.040, 0.478, 0.02], [0.905, 0.466, 0.03]];
const ventShape = outline(VENT);
export const SLOT = [[-0.2, 1.955, 0], [0.19, 1.945, 0.02], [0.235, 1.875, 0.022], [0.12, 1.862, 0.2], [-0.2, 1.862, 0]];
const slotShape = outline(SLOT);
export const HANDLE = [[-0.215, 0.592, 0.011], [-0.395, 0.624, 0.011], [-0.395, 0.596, 0.011], [-0.215, 0.564, 0.011]];
const handleShape = outline(HANDLE);

export const CURTAIN = [[0.985, 0.452, 0.015], [1.032, 0.438, 0.012], [1.060, 0.262, 0.02], [1.005, 0.246, 0.02]];
const curtainShape = outline(CURTAIN);

// Where the windscreen surface meets the bonnet, and so the line of the cowl.
const cowl = [];
{
  const o = pt();
  for (let k = 0; k <= 48; k++) {
    const x = (k / 48) * 0.72;
    let lo = 0.3, hi = 1.3;
    for (let i = 0; i < 26; i++) {
      const z = (lo + hi) / 2;
      let a = 0, b = 6;
      for (let j = 0; j < 24; j++) { const m = (a + b) / 2; if (canopyAt(m, z, o).x < x) a = m; else b = m; }
      if (o.y > topY(x, z)) lo = z; else hi = z;
    }
    cowl.push(lo);
  }
}
export const cowlZ = (x) => {
  const f = clamp(Math.abs(x) / 0.72, 0, 0.9999) * 48, k = Math.floor(f);
  return cowl[k] + (cowl[k + 1] - cowl[k]) * (f - k);
};

const sAt = (p) => arcOf(p.v);
export const tailEdge = (x) => 0.385 + 0.040 * smoothstep(0.45, 0.80, x); // carbon below
const F = {
  archF: archField(ARCH[0]),
  archR: archField(ARCH[1]),
  bonnet: (p) => inBonnet(p.x, p.z),
  deck: (p) => inDeck(p.x, p.z),
  gap: (p) => canopyGap(p.x, p.y, p.z),
  door: (p) => (p.x > 0.6 ? doorShape(p.z, p.y) : -1),
  intake: (p) => (p.x > 0.7 ? intakeShape(p.z, p.y) : -1),
  bumper: (p) => bumperLine(p.z, p.y),          // - ahead of the line
  rear: (p) => rearLine(p.z, p.y),              // + behind the line
  sill: (p) => (p.z > 1.2 || p.z < -1.2 ? 1 : -sillLine(p.z, p.y)), // + above
  lip: (p) => p.y - 0.176,
  tailLip: (p) => p.y - tailEdge(p.x),
  mouth: (p) => (p.v < 6 && p.u > 5.5 ? mouthShape(sAt(p), p.y) : -1),
  lamp: (p) => (p.v < 7 && p.u > 2 ? lampShape(sAt(p), lampBelow(p)) : -1),
  tail: (p) => (p.v > 14 && p.u > 3 ? tailShape(arcEnd - sAt(p), tailBelow(p)) : -1),
  mesh: (p) => (p.v > 17 && p.u > 5.5 ? meshShape(arcEnd - sAt(p), p.y) : -1),
  vent: (p) => (p.v > 14 && p.u > 5.5 ? ventShape(arcEnd - sAt(p), p.y) : -1),
  mid: (p) => p.z,                               // + front half
  curtain: (p) => (p.v < 7 && p.u > 5.5 ? curtainShape(sAt(p), p.y) : -1),
  cowl: (p) => (p.z - cowlZ(p.x)) * (1 - 0.35 * smoothstep(0.35, 0.65, p.x)),
  slot: (p) => slotShape(p.x, p.z),
  handle: (p) => (p.x > 0.7 ? handleShape(p.z, p.y) : -1),
};
F.jack = (p) => p.z + 0.30; // wing and quarter meet under the door
const lampBelow = below(LAMP_ROW), tailBelow = below(TAIL_ROW);
export const FUEL = { x: 0.93, y: 0.845, z: -1.02, r: 0.072 };
F.fuel = (p) => Math.hypot(p.y - FUEL.y, p.z - FUEL.z, (p.x - FUEL.x) * 0.6) - FUEL.r;

const G = 0.0035; // half gap plus lip: about 4 mm between panels
export { F as fields };

// Darkening from sky occlusion that the environment light cannot know about.
const skinAo = (p) => {
  let a = 0.55 + 0.45 * smoothstep(0.12, 0.42, p.y);
  a *= 1 - 0.35 * smoothstep(0.2, -0.9, p.ny);
  const g = canopyGap(p.x, p.y, p.z);
  if (g < 0.16 && p.ny > 0) a *= 0.62 + 0.38 * smoothstep(-0.01, 0.16, g);
  return a;
};

// q: 1 for the full model, less for fewer triangles. Paint carries places in the picture
// of the shut lines (seams.js), carbon its cloth. `inside`: seen only from the seats.
export function buildBody(parts, q = 1) {
  const { paint, shell, black, carbon, inside } = parts, some = (n, least = 1) => Math.max(least, Math.round(n * q));

  // Crease rows get finer lines.
  const us = [];
  const per = [2, 4, 3, 3, 4, 5, 3, 3, 4, 4, 4, 4, 2];
  per.forEach((c, i) => { const n = some(c); for (let k = 0; k < n; k++) us.push(i + k / n); });
  us.push(NU - 1);
  // Even steps, closer together where small openings are cut
  const vs = [];
  for (let k = 0, v = 0, fine; v < NV - 1 - 1e-6; k++) {
    vs.push(v);
    beltAt(7, v, probe);
    fine = probe.x > 0.8 && probe.z < -0.18 && probe.z > -0.42;
    v += (fine ? 1 / 36 : 1 / 12) / q;
  }
  if (NV - 1 - vs.at(-1) < 0.03) vs.pop();
  vs.push(NV - 1);
  const uvBelt = (p) => [arcOf(p.v), p.y + p.x * 0.35];
  const belt = new Sheet(beltAt, us, vs, uvBelt);

  // Where the skin meets the glass its return runs on underneath, so no slit is left
  const S = { ao: skinAo, uvOf: beltUv, wall: black, floor: (p) => (F.gap(p) < 0.02 ? 0.018 : 0.006) };
  const deep = (d) => ({ ...S, depth: d });
  const archDepth = (p) => (F.archF(p) < 0.012 || F.archR(p) < 0.012 ? 0.035 : 0.010);
  const holeDepth = (...names) => (p) => {
    for (const [n, d] of names) if (F[n](p) > -0.012) return d;
    return archDepth(p);
  };

  belt.panel([ // front bumper
    [F.bonnet, -1, G], [F.bumper, -1, G], [F.archF, 1, 0], [F.lip, 1, G], [F.mouth, -1, 0], [F.curtain, -1, 0], [F.lamp, -1, 0.0015], [F.mid, 1, 0],
  ], paint, deep(holeDepth(['mouth', 0.07], ['curtain', 0.05], ['lamp', 0.060])));
  belt.panel([ // front wing
    [F.bonnet, -1, G], [F.bumper, 1, G], [F.archF, 1, 0], [F.door, -1, G], [F.sill, 1, G], [F.gap, 1, 0.012], [F.lamp, -1, 0.0015], [F.jack, 1, 0.002],
  ], paint, deep(archDepth));
  belt.panel([ // door
    [F.door, 1, G], [F.sill, 1, G], [F.gap, 1, 0.012], [F.handle, -1, 0],
  ], paint, deep(holeDepth(['handle', 0.018])));
  belt.panel([ // rear quarter
    [F.deck, -1, G], [F.door, -1, G], [F.rear, -1, G], [F.archR, 1, 0], [F.sill, 1, G], [F.gap, 1, 0.012], [F.intake, -1, 0],
    [F.fuel, 1, G], [F.tail, -1, 0.0015], [F.vent, -1, 0], [F.jack, -1, 0.002],
  ], paint, deep(holeDepth(['intake', 0.09], ['vent', 0.05])));
  belt.panel([[F.fuel, -1, G]], paint, S);
  belt.panel([ // tail
    [F.deck, -1, G], [F.rear, 1, G], [F.archR, 1, 0], [F.tailLip, 1, G], [F.tail, -1, 0.0015], [F.mesh, -1, 0], [F.vent, -1, 0], [(p) => -1.3 - p.z, 1, 0],
  ], paint, deep(holeDepth(['mesh', 0.05], ['vent', 0.05], ['tail', 0.030])));

  // Carbon lower edges
  belt.panel([[F.lip, -1, 0.001], [F.archF, 1, 0], [(p) => p.z - 1.2, 1, 0]], carbon, { ...S, uvOf: uvBelt, depth: 0.02 });
  belt.panel([[F.sill, -1, 0.001], [F.archF, 1, 0], [F.archR, 1, 0], [(p) => 1.2 - Math.abs(p.z), 1, 0]], carbon, { ...S, uvOf: uvBelt, depth: 0.02 });
  belt.panel([[F.tailLip, -1, 0.001], [F.archR, 1, 0], [(p) => -1.3 - p.z, 1, 0]], carbon, { ...S, uvOf: uvBelt, depth: 0.02 });

  // Bonnet, cowl, rear deck
  const top = new Sheet(topAt, range(0, 0.78, some(32)), range(2.36, 0.62, some(68)), () => WHITE);
  top.panel([[F.bonnet, 1, G], [F.cowl, 1, 0.045], [F.slot, -1, 0]], paint, { ...deep((p) => (F.slot(p) > -0.01 ? 0.03 : 0.012)), uvOf: undefined });
  top.panel([[F.bonnet, 1, -0.02], [F.cowl, 1, -0.03], [F.cowl, -1, -0.07]], black, { offset: -0.013, ao: 0.5, edges: false });
  const deck = new Sheet(topAt, range(0, 0.78, some(30)), range(-0.7, -2.2, some(56)), () => WHITE);
  deck.panel([[F.deck, 1, G], [F.gap, 1, 0.012]], paint, { ...S, uvOf: undefined, offset: 0.0032 });

  buildCanopy(parts, q);
  buildButtress(shell, some(48), some(14));
  buildLiner(black, inside, belt, q);
  // Inner face of doors and wings round the cabin: they are seen from the seats
  new Sheet(beltAt, [1.2, 1.6, 2, 2.5, 3, 3.5, 4, 5, 6, 7.5, 9, 10.5, 12, 12.9], range(beltV(6, { z: 1.25 }), beltV(6, { z: -1.05 }), 34))
    .panel([[F.gap, 1, 0.002]], inside, { offset: -0.009, flip: true, edges: false, ao: 0.3 });
  return { belt, top, deck };
}

// ---------------------------------------------------------------- canopy
const rail = pt();
export const railDrop = (p) => {
  canopyAt(3, p.z, rail);
  return Math.sign(p.u - 3) * Math.hypot(p.x - rail.x, p.y - rail.y);
};
const bandIn = (z) => pillarBand(z)[0], bandOut = (z) => pillarBand(z)[1];
const fritWidth = (z) => lerp(0.004, 0.019, smoothstep(0.27, -0.1, z));
const HEADER = (x) => 0.12 - 0.30 * x * x;
const sideRear = polyline([[-0.30, 1.2], [-0.375, 1.05], [-0.47, 0.90], [-0.545, 0.76], [-0.6, 0.65]]);
const BUTT_Z = -0.36;
export const canopyFields = {
  in: (p) => -railDrop(p) - bandIn(p.z),        // + inboard of the pillar band
  out: (p) => railDrop(p) - bandOut(p.z),       // + outboard of it
  head: (p) => p.z - HEADER(p.x),               // + windscreen side
  rearSide: (p) => -sideRear(p.z, p.y),        // + aft of the door glass
  roofEnd: (p) => p.z + 0.50 - 0.16 * p.x * p.x,
  butt: (p) => p.z - BUTT_Z,
  body: (p) => p.y - (p.x > 0.5 && p.z < 0.9 && p.z > -1.1 ? 0.70 : 0),
  hidden: (p) => (p.x < 0.72 ? p.y - topY(p.x, p.z) + 0.03 : 1),
  window: (p) => Math.min(-p.z - 0.555 + 0.16 * p.x * p.x, p.z + 1.62, windowHalf(p.z) - p.x),
  // Ceramic frit: a black band just inside the glass edges, slight beside the pillar
  inFrit: (p) => canopyFields.in(p) - fritWidth(p.z),
  outFrit: (p) => canopyFields.out(p) - fritWidth(p.z),
};

function buildCanopy({ paint, black, inside, glass, gloss, frit, engineGlass }, q) {
  const n = (k) => Math.round(k * q), us = [...range(0, 2, n(12)), ...range(2, 4, n(20)).slice(1), ...range(4, 7, n(14)).slice(1)];
  const vs = range(1.30, -2.06, n(112));
  const can = new Sheet((u, z, o) => canopyAt(u, z, o), us, vs.map((z) => z), () => WHITE);
  // v runs forward to aft, so dP/dv points to -z like the belt.
  const C = canopyFields, g = 0.003;
  const S = { wall: black, depth: 0.008, floor: 0.008 };
  can.panel([[C.in, -1, 0], [C.out, -1, 0], [C.butt, 1, 0], [C.hidden, 1, 0]], paint, S);
  can.panel([[C.in, 1, g], [C.head, 1, g], [C.hidden, 1, 0]], glass, { offset: -0.002, edges: false });
  can.panel([[C.out, 1, g], [C.rearSide, -1, g], [C.hidden, 1, 0], [C.body, 1, 0]], glass, { offset: -0.002, edges: false });
  can.panel([[C.in, 1, g], [C.head, -1, g], [C.roofEnd, 1, g]], gloss, { ...S, offset: -0.002 });
  can.panel([[C.out, 1, g], [C.rearSide, 1, g], [C.butt, 1, 0], [C.hidden, 1, 0], [C.body, 1, 0]], gloss, { ...S, offset: -0.003 });
  // Tail of the teardrop: carbon spine with the engine window let into it.

  can.panel([[C.roofEnd, -1, g], [C.window, -1, 0], [C.hidden, 1, 0], [(p) => p.z - BUTT_Z, -1, 0]], gloss, { ...S, offset: -0.003, depth: 0.03 });
  can.panel([[C.window, 1, -0.004]], engineGlass, { offset: -0.010, edges: false });
  const F1 = { offset: -0.0045, edges: false };
  can.panel([[C.in, 1, -0.004], [C.inFrit, -1, 0], [C.head, 1, -0.004], [C.hidden, 1, 0]], frit, F1);
  can.panel([[C.inFrit, 1, 0], [C.head, 1, -0.004], [C.head, -1, -0.045]], frit, F1);
  can.panel([[C.out, 1, -0.004], [C.outFrit, -1, 0], [C.rearSide, -1, -0.004], [C.hidden, 1, 0], [C.body, 1, 0]], frit, F1);
  can.panel([[C.outFrit, 1, 0], [C.rearSide, -1, -0.004], [C.rearSide, 1, -0.02], [C.hidden, 1, 0], [C.body, 1, 0]], frit, F1);
  can.panel([[F.gap, 1, -0.5], [(p) => canopyLow(p), 1, 0], [(p) => 0.03 - canopyLow(p), 1, 0], [C.inFrit, 1, 0], [C.head, 1, 0.045]], frit, F1);
  // Inner faces of pillars, roof rail, header and roof, seen from the driver's seat.
  can.panel([[C.in, -1, -0.003], [C.out, -1, -0.003], [C.butt, 1, 0], [C.hidden, 1, 0]], inside, { offset: -0.007, flip: true, edges: false, ao: 0.6 });
  can.panel([[C.in, 1, -0.012], [C.head, -1, -0.03], [C.roofEnd, 1, 0]], inside, { offset: -0.020, flip: true, edges: false, ao: 0.6 });
  can.panel([[C.out, 1, -0.012], [C.rearSide, 1, 0.004], [C.hidden, 1, 0], [C.body, 1, 0], [(p) => p.z + 0.95, 1, 0]], inside, { offset: -0.016, flip: true, edges: false, ao: 0.6 });
}
export const windowHalf = (z) => lerp(0.375, 0.215, smoothstep(-0.6, -1.7, z)) ;
// + within a band just above where the windscreen meets the cowl
const canopyLow = (p) => (p.x < 0.72 ? p.y - topY(p.x, p.z) + 0.004 : -1);

// ---------------------------------------------------------------- flying buttress
// Leaves the roof rail tangentially, clears the haunch, lands on its crest.
export function buildButtress(part, T = 48, K = 14, lift = 0) {
  const a = pt(), b = pt();
  const edgePoint = (side, z, o) => { // rail band edge at z
    const w = side < 0 ? -bandIn(z) : bandOut(z);
    let lo = 1.2, hi = 5;
    for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; canopyAt(m, z, o); if (railDrop(o) < w) lo = m; else hi = m; }
    return o;
  };
  const curve = (side) => {
    const z0 = BUTT_Z - 0.0045;
    const p0 = { ...edgePoint(side, z0, a) }, p1 = { ...edgePoint(side, z0 + 0.03, b) };
    const u = side < 0 ? 2.75 : 3.35; // the ribbon narrows to a point on the crest
    const vL = beltV(u, { z: -1.74 });
    const q = { ...beltAt(u, vL, a) }, q1 = { ...beltAt(u, vL + 0.15, b) };
    const dir = (m, n) => { const d = [m.x - n.x, m.y - n.y, m.z - n.z], l = Math.hypot(...d); return d.map((c) => c / l); };
    const t0 = dir(p0, p1), t1 = dir(q, q1), L = 0.44;
    const sink = 0.016; // melts into the haunch
    return {
      P: [
        [p0.x, p0.y, p0.z],
        [p0.x + t0[0] * L, p0.y + t0[1] * L, p0.z + t0[2] * L],
        [q.x + t1[0] * L, q.y + t1[1] * L, q.z + t1[2] * L],
        [q.x - q.nx * sink, q.y - q.ny * sink, q.z - q.nz * sink],
      ],
      n0: [p0.nx, p0.ny, p0.nz], n1: [q.nx, q.ny, q.nz],
    };
  };
  const inner = curve(-1), outer = curve(1);
  const bez = (P, t) => {
    const s = 1 - t, c = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t];
    return [0, 1, 2].map((k) => P[0][k] * c[0] + P[1][k] * c[1] + P[2][k] * c[2] + P[3][k] * c[3]);
  };
  const loops = [];
  for (let r = 0; r <= T; r++) {
    const t = r / T, i = bez(inner.P, t), o = bez(outer.P, t);
    const w = [o[0] - i[0], o[1] - i[1], o[2] - i[2]], wl = Math.hypot(...w);
    const i2 = bez(inner.P, Math.min(1, t + 0.01)), i1 = bez(inner.P, Math.max(0, t - 0.01));
    const f = [i2[0] - i1[0], i2[1] - i1[1], i2[2] - i1[2]];
    let n = [w[1] * f[2] - w[2] * f[1], w[2] * f[0] - w[0] * f[2], w[0] * f[1] - w[1] * f[0]];
    const nl = Math.hypot(...n);
    n = n.map((c) => c / nl);
    const thick = lerp(0.022, 0.030, Math.sin(t * Math.PI)), crown = lerp(0.0095, 0.007, t);
    const loop = [];
    const put = (x, h) => loop.push([0, 1, 2].map((k) => i[k] + w[k] * x + n[k] * (h + lift)));
    const rr = 0.006 / wl;
    for (let k = 0; k <= K; k++) { const x = lerp(rr, 1 - rr, k / K); put(x, crown * 4 * x * (1 - x)); }
    put(1 - rr * 0.3, -0.0018); put(1, -0.006); put(1 - rr * 0.4, -thick * 0.75); put(1 - rr * 2, -thick);
    for (let k = 1; k < 6; k++) put(lerp(1 - rr * 2, rr * 2, k / 6), -thick);
    put(rr * 2, -thick); put(rr * 0.4, -thick * 0.75); put(0, -0.006); put(rr * 0.3, -0.0018);
    loops.push(loop);
  }
  skin(part, loops, { ao: (p, t, k) => (k > 0.5 ? 0.45 : 1) });
}

// ---------------------------------------------------------------- inner shell
// A coarse dark skin behind the paint: nothing shows through gaps or windows.
function buildLiner(black, inside, belt, q) {
  const { us, vs, nodes } = belt, nu = us.length;
  const stepU = Math.max(1, Math.round(3 * q)), stepV = Math.max(2, Math.round(5 * q));
  const ids = new Map();
  const keep = (p) => F.archF(p) > 0.02 && F.archR(p) > 0.02 && F.mouth(p) < -0.02 && F.intake(p) < -0.02 && F.mesh(p) < -0.02
    && F.vent(p) < -0.02 && F.curtain(p) < -0.02 && F.lamp(p) < -0.03 && F.tail(p) < -0.02 && F.gap(p) > -0.02 && p.u > 3.9 && p.u < 12.6;
  for (const flip of [false, true]) {
    ids.clear();
    const part = flip ? inside : black;
    const at = (k) => {
      if (!ids.has(k)) {
        const p = nodes[k], s = flip ? -1 : 1, d = flip ? 0.019 : 0.0175;
        ids.set(k, part.vert(p.x - p.nx * d, p.y - p.ny * d, p.z - p.nz * d, p.nx * s, p.ny * s, p.nz * s, 0, 0, 0.12));
      }
      return ids.get(k);
    };
    for (let j = 0; j + stepV < vs.length; j += stepV) {
      for (let i = 0; i + stepU < nu; i += stepU) {
        const q = [j * nu + i, j * nu + i + stepU, (j + stepV) * nu + i + stepU, (j + stepV) * nu + i];
        if (!q.every((k) => keep(nodes[k]))) continue;
        const v = q.map(at);
        if (flip) part.quad(v[3], v[2], v[1], v[0]);
        else part.quad(v[0], v[1], v[2], v[3]);
      }
    }
  }
}

// The glass of this cabin alone. All cars share the cabin, so this is what anyone looks
// out through, whatever the shape of the roof outside.
export function buildScreens(glass, q) {
  const can = new Sheet(canopyAt, [...range(0, 3, Math.round(16 * q)), ...range(3, 7, Math.round(12 * q)).slice(1)], range(1.30, -0.65, Math.round(50 * q)), () => WHITE), C = canopyFields, S = { offset: -0.002, edges: false };
  can.panel([[C.in, 1, 0.003], [C.head, 1, 0.003], [C.hidden, 1, 0]], glass, S);
  can.panel([[C.out, 1, 0.003], [C.rearSide, -1, 0.003], [C.hidden, 1, 0], [C.body, 1, 0]], glass, S);
}
