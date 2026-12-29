// What shows through the narrow window over the spine of the Oroshi: a V8 whose two turbos
// sit side by side between the banks, their pipes, a heat shield behind them, a strut brace.
import * as THREE from 'three';
import { lerp, smoothstep } from '../../../core/math.js';
import { box, lathe, loft, ngon, Part, place, rectSection, skin, transformInto, tube } from '../../exterior/mesher.js';
import { pt } from '../../exterior/shape.js';
import { spineHalf } from './body.js';
import { canopyAt } from './surface.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const range = (a, b, n) => Array.from({ length: n + 1 }, (_, k) => a + ((b - a) * k) / n);
const o = pt(), top = (z) => canopyAt(0, z, o).y;
const FRONT = -0.555, BACK = -1.70, BED = 0.64;

// The bay, always there; without it one would look out through the roof
function buildBay(black, q) {
  const rows = range(FRONT, BACK, Math.round(14 * q) + 2).map((z) => {
    let lo = 0, hi = 3; const w = spineHalf(z);
    for (let k = 0; k < 18; k++) { const m = (lo + hi) / 2; if (canopyAt(m, z, o).x < w) lo = m; else hi = m; }
    const row = range(lo, 4.6, 5).map((u) => { canopyAt(u, z, o); return [Math.max(o.x - o.nx * 0.028, 0), o.y - o.ny * 0.028, z]; }), [x] = row.at(-1);
    return [...row, [x * 0.98, 0.74, z], [x * 0.94, BED, z], [0, BED, z]];
  });
  skin(black, rows, { closed: false, caps: false, ao: 0.22 });
  for (const [r, s] of [[rows[0], 1], [rows.at(-1), -1]]) {
    const ids = r.map((p) => black.vert(...p, 0, 0, -s, 0, 0, 0.25)), mid = black.vert(0, 0.85, r[0][2], 0, 0, -s, 0, 0, 0.25);
    for (let k = 1; k < ids.length; k++) if (s > 0) black.tri(mid, ids[k - 1], ids[k]); else black.tri(mid, ids[k], ids[k - 1]);
  }
}

const bolt = (part, x, y, z, r = 0.006) => loft(part, ngon(6, r), [0, r].map((h) => ({ o: V(x, y + h, z), x: V(0, 0, 1), y: V(1, 0, 0) })), { flat: true });

export function buildEngineBay({ cast, wrinkle, brushed, darkMetal, anodised, rubber, carbon, titanium, gloss }, { black }, q = 1) {
  const fine = q === 1, n = (k) => Math.max(4, Math.round(k * q));
  buildBay(black, q);
  // Block between the banks, and a cover over the valley with its rail of injectors
  box(cast, 0.40, 0.16, 0.52, place(0, 0.80, -0.93), 0.010, 0.35);
  const valley = range(-0.70, -1.09, 4);
  loft(darkMetal, rectSection(0.100, 0.030, 0.008, 2), valley.map((z) => ({ o: V(0, top(z) - 0.150, z), x: V(1, 0, 0), y: V(0, 1, 0) })), { ao: 0.7 });
  tube(anodised, valley.map((z) => V(0.030, top(z) - 0.122, z)), 0.0075, n(9));
  for (const z of range(-0.74, -1.06, 3)) {
    bolt(darkMetal, 0.030, top(z) - 0.116, z, 0.010);
    tube(brushed, [V(0.060, top(z) - 0.120, z), V(0.092, top(z) - 0.105, z)], 0.017, n(12), { ao: 0.8 });
  }
  // A plenum over each bank: long, ribbed, with a machined lid
  const plenum = range(-0.665, -1.125, n(30)).map((z, k, all) => {
    const t = k / (all.length - 1), end = Math.min(1, 0.5 + smoothstep(0, 0.10, t) * 0.5, 0.45 + smoothstep(1, 0.86, t) * 0.55), rib = fine && t > 0.1 && t < 0.88 ? 1 + 0.030 * Math.max(0, Math.cos(t * 9 * Math.PI * 2)) : 1;
    return { o: V(0.140, top(z) - 0.118, z), x: V(1, -0.22, 0).normalize(), y: V(0.22, 1, 0).normalize(), sx: end * rib, sy: end * rib };
  });
  loft(wrinkle, rectSection(0.110, 0.084, 0.032, fine ? 4 : 2), plenum);
  loft(brushed, rectSection(0.034, 0.006, 0.002, 1), [-0.72, -1.06].map((z) => ({ o: V(0.150, top(z) - 0.0745, z), x: V(1, -0.22, 0).normalize(), y: V(0.22, 1, 0).normalize() })), { ao: 0.9 });
  if (fine) for (const z of [-0.74, -0.89, -1.04]) bolt(darkMetal, 0.150, top(z) - 0.0715, z, 0.0055);

  // Turbos: a snail that grows as it winds, its mouth towards the window and backwards
  const T = V(0.074, top(-1.235) - 0.128, -1.235), axis = V(0.10, 0.72, -0.69).normalize(), side = V(1, 0, 0).addScaledVector(axis, -axis.x).normalize(), up = V().crossVectors(axis, side);
  const spin = (a, r, d = 0) => T.clone().addScaledVector(side, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).addScaledVector(axis, d);
  const snail = range(0, 1, n(26)).map((f) => spin(2.3 - f * 5.4, lerp(0.034, 0.046, f)));
  const out = snail.at(-1).clone().sub(snail.at(-2)).normalize();
  tube(cast, [...snail, snail.at(-1).clone().addScaledVector(out, 0.030)], (t) => lerp(0.010, 0.0215, t), n(12), { up: axis });
  const turn = new THREE.Matrix4().makeBasis(axis, side, up).setPosition(T), wheel = new Part();
  lathe(wheel, [[-0.016, 0.040], [0.012, 0.036], [0.030, 0.031], [0.040, 0.0315], [0.043, 0.0295], [0.040, 0.0270], [0.014, 0.0225]], n(30), { flip: true });
  transformInto(brushed, wheel, turn);
  const dark = new Part();
  lathe(dark, [[0.014, 0.0225], [0.013, 0.002]], n(20), { flip: true, ao: 0.12 });
  lathe(dark, [[0.013, 0.008], [0.024, 0.005], [0.027, 0.001]], 10, { flip: true, ao: 0.9 });
  transformInto(darkMetal, dark, turn);
  if (fine) for (let k = 0; k < 9; k++) {
    const a = (k / 9) * Math.PI * 2, p = [spin(a, 0.005, 0.022), spin(a + 0.35, 0.021, 0.018), spin(a + 0.55, 0.021, 0.013), spin(a + 0.1, 0.006, 0.013)].map((c) => brushed.vert(c.x, c.y, c.z, ...axis.toArray(), 0, 0, 0.7));
    brushed.quad(p[0], p[1], p[2], p[3]); brushed.quad(p[3], p[2], p[1], p[0]);
  }
  // Pressed air goes forward into the plenum, through a rubber joint with two clamps
  const from = snail.at(-1).clone().addScaledVector(out, 0.026), to = V(0.140, top(-1.12) - 0.120, -1.112), mid = from.clone().lerp(to, 0.5).add(V(0.018, 0.006, 0));
  tube(brushed, new THREE.CatmullRomCurve3([from, mid, to]).getPoints(n(8)), 0.0205, n(14));
  tube(rubber, [from.clone().lerp(mid, 0.10), from.clone().lerp(mid, 0.75)], 0.0245, n(14));
  for (const f of [0.18, 0.66]) tube(darkMetal, [from.clone().lerp(mid, f), from.clone().lerp(mid, f + 0.10)], 0.0258, n(14));
  // Heat shields: one pressed sheet over the hot side of each turbo, one behind over the pipes
  const sheet = range(-1.300, -1.630, n(34)).map((z, k) => { const w = 0.115, y = top(z) - 0.150 + (fine && k % 4 < 2 ? 0.0035 : 0); return range(0, 1, 5).map((f) => [w * f, y - 0.055 * f ** 3, z]); });
  skin(titanium, sheet.map((r) => [...r]), { closed: false, caps: false, ao: 0.9 });
  tube(titanium, [V(0.150, T.y - 0.020, -1.250), V(0.178, T.y - 0.050, -1.33), V(0.172, T.y - 0.105, -1.46), V(0.150, 0.72, -1.66)], 0.033, n(16), { ao: 0.7 });
  if (fine) for (const [x, z] of [[0.085, -1.32], [0.080, -1.46], [0.070, -1.60]]) bolt(darkMetal, x, top(z) - 0.170, z, 0.006);
  // Brace: two carbon tubes from the bulkhead to the towers, a machined knot where they meet
  const knot = V(0, top(-0.640) - 0.062, -0.640), tower = V(0.300, 0.905, -1.330), way = tower.clone().sub(knot).normalize(), start = knot.clone().addScaledVector(way, 0.045);
  tube(carbon, [start, tower], 0.0115, n(14));
  tube(anodised, [knot.clone().addScaledVector(way, 0.020), knot.clone().addScaledVector(way, 0.064)], 0.0145, n(14));
  box(anodised, 0.075, 0.018, 0.050, place(0, knot.y, knot.z), 0.005);
  tube(carbon, [V(0, top(-1.175) - 0.066, -1.175), V(0.200, top(-1.175) - 0.105, -1.175)], 0.0095, n(12));
  // Oil filler
  const cap = new Part();
  lathe(cap, [[0, 0.020], [0.012, 0.020], [0.015, 0.017], [0.015, 0.001]], n(18), { flip: true });
  transformInto(gloss, cap, new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(0, top(-0.83) - 0.134, -0.83));
}
