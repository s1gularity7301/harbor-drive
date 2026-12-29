// Lamps as simple shapes. Ahead a slim slash drawn back over the wing: one thin line of
// light along its upper edge, three small projectors under it. Behind, hooks round the
// corners of the tail. The painted talons of the mouth stand here too.
import * as THREE from 'three';
import { lerp, smoothstep } from '../../../core/math.js';
import { box, lathe, loft, Part, place, rectSection, skin, transformInto } from '../../exterior/mesher.js';
import { BADGE, buildBadge } from '../../exterior/pieces.js';
import { pt } from '../../exterior/shape.js';
import { edgeAt, F, frame, lampDeep, lowAo, range } from './body.js';
import { RAIN } from './structure.js';
import { beltAt, curve, NU, onTop, ROW } from './surface.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const Z = V(0, 0, 1);
// Point of the nose by what is seen from ahead, `deep` below the skin
export function onFace(x, y, deep = 0) {
  let u = ROW.crease + 1, v = 9;
  const p = pt(), a = pt(), b = pt(), e = 0.01;
  for (let k = 0; k < 40; k++) {
    beltAt(u, v, p); beltAt(u + e, v, a); beltAt(u, v + e, b);
    const xu = (a.x - p.x) / e, yu = (a.y - p.y) / e, xv = (b.x - p.x) / e, yv = (b.y - p.y) / e, dx = x - p.x, dy = y - p.y, d = xu * yv - xv * yu || 1e-6;
    u = Math.min(NU - 1, Math.max(ROW.crest, u + Math.max(-0.5, Math.min(0.5, (dx * yv - dy * xv) / d)))); v = Math.min(16, Math.max(0, v + Math.max(-1, Math.min(1, (dy * xu - dx * yu) / d))));
  }
  return V(p.x - p.nx * deep, p.y - p.ny * deep, p.z - p.nz * deep);
}
function rod(part, pts, w, h, up, steps, opts) {
  loft(part, rectSection(w, h, Math.min(w, h) * 0.38, steps), pts.map((o, k) => {
    const t = V().subVectors(pts[Math.min(k + 1, pts.length - 1)], pts[Math.max(k - 1, 0)]).normalize(), y = up.clone().addScaledVector(t, -up.dot(t)).normalize();
    return { o, x: V().crossVectors(y, t), y };
  }), opts);
}
// Upper edge of the lamp
export const brow = curve([[0.440, 0.526], [0.620, 0.576], [0.840, 0.681], [0.948, 0.775]]);

// What the other tiers build too: projectors and ends of the line of light by x, bars of the
// tail from inside to outside [x, y, z], and the hook, t from 0 at the deck to 1
export const EYES = [0.655, 0.735, 0.812], LINE = [0.458, 0.938], TURN = [0.862, 0.944];
export const BRAKE = [[0.440, 0.814, -2.108], [0.690, 0.806, -2.118]], REVERSE = [[0.440, 0.790, -2.104], [0.545, 0.787, -2.108]], TURN_REAR = [[0.561, 0.7865, -2.109], [0.690, 0.782, -2.114]];
const hookLine = (d, deep) => new THREE.CatmullRomCurve3([4.6, 5.4, 6.2, 7.3, 9.0, 10.9, 12.0, 13.0, 13.9].map((u) => { const p = frame(u, deep); return p.addScaledVector(V(0.45, 0.62, p.z).sub(p).setZ(0).normalize(), d); }));
const HOOK = hookLine(0.014, 0.004);
export const hookAt = (t) => HOOK.getPoint(t);
// Strokes inside it, from the outer to the inner end
export const FEATHERS = 16;
const quill = hookLine(0.029, 0.012);
export const feather = (k) => {
  const f = k / (FEATHERS - 1), t = lerp(0.09, 0.80, f), o = quill.getPoint(t), d = V(0.45, 0.62, o.z).sub(o).setZ(0).normalize().multiplyScalar(0.75).addScaledVector(quill.getTangent(t), 0.66).normalize();
  return [o, o.clone().addScaledVector(d, lerp(0.046, 0.026, f)).add(V(0, 0, 0.012))];
};
// Lower edge of the front lamp
export const lid = curve([[0.500, 0.506], [0.680, 0.546], [0.870, 0.636], [0.958, 0.735]]);

// Talons: they grow out of the nose between lamp and mouth, sweep down and run outwards into the
// cheek, parallel to the splitter, with a ridge. One section of them, t from 0 at the nose to 1
const LOW = [[0.256, 0.404], [0.340, 0.376], [0.430, 0.322], [0.520, 0.285], [0.620, 0.273], [0.760, 0.279], [0.903, 0.298]];
const TOP = [[0.392, 0.462], [0.450, 0.432], [0.515, 0.388], [0.590, 0.352], [0.670, 0.337], [0.780, 0.339], [0.903, 0.351]];
const [lowX, lowY, topX, topY] = [LOW, TOP].flatMap((list) => [0, 1].map((a) => curve(list.map((p, k) => [k / 6, p[a]]))));
export const talonLoop = (t) => {
  const h = 0.018 * smoothstep(0, 0.42, t) * (1 - smoothstep(0.58, 0.95, t)), sunk = 0.0004 - 0.10 * Math.max(0, t - 0.95), on = (f, up) => onFace(lerp(lowX(t), topX(t), f), lerp(lowY(t), topY(t), f), -up - sunk).toArray(); // (its end dives into the cheek)
  return [on(0.98, -0.014), on(1, -0.001 + 0.1 * h), on(0.98, 0.2 * h), on(0.62, h * 0.93), on(0.56, h), on(0.50, h * 0.93), on(0.02, 0.2 * h), on(0, -0.001 + 0.1 * h), on(0.02, -0.014)];
};

export function buildLamps({ gloss, black, darkMetal, drl, low, indicator, tail, tailEnd, brake, reverse, lens, shell }, one, { belt }, q) {
  const n = (k) => Math.max(3, Math.round(k * q));
  // ------------------------------------------------ front
  belt.panel([[F.lamp, 1, 0.001]], lens, { offset: -0.0025, edges: false });
  // Back of the housing: every column goes in along one direction, or it would fold over
  skin(gloss, range(0.42, 0.975, n(26)).map((x) => {
    const y = (t) => lerp(lid(x), brow(x), t) + (t - 0.5) * 0.03, d = V().subVectors(onFace(x, y(0.5), lampDeep(x)), onFace(x, y(0.5)));
    return [1.02, 0.5, -0.02].map((t) => onFace(x, y(t)).add(d).toArray());
  }), { closed: false, caps: false, ao: 0.1 });
  const along = (list, y, deep) => list.map((x) => onFace(x, y(x), deep));
  rod(drl, along(range(...LINE, n(34)), (x) => brow(x) - 0.0095, 0.010), 0.008, 0.0080, V(0, 1, 0), 2);
  rod(gloss, along(range(LINE[0] - 0.006, LINE[1] + 0.004, n(30)), (x) => brow(x) - 0.0085, 0.027), 0.026, 0.0105, V(0, 1, 0), 1, { ao: 0.7 });
  rod(indicator, along(range(...TURN, n(8)), (x) => lid(x) + 0.0085, 0.014), 0.006, 0.0055, V(0, 1, 0), 1);
  // Projectors, turned halfway from the skin to the road, each in its own dark barrel
  const facing = (x, y, deep) => { const o = onFace(x, y, deep), f = V().subVectors(onFace(x, y), o).normalize().add(V(0, 0, 0.8)).normalize(), side = V().crossVectors(f, V(0, 1, 0)).normalize(); return new THREE.Matrix4().makeBasis(f, V().crossVectors(side, f), side).setPosition(o); };
  const put = (part, profile, m, k, opts) => { const g = new Part(); lathe(g, profile, n(k), opts); transformInto(part, g, m); };
  for (const x of EYES) {
    const r = 0.0112, m = facing(x, lerp(brow(x), lid(x), 0.60), 0.019);
    put(darkMetal, [[-0.024, r * 1.34], [0.003, r * 1.34], [0.0055, r * 1.22], [0.0035, r * 1.05], [-0.004, r]], m, 26, { ao: 0.9 });
    put(low, [[-0.004, r], [0.0015, r * 0.86], [0.0045, r * 0.55], [0.0058, r * 0.02]], m, 22);
  }
  // Ribs on the floor of the housing
  if (q === 1) for (const x of range(0.500, 0.930, 24)) if (EYES.every((e) => Math.abs(e - x) > 0.018)) {
    const [a, b] = [0.42, 0.88].map((t) => onFace(x + 0.008 * t, lerp(brow(x), lid(x), t), 0.036));
    rod(darkMetal, [a, b], 0.003, 0.014, V().subVectors(onFace(x, lerp(brow(x), lid(x), 0.6)), onFace(x, lerp(brow(x), lid(x), 0.6), 0.01)).normalize(), 1, { ao: 0.6 });
  }
  skin(shell, [...range(0, 0.95, n(42)), 1].map(talonLoop), { closed: false, caps: false, ao: (p, t) => lerp(0.97, lowAo(p[1]), smoothstep(0.35, 0.90, t)) });

  // ------------------------------------------------ rear
  // A hook along the painted edge of the tail, from the deck round the corner, and inside it
  // short strokes like the flight feathers of a wing
  const ts = range(0, 1, n(38));
  rod(tailEnd, ts.map(hookAt), 0.011, 0.014, Z, 2);
  rod(gloss, ts.map((t) => hookAt(t).add(V(0, 0, 0.022))), 0.019, 0.036, Z, 1, { ao: 0.6 });
  for (let k = 0; k < FEATHERS; k++) {
    const pts = feather(k);
    rod(tail, pts, 0.0042, 0.007, Z, 1);
    rod(black, pts.map((p) => p.clone().add(V(0, 0, 0.018))), 0.0075, 0.030, Z, 1, { ao: 0.6 });
  }
  for (const [part, bar] of [[brake, BRAKE], [reverse, REVERSE], [indicator, TURN_REAR]]) {
    const pts = range(0, 1, 3).map((t) => V(...bar[0]).lerp(V(...bar[1]), t));
    rod(part, pts, 0.0085, 0.009, Z, 1);
    rod(gloss, pts.map((p) => p.clone().add(V(0, 0, 0.022))), 0.0135, 0.038, Z, 1, { ao: 0.6 });
  }
  // Rain light under the number plate
  box(one.tail, 0.112, 0.014, 0.008, place(0, RAIN.y, RAIN.z), 0.003);
}

// Emblem on the tip of the bonnet, name in the painted edge of the tail
export function buildBadges({ badge }) {
  buildBadge(badge, [6, 6], (a, b) => { const x = lerp(-0.029, 0.029, a), p = onTop(Math.abs(x), lerp(2.284, 2.226, b), pt()); return { ...p, x, nx: x < 0 ? -p.nx : p.nx }; }, BADGE.mark);
  buildBadge(badge, [12, 1], (a, b) => { const x = lerp(0.105, -0.105, a), y = lerp(0.8645, 0.8885, b), e = edgeAt(0, 1).p, i = frame(0); return { x, y, z: lerp(i.z, e.z, (y - i.y) / (e.y - i.y)) - 0.0085, nx: 0, ny: 0, nz: -1 }; }, BADGE.model(5));
}
