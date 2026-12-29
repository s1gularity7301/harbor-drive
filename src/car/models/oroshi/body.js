// The body of the Oroshi cut out of its skin: painted panels, the hollow in the door, the
// black drop of the canopy. Only two hard edges: round the bonnet and over the hollow.
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../../core/math.js';
import { loft, outline, Part, polygon, rectSection, Sheet } from '../../exterior/mesher.js';
import { pt } from '../../exterior/shape.js';
import { flapField } from './details.js';
import { SPEC as CAR } from './spec.js';
import { arcEnd, arcOf, beltAt, beltUv, beltV, canopyAt, canopyGap, curve, NU, NV, onSkin, pillarBand, topAt, topY, vOfArc } from './surface.js';

const range = (a, b, n) => Array.from({ length: n + 1 }, (_, k) => a + ((b - a) * k) / n);
// Height over z of a line given in side view, smooth
const over = (points) => { const line = curve(points, 60); return (z) => { let k = 1; while (k < 60 && line[k][0] > z) k++; const f = clamp((line[k - 1][0] - z) / (line[k - 1][0] - line[k][0]), 0, 1); return lerp(line[k - 1][1], line[k][1], f); }; };

// ---------------------------------------------------------------- openings and shut lines
export const ARCH = [
  { z: CAR.frontAxleZ, y: CAR.tyre.front.radius, r: CAR.tyre.front.radius + 0.018 },
  { z: CAR.rearAxleZ, y: CAR.tyre.rear.radius, r: CAR.tyre.rear.radius + 0.018 },
];
const archField = (a) => (p) => {
  if (p.x < 0.70 || p.u < 4) return 1;
  const dy = p.y - a.y;
  return Math.hypot(p.z - a.z, dy > 0 ? dy : dy * 0.62) - a.r;
};
// Side view, [z, y]
export const DOOR = [...curve([[0.655, 0.90], [0.690, 0.70], [0.712, 0.56], [0.690, 0.40], [0.600, 0.10]], 24), ...curve([[-0.330, 0.10], [-0.400, 0.30], [-0.428, 0.50], [-0.455, 0.66], [-0.520, 0.90]], 24)];
const doorShape = outline(DOOR, 0);
// Its handle lies flush above the hollow, and follows its edge
export const HANDLE = [[-0.150, 0.618, 0.010], [-0.335, 0.640, 0.010], [-0.335, 0.614, 0.010], [-0.150, 0.592, 0.010]];
const handleShape = outline(HANDLE);
// The hollow: its sharp upper edge, and the edge of the hip that stands behind the intake
export const edgeY = over([[1.10, 0.608], [0.80, 0.574], [0.45, 0.533], [0.10, 0.508], [-0.20, 0.508], [-0.45, 0.542], [-0.65, 0.620], [-0.78, 0.716], [-0.86, 0.800], [-0.92, 0.880]]);
// It is cut out from START, inside the wheel arch, but goes in only from GROW on
export const START = 1.14;
const GROW = 1.03;
const hipLine = curve([[0.24, -0.968], [0.29, -0.926], [0.36, -0.906], [0.48, -0.914], [0.60, -0.922], [0.70, -0.908], [0.80, -0.864], [0.88, -0.800]], 40);
export const hipZ = (y) => { let k = 1; while (k < 40 && hipLine[k][0] < y) k++; return lerp(hipLine[k - 1][1], hipLine[k][1], clamp((y - hipLine[k - 1][0]) / (hipLine[k][0] - hipLine[k - 1][0]), 0, 1)); };
// On the skin, [distance along the outline from the middle of the nose, height]: the lamp, a
// thin leaf that climbs the wing; the air curtain at the corner, a claw with a point at either
// end: up at the lamp, and down and back at the splitter
export const LAMP = [...curve([[0.515, 0.486], [0.650, 0.509], [0.800, 0.555], [0.950, 0.608], [1.100, 0.655], [1.250, 0.690], [1.410, 0.718]], 26), ...curve([[1.410, 0.718], [1.300, 0.673], [1.150, 0.625], [0.980, 0.571], [0.800, 0.514], [0.640, 0.484], [0.515, 0.476]], 26)];
const lampShape = polygon(LAMP);
export const CURTAIN = [...curve([[1.086, 0.250], [1.018, 0.268], [0.962, 0.306], [0.938, 0.362], [0.958, 0.420], [1.030, 0.476]], 24), ...curve([[1.030, 0.476], [1.050, 0.420], [1.050, 0.360], [1.060, 0.302], [1.086, 0.250]], 24).slice(1, -1)];
const curtainShape = polygon(CURTAIN);
// Seen from the front, [x, y]: the slot in the nose. Between it and the claw a blade of the
// body is left standing.
export const MOUTH = [[-0.3, 0.336, 0], [0.50, 0.337, 0.6], [0.822, 0.350, 0.004], [0.786, 0.241, 0.020], [0.55, 0.245, 0.6], [-0.3, 0.250, 0]];
const mouthShape = outline(MOUTH);
// The light behind: one line in a slot, [distance along the outline from the middle, y]
export const GLOW_END = 1.26;
export const glowY = (s) => lerp(0.7475, 0.7550, smoothstep(0.55, 1.05, s));
// The bonnet: a long arch from above, drawn from the screen to the nose
const BONNET = { x: 0.575, z: 1.290, z0: 1.00 };
export const bonnetR = (x, z) => Math.hypot(x / BONNET.x, (z - BONNET.z0) / BONNET.z);
// Outlets in the valley beside it, [x, z] from above: a leaf that hangs on the edge of the
// bonnet. Air from the mouth leaves here.
const lidX = (z) => BONNET.x * Math.sqrt(1 - ((z - BONNET.z0) / BONNET.z) ** 2);
export const OUTLET = { z0: 1.64, z1: 1.17, wide: 0.076 };
const leafWide = (t) => OUTLET.wide * 2.2 * clamp(t, 0, 1) ** 1.05 * clamp(1 - t, 0, 1) ** 0.85;
const outletAt = (t, f) => { const z = lerp(OUTLET.z0, OUTLET.z1, t); return [lidX(z) - leafWide(t) * f, z]; };
// Cut from the bonnet only, so that its shut line runs on past the leaf without a step
const outletShape = polygon([...range(0, 1, 28).map((t) => { const [x, z] = outletAt(t, 0); return [x + 0.012, z]; }), ...range(0, 1, 40).reverse().map((t) => outletAt(t, 1))]);
// Filler caps, one on each hip: fuel and charge. A disc round a place on the skin.
const FILLER = { z: -1.02, u: 4.75, r: 0.062 }, cap = (() => { const v = beltV(FILLER.u, { z: FILLER.z }); return beltAt(FILLER.u, v, pt()); })();

const foot = pt(), ySillAt = (v) => beltAt(10, v, foot).y;
const sBack = (p) => arcEnd - arcOf(p.v);
export const F = {
  archF: archField(ARCH[0]),
  archR: archField(ARCH[1]),
  // The canopy says nothing about the flank under its foot
  gap: (p) => (p.u < 4 ? canopyGap(p.x, p.y, p.z) : 0.1),
  // Foot of the canopy: the gap closes towards its point, where it dives into the deck
  foot: (p) => F.gap(p) - lerp(0.0008, 0.006, smoothstep(-2.05, -1.45, p.z)),
  bonnet: (p) => (p.z > 0.7 && p.u < 7.2 ? (1 - bonnetR(p.x, p.z)) * 0.62 : -1),
  door: (p) => (p.x > 0.55 ? doorShape(p.z, p.y) : -1),
  scoop: (p) => (p.u < 4 || p.z > 1.4 || p.z < -1.2 ? -1 : Math.min((edgeY(p.z) - p.y) * 0.85, START - p.z, p.z - hipZ(p.y))),
  // The same with the hip's edge a little further back, where it begins to roll in
  hip: (p) => (p.u < 4 || p.z > 1.4 || p.z < -1.2 ? -1 : Math.min((edgeY(p.z) - p.y) * 0.85, START - p.z, p.z - hipZ(p.y) + ROLL.hip)),
  duct: (p) => -0.545 - 0.42 * (0.56 - p.y) - p.z, // + where the hollow turns black
  lamp: (p) => (p.z > 1.35 && p.u > 3.2 && p.u < 8 ? lampShape(arcOf(p.v), p.y) : -1),
  mouth: (p) => (p.z > 1.55 && p.u > 6.5 ? mouthShape(p.x, p.y) : -1),
  curtain: (p) => (p.z > 1.55 && p.u > 6 ? curtainShape(arcOf(p.v), p.y) : -1),
  outlet: (p) => (p.z > 0.9 && p.z < 1.7 && p.u < 5 ? outletShape(p.x, p.z) : -1),
  handle: (p) => (p.x > 0.7 ? handleShape(p.z, p.y) : -1),
  filler: (p) => FILLER.r - Math.hypot(p.x - cap.x, p.y - cap.y, p.z - cap.z),
  slot: (p) => { // the light slot; round the tail it is open below
    if (p.v < 28 || p.u < 5) return -1;
    const s = sBack(p), y = glowY(s), tip = 0.0115 * Math.sqrt(clamp((GLOW_END - s) / 0.10, 0, 1));
    return s > GLOW_END ? -0.02 : Math.min(y + tip - p.y, p.y - (y - tip) + 0.12 * smoothstep(0.98, 0.72, s));
  },
};
// Radius with which the paint rolls into an opening
const ROLL = { mouth: 0.007, curtain: 0.006, lamp: 0.003, slot: 0.0025, outlet: 0.006, hip: 0.009, window: 0.006 };
const G = 0.0032; // half gap plus lip: about 4 mm between panels

// ---------------------------------------------------------------- surfaces that leave the skin
const base = pt(), a0 = pt(), a1 = pt(), b0 = pt(), b1 = pt();
// `sunk(p)`: how far inside the skin it lies there; the normal comes from its neighbours
const sink = (sunk) => {
  const at = (u, v, o) => { beltAt(u, v, base); const d = sunk(base); o.x = base.x - base.nx * d; o.y = base.y - base.ny * d; o.z = base.z - base.nz * d; return o; };
  return (u, v, o) => {
    const h = 0.012;
    at(Math.max(u - h, 0), v, a0); at(Math.min(u + h, NU - 1), v, a1); at(u, Math.max(v - h, 0), b0); at(u, Math.min(v + h, NV - 1), b1);
    const ux = a1.x - a0.x, uy = a1.y - a0.y, uz = a1.z - a0.z, vx = b1.x - b0.x, vy = b1.y - b0.y, vz = b1.z - b0.z;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1;
    at(u, v, o);
    o.nx = nx / l; o.ny = ny / l; o.nz = nz / l; o.u = u; o.v = v;
    return o;
  };
};
// The hollow is deepest a hand below its edge and runs out softly into the sill; towards
// the intake it deepens, ahead it is nothing behind the front wheel.
export const hollowDeep = (z) => { const t = Math.max(GROW - z, 0); return (0.150 * t * t) / (1 + 0.9 * t * t) + 0.075 * smoothstep(-0.35, -0.98, z); };
// It grows out of the smooth skin: over its first 340 mm the step under its edge, the sharpness
// of the crease and the shade below it all come up from nothing.
export const born = (z) => smoothstep(GROW, GROW - 0.34, z);
const stepAt = (z) => 0.30 * born(z);
export const hollowShade = (p) => lerp(1, 0.35 + 0.65 * smoothstep(0, 0.10, edgeY(p.z) - p.y), born(p.z));
const hollowSunk = (p) => {
  if (p.u < 3.5 || p.z > GROW || p.z < -1.3) return 0;
  const e = edgeY(p.z), t = clamp((e - p.y) / (e - 0.262), -0.1, 1), soft = t > 0 ? t * t / (t + 0.25) : 0;
  return hollowDeep(p.z) * (1 - t) ** 2 * (stepAt(p.z) + 5.8 * lerp(soft, t, born(p.z)));
};
export const hollowAt = sink(hollowSunk);
// Into the intake its wall carries slim ribs that lead the air
const ductAt = sink((p) => hollowSunk(p) + 0.010 * (1 - (0.5 + 0.5 * Math.cos((p.y - 0.30) * 2 * Math.PI / 0.058)) ** 5) * smoothstep(0.03, 0.12, F.duct(p)));
// Bonnet: in its last hand's breadth it curls down, so the wing stands proud of it
const bonnetSunk = sink((p) => 0.007 * smoothstep(0.90, 1.005, bonnetR(p.x, p.z)));
// It is laid out in rings that follow its edge, or the light would step along the shut line
const under = pt(), bonnetAt = (r, a, o) => {
  // Behind the middle of its ellipse it runs straight back, under the glass
  const back = Math.max(a - Math.PI / 2, 0), x = BONNET.x * r * Math.sin(a - back), z = BONNET.z0 + BONNET.z * r * Math.cos(a - back) - back * 0.4, { u, v } = topAt(x, z, under);
  bonnetSunk(u, v, o); o.row = u; o.at = v;
  // Past the inner end of the skin it goes on straight, with a row below nothing to cut it by
  if (u < 1e-6) { o.row = -Math.hypot(x - o.x, z - o.z) * 4; o.y -= (o.nx * (x - o.x) + o.nz * (z - o.z)) / o.ny; o.x = x; o.z = z; }
  return o;
};

// Darkening from sky occlusion that the environment light cannot know about.
const skinAo = (p) => {
  let a = 0.62 + 0.38 * smoothstep(0.16, 0.42, p.y);
  const g = F.gap(p);
  if (g < 0.10) a *= 0.72 + 0.28 * smoothstep(-0.01, 0.10, g);
  return a;
};
const cloth = (p) => [p.z, p.y + p.x * 0.35]; // carbon weave along the car

// Rolled edges: the panel cut by `clips` ends a radius short of its openings, and from its rim
// the paint turns in on a quarter round and goes on as a dark wall. Each roll says with
// `pick` which places of the rim are its own.
function roll(sheet, clips, rolls) {
  const rim = new Part(), whose = [], find = (p) => rolls.find((o) => o.pick(p));
  // The mesher hands out the rim as pairs: a place, and the same a step out and a step in
  sheet.panel(clips, new Part(), { wall: rim, plain: true, floor: (p) => { whose.push(find(p)); return 1; }, depth: (p) => (find(p) ? 1 : 0) });
  const uv = (x, y, z) => [z, y + x * 0.35];
  const rows = whose.map(({ radius, paint, wall, depth = 0.03, steps = 3, ao = edgeAo }, m) => {
    const k = m * 2, v = rim.p.slice(k * 3, k * 3 + 3), t = rim.n.slice(k * 3 + 3, k * 3 + 6), n = v.map((c, j) => c + t[j] - rim.p[k * 3 + 3 + j]), light = ao(v), r = radius(v);
    const at = (part, out, down, a, light) => { const p = v.map((c, j) => c + t[j] * out - n[j] * down), m = n.map((c, j) => c * Math.cos(a) + t[j] * Math.sin(a)); return part.vert(...p, ...m, ...uv(...p), light); };
    return [
      range(0, 1, steps).map((f) => { const a = f * Math.PI / 2; return at(paint, r * Math.sin(a), r * (1 - Math.cos(a)), a, light * lerp(1, 0.7, f)); }),
      [[0, 0.75], [0.35, 0.45], [1, 0.08]].map(([f, a]) => at(wall, r, lerp(r * 0.98, depth, f), Math.PI / 2, a)),
    ];
  });
  for (let k = 0; k < rim.i.length; k += 6) {
    const m = rim.i[k] / 2, a = rows[m], b = rows[rim.i[k + 1] / 2];
    if (whose[m] !== whose[rim.i[k + 1] / 2]) continue;
    [whose[m].paint, whose[m].wall].forEach((part, j) => { for (let i = 0; i < a[j].length - 1; i++) part.quad(a[j][i], b[j][i], b[j][i + 1], a[j][i + 1]); });
  }
}
const edgeAo = ([, y]) => 0.62 + 0.38 * smoothstep(0.16, 0.42, y);

// Stations round the car, closer together where openings are cut
const stations = (q) => {
  const p = pt(), out = [];
  const step = (s) => {
    beltAt(7, vOfArc(s), p);
    if ((p.z > 1.68 && p.x > 0.44) || (p.z < -0.72 && p.z > -1.00)) return 0.0135;
    return p.z < -2.2 && p.x > 0.45 ? 0.0155 : 0.029;
  };
  for (let s = 0; s < arcEnd - 0.008; s += step(s) / q) out.push(vOfArc(s));
  return [...out, NV - 1];
};

// q: 1 for the full model, less for fewer triangles. outer: hidden from the seats.
export function buildBody(half, outer, q = 1) {
  const { paint, shell, black, satin, gloss, mesh } = half, some = (n) => Math.max(1, Math.round(n * q));
  const us = [], per = [4, 4, 5, 6, 6, 6, 7, 8, 8, 6, 2];
  per.forEach((c, i) => { const n = some(c); for (let k = 0; k < n; k++) us.push(i + k / n); });
  us.push(NU - 1);
  // The nose has rows of its own, close together where its brow is rounded off
  const brow = [6.44, 6.47, 6.485, 6.5, 6.515, 6.53, 6.56].filter((_, k) => q >= 0.5 || k === 3), front = [...us.filter((u) => brow.every((b) => Math.abs(u - b) > 0.008)), ...brow].sort((a, b) => a - b);
  const vs = stations(q);
  // The hollow shares the lines of the belt, or their edges would not meet
  // Nose and tail are two sheets that end behind the door
  const z7 = vs.map((v) => beltAt(7, v, pt()).z), nose = new Sheet(beltAt, front, vs.filter((_, k) => z7[k] > 0.10), beltUv), belt = new Sheet(beltAt, us, vs.filter((_, k) => z7[k] < 0.20), beltUv);
  const hollow = new Sheet(hollowAt, us.filter((u) => u > 3.4), vs.filter((_, k) => z7[k] < 1.22 && z7[k] > -1.10), beltUv);
  const rings = [...range(0, 0.88, some(14)), 0.915, 0.94, 0.96, 0.975, 0.988, 1], bonnet = new Sheet(bonnetAt, rings, [...range(0, Math.PI / 2, some(62)), ...range(Math.PI / 2, Math.PI / 2 + 0.5, some(8)).slice(1)], (p) => beltUv({ u: p.row, v: p.at }));
  // Coarser, for what lies in the dark behind it
  const rough = new Sheet(beltAt, range(0, NU - 1, some(33)), range(0, NV - 1, some(140)), cloth);

  // The edge of the skin is painted, and as thick as a finger where it stands free. Where
  // it rolls in, the edge follows as a part of its own.
  const free = (p) => F.archF(p) < 0.012 || F.archR(p) < 0.012;
  const rim = Object.fromEntries(['mouth', 'curtain', 'lamp', 'slot', 'outlet'].map((n) => [n, (p) => Math.abs(F[n](p) + ROLL[n]) < 1.5e-3]));
  rim.hip = (p) => Math.abs(p.z - hipZ(p.y) + ROLL.hip) < 2e-3 && p.y < edgeY(p.z) - 0.002;
  rim.leaf = (p) => Math.abs(F.bonnet(p) + 0.0012) < 1e-3 && F.outlet(p) > 0.002; // the wing's side of the outlet
  const rolled = Object.values(rim);
  const fin = (p) => (p.v > 28 ? lerp(0.35, 1, smoothstep(0, 0.05, p.y - ySillAt(p.v)) * smoothstep(0.80, 1.00, sBack(p))) : 1);
  const depth = (p) => (rolled.some((f) => f(p)) ? 0.002 : F.handle(p) > -0.004 ? 0.017 : fin(p) * (Math.abs(F.scoop(p)) < 0.012 && p.z < GROW - 0.02 ? stepAt(p.z) * hollowDeep(p.z) + 0.003 : free(p) ? 0.018 : 0.010));
  const S = { ao: skinAo, wall: shell, wallAo: 0.75, depth, floor: (p) => (F.gap(p) < 0.02 ? 0.020 : 0) };
  const holes = ['mouth', 'curtain', 'lamp', 'slot'].map((n) => [F[n], -1, ROLL[n]]);
  const open = [[F.archF, 1, 0], [F.archR, 1, 0], [F.foot, 1, 0], ...holes, [F.filler, -1, 0.0017], [F.bonnet, -1, 0.0012], [F.door, -1, G], [F.hip, -1, 0]];
  if (q >= 0.5) open.push([flapField, -1, 0.0016]); // the tail edge moves (details.js)
  const lid = [[(p) => p.row, 1, 0.004], [F.bonnet, 1, 0.0036], [F.outlet, -1, ROLL.outlet], [F.gap, 1, 0.007]];
  nose.panel(open, paint, S); // with the wings
  belt.panel(open, paint, S); // hips and tail
  // The door has the lines of the belt and more of them round its handle, or that loses its corners
  const twice = (a, some) => a.flatMap((t, k) => (k && some(a[k - 1], t) ? [(a[k - 1] + t) / 2, t] : [t]));
  const doors = vs.filter((_, k) => z7[k] < 0.80 && z7[k] > -0.75), grip = [beltV(7, { z: -0.12 }), beltV(7, { z: -0.37 })];
  const fine = (a, b) => a > 6.1 && b < 7.9, close = (a, b) => a > grip[0] && b < grip[1];
  const door = new Sheet(beltAt, twice(twice(us, fine), fine), twice(twice(doors, close), close), beltUv);
  door.panel([[F.door, 1, G], [F.foot, 1, 0], [F.hip, -1, 0], [F.handle, -1, 0]], paint, S);
  belt.panel([[F.filler, 1, 0.0017]], paint, S);
  bonnet.panel(lid, paint, S);
  // The hollow: wing, door and what follows it, then carbon into the intake
  const inside = (p) => lerp(0.35, hollowShade(p), smoothstep(0.05, -0.16, F.duct(p))), H = { ...S, depth: 0.010, ao: (p) => skinAo(p) * inside(p) };
  hollow.panel([[F.scoop, 1, 0], [F.archF, 1, 0], [F.door, -1, G], [F.duct, -1, 0.0016]], paint, H);
  hollow.panel([[F.scoop, 1, 0], [F.door, 1, G]], paint, H);
  const duct = new Sheet(ductAt, range(5, NU - 1.02, some(96)), range(beltV(7, { z: -0.44 }), beltV(7, { z: -1.0 }), some(18)), cloth);
  duct.panel([[F.duct, 1, 0], [(p) => edgeY(p.z) + 0.01 - p.y, 1, 0], [(p) => p.z + 0.985, 1, 0]], satin, { edges: false, ao: (p) => lerp(1, 0.22, smoothstep(0.02, 0.34, F.duct(p))) * smoothstep(-0.02, 0.10, edgeY(p.z) - p.y) });

  const at = (name, wall, depth, more) => ({ pick: rim[name], radius: () => ROLL[name], paint: shell, wall, depth, ...more }), outlets = at('outlet', black, 0.052);
  // Where the sill turns under the car the lip fades out, or it would stand there as a tooth
  const hip = at('hip', satin, 0.050, { steps: 4, radius: ([, y]) => lerp(0.001, ROLL.hip, smoothstep(0.276, 0.330, y)) });
  roll(belt, open, [hip, at('slot', gloss, 0.036, { steps: 2, ao: () => 0.9 })]);
  roll(nose, open, [at('mouth', satin, 0.095), at('curtain', satin, 0.070), at('lamp', gloss, 0.046, { steps: 2 }), { ...outlets, pick: rim.leaf, radius: () => 0.0016, steps: 1 }]);
  roll(bonnet, lid, [outlets]);
  // The inner side of the paint round the open tail, seen across it from the other corner
  rough.panel([[(p) => -1.76 - p.z, 1, 0], [F.slot, -1, -0.004], [(p) => p.u - 4.6, 1, 0]], black, { offset: -0.016, flip: true, edges: false, ao: 0.35 });
  buildInsides({ black, satin, mesh, shell }, rough, some);
  buildCanopy(half, outer, q);
  return { nose, belt, rough, hollow };
}

// What one sees in the openings before the dark begins
function buildInsides({ black, satin, mesh, shell }, rough, some) {
  // Air curtain: closed deep inside
  rough.panel([[F.curtain, 1, -0.012]], black, { offset: -0.068, edges: false, ao: 0.15 });
  // One slim blade across the mouth, set back in it
  const deep = 0.052, wing = range(0, 0.925, some(34)).map((s) => onSkin(s, 0.293, false, 0, pt()));
  loft(satin, rectSection(0.034, 0.0055, 0.0022, 2), wing.map((p, k) => {
    const x = new THREE.Vector3(p.x < 1e-3 ? 0 : p.nx, 0, p.nz).normalize(), a = wing[Math.max(k - 1, 0)], b = wing[Math.min(k + 1, wing.length - 1)];
    const y = k ? new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z).cross(x).normalize() : new THREE.Vector3(0, 1, 0);
    return { o: new THREE.Vector3(p.x - x.x * deep, p.y, p.z - x.z * deep), x, y: y.y < 0 ? y.negate() : y, sx: 1, sy: 1 };
  }), { caps: false }); // whole in the middle, and its end lies behind the wall of the corner
  // Outlets: honeycomb over the dark, one long vane that follows the leaf
  rough.panel([[F.outlet, 1, -0.012]], mesh, { offset: -0.032, edges: false, ao: 0.9, uvOf: (p) => [p.z, p.x] });
  rough.panel([[F.outlet, 1, -0.012]], black, { offset: -0.046, edges: false, ao: 0.1 });
  const p = pt(), at = (t) => { const [x, z] = outletAt(t, 0.52); topAt(x, z, p); return [new THREE.Vector3(p.x, p.y, p.z), new THREE.Vector3(p.nx, p.ny, p.nz)]; };
  loft(shell, rectSection(0.0045, 0.022, 0.002, 2), range(0.10, 0.95, some(26)).map((t) => {
    const [o, n] = at(t), dir = at(t + 0.02)[0].sub(o).normalize(), side = new THREE.Vector3().crossVectors(n, dir).normalize(), f = Math.min(1, (t - 0.08) / 0.18, (0.97 - t) / 0.12);
    return { o: o.addScaledVector(n, -0.0135), x: side, y: n.addScaledVector(side, -0.25).normalize(), sx: Math.max(f, 0.15), sy: Math.max(f, 0.1) };
  }));
  // Door handle: a blade of the body in its recess
  const patch = new Sheet(beltAt, range(6.2, 8.6, some(36)), range(beltV(7, { z: -0.12 }), beltV(7, { z: -0.37 }), some(30)), cloth);
  patch.panel([[F.handle, 1, 0.0034]], shell, { offset: -0.0022, ao: 0.95, wall: black, depth: 0.008 });
  patch.panel([[F.handle, 1, -0.006]], black, { offset: -0.016, edges: false, ao: 0.4 });
}

// ---------------------------------------------------------------- canopy
const rail = pt();
export const railDrop = (p) => {
  canopyAt(3, p.z, rail);
  return Math.sign(p.u - 3) * Math.hypot(p.x - rail.x, p.y - rail.y);
};
const HEADER = (x) => 0.13 - 0.28 * x * x;
// The side glass runs out behind in a long point
const glassTop = curve([[1.30, 0.66], [0.93, 0.80], [0.62, 0.945], [0.36, 1.043], [0.10, 1.103], [-0.20, 1.114], [-0.50, 1.070], [-0.75, 0.993], [-0.97, 0.905], [-1.1, 0.85]], 60);
const sideShape = outline([...glassTop.map(([z, y]) => [z, y, 0]), [-1.1, 0.4, 0], [1.30, 0.4, 0]], 0);
// The black drop opens along its back over the engine: a fish seen from above, [x, z]
const FISH = curve([[0.000, -0.600], [0.062, -0.620], [0.100, -0.690], [0.112, -0.800], [0.100, -1.000], [0.076, -1.250], [0.046, -1.480], [0.000, -1.620]], 60);
const fishShape = polygon([...FISH, ...FISH.slice(1, -1).reverse().map(([x, z]) => [-x, z])]);
export const SPINE = [FISH[0][1], FISH.at(-1)[1]];
export const spineHalf = (z) => { let k = 1; while (k < 60 && FISH[k][1] > z) k++; return z > SPINE[0] || z < SPINE[1] ? 0 : lerp(FISH[k - 1][0], FISH[k][0], clamp((FISH[k - 1][1] - z) / (FISH[k - 1][1] - FISH[k][1]), 0, 1)); };
export const canopyFields = {
  in: (p) => -railDrop(p) - pillarBand(p.z)[0],  // + inboard of the pillar band
  out: (p) => railDrop(p) - pillarBand(p.z)[1],  // + outboard of it
  head: (p) => p.z - HEADER(p.x),                // + windscreen side
  side: (p) => (p.u > 2.9 ? sideShape(p.z, p.y) : -1), // + within the door glass
  post: (p) => Math.abs(p.z + 0.055 - (p.y - 0.9) * 0.33) - 0.012, // - within the black post of the door
  body: (p) => p.y - (p.x > 0.5 && p.z < 0.9 && p.z > -0.8 ? 0.70 : 0),
  hidden: (p) => p.y - topY(p.x, p.z) + 0.03,
  window: (p) => (p.u < 3 ? fishShape(p.x, p.z) : -1), // + within the engine window
  // + on the engine cover: it begins behind the roof and runs down behind the door glass
  lid: (p) => { const a = -0.520 - p.z, b = p.u > 2.9 ? -sideShape(p.z, p.y) - 0.042 : 0.2, t = Math.max(0.09 - Math.abs(a - b), 0) / 0.09; return Math.min(a, b) - t * t * 0.0225; },
};

function buildCanopy({ black }, { glass, gloss, engineGlass, satin }, q) {
  const n = (k) => Math.round(k * q), us = [...range(0, 1, n(9)), ...range(1, 2, n(6)).slice(1), ...range(2, 4, n(16)).slice(1), ...range(4, 7, n(9)).slice(1)];
  const can = new Sheet(canopyAt, us, range(1.34, -2.4, n(100)), (p) => [p.z, p.x]);
  const C = canopyFields, g = 0.003, r = ROLL.window, rim = (p) => Math.abs(C.window(p) + r) < 1.5e-3, S = { wall: black, depth: (p) => (rim(p) ? 0.002 : 0.008), floor: (p) => (rim(p) ? 0 : 0.008) }, B = { offset: -0.002, edges: false };
  // One black skin from the foot of the screen to the point on the tail, glass let into it
  const skin = [[C.hidden, 1, 0], [C.body, 1, 0], [(p) => Math.max(Math.min(C.in(p), C.head(p)), C.side(p)), -1, 0]], cover = [...skin, [C.lid, 1, 0.0017], [C.window, -1, r]];
  can.panel([...skin, [C.lid, -1, 0.0017]], gloss, S);
  can.panel(cover, gloss, S);
  can.panel([[C.in, 1, g], [C.head, 1, g], [C.hidden, 1, 0]], glass, B);
  // The foot of the screen is black and reaches down behind the bonnet, or the driver looks under it into the nose
  const foot = (p) => p.y - topY(p.x, p.z);
  for (const flip of [false, true]) can.panel([[C.in, 1, g], [C.head, 1, g], [foot, -1, -0.010], [foot, 1, -0.11]], black, { offset: -0.005, flip, edges: false });
  can.panel([[C.side, 1, g], [C.post, 1, 0], [C.hidden, 1, 0], [C.body, 1, 0]], glass, B);
  can.panel([[C.side, 1, -0.002], [C.post, -1, 0], [C.hidden, 1, 0], [C.body, 1, 0]], gloss, { offset: -0.0008, edges: false });

  // Engine window: rolled frame, a pane, and over it backbone and ribs of a fish
  roll(can, cover, [{ pick: rim, radius: () => r, paint: gloss, wall: satin, depth: 0.022, ao: () => 1 }]);
  can.panel([[C.window, 1, -0.002]], engineGlass, { offset: -0.0135, edges: false });
  const p = pt(), onTop = (x, z, down) => { let a = 0, b = 3; for (let k = 0; k < 18; k++) { const m = (a + b) / 2; if (canopyAt(m, z, p).x < x) a = m; else b = m; } canopyAt(a, z, p); return [new THREE.Vector3(x < 1e-6 ? 0 : p.x - p.nx * down, p.y - p.ny * down, p.z - p.nz * down), new THREE.Vector3(x < 1e-6 ? 0 : p.nx, p.ny, p.nz).normalize()]; };
  const bone = (path, w, h, scale) => {
    const pts = path.map(([x, z]) => onTop(x, z, 0.0065)), m = pts.length - 1;
    loft(gloss, rectSection(w, h, 0.0016, 2), pts.map(([o, up], k) => {
      const dir = pts[Math.min(k + 1, m)][0].clone().sub(pts[Math.max(k - 1, 0)][0]).normalize(), side = new THREE.Vector3().crossVectors(up, dir).normalize();
      return { o, x: side, y: up, sx: scale(k / m), sy: 1 };
    }), { caps: false });
  };
  bone(range(SPINE[0] + 0.004, SPINE[1] - 0.004, n(40)).map((z) => [0, z]), 0.013, 0.011, (t) => lerp(1, 0.45, t));
  for (let k = 0; k < 13; k++) {
    // Each rib leaves the backbone and sweeps back to the frame
    const z0 = -0.640 - k * 0.069, path = [];
    for (let i = 0; i <= n(9); i++) { const f = i / n(9), z = z0 - 0.052 * f ** 1.6, x = 0.004 + f * 0.125; if (x > spineHalf(z) + 0.004) { path.push([spineHalf(z) + 0.004, z]); break; } path.push([x, z]); }
    if (path.length > 2) bone(path, 0.0062, 0.0085, (t) => lerp(1.15, 0.8, t));
  }
}
