// Door mirrors, tail pipes, the blade that lifts out of the rear edge of the deck.
import * as THREE from 'three';
import { lerp, smoothstep } from '../../../core/math.js';
import { loft, outline, Part, place, transformInto } from '../../exterior/mesher.js';
import { BONE } from '../../exterior/rig.js';
import { F } from './body.js';
import { bar, LID, sheet, solid } from './structure.js';
import { topY, track } from './surface.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const PLATE_AT = { y: 0.490, z: -2.122, tilt: 0.04 };

// ---------------------------------------------------------------- mirrors
// A dark wedge folded like the car, on a flat arm that grows out of the shoulder. Sections from
// the inner end to the tip: x, height of the middle, z of the glass, length, height
const POD = [[0.858, 0.886, 0.668, 0.060, 0.040], [0.880, 0.890, 0.660, 0.098, 0.066], [0.998, 0.902, 0.640, 0.094, 0.071], [1.050, 0.912, 0.628, 0.054, 0.036]];
export function buildMirrors({ gloss, carbon, mirror, indicator }) {
  // Seen from outside: glass at the back, then two faces that meet in a sharp nose
  const ring = ([x, y, z, l, h]) => [[0.002, -0.46], [-0.002, -0.38], [-0.002, 0.40], [0.002, 0.48], [0.26 * l, 0.50], [0.78 * l, 0.22], [l, 0.02], [0.92 * l, -0.12], [0.30 * l, -0.50]].map(([a, b]) => [x, y + b * h, z + a]);
  solid(gloss, POD.map(ring));
  // Turned towards the driver and up a little, so that the horizon crosses it
  const along = (c) => track(POD.map((p) => [p[0], p[c]])), [mid, back, high] = [1, 2, 4].map(along);
  const rows = [[0.867, 0.80], [0.874, 1], [0.900, 1], [0.950, 1], [0.995, 1], [1.022, 1], [1.034, 0.80]].map(([x, f], k) => [1, -1].map((s) => {
    const n = V(-0.16 + 0.027 * k, 0.055 - 0.115 * s, -1).normalize();
    return mirror.vert(x, mid(x) + 0.001 + s * high(x) * 0.34 * f, back(x) - 0.0032, n.x, n.y, n.z);
  }));
  for (let k = 1; k < rows.length; k++) mirror.quad(rows[k - 1][0], rows[k][0], rows[k][1], rows[k - 1][1]);
  // Repeater along the nose
  const nose = ([x, y, z, l, h]) => [x, y + 0.02 * h, z + l + 0.0006];
  bar(indicator, [[0.0012, -0.0016], [0.0012, 0.0016], [-0.004, 0.0040], [-0.004, -0.0034]], [nose(POD[2].map((c, k) => lerp(POD[1][k], c, 0.35))), nose(POD[2]), nose(POD[2].map((c, k) => lerp(c, POD[3][k], 0.92)))]);
  // Arm: one flat blade with a fold, its foot let into the paint
  const root = (x, z) => topY(x, z), arm = [[0.796, root(0.796, 0.790) - 0.006, 0.790, 0.120, 0.012], [0.808, root(0.808, 0.785) + 0.014, 0.782, 0.096, 0.0095], [0.850, 0.862, 0.730, 0.074, 0.0085], [0.905, 0.874, 0.700, 0.062, 0.0085]];
  solid(carbon, arm.map(([x, y, z, l, h], k) => [[0.5, 0], [0.15, 0.5], [-0.35, 0.4], [-0.5, 0], [-0.35, -0.5], [0.2, -0.5]].map(([a, b]) => { const lean = k < 3 ? 0.75 : 0.25; return [x - b * h * lean, y + b * h * Math.sqrt(1 - lean * lean), z + a * l]; })));
}

// ---------------------------------------------------------------- exhausts
// Twin six-sided pipes in one folded surround, high in the middle of the tail
export const EXHAUST = { x: 0.092, y: 0.692, z: -2.162 };
export function buildExhaust({ titanium, black, satin, darkMetal, gloss }, q = 1) {
  const { x, y, z } = EXHAUST, X = V(1, 0, 0), Y = V(0, -1, 0), W = 0.073, H = 0.053;
  const hex = outline([[W, 0], [0.55 * W, H], [-0.55 * W, H], [-W, 0], [-0.55 * W, -H], [0.55 * W, -H]].map(([a, b]) => [a, b, q < 1 ? 0 : 0.009])).points;
  const ring = (d, s, t = s) => ({ o: V(x, y, z + d), x: X, y: Y, sx: s, sy: t }), hard = q < 1;
  // Wall 4 mm thick with a rolled end, dark inside; in it the round pipe that comes from the engine
  loft(titanium, hex, [ring(0.115, 0.97), ring(0.012, 1), ring(0.003, 1), ring(0.0006, 0.990, 0.986), ring(0, 0.972, 0.962), ring(0.0010, 0.952, 0.934), ring(0.005, 0.944, 0.922), ring(0.036, 0.935, 0.910)], { caps: false, uvScale: 3.4, hard });
  loft(black, hex, [ring(0.035, 0.935, 0.910), ring(0.060, 0.90, 0.87)], { caps: false, ao: 0.35, hard });
  const round = (d, r) => ({ o: V(x, y, z + d), x: X, y: Y, sx: r, sy: r }), n = q < 1 ? 14 : 32, circle = Array.from({ length: n }, (_, k) => [Math.cos((k / n) * 2 * Math.PI), Math.sin((k / n) * 2 * Math.PI)]);
  loft(titanium, circle, [round(0.062, 0.0445), round(0.026, 0.0445), round(0.0235, 0.0435), round(0.0235, 0.0415), round(0.027, 0.0405), round(0.050, 0.0400)], { caps: false });
  loft(black, circle, [round(0.049, 0.0400), round(0.092, 0.0385)], { caps: false, ao: 0.22 });
  for (const [d, r, light, pts] of [[0.090, 1, 0.03, circle.map(([a, b]) => [a * 0.039, b * 0.039])], [0.058, 1, 0.10, hex.map(([a, b]) => [a * 0.91, b * 0.88])]]) {
    const put = (a, b) => black.vert(x + a, y - b, z + d, 0, 0, -1, 0, 0, light), mid = put(0, 0), ids = pts.map(([a, b]) => put(a * r, b * r));
    ids.forEach((id, k) => black.tri(mid, id, ids[(k + 1) % ids.length]));
  }
  // Surround: half of a long hexagon round both pipes, a funnel with a bright lip
  const half = [[0, 0.086], [0.205, 0.086], [0.292, 0], [0.205, -0.083], [0, -0.083]];
  const inset = (d) => half.map(([a, b], k) => { const s = Math.sign(b); return k === 2 ? [a - d * 1.42, 0] : [k % 4 ? a - d * 0.41 : 0, b - s * d]; });
  const loop = (d, zz) => inset(d).map(([a, b]) => [a, y + b, z + zz]), out = (p) => [p[0], (p[1] - y) * 2, -0.2], into = (p) => [-p[0], (y - p[1]) * 2, -0.6];
  sheet(satin, [loop(-0.006, 0.125), loop(0, 0.020)], out, 0.75);
  sheet(darkMetal, [loop(0, 0.020), loop(0.0025, 0.0165), loop(0.0075, 0.0165)], (p) => [p[0], (p[1] - y) * 2, -1]);
  sheet(satin, [loop(0.0075, 0.0165), loop(0.0095, 0.0190), loop(0.0265, 0.060)], into, (p) => lerp(0.95, 0.45, smoothstep(z + 0.017, z + 0.060, p[2])));
  sheet(gloss, [loop(0.0265, 0.060), inset(0.0265).map(([a]) => [Math.min(a, 0.18), y, z + 0.066])], [0, 0, -1], 0.35);
}

// ---------------------------------------------------------------- active rear wing
// The V-shaped rear edge of the deck lifts out as one thin blade, cut from the same surface as
// the deck, so that it lies flush at rest. [y, z] of the axis it turns about
export const WING = { at: [0.930, -2.100], rise: 0.062, lift: 0.10, tilt: 0.30 };
export function moveWing(bones, lift, tilt) {
  bones[BONE.wing].makeRotationX(WING.lift * lift + WING.tilt * tilt).setPosition(0, WING.at[0] + WING.rise * lift, WING.at[1]);
}
// wing: what moves with it; still: the tray it lies in
export function buildWing(wing, { louvre }, { upper }) {
  const lay = (name, make) => { const g = new Part(), h = new Part(); make(g); transformInto(h, g, place(0, -WING.at[0], -WING.at[1])); wing[name].both(h); };
  const G = 0.0032, thick = 0.013;
  lay('shell', (g) => upper.panel([[F.wing, 1, G]], g, { depth: thick, floor: 0, wallAo: 0.6 }));
  lay('satin', (g) => upper.panel([[F.wing, 1, G + 0.001]], g, { offset: -thick, flip: true, edges: false, ao: 0.75, uvOf: (p) => [p.x, p.z] }));
  // The tray: down behind the front edge of the opening, back over the turned edge of the lid,
  // up under the lip
  const low = track(LID.slice(0, -3).map((p) => [p[0], p[1]])), end = track(LID.slice(0, -3).map((p) => [p[0], p[2]])), rows = [];
  for (const [x, up] of [[0, 0], [0.2, 0], [0.4, 0], [0.58, 0], [0.742, 0], [0.752, 1]]) {
    const z0 = -2.066 - 0.071 * x, z1 = end(x) + 0.004, y = topY(x, z0);
    rows.push([[y - 0.013, z0 + 0.010], [y - 0.018, z0 - 0.002], [low(x) + 0.018, z1 + 0.010], [low(x) + 0.019, z1]].map(([a, z]) => [x + (x > 0.7 ? 0.35 * (-2.12 - z) : 0), up ? y - 0.013 : a, z]));
  }
  sheet(louvre, rows, [0, 1, 0], 0.55);
  // Two swords that carry it
  lay('darkMetal', (g) => {
    const x = 0.360, z0 = -2.106, y1 = topY(x, z0) - thick + 0.002;
    solid(g, [[0.003, 0.012, 0], [0.003, 0.008, -0.074]].map(([w, l, dy], k) => [[-w, l], [0, l + 0.010], [w, l], [w, -l], [0, -l - 0.010], [-w, -l]].map(([a, b]) => [x + a, y1 + dy, z0 + b + 0.006 * k])), { ao: 0.8 });
    solid(g, [0, -0.005].map((dy, k) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x + a * (0.014 - 0.003 * k), y1 + dy, z0 - 0.024 + b * (0.036 - 0.003 * k)])), { ao: 0.8 });
  });
}
