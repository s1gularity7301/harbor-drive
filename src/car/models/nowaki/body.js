// Painted skin, canopy glass and the black shell behind the panel gaps.
import { clamp, lerp, smoothstep } from '../../../core/math.js';
import { Sheet, outline, polygon, polyline } from '../../exterior/mesher.js';
import { pt, WHITE } from '../../exterior/shape.js';
import { SPEC as CAR } from './spec.js';
import { NU, NV, arcEnd, arcOf, beltAt, beltUv, beltV, canopyAt, canopyGap, doorAt, pillarBand, topAt, topY, uAtHeight, vOfArc } from './surface.js';

export const range = (a, b, n) => Array.from({ length: n + 1 }, (_, k) => a + ((b - a) * k) / n);

// Arch openings: circular over the wheel, running down more steeply below the hub.
export const ARCH = [
  { z: CAR.frontAxleZ, y: CAR.tyre.front.radius + 0.004, r: CAR.tyre.front.radius + 0.028 },
  { z: CAR.rearAxleZ, y: CAR.tyre.rear.radius + 0.004, r: CAR.tyre.rear.radius + 0.028 },
];
const archField = (a) => (p) => {
  if (p.x < 0.8) return 1;
  const dy = p.y - a.y;
  return Math.hypot(p.z - a.z, dy > 0 ? dy : dy * 0.62) - a.r;
};

// ---------------------------------------------------------------- shut lines
// Bonnet and engine cover end in the valleys beside the wings.
export const uBonnet = 1.3, uDeck = 1.3;
const lineOn = (u, v0, v1) => range(v0, v1, 110).map((v) => { const p = beltAt(u, v, pt()); return [p.x, p.z]; });
const inside = (line) => polygon([[-0.4, line[0][1]], ...line, [-0.4, line.at(-1)[1]]]);
const inBonnet = inside(lineOn(uBonnet, 0, 9.4)), inDeck = inside(lineOn(uDeck, 12.6, NV - 1));

export const DOOR = [[0.80, 1.1, 0], [0.775, 0.72, 0.1], [0.745, 0.40, 0.2], [0.69, 0.232, 0.055], [-0.36, 0.250, 0.07], [-0.455, 0.46, 0.15], [-0.475, 0.70, 0.15], [-0.42, 1.1, 0]];
const doorShape = outline(DOOR);
// The mouth of the box in the door, seen from the side: its upper lip reaches forward like
// a lid. SCOOP is where the door behind it falls away.
export const LIP = [[0.085, 0.92], [0.045, 0.80], [0.012, 0.70], [-0.030, 0.60], [-0.085, 0.53], [-0.20, 0.45]];
const lipLine = polyline(LIP);
export const SCOOP = [[0.130, 0.757, 0.022], [0.066, 0.590, 0.10], [-0.020, 0.522, 0.05], [-0.30, 0.520, 0.02], [-0.34, 0.66, 0.02], [-0.30, 0.757, 0.02]];
const scoopShape = outline(SCOOP);
export const lines = {
  sill: [[1.1, 0.190], [0.3, 0.206], [-0.3, 0.222], [-0.62, 0.246], [-0.82, 0.290], [-0.98, 0.350]],
  nose: [[1.668, 0.452], [1.735, 0.520], [1.780, 0.585], [1.800, 0.640]],
  tail: [[-1.668, 0.525], [-1.735, 0.600], [-1.775, 0.690], [-1.790, 0.790], [-1.792, 0.862]],
};
const sillLine = polyline(lines.sill);
// Openings of the nose: distance along the outline from its middle, and height
export const MOUTH = [[-0.2, 0.360, 0], [0.40, 0.358, 0.3], [0.68, 0.368, 0.15], [0.94, 0.392, 0.06], [1.055, 0.380, 0.03], [1.010, 0.262, 0.05], [0.86, 0.218, 0.08], [0.40, 0.204, 0.3], [-0.2, 0.203, 0]];
const mouthShape = outline(MOUTH);
// Headlamps: slim leaves across the front of the wings. A place in them: s round the outline,
// f from 0 at the lower edge to 1 at the lid
const LAMP_S = [0.690, 1.235];
export const lampY = (s, f) => {
  const t = clamp((s - LAMP_S[0]) / (LAMP_S[1] - LAMP_S[0]), 0, 1);
  return 0.486 + 0.166 * t ** 1.25 + (2 * f - 1) * 0.027 * Math.sin(Math.PI * t ** 0.85) ** 0.75;
};
export const LAMP = [...range(LAMP_S[0], LAMP_S[1], 16).map((s) => [s, lampY(s, 0)]), ...range(LAMP_S[1], LAMP_S[0], 16).slice(1, -1).map((s) => [s, lampY(s, 1)])].map(([s, y]) => [s, y, 0.004]);
const lampShape = outline(LAMP);
// The open tail behind its blades, from the middle of the tail
export const TAIL = [[-0.2, 0.872, 0], [0.55, 0.872, 0.3], [0.95, 0.884, 0.2], [1.185, 0.893, 0.035], [1.232, 0.860, 0.03], [1.03, 0.775, 0.10], [0.745, 0.618, 0.08], [0.525, 0.592, 0.05], [0.470, 0.410, 0.035], [-0.2, 0.400, 0]];
const tailShape = outline(TAIL);
// The same without its upper edge: + inside, for the box behind it, which stays open under the
// deck. Towards the corners it lies closer to the skin, or one would look past it from the side
const tailSides = outline([[-0.2, 1.2, 0], [1.34, 1.2, 0], ...TAIL.slice(4)]);
export const boxDepth = (d) => (p) => {
  const s = arcEnd - arcOf(p.v), f = tailSides(s, p.y), full = d * (1 - 0.55 * smoothstep(0.50, 0.92, s));
  // Under the rolled edge it passes at 52 mm, and outside of that it comes up to the skin
  return 0.014 + 0.038 * smoothstep(-0.08, -0.035, f) + (full - 0.052) * smoothstep(0, 0.07, f);
};
export const HANDLE = [[0.150, 0.700, 0.009], [0.300, 0.692, 0.009], [0.296, 0.668, 0.009], [0.146, 0.676, 0.009]];
const handleShape = outline(HANDLE);
// A filler cap sits in a round hole in each of the haunches
export const CAP = { at: beltAt(4.75, beltV(4.75, { z: -0.80 }), pt()), r: 0.0445 };
// Tail pipes: flat ovals on both sides of the number plate; the hole they come out of
export const PIPE = { x: 0.312, y: 0.492, w: 0.104, h: 0.052 };
export const tailEdge = (x) => 0.392 + 0.012 * smoothstep(0.45, 0.80, x) - 0.05 * smoothstep(0.88, 0.97, x); // carbon below

// Where the windscreen comes out of the bonnet
const cowl = range(0, 0.72, 48).map((x) => {
  const o = pt();
  let lo = 0.3, hi = 1.3;
  for (let i = 0; i < 26; i++) {
    const z = (lo + hi) / 2;
    let a = 0, b = 6;
    for (let j = 0; j < 24; j++) { const m = (a + b) / 2; if (canopyAt(m, z, o).x < x) a = m; else b = m; }
    if (o.y > topY(x, z)) lo = z; else hi = z;
  }
  return lo;
});
const cowlZ = (x) => {
  const f = clamp(Math.abs(x) / 0.72, 0, 0.9999) * 48, k = Math.floor(f);
  return cowl[k] + (cowl[k + 1] - cowl[k]) * (f - k);
};

const apart = pt(), sAt = (p) => arcOf(p.v);
const F = {
  archF: archField(ARCH[0]),
  archR: archField(ARCH[1]),
  bonnet: (p) => inBonnet(p.x, p.z),
  deck: (p) => inDeck(p.x, p.z),
  // + outside the glass. Its polar measure says nothing ahead of the windscreen or at the tail
  gap: (p) => (p.z < -2.1 ? 1 : p.z > 0.6 ? Math.max(canopyGap(p.x, p.y, p.z), p.z - cowlZ(p.x)) : canopyGap(p.x, p.y, p.z)),
  door: (p) => (p.x > 0.6 ? doorShape(p.z, p.y) : -1),
  scoop: (p) => (p.x > 0.6 ? scoopShape(p.z, p.y) : -1),
  // How far the belt stands off the door behind it, and + behind the lip of the mouth
  apart: (p) => { doorAt(p.u, p.v, apart); return Math.hypot(p.x - apart.x, p.y - apart.y, p.z - apart.z); },
  lip: (p) => -lipLine(p.z, p.y),
  sill: (p) => (p.z > 1.2 || p.z < -1.2 ? 1 : -sillLine(p.z, p.y)), // + above
  foot: (p) => p.y - 0.172,
  tailFoot: (p) => (p.z > -1.3 ? 1 : p.y - tailEdge(p.x)),
  mouth: (p) => (p.v < 6 && p.u > 7 ? mouthShape(sAt(p), p.y) : -1),
  lamp: (p) => (p.v < 7 && p.u > 4 && p.u < 10 && p.x > 0.5 ? lampShape(sAt(p), p.y) : -1),
  tail: (p) => (p.v > 14 && p.u > 5 ? tailShape(arcEnd - sAt(p), p.y) : -1),
  bib: (p) => Math.min(0.476 - (arcEnd - sAt(p)), 0.590 - p.y), // + on the carbon board below the blades
  pipe: (p) => (((Math.abs(p.x - PIPE.x) / PIPE.w) ** 2.6 + (Math.abs(p.y - PIPE.y) / PIPE.h) ** 2.6) ** (1 / 2.6) - 1) * PIPE.h, // + outside the pipe
  cap: (p) => CAP.r - Math.hypot(p.x - CAP.at.x, p.y - CAP.at.y, p.z - CAP.at.z),
  handle: (p) => (p.x > 0.7 ? handleShape(p.z, p.y) : -1),
  fore: (p) => p.z + 0.30, // + ahead of the line under the door where the two halves of the skin meet
};
const G = 0.0035; // half gap plus lip: about 4 mm between panels
export { F as fields };

// Darkening from sky occlusion that the environment light cannot know about.
export const skinAo = (p) => {
  let a = 0.55 + 0.45 * smoothstep(0.12, 0.42, p.y);
  a *= 1 - 0.35 * smoothstep(0.2, -0.9, p.ny);
  // Beside the canopy, on what looks up at it
  return a * (1 - 0.38 * smoothstep(0.16, -0.01, F.gap(p)) * smoothstep(0, 0.5, p.ny));
};
// Round the mouth of the box the door is in its shade
export const doorAo = (p) => skinAo(p) * (1 - 0.75 * smoothstep(-0.05, 0.03, F.scoop(p)));

// Place on the skin at a distance s round the outline and a height; rear: from the tail
export const onEnd = (s, y, rear = false, o = pt()) => { const v = vOfArc(rear ? arcEnd - s : s); return beltAt(uAtHeight(v, y, 4.2, NU - 1.2), v, o); };
// The same from above, on top of a rear wing
const onTop = (x, z, o = pt()) => {
  let lo = 2.5, hi = 7;
  for (let k = 0; k < 26; k++) { const u = (lo + hi) / 2; if (beltAt(u, beltV(u, { z }), o).x < x) lo = u; else hi = u; }
  return o;
};
// Place on the flank at a length and a height; on: belt or door
export const onFlank = (z, y, on = beltAt, o = pt()) => {
  const d = 0.02, a = pt(), b = pt();
  let u = 7, v = beltV(7, { z });
  for (let k = 0; k < 10; k++) {
    on(u, v, o); on(u + d, v, a); on(u, v + d, b);
    const yu = a.y - o.y, yv = b.y - o.y, zu = a.z - o.z, zv = b.z - o.z, det = yu * zv - yv * zu || 1e-9, ey = y - o.y, ez = z - o.z;
    u = clamp(u + clamp(((ey * zv - ez * yv) / det) * d, -1.5, 1.5), 3, NU - 1.2);
    v += clamp(((ez * yu - ey * zu) / det) * d, -0.6, 0.6);
  }
  on(u, v, o);
  o.u = u; o.v = v;
  return o;
};

// A thick rounded edge that runs from a cut in the skin into the opening. places: along the
// cut, with the opening on the left when seen from outside.
function roll(part, places, { r = 0.008, depth = 0.02, n = 4, closed = false, ao = 0.9 } = {}) {
  const m = places.length, at = (k) => places[closed ? (k + m) % m : clamp(k, 0, m - 1)];
  let last;
  for (let k = 0; k <= (closed ? m : m - 1); k++) {
    const p = at(k), a = at(k - 1), b = at(k + 1), t = [b.x - a.x, b.y - a.y, b.z - a.z], N = [p.nx, p.ny, p.nz];
    let w = [N[1] * t[2] - N[2] * t[1], N[2] * t[0] - N[0] * t[2], N[0] * t[1] - N[1] * t[0]];
    const l = Math.hypot(...w) || 1;
    w = w.map((c) => c / l);
    if (Math.abs(p.x) < 1e-4) w[0] = 0;
    const put = (dw, dn, nw, nn, shade) => part.vert(p.x + w[0] * dw + N[0] * dn, p.y + w[1] * dw + N[1] * dn, p.z + w[2] * dw + N[2] * dn, w[0] * nw + N[0] * nn, w[1] * nw + N[1] * nn, w[2] * nw + N[2] * nn, ...WHITE, shade);
    const row = range(0, Math.PI / 2, n).map((f) => put(r * Math.sin(f), -r * (1 - Math.cos(f)), Math.sin(f), Math.cos(f), ao));
    row.push(put(r, -r - (typeof depth === 'function' ? depth(p) : depth), 1, 0, 0.25));
    if (last) for (let i = 0; i <= n; i++) part.quad(last[i], row[i], row[i + 1], last[i + 1]);
    last = row;
  }
}
// The places along an outline given in [s, y] or, under a row, in [s, drop]
export const along = (corners, at, step = 0.02) => {
  const { points } = outline(corners), out = [];
  points.forEach((p, k) => {
    const q = points[(k + 1) % points.length], n = Math.max(1, Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / step));
    for (let i = 0; i < n; i++) out.push([lerp(p[0], q[0], i / n), lerp(p[1], q[1], i / n)]);
  });
  // An opening across the middle is cut there: what is left runs from the one end to the other
  const first = out.findIndex(([s], k) => s >= 0 && out[(k + out.length - 1) % out.length][0] < 0);
  if (first < 0) return { places: out.map(([s, y]) => at(s, y)), closed: true };
  const run = [...out.slice(first), ...out.slice(0, first)].filter(([s]) => s >= 0);
  return { places: [[0, run[0][1]], ...run, [0, run.at(-1)[1]]].map(([s, y]) => at(s, y)), closed: false };
};

// q: 1 for the full model, less for fewer triangles. Paint carries places in the picture
// of the shut lines, carbon its cloth. `inside`: seen only from the seats.
export function buildBody(parts, q = 1) {
  const { paint, black, carbon, inside: lining } = parts, some = (n, least = 1) => Math.max(least, Math.round(n * q));
  const us = [], per = [2, 3, 3, 4, 4, 4, 4, 4, 4, 4, 4, 3, 3, 3, 2];
  per.forEach((c, i) => { const n = some(c); for (let k = 0; k < n; k++) us.push(i + k / n); });
  us.push(NU - 1);
  const vs = range(0, NV - 1, some(232)), uvBelt = (p) => [arcOf(p.v), p.y + p.x * 0.35];
  const belt = new Sheet(beltAt, us, vs, beltUv), front = new Sheet(doorAt, us, vs.filter((v) => v < 12.6), beltUv);

  // Where the skin meets the glass its return runs on underneath, so no slit is left
  const S = { ao: skinAo, uvOf: beltUv, wall: black, floor: (p) => (F.gap(p) < 0.02 ? 0.018 : 0.006) };
  const holeDepth = (...names) => (p) => {
    for (const [n, d] of names) if (F[n](p) > -0.012) return d;
    return F.archF(p) < 0.012 || F.archR(p) < 0.012 ? 0.035 : 0.010;
  };
  front.panel([ // nose and front wings
    [F.bonnet, -1, G], [F.archF, 1, 0], [F.door, -1, G], [F.sill, 1, G], [F.gap, 1, G], [F.foot, 1, G], [F.mouth, -1, 0], [F.lamp, -1, 0], [F.fore, 1, 0.002],
  ], paint, { ...S, depth: holeDepth(['mouth', 0.02], ['lamp', 0.02]) });
  front.panel([[F.door, 1, G], [F.sill, 1, G], [F.gap, 1, G], [F.handle, -1, 0], [F.scoop, -1, 0]], paint, { ...S, ao: doorAo, depth: holeDepth(['handle', 0.018], ['scoop', 0.05]) });
  belt.panel([ // the box that stands on the door
    [F.door, 1, G], [F.gap, 1, G], [F.apart, 1, 0.003], [F.lip, 1, 0],
  ], paint, { ...S, depth: 0.010 });
  belt.panel([ // rear wing and tail in one
    [F.deck, -1, G], [F.door, -1, G], [F.archR, 1, 0], [F.sill, 1, G], [F.gap, 1, G], [F.tailFoot, 1, G], [F.tail, -1, 0], [F.cap, -1, 0], [F.fore, -1, 0.002],
  ], paint, { ...S, depth: holeDepth(['tail', 0.03], ['cap', 0.02]) });

  // Thick edges of the openings
  const n = q < 1 ? 2 : 4, step = q < 1 ? 0.04 : 0.02;
  for (const [corners, at, o] of [
    [MOUTH, (s, y) => onEnd(s, y), { r: 0.011, depth: 0.05 }], [LAMP, (s, y) => onEnd(s, y), { r: 0.006, depth: 0.012 }], [[...TAIL].reverse(), (s, y) => onEnd(s, y, true), { r: 0.009, depth: (p) => (p.y > 0.86 && p.x < 0.75 ? 0.018 : 0.05) }],
  ]) {
    const { places, closed } = along(corners, at, step);
    roll(paint, places.reverse(), { ...o, n, closed });
  }
  const { at: c } = CAP, side = [c.ny, -c.nx], hole = range(0, Math.PI * 2, some(48, 16)).slice(1).map((a) => {
    // Round the cap in the plane of the skin, then down to it
    const x = Math.cos(a) * CAP.r, z = Math.sin(a) * CAP.r, l = Math.hypot(...side);
    return onTop(c.x + (side[0] / l) * x, c.z + z);
  });
  roll(paint, hole, { r: 0.005, depth: 0.012, n, closed: true });
  const lip = range(0.785, 0.555, some(16, 6)).map((y) => { let a = 0; for (let k = 0; k < LIP.length - 1; k++) if (LIP[k][1] >= y && LIP[k + 1][1] <= y) a = lerp(LIP[k][0], LIP[k + 1][0], (LIP[k][1] - y) / (LIP[k][1] - LIP[k + 1][1])); return onFlank(a, y); });
  roll(paint, lip, { r: 0.007, depth: 0.004, n });

  // Carbon lower edges
  const dim = (p) => Math.max(0.6, skinAo(p));
  front.panel([[F.foot, -1, 0.001], [F.archF, 1, 0], [(p) => p.z - 1.2, 1, 0]], carbon, { ...S, ao: dim, uvOf: uvBelt, depth: 0.02 });
  belt.panel([[F.sill, -1, 0.001], [F.archF, 1, 0], [F.archR, 1, 0], [(p) => 1.2 - Math.abs(p.z), 1, 0]], carbon, { ...S, ao: dim, uvOf: uvBelt, depth: 0.02 });
  belt.panel([[F.tailFoot, -1, 0.001], [F.archR, 1, 0], [(p) => -1.3 - p.z, 1, 0]], carbon, { ...S, ao: dim, uvOf: uvBelt, depth: 0.02 });

  // Bonnet, the tray under the wipers, rear deck
  const top = new Sheet(topAt, range(0, 0.78, some(32)), range(2.40, 0.62, some(68)), () => WHITE);
  top.panel([[F.bonnet, 1, G], [F.gap, 1, 0.035]], paint, { ...S, uvOf: undefined });
  top.panel([[F.bonnet, 1, -0.02], [F.gap, 1, -0.04], [F.gap, -1, -0.06]], black, { offset: -0.013, ao: 0.5, edges: false });
  const deck = new Sheet(topAt, range(0, 0.78, some(30)), range(-0.7, -2.25, some(56)), () => WHITE);
  deck.panel([[F.deck, 1, G], [F.gap, 1, G]], paint, { ...S, uvOf: undefined });

  buildCanopy(parts, q);
  buildLiner(black, lining, q);
  // Inner face of doors and wings round the cabin: they are seen from the seats
  new Sheet(doorAt, [1.2, 1.6, 2, 2.5, 3, 3.5, 4, 5, 6, 7, 8, 9.5, 11, 12.5, 14, 14.9], range(beltV(8, { z: 1.25 }), beltV(8, { z: -1.05 }), 34))
    .panel([[F.gap, 1, 0.002]], lining, { offset: -0.009, flip: true, edges: false, ao: 0.3 });
  return { belt, front, top, deck };
}

// ---------------------------------------------------------------- canopy
const rail = pt();
const railDrop = (p) => {
  canopyAt(3, p.z, rail);
  return Math.sign(p.u - 3) * Math.hypot(p.x - rail.x, p.y - rail.y);
};
const soft = (a, b, k) => { const h = clamp(0.5 + (a - b) / (2 * k), 0, 1); return lerp(b, a, h) + k * h * (1 - h); }; // rounded maximum
const HEADER = (x) => 0.10 - 0.26 * x * x;
const sideRear = polyline([[-0.36, 1.2], [-0.40, 1.05], [-0.475, 0.90], [-0.55, 0.78], [-0.62, 0.66]]);
// Slots in the engine cover, slanting like rain in the wind, seen from above: [x, z]
export const PORTS = range(0, 4, 4).map((k) => {
  const z = -0.60 - 0.180 * k, x0 = 0.105 - 0.006 * k, x1 = 0.410 - 0.050 * k, s = 0.130 - 0.010 * k, w = 0.058;
  return [[x0, z, 0.012], [x1, z - s, 0.02], [x1 - 0.004, z - s - w * 0.75, 0.014], [x0, z - w, 0.014]];
});
const portShapes = PORTS.map((c) => outline(c));
export const canopyFields = {
  in: (p) => -railDrop(p) - pillarBand(p.z)[0],   // + inboard of the pillar
  out: (p) => railDrop(p) - pillarBand(p.z)[1],   // + outboard of it
  head: (p) => p.z - HEADER(p.x),                 // + windscreen side
  hidden: (p) => (p.x < 0.72 ? p.y - topY(p.x, p.z) + (p.z < -1 ? 0.012 : 0.03) : 1),
  body: (p) => p.y - (p.x > 0.5 && p.z < 0.9 && p.z > -1.1 ? 0.70 : 0),
  // + within the dark visor: windscreen, pillars and side glass as one band
  visor: (p) => soft(p.z - HEADER(p.x), -soft(-(railDrop(p) - 0.004), -sideRear(p.z, p.y), 0.05), 0.05),
  ports: (p) => { let d = -1; if (p.u < 3) for (const f of portShapes) d = Math.max(d, f(p.x, p.z)); return d; },
};
function buildCanopy({ paint, black, inside: lining, frit, gloss, glass }, q) {
  const n = (k) => Math.round(k * q), us = [...range(0, 2, n(16)), ...range(2, 4, n(20)).slice(1), ...range(4, 7, n(14)).slice(1)];
  const can = new Sheet(canopyAt, us, range(1.30, -2.10, n(130)), () => WHITE), C = canopyFields, g = 0.003;
  const S = { wall: black, depth: 0.008, floor: 0.008 };
  can.panel([[C.visor, -1, g], [C.hidden, 1, 0], [C.ports, -1, 0]], paint, { ...S, depth: (p) => (C.ports(p) > -0.01 ? 0.03 : 0.008) });
  const glassy = { offset: -0.002, edges: false }, dark = { offset: -0.0045, edges: false };
  can.panel([[C.visor, 1, g], [C.in, 1, g], [C.hidden, 1, 0]], glass, glassy);
  can.panel([[C.visor, 1, g], [C.out, 1, g], [C.hidden, 1, 0], [C.body, 1, 0]], glass, glassy);
  can.panel([[C.visor, 1, g], [C.in, -1, 0], [C.out, -1, 0], [C.hidden, 1, 0]], gloss, { ...S, offset: -0.001 });
  // Ceramic frit: a black band just inside the edges of the glass
  can.panel([[C.visor, 1, g], [C.visor, -1, -0.022], [C.hidden, 1, 0], [C.body, 1, 0]], frit, dark);
  for (const [f, side] of [[C.in, C.out], [C.out, C.in]]) can.panel([[f, 1, -0.004], [f, -1, -0.012], [side, -1, 0], [C.visor, 1, 0], [C.hidden, 1, 0], [C.body, 1, 0]], frit, dark);
  // Lining of roof and engine cover
  can.panel([[C.visor, -1, 0.002], [(p) => p.z + 0.95, 1, 0], [C.hidden, 1, 0], [C.body, 1, 0]], lining, { offset: -0.018, flip: true, edges: false, ao: 0.6 });
}

// ---------------------------------------------------------------- inner shell
// A coarse dark skin behind the paint: nothing shows through gaps or openings.
function buildLiner(black, lining, q) {
  const { nodes, us, vs } = new Sheet(doorAt, range(2, 14.6, Math.round(22 * q)), range(0, NV - 1, Math.round(66 * q))), nu = us.length;
  const keep = (p) => F.archF(p) > 0.02 && F.archR(p) > 0.02 && F.gap(p) > -0.02 && ['mouth', 'lamp', 'tail', 'scoop'].every((n) => F[n](p) < -0.03);
  for (const [part, s, d] of [[black, 1, 0.0175], [lining, -1, 0.019]]) {
    const ids = new Map(), at = (k) => {
      if (!ids.has(k)) { const p = nodes[k]; ids.set(k, part.vert(p.x - p.nx * d, p.y - p.ny * d, p.z - p.nz * d, p.nx * s, p.ny * s, p.nz * s, 0, 0, 0.12)); }
      return ids.get(k);
    };
    for (let j = 0; j < vs.length - 1; j++) for (let i = 0; i < nu - 1; i++) {
      const c = [j * nu + i, j * nu + i + 1, (j + 1) * nu + i + 1, (j + 1) * nu + i];
      if (!c.every((k) => keep(nodes[k]))) continue;
      const v = c.map(at);
      if (s < 0) v.reverse();
      part.quad(...v);
    }
  }
}
