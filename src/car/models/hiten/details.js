// What stands on the body: roof scoop with its fin, the wing on its necks, mirrors, wiper,
// number plate.
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../../core/math.js';
import { box, lathe, loft, outline, Part, place, rectSection, skin, transformInto, tube } from '../../exterior/mesher.js';
import { buildPlate } from '../../exterior/pieces.js';
import { BONE } from '../../exterior/rig.js';
import { pt } from '../../exterior/shape.js';
import { range } from './body.js';
import { slab, wing } from './structure.js';
import { canopyAt, curve, onTop, REAR, rearAt } from './surface.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const some = (q) => (k) => Math.max(3, Math.round(k * q));
const probe = pt(), deck = pt();
// Skin of the canopy at a place across the car
const roofAt = (x, z, o = probe) => { let lo = 0, hi = 3; for (let k = 0; k < 20; k++) { const m = (lo + hi) / 2; if (canopyAt(m, z, o).x < x) lo = m; else hi = m; } return o; };
// Skin of the deck seen from above
export function deckAt(x, z, p = deck) {
  let u = 2, v = REAR.V * 0.8;
  const a = pt(), b = pt(), e = 0.01;
  for (let k = 0; k < 24; k++) {
    rearAt(u, v, p); rearAt(u + e, v, a); rearAt(u, v + e, b);
    const xu = (a.x - p.x) / e, zu = (a.z - p.z) / e, xv = (b.x - p.x) / e, zv = (b.z - p.z) / e, dx = x - p.x, dz = z - p.z, d = xu * zv - xv * zu || 1e-6;
    u = clamp(u + clamp((dx * zv - dz * xv) / d, -1, 1), 0, 6); v = clamp(v + clamp((dz * xu - dx * zu) / d, -2, 2), 0, REAR.V - e);
  }
  return rearAt(u, v, p);
}

// ---------------------------------------------------------------- scoop and fin
// One body: a flat mouth over the seats that draws together to a blade
export const FIN = { z0: -0.030, z1: -2.190 };
export const ridge = curve([[-0.03, 1.244], [-0.15, 1.258], [-0.30, 1.264], [-0.55, 1.248], [-0.80, 1.216], [-1.15, 1.168], [-1.50, 1.120], [-1.85, 1.073], [-2.19, 1.028]]);
// Half widths: where it stands on the canopy, at the waist, under the crown
const base = curve([[-0.03, 0.172], [-0.30, 0.170], [-0.60, 0.138], [-1.00, 0.094], [-1.35, 0.054], [-1.70, 0.030], [-2.19, 0.016]]);
const waist = curve([[-0.03, 0.166], [-0.30, 0.158], [-0.60, 0.112], [-1.00, 0.056], [-1.35, 0.024], [-1.70, 0.0125], [-2.19, 0.0085]]);
const brow = curve([[-0.03, 0.148], [-0.30, 0.134], [-0.60, 0.086], [-1.00, 0.037], [-1.35, 0.0145], [-1.70, 0.0078], [-2.19, 0.0060]]);
// What it stands on: the canopy, then the deck into which that sinks
const ground = (x, z) => { const y = roofAt(x, Math.max(z, -2.19)).y; return z < -1.5 ? Math.max(y, deckAt(x, Math.max(z, -2.165)).y) : y; };
// Outline at z, from the foot on one side over the crown to the other. inset: that much smaller;
// lean: the foot stands further ahead than the crown
export const finLoop = (z, n, inset = 0, lean = 0) => {
  const y1 = ridge(z) - inset, x0 = base(z) - inset, x1 = waist(z) - inset, x2 = brow(z) - inset, right = [];
  // The crown is round only as far as it is wide, so that a thin fin ends in an edge and not in a point
  const crown = clamp(1 - (1.2 * x2) / (y1 - roofAt(0, Math.max(z, -2.19)).y), 0.84, 0.965);
  const width = curve([[0, x0], [0.10, lerp(x0, x1, 0.62)], [0.28, x1], [0.62, lerp(x1, x2, 0.5)], [crown, x2]]);
  const at = (h, x) => { const y = lerp(ground(x, z) - (inset ? 0 : 0.010), y1, h); right.push([x, y, z + lean * (y1 - y)]); };
  for (let k = 0; k <= n; k++) { const h = crown * (k / n) ** 1.2; at(h, width(h)); }
  for (let k = 1; k <= 4; k++) { const a = (k / 4) * Math.PI / 2; at(crown + (1 - crown) * Math.sin(a), x2 * Math.cos(a) ** 0.8); }
  return [...right, ...right.slice(0, -1).reverse().map(([x, y, w]) => [-x, y, w])];
};
const LEAN = (z) => 0.42 * smoothstep(-1.90, FIN.z1, z);
export function buildFin({ shell, black, carbon, satin, mesh }, q) {
  const n = q === 1 ? 9 : q < 0.5 ? 3 : 5, open = { closed: false, caps: false };
  const zs = range(0, 1, Math.max(8, Math.round(60 * q))).map((t) => lerp(FIN.z0, FIN.z1, t));
  const rows = zs.map((z) => finLoop(z, n, 0, LEAN(z)));
  // Its rear edge is drawn together and closed
  const last = rows.at(-1), end = (w, d) => last.map(([x, y, z]) => [x * w, y, z - d]);
  skin(shell, [...rows, end(0.75, 0.0035), end(0, 0.0050)].reverse(), { ...open, ao: (p, t, k) => 0.72 + 0.28 * smoothstep(0, 0.12, Math.min(k, 1 - k)) });
  // Rolled lip of the mouth, 13 mm thick, and the duct behind it
  const roll = q === 1 ? [[0, 0], [0.0012, 0.0036], [0.0038, 0.0060], [0.0068, 0.0066], [0.0098, 0.0056], [0.0122, 0.0030], [0.0130, -0.0010]] : [[0, 0], [0.0040, 0.0060], [0.0098, 0.0056], [0.0130, -0.0010]];
  skin(shell, roll.map(([i, d]) => finLoop(FIN.z0, n, i).map(([x, y, z]) => [x, y, z + d])), open);
  skin(satin, [0.001, 0.05, 0.13, 0.26].map((d) => finLoop(FIN.z0 - d, n, 0.013 + 0.03 * d)), { ...open, ao: (p) => 0.05 + 0.85 * smoothstep(-0.24, -0.03, p[2]) });
  const close = (part, deep, inset, ao) => { const loop = finLoop(FIN.z0 - deep, n, inset), y0 = roofAt(0, FIN.z0 - deep).y, c = part.vert(0, y0, FIN.z0 - deep, 0, 0, 1, 0, y0, ao), ids = loop.map((p) => part.vert(...p, 0, 0, 1, p[0], p[1], ao)); for (let k = 0; k < ids.length - 1; k++) part.tri(c, ids[k], ids[k + 1]); };
  close(black, 0.26, 0.020, 0.06);
  // Floor of the duct: the roof itself would shine in there
  skin(satin, (q < 0.5 ? [0.012, 0.13, 0.26] : [0.012, 0.05, 0.13, 0.26]).map((d) => range(-1, 1, q < 0.5 ? 4 : 8).map((f) => { const x = f * (base(FIN.z0 - d) - 0.014); return [x, roofAt(Math.abs(x), FIN.z0 - d).y + 0.0035, FIN.z0 - d]; })), { ...open, ao: (p) => 0.05 + 0.75 * smoothstep(-0.22, -0.03, p[2]) });
  if (q < 0.5) return;
  close(mesh, 0.150, 0.017, 0.7); // a screen that keeps leaves out
  // Two vanes stand in the mouth, thick in front, thin behind
  for (const x of [-0.052, 0.052]) {
    const y0 = roofAt(Math.abs(x), FIN.z0 - 0.02).y - 0.012, y1 = ridge(FIN.z0) - 0.008, foil = [[0.004, 0], [0, 0.0030], [-0.018, 0.0044], [-0.110, 0.0008], [-0.110, -0.0008], [-0.018, -0.0044], [0, -0.0030]];
    skin(carbon, [y0, y1].map((y) => foil.map(([d, w]) => [x * (1 + 0.8 * d) + w, y, FIN.z0 - 0.004 + d - 0.10 * (y1 - y)])), { ao: 0.8 });
  }
}

// ---------------------------------------------------------------- active wing
// One wide element with a flap between two end plates, held from above by two necks that come out
// of sockets in the deck. With speed the necks rise 50 mm; under braking the wing tips up about
// the pins at their ends. lift, tilt: 0 to 1
export const WING = { x: 0.345, y: 1.262, z: -1.925, half: 0.985, rise: 0.050 };
const RAKE = V(0, 0.930, 0.368); // the way in which the necks rise
export function moveWing(bones, lift, tilt) {
  const d = lift * WING.rise;
  bones[BONE.extra].makeTranslation(0, RAKE.y * d, RAKE.z * d);
  bones[BONE.wing].makeRotationX(lift * 0.05 + tilt * 0.42).setPosition(0, WING.y + RAKE.y * d, WING.z + RAKE.z * d);
}
// Front and rear edge [y, z] at f, 0 in the middle and 1 at the tip, of the main plane and the flap
const droop = (f) => -0.028 * smoothstep(0.35, 1, f), swell = (f) => 0.028 * f * f;
export const wingAt = (f) => ({ le: [1.236 + droop(f), -1.812], te: [1.244 + droop(f), -2.140 + swell(f)], thick: 0.029 });
export const flapAt = (f) => ({ le: [1.2525 + droop(f), -2.126 + swell(f)], te: [1.292 + droop(f), -2.262 + swell(f)], thick: 0.0145 });
// Middle line of a neck: [y, z, width], out of the deck, round the front edge, down to the pin
export const NECK = [[0.830, -1.985, 0.100], [0.905, -1.955, 0.096], [1.000, -1.900, 0.076], [1.100, -1.840, 0.060], [1.190, -1.796, 0.052], [1.243, -1.780, 0.047], [1.273, -1.797, 0.043], [1.2835, -1.836, 0.039], [1.2780, -1.884, 0.034], [WING.y + 0.001, WING.z - 0.006, 0.021]];
export function buildWing({ carbon, satin, stripe, darkMetal }, q, neck) {
  const n = some(q), { x, y, z, half } = WING, local = ([a, b]) => [a - y, b - z];
  for (const [at, m] of [[wingAt, q === 1 ? 11 : q < 0.5 ? 3 : 6], [flapAt, q === 1 ? 8 : q < 0.5 ? 2 : 5]]) {
    wing(carbon, (t) => { const s = lerp(-1, 1, t), w = at(Math.abs(s)); return { x: s * half, le: local(w.le), te: local(w.te), thick: w.thick }; }, n(44), m, { caps: false });
  }
  // Painted strip that stands on the rear edge of the flap
  skin(stripe, range(-1, 1, n(44)).map((s) => { const [a, b] = local(flapAt(Math.abs(s)).te); return [[s * half, a - 0.0012, b + 0.0045], [s * half, a + 0.0062, b + 0.0010], [s * half, a + 0.0062, b - 0.0012], [s * half, a - 0.0030, b - 0.0014]].reverse(); }), { caps: false });
  for (const s of [-1, 1]) {
    // End plate: runs out forward to a point, a step in its lower edge
    slab(satin, [[-1.775, 1.196, 0.008], [-1.780, 1.222, 0.012], [-2.262, 1.297, 0.012], [-2.290, 1.294, 0.012], [-2.268, 1.166, 0.022], [-2.110, 1.166, 0.030], [-2.030, 1.182, 0.040]].map(([a, b, r]) => [-(a - z), b - y, q < 0.5 ? 0 : r]), new THREE.Matrix4().makeBasis(V(0, 0, -1), V(0, 1, 0), V(1, 0, 0)).setPosition(s * (half + 0.004), 0, 0), 0.0085, 0.002);
    if (q >= 0.5) {
      // Saddle on the wing with the pin through it, and the rod that tips the wing
      slab(darkMetal, [[-0.048, -0.0165, 0.004], [-0.018, 0.0135, 0.012], [0.018, 0.0135, 0.012], [0.070, -0.0150, 0.004]], new THREE.Matrix4().makeBasis(V(0, 0, -1), V(0, 1, 0), V(1, 0, 0)).setPosition(s * x, 0, 0), 0.030, 0.002);
      const pin = new Part(); lathe(pin, [[-0.0205, 0.0004], [-0.0205, 0.0065], [-0.019, 0.0078], [0.019, 0.0078], [0.0205, 0.0065], [0.0205, 0.0004]], q === 1 ? 14 : 8); transformInto(satin, pin, place(s * x, 0, 0));
    }
  }
  const line = new THREE.CatmullRomCurve3(NECK.map(([a, b]) => V(0, a, b))), wide = curve(NECK.map((p, k) => [k / (NECK.length - 1), p[2]]));
  const section = q < 0.5 ? [[0.5, 0], [0, 0.5], [-0.5, 0], [0, -0.5]] : [[0.5, 0], [0.42, 0.28], [0.2, 0.47], [-0.1, 0.45], [-0.4, 0.22], [-0.5, 0], [-0.4, -0.22], [-0.1, -0.45], [0.2, -0.47], [0.42, -0.28]];
  for (const s of [-1, 1]) loft(neck.darkMetal, section, range(0, 1, q === 1 ? 34 : n(24)).map((t) => { const o = line.getPoint(t), d = line.getTangent(t); o.x = s * x; return { o, x: V(0, d.z, -d.y), y: V(-1, 0, 0), sx: wide(t), sy: 0.0165 }; }));
}
// Socket in the deck round the foot of each neck: a plate with four bolts and a raised collar
export function buildSockets({ gloss, black, darkMetal }, q) {
  const z = -1.958, p = deckAt(WING.x, z, pt()), up = V(p.nx, p.ny, p.nz), a = V(0, 0, -1).addScaledVector(up, up.z).normalize(), side = V().crossVectors(up, a), at = (h) => new THREE.Matrix4().makeBasis(a, V().crossVectors(up, a), up).setPosition(p.x + up.x * h, p.y + up.y * h, p.z + up.z * h);
  const oval = (l, w) => [[-l, -w * 0.7, 0.012], [-l * 0.8, -w, 0.012], [l * 0.8, -w, 0.012], [l, -w * 0.7, 0.012], [l, w * 0.7, 0.012], [l * 0.8, w, 0.012], [-l * 0.8, w, 0.012], [-l, w * 0.7, 0.012]];
  slab(gloss, oval(0.092, 0.030), at(0.001), 0.007, 0.002);
  slab(black, oval(0.064, 0.0145), at(0.006), 0.010, 0.002, 0.7);
  if (q === 1) for (const s of [-1, 1]) for (const t of [-1, 1]) { const g = new Part(); lathe(g, [[0, 0.0048], [0.0028, 0.0048], [0.0038, 0.0038], [0.0038, 0.0004]], 6); transformInto(darkMetal, g, new THREE.Matrix4().makeBasis(up, side, V().crossVectors(up, side)).setPosition(V(p.x, p.y, p.z).addScaledVector(up, 0.0045).addScaledVector(a, s * 0.077).addScaledVector(side, t * 0.017))); }
}

// ---------------------------------------------------------------- mirrors
// A flat blade grows out of the belt and carries a slim wedge: tall and thin at its outer end,
// deeper towards the car. at the middle of the glass; w: half its width
export const MIRROR = { x: 0.978, y: 0.896, z: 0.612, w: 0.116, h: 0.031, arm: [[0.795, 0.780], [0.905, 0.868]] };
export function buildMirror({ gloss, satin, carbon, mirror, indicator }, q) {
  const { x, y, z, w } = MIRROR, yaw = 0.13, X = V(Math.cos(yaw), 0, -Math.sin(yaw)), B = V(-Math.sin(yaw), 0, -Math.cos(yaw)); // outwards, backwards
  const at = (a, b, c) => V(x, y, z).addScaledVector(X, a).addScaledVector(B, c).setY(y + b), arr = (...p) => at(...p).toArray();
  const high = (a) => lerp(0.050, 0.066, (a / w + 1) / 2), deep = (a) => lerp(0.082, 0.040, (a / w + 1) / 2);
  // Section on a unit square: c from the glass (0) to the nose (-1), b up. The faces are flat, the edges round
  const cut = outline([[0, 0.5, 0.05], [0, -0.5, 0.05], [-0.42, -0.46, 0.10], [-0.92, -0.16, 0.06], [-1, 0.04, 0.03], [-0.72, 0.30, 0.10], [-0.22, 0.50, 0.10]].reverse()).points.filter((_, k) => q === 1 || k % 2 === 0);
  const ends = [[-1.004, 0.02], [-1.003, 0.26], [-1, 0.50], [-0.992, 0.72], [-0.975, 0.88], [-0.945, 0.97], [-0.90, 1]];
  const stations = [...ends, ...range(-0.82, 0.86, q === 1 ? 7 : 4).map((t) => [t, 1]), [0.945, 1], [0.972, 0.965], [0.988, 0.89], [0.997, 0.77], [1.001, 0.56], [1.004, 0.28], [1.005, 0.02]];
  skin(gloss, stations.map(([t, k]) => { const a = t * w, h = high(a) * k, d = deep(a) * (0.7 + 0.3 * k); return cut.map(([c, b]) => arr(a, b * h, c * d)); }), { caps: false });
  // Rim round the glass, standing 3 mm proud of it
  const face = outline([[-w * 0.985, -0.024, 0.012], [w * 0.985, -0.032, 0.014], [w * 0.985, 0.032, 0.014], [-w * 0.985, 0.024, 0.012]]).points, shrink = (d) => face.map(([a, b]) => [a - Math.sign(a) * d, b - Math.sign(b) * d]);
  skin(satin, [[0, -0.002], [0.0006, 0.0034], [0.0030, 0.0034], [0.0036, 0.0006]].map(([d, c]) => shrink(d).map(([a, b]) => arr(a, b, c))), { caps: false });
  // Convex glass, turned up a little so that the horizon crosses it
  const glass = ([a, b]) => { const p = at(a, b, 0.0012), m = V(-0.10 + 0.11 * (a / w), 0.055 + 0.115 * (b / 0.032), -1).normalize(); return mirror.vert(p.x, p.y, p.z, m.x, m.y, m.z); };
  const mid = glass([0, 0]), ring = shrink(0.0034).map(glass);
  ring.forEach((a, k) => mirror.tri(mid, ring[(k + 1) % ring.length], a));
  // Repeater along the outer half of the nose
  tube(indicator, range(0.02, 0.90, 8).map((t) => at(t * w, 0.04 * high(t * w), -deep(t * w) - 0.0004)), 0.0024, 6);
  // Arm: a flat blade, broad where it leaves the body
  const foot = onTop(0.796, 0.770, pt()), from = V(foot.x - 0.006, foot.y - 0.030, 0.780), to = at(-w * 0.62, -0.020, -0.040), over = V(lerp(from.x, to.x, 0.34), lerp(from.y, to.y, 0.66), 0.705), path = new THREE.QuadraticBezierCurve3(from, over, to), flat = [[0.5, 0], [0.40, 0.36], [0.10, 0.5], [-0.32, 0.34], [-0.5, 0], [-0.32, -0.34], [0.10, -0.5], [0.40, -0.36]];
  loft(carbon, flat, range(0, 1, q === 1 ? 12 : 6).map((t) => { const o = path.getPoint(t), d = path.getTangent(t), s = V(0, 0, 1).addScaledVector(d, -d.z).normalize(); return { o, x: s, y: V().crossVectors(d, s), sx: lerp(0.094, 0.052, smoothstep(0, 0.45, t)), sy: lerp(0.0125, 0.0085, smoothstep(0, 0.4, t)) }; }), { caps: false });
}

// ---------------------------------------------------------------- wiper
// A single one. At rest it lies on the dark band at the foot of the screen, its blade reaching
// from side to side, the arm below it. on(x, up, lift): a place on the glass above the bonnet
const foot = (x) => { let lo = 0.5, hi = 1.3; for (let k = 0; k < 20; k++) { const m = (lo + hi) / 2; if (roofAt(Math.abs(x), m).y > onTop(Math.abs(x), m, deck).y) lo = m; else hi = m; } return lo; };
const on = (x, up, lift) => { const p = roofAt(Math.abs(x), foot(x) - up); return { o: V(x + Math.sign(x) * p.nx * lift, p.y + p.ny * lift, p.z + p.nz * lift), up: V(Math.sign(x) * p.nx, p.ny, p.nz) }; };
export function buildWiper({ rubber, gloss, satin }, q) {
  const n = q === 1 ? 22 : 12, hub = -0.33, mid = 0.055, reach = 0.42;
  const frames = (list, size) => list.map(({ o, up }, k) => { const t = V().subVectors(list[Math.min(k + 1, list.length - 1)].o, list[Math.max(k - 1, 0)].o).normalize(), y = up.addScaledVector(t, -up.dot(t)).normalize(); return { o, x: V().crossVectors(y, t), y, ...size(k / (list.length - 1)) }; });
  const blade = range(-1, 1, n).map((f) => on(mid + f * reach, 0.042 + 0.010 * f, 0)), slim = (t) => { const s = 0.55 + 0.45 * Math.min(1, 6 * Math.min(t, 1 - t)); return { sx: s, sy: s }; };
  loft(rubber, [[-0.0018, 0], [0.0018, 0], [0.0030, 0.0085], [-0.0030, 0.0085]], frames(blade, slim), { hard: true });
  // Its carrier is a small wing that the wind presses down
  loft(satin, [[-0.0100, 0.0075], [0.0080, 0.0075], [0.0062, 0.0110], [0.0010, 0.0135], [-0.0045, 0.0190], [-0.0070, 0.0195]], frames(range(-1, 1, n).map((f) => on(mid + f * reach * 0.985, 0.042 + 0.010 * f, 0)), slim), {});
  const arm = range(0, 1, q === 1 ? 14 : 8).map((t) => on(lerp(hub, mid, t), lerp(0.017, 0.040, smoothstep(0.25, 1, t)), 0.013 + 0.012 * smoothstep(0, 0.5, t)));
  loft(gloss, rectSection(1, 1, 0.3, q === 1 ? 2 : 1), frames(arm, (t) => ({ sx: lerp(0.020, 0.010, smoothstep(0, 0.7, t)), sy: lerp(0.0085, 0.0055, t) })), {});
  const { o, up } = on(hub, 0.017, -0.002), side = V().crossVectors(up, V(1, 0, 0)).normalize(), cap = new Part();
  lathe(cap, [[0, 0.0155], [0.015, 0.0150], [0.0185, 0.0120], [0.0195, 0.0004]], q === 1 ? 20 : 10);
  transformInto(gloss, cap, new THREE.Matrix4().makeBasis(up, side, V().crossVectors(up, side)).setPosition(o));
}

// ---------------------------------------------------------------- number plate
export const PLATE_AT = { y: 0.5145, z: -2.171, tilt: 0.05 };
export function buildPlateHolder({ satin, gloss, darkMetal }, q) {
  const { y, z } = PLATE_AT, m = new THREE.Matrix4().makeBasis(V(-1, 0, 0), V(0, 1, 0), V(0, 0, -1)).setPosition(0, y, z + 0.010);
  slab(satin, [[-0.186, -0.080, 0.012], [0.186, -0.080, 0.012], [0.180, 0.089, 0.012], [-0.180, 0.089, 0.012]], m, 0.009, 0.002);
  for (const s of [-1, 1]) {
    box(darkMetal, 0.020, 0.050, 0.090, place(s * 0.120, y + 0.030, z + 0.055), 0.003, 0.6);  // stays to the back wall
    box(gloss, 0.046, 0.012, 0.020, place(s * 0.085, y + 0.0905, z - 0.012), 0.003);           // lamps that light it, under the blade
  }
}

// All of it. `half` gets mirrored, `one` not; `wing` and `neck` move (moveWing)
export function buildDetails(half, one, wing, q, neck) {
  buildFin(one, q);
  buildMirror(half, q);
  buildWiper(one, q);
  buildPlate(one.plate, one.gloss, PLATE_AT);
  buildPlateHolder(one, q);
  buildSockets(half, q);
  buildWing(wing, q, neck);
}
