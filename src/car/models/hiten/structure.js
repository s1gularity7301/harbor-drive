// The dark side of the car: splitter, sills and floor, what stands in the mouth and beside the
// wheels, and the open tail with its exhaust, its blade and the diffuser.
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../../core/math.js';
import { lathe, loft, outline, Part, place, polygon, rectSection, Sheet, skin, transformInto, tube } from '../../exterior/mesher.js';
import { pt } from '../../exterior/shape.js';
import { ARCH, F, frame, onSide, range } from './body.js';
import { onFace } from './lamps.js';
import { beltAt, curve, NU, NV, REAR, rearAt, RIB, ROW } from './surface.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const some = (q) => (k) => Math.max(3, Math.round(k * q));
const OPEN = { closed: false, caps: false };

// ---------------------------------------------------------------- tools
// Aerofoil, nose at +0.5, flat below; closed, counter-clockwise
function aerofoil(m) {
  const top = [], low = [];
  for (let k = 0; k <= m; k++) {
    const c = (1 - Math.cos((k / m) * Math.PI)) / 2, t = 2.6 * (0.2969 * Math.sqrt(c) - 0.126 * c - 0.3516 * c * c + 0.2843 * c ** 3 - 0.0986 * c ** 4) + 0.08 * c * (1 - c) + 0.06 * c;
    top.push([0.5 - c, t]);
    if (k) low.push([0.5 - c, -0.35 * t * (1 - c)]);
  }
  return [...top, ...low.slice(0, -1).reverse()];
}
// A wing from station to station: at(t) gives { x, le: [y, z], te: [y, z], thick }
export function wing(part, at, n, m, opts = {}) {
  loft(part, aerofoil(m), range(0, 1, n).map((t) => {
    const { x, le, te, thick } = at(t), a = V(x, ...le), b = V(x, ...te), f = a.clone().sub(b), len = f.length();
    f.normalize();
    return { o: a.add(b).multiplyScalar(0.5), x: f, y: V().crossVectors(V(1, 0, 0), f), sx: len, sy: thick };
  }), { uvScale: 0.16, ...opts });
}
// Flat piece cut from a board: corners [[a, b, radius], ...] in the plane x, y of the matrix,
// `thick` along its z, all edges broken so that they catch light
export function slab(part, corners, m, thick, bevel = 0.0015, ao = 1) {
  let pts = outline(corners, 0.006).points;
  if (pts.reduce((s, [a, b], k) => { const [c, d] = pts[(k + 1) % pts.length]; return s + a * d - b * c; }, 0) < 0) pts = [...pts].reverse();
  const n = pts.length, inner = pts.map(([a, b], k) => { const [c, d] = pts[(k + n - 1) % n], [e, f] = pts[(k + 1) % n], l = Math.hypot(e - c, f - d) || 1; return [a - ((f - d) / l) * bevel, b + ((e - c) / l) * bevel]; });
  const at = (list, h) => list.map(([a, b]) => V(a, b, h).applyMatrix4(m).toArray()), h = thick / 2;
  skin(part, [at(inner, -h), at(pts, bevel - h), at(pts, h - bevel), at(inner, h)], { ao });
}
// For plates that stand along the car: a runs to the back, b up
export const along = (x, y = 0, z = 0) => new THREE.Matrix4().makeBasis(V(0, 0, -1), V(0, 1, 0), V(1, 0, 0)).setPosition(x, y, z);
// Rod with a flat face towards `out`
const rod = (part, pts, w, h, out, opts) => loft(part, rectSection(w, h, Math.min(w, h) * 0.3, 1), pts.map((o, k) => {
  const t = V().subVectors(pts[Math.min(k + 1, pts.length - 1)], pts[Math.max(k - 1, 0)]).normalize(), y = V().copy(out).addScaledVector(t, -out.dot(t)).normalize();
  return { o, x: V().crossVectors(y, t), y };
}), opts);

// A thin board that grows out of the body with a fillet and ends in a rolled edge, along whose
// upper side runs a slim painted line. rows: { at(s, y), root: [[s, y], ...], s, y }: s counts
// outwards, [s, y] is the upper corner of the edge
const ROLL = 0.0105, bend = (q) => (q === 1 ? [90, 66, 38, 8, -30, -90] : [90, 40, -90]);
function board({ satin, carbon, stripe }, rows, q) {
  const arc = ({ at, s, y }, a, r = ROLL) => at(s - ROLL + r * Math.cos(a / 57.3), y - ROLL + r * Math.sin(a / 57.3));
  skin(satin, rows.map((r) => r.root.map((p) => r.at(...p))), { ...OPEN, ao: (p, t, k) => 0.50 + 0.50 * smoothstep(0, 0.8, k) });
  const round = bend(q);
  skin(carbon, rows.map((r) => { const [s, y] = r.root.at(-1); return [r.at(s, y), r.at(lerp(s, r.s - ROLL, 0.5), lerp(y, r.y, 0.4)), ...round.map((a) => arc(r, a)), r.at(s, r.y - 2 * ROLL + 0.002)]; }), OPEN);
  skin(stripe, rows.map((r) => (q === 1 ? [74, 58, 42] : [74, 42]).map((a) => arc(r, a, ROLL + 0.0005))), OPEN);
}

// Outer edge of the wheel wells (k: 0 front, 1 rear), just inside the paint
const wellX = (k, y, z) => (k ? onSide(rearAt, z, y, 13, 8, [RIB.crest, REAR.U], REAR.V) : onSide(beltAt, z, y, ROW.edge, 14, [ROW.crest, NU - 1], NV - 1)).x - 0.0085;
// The wall between the end of a board and the tyre. It takes over the outline of that end, given
// from above, and leads it into the edge of the well; `inner` is where its underside stops
function cheek(part, end, inner, k, side, q) {
  const a = ARCH[k], r = a.r + 0.011, top = end[0][1], low = end.at(-1)[1], y0 = a.y - r * Math.sin(0.70);
  const well = end.map(([, y]) => { const h = lerp(y0, top, (y - low) / (top - low)), z = a.z + side * Math.sqrt(r * r - (h - a.y) ** 2); return [wellX(k, h, z) - 0.001, h, z]; });
  const from = [...end, inner], to = [...well, [inner[0], inner[1], well.at(-1)[2]]];
  const rows = range(0, 1, q === 1 ? 4 : 2).map((t) => from.map((p, j) => p.map((c, i) => lerp(c, to[j][i], i ? t : smoothstep(0, 1, t)))));
  skin(part, side > 0 ? rows : rows.reverse(), { ...OPEN, ao: 0.5 });
}

// ---------------------------------------------------------------- splitter
const probe = pt();
// Lower edge of the painted nose at station v, with the way out of it seen from above
const sole = (v) => { const p = beltAt(NU - 1.02, v, probe), l = Math.hypot(p.nx, p.nz); return { x: p.x, y: p.y, z: p.z, nx: p.nx / l, nz: p.nz / l }; };
// How far the nose itself stands out over that edge
const proud = (v, f) => { let most = 0; for (let u = ROW.crease; u < NU - 1; u += 0.25) { beltAt(u, v, probe); most = Math.max(most, (probe.x - f.x) * f.nx + (probe.z - f.z) * f.nz); } return most; };
export const LIP_END = 12.35; // station just ahead of the tyre
export const lipY = (v) => 0.1235 + 0.010 * smoothstep(4, 9.5, v) + 0.018 * smoothstep(9.5, LIP_END, v);
// The outline follows the nose with 42 to 54 mm to spare and closes round the corner before
// the wheel: { x, y, z } on the painted edge, { nx, nz } the way out, s how far, up how high
export function lip(v) {
  const f = sole(v), s = (proud(v, f) + 0.042 + 0.012 * smoothstep(2, 8, v)) * Math.sqrt(1 - 0.995 * clamp((v - LIP_END + 0.55) / 0.55, 0, 1) ** 2.4);
  return { ...f, s, up: lipY(v) };
}
// The wall from under the paint down to the board, hollow like a scotia: [out, y] from above
const cove = (e, k = 1) => { const h = e.y - e.up; return [[-0.013, e.y + 0.010], [-0.024, e.y - 0.12 * h], [-0.034, e.y - 0.36 * h], [-0.035, e.y - 0.62 * h], [-0.027, e.y - 0.84 * h], [-0.012 * k, e.up + 0.0035], [0.012 * k, e.up - 0.001]]; };
export function buildSplitter(half, q) {
  const n = some(q), { black, carbon, satin } = half;
  const at = (e) => (s, y) => [e.x + e.nx * s, y, e.z + e.nz * s];
  // (closer together where the outline turns in)
  const turn = LIP_END - 0.65, stations = [...range(0, turn, n(46)), ...range(0, 1, n(12)).slice(1).map((t) => lerp(turn, LIP_END, Math.sin((t * Math.PI) / 2)))];
  const root = (e) => cove(e, lerp(0.4, 1, smoothstep(0.01, 0.05, e.s)));
  board(half, stations.map(lip).map((e) => ({ at: at(e), s: e.s, y: e.up, root: root(e).slice(q < 0.5 ? 2 : 0) })), q);
  // Underside: from the rolled edge inwards, down a step to the height of the floor, back to it
  skin(black, (q < 0.5 ? range(0, 1, n(16)) : [...range(0, 0.90, n(12)), 0.935, 0.965, 0.985, 1]).map((t) => { const e = lip(LIP_END * t), p = at(e), s = e.s - ROLL, y = e.up - 2 * ROLL + 0.0005, d = 0.080 * (1 - smoothstep(0.92, 1, t)); return [p(s, y), p(s - d, y), p(s - d - 0.040, under(1.75) + 0.001), [(q < 0.5 ? 0.62 : 0.656) * t, under(1.75), 1.75]].filter((_, k) => q >= 0.5 || k !== 1); }), { ...OPEN, ao: 0.3 });
  if (q < 0.5) return;
  // Behind its end the wall goes on alone, down to the height of the floor
  const e = lip(LIP_END), c = e.s - ROLL;
  cheek(satin, [...root(e).slice(0, 6), ...bend(q).slice(1, -1).map((d) => [c + ROLL * Math.cos(d / 57.3), e.up - ROLL + ROLL * Math.sin(d / 57.3)]), [c - 0.040, under(1.75) + 0.001]].map(([d, y]) => at(e)(d, y)), [0.656, under(1.75), 1.75], 0, 1, q);
  // Upright fences that carry it: they start behind its edge and meet the painted lip
  const cross = (f, x) => { let a = 0, b = LIP_END - 0.3; for (let k = 0; k < 22; k++) { const m = (a + b) / 2; if (f(lip(m)) < x) a = m; else b = m; } return lip(a); };
  for (const x of [0.560, 0.735, 0.868]) {
    const e = cross((l) => l.x + l.nx * (l.s - 0.022), x), b = cross((l) => l.x, x), z0 = e.z + e.nz * (e.s - 0.022), d = z0 - b.z, y0 = e.up - 0.004, y1 = b.y + 0.004;
    slab(carbon, [[0, y0, 0], [0, y0 + 0.010, 0.004], [d * 0.55, lerp(y0, y1, 0.52), 0.05], [d + 0.013, y1 - 0.001, 0.004], [d + 0.055, y1, 0.01], [d + 0.040, y0, 0]], along(x, 0, z0), 0.0065, 0.0018);
  }
}

// ---------------------------------------------------------------- mouth
// Cooler: level ribs with dark gaps between them, from below upwards. line(t, deep) gives the
// points of one edge from the middle outwards
const cooler = (part, ribs, line) => {
  const rows = Array.from({ length: ribs }, (_, k) => [[0, 0.020], [0.30, 0], [0.70, 0]].map(([f, d]) => line((k + f) / ribs, d))).flat();
  skin(part, rows, { ...OPEN, ao: (p, t) => (Math.round(t * (rows.length - 1)) % 3 ? 0.70 : 0.08) });
};
// Three layers: vanes across the opening, a mesh behind them, the ribs of the coolers at the
// back. Depths in metres behind the skin.
const MOUTH = { vanes: [0.276, 0.319, 0.362, 0.405, 0.448], vane: 0.026, mesh: 0.074, cooler: 0.098 };
const isOpen = (x, y) => F.face({ u: ROW.edge + 1, z: 2, x, y }) < -0.002;
const spans = (y) => { const out = []; let from = -1; for (let x = 0; x < 0.96; x += 0.005) { const o = isOpen(x, y); if (o && from < 0) from = x; if (!o && from >= 0) { if (x - from > 0.06) out.push([from, x]); from = -1; } } return out; };
export function buildMouth({ mesh, satin, darkMetal, black }, q) {
  const n = some(q), arc = [0], a = pt(), b = pt();
  for (let k = 1; k <= 150; k++) { beltAt(ROW.mouth, (k - 1) / 10, a); beltAt(ROW.mouth, k / 10, b); arc.push(arc[k - 1] + Math.hypot(b.x - a.x, b.z - a.z)); }
  const round = (v) => { const f = clamp(v, 0, 14.9) * 10, i = Math.floor(f); return lerp(arc[i], arc[i + 1], f - i); };
  // The face as it would be that much further back: moved level, so that it stays under the bonnet
  const behind = (deep) => (u, v, o) => { beltAt(u, v, o); const l = Math.hypot(o.nx, o.nz); o.nx /= l; o.ny = 0; o.nz /= l; o.x -= o.nx * deep; o.z -= o.nz * deep; return o; };
  const open = (p) => F.mouth({ ...beltAt(p.u, p.v, a), u: p.u, v: p.v });
  new Sheet(behind(MOUTH.mesh), range(ROW.edge + 0.4, NU - 1, n(18)), range(0, 14.5, n(40)), (p) => [round(p.v), p.y]).panel([[open, 1, -0.025]], q < 0.5 ? black : mesh, { edges: false, ao: q < 0.5 ? 0.25 : 0.95 });
  if (q < 0.5) return;
  cooler(darkMetal, q === 1 ? 11 : 7, (t, deep) => range(0, 11.9, n(20)).map((v) => { const p = behind(MOUTH.cooler + deep)(lerp(NU - 1, ROW.edge + 0.5, t), v, a); return [p.x, p.y, p.z]; }));
  // Floor of the opening, from behind the painted lip to the mesh
  skin(satin, range(0, spans(0.243)[0][1], n(22)).map((x) => { const p = onFace(x, 0.236), d = V().subVectors(onFace(x, 0.236, 1), p).setY(0).normalize(); return [0.012, 0.040, MOUTH.mesh + 0.004].map((s, k) => [p.x + d.x * s, 0.2385 + 0.004 * k, p.z + d.z * s]).reverse(); }), { ...OPEN, ao: (p, t, k) => 0.35 + 0.65 * smoothstep(0, 0.6, k) });
  const section = [[1, 0.0006], [0.55, 0.0042], [0.14, 0.0036], [0, 0], [0.14, -0.0026], [0.55, -0.0020]];
  for (const y of MOUTH.vanes) for (const [x0, x1] of spans(y)) {
    skin(satin, range(x0 ? x0 - 0.012 : 0, x1 + 0.012, n(Math.ceil((x1 - x0) / 0.034))).map((x) => {
      const p = onFace(x, y), d = V().subVectors(onFace(x, y, 1), p); // straight into the car
      return section.map(([c, up]) => { const s = MOUTH.vane + 0.038 * c; return [p.x + d.x * s, p.y + d.y * s + up - 0.007 * c, p.z + d.z * s]; });
    }), { caps: false, ao: (p, t, k) => (k > 0.2 && k < 0.7 ? 1 : 0.55) });
  }
}

// ---------------------------------------------------------------- floor and sills
// Height of the underside: flat, then two tunnels climb to the tail
export const under = curve([[1.75, 0.092], [0.2, 0.092], [-0.4, 0.105], [-0.9, 0.165], [-1.4, 0.260], [-1.8, 0.345], [-2.17, 0.415]]);
// Lower edge of what hangs down between and beside the tunnels: swept up towards the tail
export const foot = (z) => 0.095 + 0.080 * smoothstep(-1.70, -2.20, z);
// Outer edge of the skirt, and how high its upper side lies: it climbs ahead of the rear wheel
export const floorX = curve([[1.030, 0.945], [1.000, 0.962], [0.920, 0.976], [0.800, 0.982], [0, 0.985], [-0.800, 0.985], [-0.920, 0.975], [-0.975, 0.950]]);
export const skirtY = (z) => 0.1125 + 0.066 * smoothstep(-0.56, -0.96, z) ** 1.3;
// The sill from above: its first point lies behind the lower edge of doors and wings
const SILL = [[0.895, 0.2060], [0.940, 0.1930], [0.9535, 0.1900], [0.950, 0.1830], [0.934, 0.1630], [0.920, 0.1420], [0.921, 0.1225], [0.935, 0.1140]];
// (it stands out where the body draws in, and slips under the paint again before the front wheel)
const sill = (y, s, z) => SILL.map(([x, h]) => [Math.min(x, s - 0.012, 0.9535 - 0.022 * smoothstep(0.72, 0.90, z)), y + (h - 0.1125) * ((0.193 - y) / (0.193 - 0.1125))]);
export function buildFloor(half, q) {
  const n = some(q);
  // One moulding: the sill, set in under the paint, and the skirt that runs out of it
  board(half, range(1.030, -0.975, n(52)).map((z) => {
    const y = skirtY(z), s = floorX(z), root = sill(y, s, z);
    return { at: (x, h) => [x, h, z], s, y, root: q < 0.5 ? [0, 2, 5, 7].map((j) => root[j]) : root };
  }), q);
  if (q >= 0.5) for (const [z, k, side, x, y0] of [[1.030, 0, -1, 0.656, under(1)], [-0.975, 1, 1, 0.599, foot(-1)]]) {
    const y = skirtY(z), s = floorX(z);
    cheek(half.satin, [...sill(y, s, z).slice(0, -1), ...bend(q).map((d) => [s - ROLL + ROLL * Math.cos(d / 57.3), y - ROLL + ROLL * Math.sin(d / 57.3)])].map(([x, h]) => [x, h, z]), [x, y0, z], k, side, q);
  }
  // Underside with the tunnels; its edge stays with the skirt
  const wallFoot = (z) => lerp(foot(z), under(z), smoothstep(-1.76, -1.97, z)); // behind the axle the outer fence takes over from the wall of the tunnel
  const [ahead, behind] = q < 0.5 ? [0.62, 0.62] : [0.656, 0.594]; // between the wheels it reaches the inner walls of their wells
  const [front, back] = q < 0.5 ? [1.0, -0.95] : [1.03, -0.975], beside = (z) => z < front && z > back;
  const edge = (z) => (beside(z) ? floorX(z) - ROLL : z > 0 ? ahead : behind), hem = (z) => (beside(z) ? skirtY(z) - 2 * ROLL + 0.0003 : q < 0.5 ? foot(z) : wallFoot(z));
  // (rows on both sides of the two places where that edge jumps, at the wheels)
  const tunnel = [...range(-0.976, -1.74, n(9)), ...range(-1.78, -1.965, n(5))];
  const rows = q < 0.5 ? [1.76, 1.02, 0.99, 0.2, -0.4, -0.93, -0.96, -1.4, -1.8, -2.0] : [1.76, 1.4, 1.031, 1.029, 0.97, ...range(0.9, -0.9, n(20)), -0.94, -0.974, ...tunnel, -2.0];
  skin(half.black, rows.map((z) => { const e = edge(z), y = under(z) + 0.012 * smoothstep(-1.93, -1.96, z), t = smoothstep(-1.45, -1.95, z), keel = lerp(foot(z), RAIN.y - 0.070, t), w = lerp(0.10, 0.205, t); return [[0, keel, z], [w, keel, z], [lerp(0.17, 0.217, t), y, z], [beside(z) ? Math.min(e - 0.03, 0.89) : e - 0.006, y, z], [e, hem(z), z]].reverse(); }), { ...OPEN, ao: (p) => 0.25 + 0.4 * smoothstep(-1.5, -2.1, p[2]) });
  // The outer wall of the tunnel, seen past the rear tyre
  if (q >= 0.5) skin(half.black, tunnel.map((z) => [[0.593, wallFoot(z) - 0.001, z], [0.599, wallFoot(z) - 0.001, z], [0.599, under(z) + 0.01, z]]).reverse(), { ...OPEN, ao: 0.35 });
}

// ---------------------------------------------------------------- beside the wheels
// Double wishbones, upright, spring and damper, seen past the wheel
export function buildSuspension({ darkMetal, cast, stripe, satin }, q) {
  const m = q === 1 ? 8 : 5, dark = { ao: 0.75, caps: false };
  // The wheel wells from outside, where they hang down below the body before and behind the tyre
  for (const [k, a] of ARCH.entries()) for (const s of [1, -1]) {
    const rows = [-0.70, ...range(-0.70, 0.02, 6)].map((t, j) => {
      const at = (x, d) => [x, a.y + (a.r + (j ? d : 0.004)) * Math.sin(t), a.z + s * (a.r + (j ? d : 0.004)) * Math.cos(t)], [, y, z] = at(0, 0.004), x = wellX(k, y, z);
      return [at(k ? 0.60 : 0.655, 0.013), at(x - 0.002, 0.013), at(x, 0.009), at(x, 0.004)];
    });
    skin(satin, s > 0 ? rows : rows.reverse(), { ...OPEN, ao: 0.45 });
  }
  // Inner wall of the wells below the axle
  for (const [k, a] of ARCH.entries()) { const x = k ? 0.601 : 0.656, h = (a.r + 0.004) * Math.sin(-0.70), w = (a.r + 0.004) * Math.cos(-0.70); skin(satin, [-1, 1].map((s) => [[x, 0.093, a.z + s * w], [x, a.y + h, a.z + s * w], [x, a.y, a.z]]), { ...OPEN, ao: 0.15 }); }
  for (const [k, a] of ARCH.entries()) {
    const xi = k ? 0.585 : 0.640, xo = k ? 0.690 : 0.760;
    for (const [y, tip, wide] of [[a.y - 0.115, a.y - 0.125, 0.185], [a.y + 0.150, a.y + 0.135, 0.150]]) for (const s of [-1, 1]) tube(darkMetal, [V(xi, y, a.z + s * wide), V(xo, tip, a.z + s * 0.012)], 0.0115, m, dark);
    slab(cast, [[-0.045, -0.150, 0.02], [0.045, -0.150, 0.02], [0.060, 0, 0.03], [0.032, 0.160, 0.02], [-0.032, 0.160, 0.02], [-0.060, 0, 0.03]], along(xo + 0.010, a.y, a.z), 0.030, 0.004, 0.6);
    const top = V(xi + 0.010, a.y + 0.300, a.z + 0.070), low = V(xo - 0.030, a.y - 0.110, a.z + 0.045), d = V().subVectors(low, top).normalize(), e = V(0, 0, 1).addScaledVector(d, -d.z).normalize(), g = V().crossVectors(d, e);
    tube(cast, [top, low], 0.014, m, dark);
    tube(stripe, range(0, 1, q === 1 ? 42 : 24).map((t) => { const w = t * Math.PI * 11; return V().lerpVectors(top, low, 0.10 + 0.56 * t).addScaledVector(e, Math.cos(w) * 0.031).addScaledVector(g, Math.sin(w) * 0.031); }), 0.0058, 4, { ao: 0.8, caps: false });
  }
}

// ---------------------------------------------------------------- tail
// From the back wall outwards: coolers, a mesh in a frame before them, one round pipe in its ring,
// a blade across the whole width, a ramp down to the lip, the diffuser.
// How deep the back wall lies: level in the middle, drawn forward with the painted edge at the sides
const wrap = curve([[0.74, 0], [0.68, 0.016], [0.592, 0.086], [0.500, 0.166], [0.415, 0.250]]);
const wallZ = (x, y) => -2.070 + wrap(y) * smoothstep(0.42, 0.84, x);
const wall = (deep) => (y, x, o) => {
  const e = 0.004, fx = (wallZ(x + e, y) - wallZ(x - e, y)) / (2 * e), fy = (wallZ(x, y + e) - wallZ(x, y - e)) / (2 * e), l = Math.hypot(fx, fy, 1);
  o.x = x; o.y = y; o.z = wallZ(x, y) + deep; o.nx = fx / l; o.ny = fy / l; o.nz = -1 / l; o.u = y; o.v = x;
  return o;
};
// Lip of the diffuser: [y, z] across the car
export const tailLip = (x) => [0.428 + 0.020 * smoothstep(0.12, 0.58, x) - 0.078 * smoothstep(0.60, 0.88, x), -2.192 + 0.062 * smoothstep(0.58, 0.88, x)];
export const TAIL_X = 0.868; // its half width
const bladeY = (x) => 0.612 - 0.032 * smoothstep(0.30, 0.83, x), bladeZ = (x) => -2.206 + 0.172 * (x / 0.83) ** 2.6;
// Upper edge of the ramp: hidden under the blade, then falling away beside it
const rampTop = (x) => bladeY(x) - 0.012 - 0.098 * smoothstep(0.64, 0.86, x);

export const PIPE = { y: 0.735, z: -2.196, r: 0.073 };
// Half a round piece; the other half is its reflection
const round = (part, profile, n, opts) => { const g = new Part(); lathe(g, profile, n, { arc: Math.PI, ...opts }); transformInto(part, g, place(0, PIPE.y, PIPE.z, 0, Math.PI / 2, 0)); };
export function buildPipe({ titanium, black, carbon }, q) {
  const { r } = PIPE, n = some(q)(28);
  round(titanium, [[-0.12, r], [-0.008, r], [-0.001, r + 0.0006], [0, r - 0.0015], [-0.0012, r - 0.0035], [-0.010, r - 0.0045], [-0.110, r - 0.0065]], n);
  round(black, [[-0.109, r - 0.0065], [-0.110, 0.0005]], n, { ao: 0.06 });
  // Heat shield: a dished ring round the pipe, held in a carbon rim
  round(carbon, [[-0.125, r + 0.034], [-0.034, r + 0.034], [-0.028, r + 0.031], [-0.027, r + 0.027], [-0.030, r + 0.0235], [-0.036, r + 0.0230]], n);
  if (q < 0.5) return;
  round(titanium, [[-0.034, r + 0.0235], [-0.046, r + 0.021], [-0.062, r + 0.010], [-0.075, r + 0.003]], n, { ao: (p) => 0.45 + 0.55 * smoothstep(r + 0.004, r + 0.022, p[1]) });
  round(titanium, [[-0.108, 0.030], [-0.060, 0.012], [-0.056, 0.0005]], Math.ceil(n / 2), { ao: 0.35 }); // the cone of the silencer deep inside
}

// Where the rain light sits: the face of the box that gives way in a crash
export const RAIN = { y: 0.300, z: -2.183 };
export function buildTail({ mesh, black, satin, carbon, darkMetal }, q) {
  const n = some(q), edge = range(0, REAR.U, 48).map((u) => frame(u)), inside = polygon([...edge.map((p) => [p.x, p.y]), [0.848, 0.2], [-0.1, 0.2], [-0.1, edge[0].y]]);
  const field = (p) => inside(p.x, p.y), above = (p) => p.y - rampTop(p.x), hole = (p) => Math.hypot(p.x, p.y - PIPE.y) - PIPE.r - 0.020;
  const sheet = (deep, k) => new Sheet(wall(deep), range(0.44, 0.88, n(k)), range(0, 0.88, n(k * 1.8)), (p) => [p.x, p.y]);
  sheet(q < 0.5 ? 0 : 0.043, 8).panel([[field, 1, -0.05], [above, 1, -0.05]], black, { edges: false, ao: 0.2 });
  // Blade across the tail; the number plate hangs under it
  wing(carbon, (t) => { const x = 0.843 * t, z = bladeZ(x), y = bladeY(x); return { x, le: [y + 0.006, z + lerp(0.128, 0.085, t)], te: [y, z], thick: 0.024 }; }, n(26), q === 1 ? 8 : 4, { caps: q >= 0.5, uvScale: 0.13 });
  if (q < 0.5) return;
  sheet(0, 13).panel([[field, 1, -0.004], [above, 1, -0.012], [hole, 1, 0]], mesh, { edges: false, ao: 0.95 });
  // Coolers on both sides of the pipe
  cooler(darkMetal, q === 1 ? 9 : 6, (t, deep) => { const y = lerp(0.600, 0.835, t); return range(PIPE.r + 0.045, 0.80 - 0.10 * smoothstep(0.2, 1, t), n(9)).map((x) => [x, y, wallZ(x, y) + 0.019 + deep]).reverse(); });
  // Dark strip that closes the gap between the painted frame and the mesh
  const seam = edge.filter((p) => wallZ(p.x, p.y) - p.z > 0.088);
  skin(black, [seam.map((p) => [p.x * 0.955, lerp(0.60, p.y, 0.955), p.z + 0.080]), seam.map((p) => [p.x * 0.95, lerp(0.60, p.y, 0.95), wallZ(p.x, p.y) + 0.046])], { ...OPEN, ao: 0.25 });
  // Frame of the mesh, and two ribs that hold it
  const on = (x, y, d = 0.004) => V(x, y, wallZ(x, y) - d), back = V(0, 0, -1);
  const rim = edge.map((p, k) => { const a = edge[Math.max(0, k - 1)], b = edge[Math.min(edge.length - 1, k + 1)], l = Math.hypot(b.x - a.x, b.y - a.y); return on(p.x + ((b.y - a.y) / l) * 0.010, p.y - ((b.x - a.x) / l) * 0.010); }).filter((p) => p.y > rampTop(p.x) - 0.01);
  rim[0].x = 0;
  rod(satin, rim, 0.016, 0.014, back, { caps: false });
  for (const [a, b] of [[0.375, 0.330], [0.752, 0.690]]) rod(satin, range(0.856, 0.590, 5).map((y) => on(lerp(b, a, (y - 0.59) / 0.266), y, 0.006)), 0.011, 0.016, back, { caps: false });
}

// Upright plate whose foot curls outwards: at(t) gives { x, y0, y1, z, lean }, front to back
function fence(part, at, n, { thick = 0.012, curl = 0.026, steps = 4 } = {}) {
  const ao = (p) => 0.5 + 0.4 * smoothstep(-1.80, -2.12, p[2]), rows = [...range(0, 1, n), 1].map((t, k) => {
    // The last row draws the rear edge together
    const { x, y0, y1, z, lean } = at(t), last = k > n, h = ((last ? 0.4 : 1) * thick) / 2, r = Math.min(curl, (y1 - y0) * 0.6), mid = [[0, y1, 1, 0]];
    for (let j = 0; j <= steps; j++) { const a = (j / steps) * 1.25; mid.push([r * (1 - Math.cos(a)), y0 + r * (Math.sin(1.25) - Math.sin(a)), Math.cos(a), Math.sin(a)]); }
    return [1, -1].map((s) => mid.map(([d, y, c, e]) => [x + d + s * h * c + lean * (y - y1), y + s * h * e, last ? z - 0.004 : z]));
  });
  skin(part, rows.map(([out, inn]) => [...out, ...[...inn].reverse()]), { caps: false, ao });
  skin(part, rows.at(-1), { ...OPEN, ao: 0.9 });
}

// Ramp from the back wall down to the lip, tunnels under it, fences, and the crash box
export function buildDiffuser({ carbon, satin, black, gloss, darkMetal }, q) {
  const n = some(q), wide = curve([[-1.80, 0.63], [-1.86, 0.80], [-1.95, 0.855], [-2.185, TAIL_X]]), R = 0.0085;
  const xs = range(0, TAIL_X, n(28)), arc = (x, a) => { const [y, z] = tailLip(x); return [x, y - R + R * Math.sin(a), z + R - R * Math.cos(a)]; };
  const slope = (x) => { const [y1, z1] = tailLip(x), y0 = rampTop(x), xi = Math.min(x, 0.846), z0 = wallZ(xi, y0) - 0.014; return [[xi, y0 - 0.004, z0 + 0.024], [xi, y0 + 0.003, z0 + 0.006], ...range(0, 0.92, n(6)).map((t) => [lerp(xi, x, Math.min(1, 2 * t)), lerp(y0, y1, 1 - (1 - t) ** 1.7), lerp(z0, z1 + R, t ** 1.25)]), arc(x, Math.PI / 2)]; };
  skin(satin, xs.map((x) => slope(x).reverse()), { ...OPEN, ao: (p) => 0.60 + 0.40 * smoothstep(-2.02, -2.15, p[2]) });
  skin(carbon, xs.map((x) => { const [y, z] = tailLip(x); return [...(q < 0.5 ? [90, -90] : [90, 50, 10, -40, -90]).map((a) => arc(x, a / 57.3)), [x, y - 2 * R - 0.002, z + 0.04], [Math.min(x, wide(-1.95)), under(-1.95) - 0.004 - 0.020 * smoothstep(0.60, 0.66, x), -1.945]].reverse(); }), OPEN);
  // Tunnel roof, cut away beside the tyres so that they can be seen
  skin(black, range(-1.76, -1.94, n(6)).map((z) => [[0.21, under(z), z], [0.62, under(z), z], [wide(z), under(z) - 0.02, z]].reverse()), { ...OPEN, ao: 0.3 });
  const roof = (x, z) => lerp(under(z), tailLip(x)[0] - 2 * R, smoothstep(-1.92, -2.12, z)) + 0.004, steps = q === 1 ? 4 : q < 0.5 ? 1 : 2;
  for (const [x, len, lean] of [[0.200, 0.50, -0.05], [0.412, 0.54, -0.08], [0.604, 0.54, -0.11]]) {
    fence(satin, (t) => { const z1 = tailLip(x)[1] + 0.012, z = lerp(z1 + len, z1, t), xt = x + 0.034 * t, y1 = roof(xt, z); return { x: xt, y1, y0: Math.min(y1 - 0.012, lerp(y1 - 0.02, foot(z), smoothstep(0, 0.40, t))), z, lean }; }, n(13), { steps });
  }
  // Its outer end, a plate behind the tyre: the upper edge follows the end of the ramp
  const end = slope(0.862).slice(2).map(([, y, z]) => [z, y]), top = curve(end.filter(([z], k) => !k || z < end[k - 1][0] - 1e-4));
  fence(satin, (t) => { const z = lerp(-1.815, tailLip(0.862)[1] - 0.004, t); return { x: 0.865, y1: Math.min(top(z), 0.392 + (-1.815 - z) * 1.6) + 0.004, y0: lerp(0.335, 0.190, smoothstep(0, 0.42, t)), z, lean: -0.05 }; }, n(16), { steps, curl: 0.034 });
  // Between the tunnels the oil cooler of the gearbox, and before it the box that gives way in a crash
  if (q < 0.5) skin(black, [0.226, 0.400].map((y) => [[0.226, y, -2.02], [0, y, -2.02]]), { ...OPEN, ao: 0.2 });
  else cooler(darkMetal, q === 1 ? 6 : 4, (t, deep) => [[0.226, lerp(0.229, 0.400, t), deep - 2.02], [0, lerp(0.226, 0.400, t), deep - 2.02]]);
  const right = rectSection(1, 1, 0.20, q === 1 ? 4 : 1).filter(([a]) => a > 0).sort((a, b) => b[1] - a[1]), ring = ([z, w, h]) => [[0, 0.5], ...right, [0, -0.5]].map(([a, b]) => [a * w, RAIN.y + b * h, z]);
  skin(carbon, [[-1.98, 0.215, 0.165], [-2.105, 0.180, 0.128], [-2.166, 0.172, 0.120], [-2.172, 0.166, 0.114]].map(ring), OPEN);
  if (q >= 0.5) skin(satin, [[-2.022, 0.2585, 0.2085], [-2.0265, 0.2585, 0.2085], [-2.028, 0.2555, 0.2055], [-2.028, 0.199, 0.148]].map(ring), OPEN); // its flange
  skin(gloss, [[-2.172, 0.166, 0.114], [-2.1735, 0.150, 0.098], [-2.170, 0.146, 0.094], [-2.170, 0.002, 0.002]].map(ring), OPEN);
  if (q === 1) for (const y of [0.036, -0.036]) { const g = new Part(); lathe(g, [[0, 0.0052], [0.003, 0.0052], [0.0042, 0.0042], [0.0042, 0.0004]], 6); transformInto(darkMetal, g, place(0.062, RAIN.y + y, -2.170, 0, Math.PI / 2, 0)); }
}

// All of it, one side: `half` gets mirrored
export function buildStructure(half, one, q) {
  buildSplitter(half, q); buildMouth(half, q); buildFloor(half, q); buildSuspension(half, q);
  buildTail(half, q); buildPipe(half, q); buildDiffuser(half, q);
}
