// Painted panels, the black canopy with its glass, and the dark skin behind the panel gaps.
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../../core/math.js';
import { loft, outline, Part, polyline, Sheet, skin } from '../../exterior/mesher.js';
import { pt, WHITE } from '../../exterior/shape.js';
import { SPEC as CAR } from './spec.js';
import { BEND, canopyAt, canopyGap, CREST, curve, flankSkin, foldAt, foldS, hipSkin, LEDGE, noseAt, noseSkin, ridgeX, sunk, topY, track, upperAt } from './surface.js';

export const range = (a, b, n) => Array.from({ length: n + 1 }, (_, k) => a + ((b - a) * k) / n);
const bare = () => WHITE;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Arch openings: circular over the wheel, running down more steeply below the hub.
export const ARCH = [
  { z: CAR.frontAxleZ, y: CAR.tyre.front.radius + 0.004, r: CAR.tyre.front.radius + 0.018 },
  { z: CAR.rearAxleZ, y: CAR.tyre.rear.radius + 0.004, r: CAR.tyre.rear.radius + 0.018 },
];
const archField = (a) => (p) => {
  if (p.x < 0.70) return 1;
  const dy = p.y - a.y;
  return Math.hypot(p.z - a.z, dy > 0 ? dy : dy * 0.8) - a.r;
};

// ---------------------------------------------------------------- openings and shut lines
// Seen from the front as [x, y, radius]; seen from the side as [z, y, radius]
// The openings of the nose run out at its foot, so what stands between them are two fangs:
// thick where they leave the edge above, ending in points on the splitter.
export const MOUTH = [[0, 0.376, 0], [0.335, 0.392, 0.012], [0.562, 0.142, 0], [0.60, 0.05, 0], [-0.60, 0.05, 0], [-0.562, 0.142, 0], [-0.335, 0.392, 0.012]];
export const DUCT = [[0.445, 0.407, 0.006], [0.880, 0.497, 0], [1.20, 0.562, 0], [1.20, 0.05, 0], [0.620, 0.05, 0], [0.580, 0.142, 0]];
const outerFang = polyline([[1.930, 0.60], [1.850, 0.46], [1.790, 0.345], [1.700, 0.150], [1.660, 0.06]]);
// Outlet in the bonnet, an arrow like the louvres over the engine; seen from above as [x, z]
export const VENT = [[0, 1.505, 0], [-0.370, 1.336, 0.006], [-0.360, 1.316, 0.006], [0, 1.392, 0], [0.360, 1.316, 0.006], [0.370, 1.336, 0.006]];
// Seen from above as [x, z]: a slit along the leading edge, then a step back over the wheel
export const LAMP = [[0.500, 2.143, 0.002],  [0.832, 2.008, 0.012], [0.857, 1.920, 0.030], [0.872, 1.790, 0.03], [0.915, 1.634, 0.003], [0.894, 1.650, 0.004], [0.8195, 1.846, 0.008], [0.789, 2.0085, 0.006], [0.494, 2.1215, 0.002]];
export const SLOT = [[-2.40, 0.940, 0], [-2.055, 0.9125, 0.003], [-1.985, 0.876, 0.004], [-2.40, 0.858, 0]];
const doorFront = polyline([[0.620, 0.20], [0.640, 0.40], [0.690, 0.58], [0.680, 0.72], [0.640, 0.86], [0.60, 1.0]]);
const doorRear = polyline([[-0.480, 0.40], [-0.480, 0.545], [-0.462, 0.70], [-0.500, 0.875], [-0.56, 1.02]]);
const hipLine = curve([[0.20, -0.846], [0.32, -0.872], [0.47, -0.922], [0.62, -0.964], [0.74, -0.976], [0.852, -0.945], [1.0, -0.86]]);
const hipFront = polyline(range(0.20, 1.0, 24).map((y) => [hipLine(y), y]));
// Charging flap behind the shoulder, from above as [x, z]; door handle, from the side as [z, y]
const FLAP = [[0.836, -1.150, 0.008], [0.934, -1.182, 0.008], [0.950, -1.296, 0.008], [0.852, -1.264, 0.008]];
const HANDLE = [[-0.222, 0.6990, 0.003], [-0.398, 0.7200, 0.003], [-0.410, 0.7450, 0.003], [-0.234, 0.7240, 0.003]];
const on = Object.fromEntries(Object.entries({ MOUTH, DUCT, LAMP, SLOT, VENT, FLAP, HANDLE }).map(([k, v]) => [k, outline(v)]));
const lidFront = (x) => 2.215 - 0.38 * x; // an arrow like the nose

const G = 0.0032; // half a panel gap
export const F = {
  archF: archField(ARCH[0]),
  archR: archField(ARCH[1]),
  gap: (p) => (p.z > 1.3 ? 1 : canopyGap(p.x, p.y, p.z)),
  lid: (p) => Math.min(ridgeX(p.z) - LEDGE + 0.002 - p.x, lidFront(p.x) - p.z),
  doorF: (p) => doorFront(p.z, p.y),                          // + behind its front edge
  doorR: (p) => doorRear(p.z, p.y),                           // + behind its rear edge
  lamp: (p) => (p.z > 1.55 && p.u > 2 && p.u < 4 ? on.LAMP(p.x, p.z) : -1),
  mouth: (p) => on.MOUTH(p.x, p.y),
  duct: (p) => Math.min(on.DUCT(p.x, p.y), outerFang(p.z, p.y)),
  vent: (p) => (p.z > 1.2 && p.z < 1.6 ? on.VENT(p.x, p.z) : -1),
  slot: (p) => on.SLOT(p.z, p.y),
  hip: (p) => hipFront(p.z, p.y),                             // + behind the intake
  flap: (p) => (p.u > 3 && p.u < 4 && p.z < -1.1 && p.z > -1.35 ? on.FLAP(p.x, p.z) : -1),
  handle: (p) => (p.u < 1 && p.z < -0.2 && p.z > -0.45 ? on.HANDLE(p.z, p.y) : -1),
  // + outside the lid of the engine; its shut line runs into the end of the rear wing
  deck: (p) => (p.x - 0.735 + (p.z > -2.12 ? 0.243 : 0.35) * (p.z + 2.12)) / 1.03,
  dark: (p) => (p.u - 1.35) * 0.08,                           // + under the edge of the belt
  // + in the blade at the rear edge of the deck
  wing: (p) => (p.z > -1.9 ? -1 : Math.min(-2.066 - 0.071 * p.x - p.z, (1.59 - p.v) * 0.0486, 0.735 - p.x + 0.35 * (-2.12 - p.z))),
};

// Soft edges: how deep the skin lies at a distance d from an opening, with a bend of radius r
const round = (d, r) => { const t = r > 0.002 ? clamp(1 - d / r, 0, 0.95) : 0; return r * (1 - Math.sqrt(1 - t * t)); };
// The nose above its openings is a beak with a soft lower edge. Its mesh runs along that edge:
// w is 0 on the leading edge, 0.5 on this line, 1 at the foot.
const beakEdge = track([[0, 0.376], [0.335, 0.392], [0.445, 0.407], [0.880, 0.497], [1.0, 0.522]]);
const beakU = track(range(0, foldS(1.30), 90).map((s) => {
  let a = 0, b = 1;
  for (let k = 0; k < 22; k++) { const m = (a + b) / 2, [x, y] = noseAt(m, s); if (y > beakEdge(x)) a = m; else b = m; }
  return [s, a];
}));
const beak = (w, s, out) => { const e = beakU(s); return noseSkin(w < 0.5 ? 2 * w * e : lerp(e, 1, 2 * w - 1), s, out); };
const beakHollow = (p) => {
  const over = Math.max(1 - smoothstep(0.30, 0.345, p.x), smoothstep(0.435, 0.52, p.x) * (1 - smoothstep(0.66, 0.88, p.x)));
  return round((p.y - beakEdge(p.x)) / 0.8, 0.015 * over);
};
const hipHollow = (p) => (p.z < -1.05 || p.y > 0.84 ? 0 : round(F.hip(p), 0.017 * smoothstep(0.84, 0.79, p.y)));

const archEdge = (p) => Math.min(F.archF(p), F.archR(p)) < 0.012;
// Darkening from sky occlusion that the environment light cannot know about.
const skinAo = (p) => {
  let a = 0.62 + 0.38 * smoothstep(0.12, 0.42, p.y);
  if (p.ny > 0 && p.z < 1.3) a *= 0.74 + 0.26 * smoothstep(-0.01, 0.09, canopyGap(p.x, p.y, p.z));
  return a;
};

// Rows of a folded surface: `n` strips on every face, more in the wide bends
const rowsOf = (first, faces, wide = []) => {
  const us = [];
  faces.forEach((n, k) => {
    const i = first + k, a = k ? BEND : 0, b = k < faces.length - 1 ? BEND : 0;
    if (k) us.push(...(wide.includes(i) ? [i, i + BEND / 3, i + (BEND * 2) / 3] : [i]));
    us.push(...range(i + a, i + 1 - b, n));
    if (wide.includes(i + 1)) us.push(i + 1 - (BEND * 2) / 3, i + 1 - BEND / 3);
  });
  us.push(first + faces.length);
  return [...new Set(us.map((u) => Math.round(u * 1e6) / 1e6))].sort((a, b) => a - b);
};

export function skins(q) {
  const some = (n) => Math.max(1, Math.round(n * q));
  const steps = (...runs) => [...new Set(runs.flatMap(([a, b, d]) => range(a, b, Math.max(1, Math.round(((b - a) / d) * q)))).map((v) => Math.round(v * 1e6) / 1e6))].sort((a, b) => a - b);
  return {
    upper: new Sheet(upperAt, rowsOf(0, [some(9), 1, some(11), some(12), 1], [CREST]), [-1, -0.5, -0.25, 0, 0.003, ...range(0.005, 0.030, some(30)), ...range(0.030, 0.13, some(38)).slice(1), ...range(0.13, 0.170, some(8)).slice(1), ...range(0.170, 0.248, some(40)).slice(1), ...range(0.248, 1, some(156)).slice(1), 1.15, 1.3, 2], bare),
    nose: new Sheet(sunk(beak, beakHollow), [0, ...range(0.1, 0.40, some(3)), ...range(0.40, 0.497, some(8)).slice(1), ...range(0.503, 1, some(16))], range(0, foldS(1.33), some(140)), bare),
    flank: new Sheet(flankSkin, rowsOf(0, [some(13), some(5), some(5), some(4), some(2)]), steps([-1.32, -0.95, 0.03], [-0.95, 0.56, 0.022], [0.56, 0.80, 0.010], [0.80, 1.0, 0.020]), (p) => [p.z, p.y]),
    hip: new Sheet(sunk(hipSkin, hipHollow, [1, 0, 0]), rowsOf(0, [some(14), some(8)], [1]), [...range(0, 0.21, some(44)), ...range(0.21, 1, some(70)).slice(1), 1.15, 1.3, 1.65, 2], bare),
  };
}

// `outer`: hidden from the seats; `inside`: seen only from there.
export function buildBody(half, outer, q = 1) {
  const { shell, black, carbon } = half, S = skins(q), some = (n) => Math.max(3, Math.round(n * q));
  const lip = (p) => (p.v > 1.9 ? 0.045 : archEdge(p) ? 0.03 : 0.0035);
  const paint = { ao: skinAo, wall: shell, wallAo: 0.45, depth: lip };

  // Above the fold
  const top = S.upper, dark = { ao: 0.10, edges: false };
  top.panel([[F.lid, 1, G], [F.gap, 1, 0.009], [F.vent, -1, 0], [(p) => p.z, 1, 0]], shell, { ...paint, depth: (p) => (F.vent(p) < -0.01 ? lip(p) : 0.012) });
  top.panel([[F.lid, -1, G], [F.doorF, -1, G], [F.gap, 1, 0.009], [F.archF, 1, 0], [F.lamp, -1, 0]], shell, { ...paint, depth: (p) => (F.lamp(p) > -0.01 ? 0.048 : lip(p)) });
  top.panel([[F.doorF, 1, G], [F.doorR, -1, G], [F.gap, 1, 0.009]], shell, paint);
  top.panel([[F.doorR, 1, G], [F.gap, 1, 0.009], [F.wing, -1, G], [F.deck, -1, G]], shell, paint);
  top.panel([[F.doorR, 1, G], [F.gap, 1, 0.009], [F.wing, -1, G], [F.deck, 1, G], [F.flap, -1, G * 0.7]], shell, paint);
  top.panel([[F.flap, 1, G * 0.7]], shell, paint);
  // The faces below the fold start under it: there their edge must not reach up through the paint
  const under = (deep = lip) => ({ ...paint, depth: (p) => (p.u < 1e-3 ? 0.002 : deep(p)), floor: (p) => (p.u < 1e-3 ? 0 : 0.006) });
  const bodied = (p) => lerp(0.012, 0.080, smoothstep(0.15, 0.40, p.y)), open = (p) => Math.max(F.duct(p), F.mouth(p)); // how thick the nose is at its openings
  S.nose.panel([[F.archF, 1, 0], [F.mouth, -1, 0], [F.duct, -1, 0]], shell, { ...under((p) => (open(p) > -0.01 ? bodied(p) : p.u > 0.99 ? 0.010 : lip(p))), floor: 0 });
  // Flank: the belt, and the dark field under it
  const flank = S.flank, paintEnd = (p) => p.z + 0.932;
  flank.panel([[F.dark, -1, 0], [F.doorF, -1, G], [F.archF, 1, 0], [paintEnd, 1, 0]], shell, under());
  flank.panel([[F.dark, -1, 0], [F.doorF, 1, G], [F.doorR, -1, G], [F.handle, -1, G * 0.6]], shell, under());
  flank.panel([[F.handle, 1, G * 0.6], [(p) => -0.268 - p.z, 1, 0]], shell, paint); // ahead of it a dark place for the fingers
  flank.panel([[F.dark, -1, 0], [F.doorR, 1, G], [paintEnd, 1, 0]], shell, under());
  flank.panel([[F.dark, 1, 0], [F.archF, 1, 0], [(p) => p.z + 1.0, 1, 0]], carbon, { wall: carbon, floor: 0, depth: (p) => (F.archF(p) < 0.012 ? 0.03 : 0.003), ao: (p) => (0.25 + 0.75 * smoothstep(0.79, 0.87, p.x)) * (1 - 0.6 * smoothstep(-0.70, -0.98, p.z)) });
  // Hip: its front edge is the blade that splits the air into the intake
  S.hip.panel([[F.hip, 1, 0], [F.archR, 1, 0], [F.slot, -1, 0]], shell, under((p) => (F.hip(p) < 0.01 || p.v > 1.9 ? 0.05 : F.slot(p) > -0.01 ? (p.v > 1 ? 0.004 : 0.03) : lip(p)))); // a deep wall on the claw would stand up into the lamp

  // Behind the gaps
  S.hip.panel([[F.slot, 1, 0], [F.hip, 1, 0.02], [(p) => 1.02 - p.v, 1, 0]], black, { ...dark, offset: -0.028 });
  top.panel([[F.gap, 1, 0.012], [F.archF, 1, 0.01], [F.lamp, -1, -0.004], [F.vent, -1, -0.004], [F.wing, -1, -0.004], [(p) => 0.97 - p.v, 1, 0], [(p) => p.v, 1, 0.01]], black, { ...dark, offset: -0.012 });
  top.panel([[F.deck, 1, -0.012], [F.deck, -1, -0.012], [(p) => p.v - 0.96, 1, 0]], black, { ...dark, offset: -0.006 }); // round the rear edge, beside the wing
  flank.panel([[F.dark, -1, 0.004], [F.archF, 1, 0.01], [paintEnd, 1, 0.01]], black, { ...dark, offset: -0.012 });
  // Ceiling over the slot of the tail lamp: from low behind one looks up at the skin from inside
  top.panel([[(p) => p.x - 0.76, 1, 0], [(p) => -1.96 - p.z, 1, 0], [(p) => 1.02 - p.v, 1, 0], [(p) => 4 - p.u, 1, 0]], black, { ...dark, flip: true, offset: -0.003 });
  noseInside(half, S.nose, some);
  floatingBlade(half, some);
  outletVanes(half, some);
  glassFoot(black, range(0, 2.42, some(56)), 0.010, -0.002);
  buildCanopy(half, outer, q);
  return S;
}

// ---------------------------------------------------------------- inside the openings
// Aerofoil section, nose at a = 0.5 and tail at -0.5, one thick; from above to below
export const foil = (n) => {
  const top = [], low = [];
  for (let k = 0; k <= n; k++) {
    const c = (1 - Math.cos((k / n) * Math.PI)) / 2, t = 2.6 * (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.0986 * c ** 4) + 0.06 * c;
    top.push([0.5 - c, t]);
    if (k && k < n) low.push([0.5 - c, -0.45 * t]);
  }
  return [...top, ...low.reverse()];
};
const DOWN = V(0, -1, 0);

// Mouth and ducts: dark walls behind the painted ones, and blades across. The lower blade is
// one line from side to side of the car, only the fangs cut it.
export function noseInside({ black, gloss }, nose, some) {
  for (const field of [F.mouth, F.duct]) {
    nose.panel([[field, -1, 0], [field, 1, -0.05], [F.archF, 1, 0]], new Part(), { wall: black, plain: true, floor: 0, depth: (p) => (field(p) > -0.004 && p.y > 0.24 ? 0.130 : 0) });
  }
  const blade = (z0, y0, z1, y1, n) => {
    const s0 = z0 ? foldS(z0) : 0, s1 = foldS(z1);
    loft(gloss, foil(5), range(0, 1, some(n)).map((t) => {
      const s = lerp(s0, s1, t), y = lerp(y0, y1, t);
      let a = 0, b = 1;
      for (let k = 0; k < 20; k++) { const m = (a + b) / 2; if (noseAt(m, s)[1] > y) a = m; else b = m; }
      const p = noseSkin(a, s, {}), n = V(p.nx, 0, p.nz).normalize();
      return { o: V(p.x, p.y, p.z).addScaledVector(n, -0.066), x: V(n.x, -0.10, n.z).normalize(), y: DOWN, sx: 0.082, sy: 0.012 };
    }), { caps: false });
  };
  blade(0, 0.272, 2.13, 0.300, 24);
  blade(2.17, 0.297, 1.79, 0.328, 22);
  blade(2.19, 0.352, 1.83, 0.418, 22);
}

// A thin painted blade that peels off the sill behind the front wheel, stands free of the dark
// field and shoots into the intake: folded, so that its upper half takes the light
export function floatingBlade({ shell }, some) {
  loft(shell, [[-0.5, 0], [0.12, -0.4], [0.5, 0], [0.12, 1]], range(0, 1, some(44)).map((t) => {
    const z = lerp(0.985, -1.0, t), w = lerp(0.006, 0.054, smoothstep(0, 0.55, t)), away = 0.090 * smoothstep(-0.55, -1.0, z);
    return { o: V(foldAt(foldS(z))[0] - 0.012 - away, lerp(0.262, 0.590, t), z), x: V(-0.24, 0.97, 0), y: V(0.97, 0.24, 0), sx: w, sy: lerp(0.004, 0.016, smoothstep(0, 0.4, t)) };
  }), { hard: true, ao: 0.95 });
}

// Bonnet outlet: a floor that climbs to its rear edge under two blades; that edge is a soft
// painted lip, a little proud of the bonnet
export function outletVanes({ black, gloss, shell }, some) {
  const X = 0.352, front = (x) => 1.505 - 0.457 * x, rear = (x) => 1.392 - 0.211 * x, mid = (x, f) => lerp(front(x), rear(x), f);
  skin(black, range(0, 1, some(14)).map((t) => { const x = t * 0.385; return [0, 0.35, 0.7, 1].map((f) => { const z = mid(x, lerp(-0.12, 1.06, f)); return [x, topY(x, z) - lerp(0.090, 0.030, f), z]; }); }), { closed: false, caps: false, ao: 0.35 });
  for (const f of [0.34, 0.70]) {
    loft(gloss, foil(4), range(0, 1, some(14)).map((t) => { const x = t * X, z = mid(x, f); return { o: V(x, topY(x, z) - 0.024, z), x: V(0, -0.50, 0.866), y: V(0, -0.866, -0.50), sx: lerp(0.050, 0.020, t), sy: 0.007 }; }), { caps: false });
  }
  const lip = [[-0.058, -0.0025], [-0.040, 0.0012], [-0.018, 0.0045], [-0.004, 0.0050], [0.0045, 0.0020], [0.0070, -0.0045], [0.0050, -0.012], [0, -0.034], [-0.012, -0.034]].reverse();
  loft(shell, lip, range(0, 1, some(24)).map((t) => { const x = t * 0.376, z = rear(x), n = topY(x, z - 0.02) - topY(x, z + 0.02), up = V(0, 1, n / 0.04).normalize(), small = lerp(1, 0.25, t ** 3); return { o: V(x, topY(x, z), z), x: V(0, -up.z, up.y), y: up, sx: small, sy: small }; }), { caps: false, ao: 0.95 });
}

// Under the edge of the paint round the glass, from the middle of the screen to behind the door,
// a dark wall goes down: or the driver looks past the dash and the sill of the door at the road.
// `turns`: where it bends, as angles round the driver's row, 0 ahead and a quarter turn beside it;
// `edge`: how far outside the glass it stands; `rise`: how far it comes up past the paint
export function glassFoot(part, turns, edge, rise) {
  let last;
  for (const a of turns) {
    const [sx, sz] = [Math.sin(a), Math.cos(a)], at = (r) => { const x = r * sx, z = 0.2 + r * sz; return { x, y: topY(x, z), z }; };
    let near = 0.4, far = 1.2;
    for (let k = 0; k < 20; k++) { const r = (near + far) / 2; if (F.gap(at(r)) < edge) near = r; else far = r; }
    const { x, y, z } = at(near), ids = [y + rise, y - 0.20].map((h) => part.vert(x, h, z, -sx, 0, -sz, 0, 0, 0.1));
    if (last) part.quad(last[0], ids[0], ids[1], last[1]);
    last = ids;
  }
}

// ---------------------------------------------------------------- canopy
const rail = pt();
export const railDrop = (p) => {
  canopyAt(3, p.z, rail);
  return Math.sign(p.u - 3) * Math.hypot(p.x - rail.x, p.y - rail.y);
};
export const PILLAR = (z) => 0.011 + 0.020 * smoothstep(0.35, -0.35, z); // half width of the black band along the roof rail
const HEADER = (x) => 0.12 - 0.30 * x * x;
// The door glass is one blade that runs out into a point behind the driver
const sideRear = polyline([[-0.30, 1.25], [-0.46, 1.06], [-0.76, 0.915], [-0.82, 0.80]]);
export const canopyFields = {
  in: (p) => -railDrop(p) - PILLAR(p.z),        // + inboard of the band
  out: (p) => railDrop(p) - PILLAR(p.z),        // + outboard of it
  head: (p) => p.z - HEADER(p.x),               // + windscreen side
  rearSide: (p) => -sideRear(p.z, p.y),         // + aft of the door glass
  hidden: (p) => p.y - topY(p.x, p.z) + 0.030,  // + above the paint
  // Engine cover: four blades as wide as it is, between two low buttresses
  window: (p) => Math.min(ENGINE[0] - 0.20 * p.x - p.z, p.z - ENGINE[1] + 0.10 * p.x, coverHalf(p.z) - p.x),
};
export const ENGINE = [-0.66, -1.78];
export const coverHalf = (z) => lerp(0.405, 0.255, smoothstep(-0.55, -1.85, z));
const C = canopyFields;
const pane = (p) => Math.max(Math.min(C.in(p), C.head(p)), Math.min(C.out(p), -C.rearSide(p)));

function buildCanopy({ inside }, { gloss, glass, frit }, q) {
  const n = (k) => Math.round(k * q), us = [...range(0, 2, n(12)), ...range(2, 4, n(22)).slice(1), ...range(4, 7, n(16)).slice(1)];
  const can = new Sheet(canopyAt, us, range(1.40, -2.22, n(130)), bare), g = -0.002; // the glass runs in under its frame
  const plain = { offset: -0.0012, edges: false }; // all but level with the shell round it
  can.panel([[C.in, 1, g], [C.head, 1, g], [C.hidden, 1, 0]], glass, plain);
  can.panel([[C.out, 1, g], [C.rearSide, -1, g], [C.hidden, 1, 0]], glass, plain);
  // The rest is one gloss black shell; the hole over the engine shows its thickness, and a low
  // wall closes the step down to the glass
  const cover = [[pane, -1, 0], [C.hidden, 1, 0], [C.window, -1, 0]];
  can.panel(cover, gloss, { offset: -0.001, edges: false });
  can.panel(cover, new Part(), { offset: -0.001, wall: gloss, plain: true, depth: (p) => (Math.abs(C.window(p)) < 0.002 ? 0.05 : Math.abs(pane(p)) < 0.002 ? 0.004 : 0), floor: 0 });
  // Ceramic frit: a black band just inside the glass edges
  const F1 = { offset: -0.0045, edges: false }, rim = (f, w, more) => can.panel([[f, 1, -0.004], [(p) => f(p) - w(p), -1, 0], [C.hidden, 1, 0], ...more], frit, F1);
  const slim = () => 0.010;
  rim(C.in, slim, [[C.head, 1, -0.004]]);
  rim(C.head, () => 0.045, [[C.in, 1, 0]]);
  rim(C.out, slim, [[C.rearSide, -1, -0.004]]);
  rim((p) => -C.rearSide(p), () => 0.022, [[C.out, 1, 0]]);
  rim((p) => p.y - topY(p.x, p.z) + 0.004, () => 0.022, [[C.in, 1, 0], [C.head, 1, 0]]);
  can.panel([[pane, -1, -0.004], [C.hidden, 1, 0], [(p) => p.z + 0.60, 1, 0]], inside, { offset: -0.014, flip: true, edges: false, ao: 0.6 });
}
