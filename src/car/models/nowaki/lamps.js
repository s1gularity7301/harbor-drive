// Lamps with depth: buckets behind the skin, light guides, projectors, lenses. The sign of
// the car is a thin line with strokes that slant like rain in the wind, in front and behind.
import * as THREE from 'three';
import { lerp, smoothstep } from '../../../core/math.js';
import { box, lathe, loft, Part, place, rectSection, Sheet, transformInto } from '../../exterior/mesher.js';
import { BADGE, buildBadge } from '../../exterior/pieces.js';
import { pt } from '../../exterior/shape.js';
import { fields as F, lampY, onEnd, range } from './body.js';
import { bladeY, BLADES, endBar } from './structure.js';
import { arcOf, beltAt } from './surface.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

// ---------------------------------------------------------------- where they are
export const LAMP_END = [0.722, 1.200];
export const STROKES = [0.850, 0.965, 1.080], EYES = [0.915, 1.030];
// Behind: the line under the uppermost blade is parted by the name; its strokes stand at
// the corners. It lies as far out and as low as it can, or the blade would hide it from
// the camera that follows the car.
export const lineY = (s) => bladeY(BLADES[0], s) - 0.0455;
export const LINE = [0.112, 0.895], TAIL_STROKES = [0.950, 1.000, 1.050];
export const brakeY = (s) => bladeY(BLADES[1], s) - 0.0445, BRAKE = [0, 0.80];
export const reverseY = (s) => bladeY(BLADES[2], s) - 0.029, REVERSE = [0.200, 0.420];

export function buildLamps(half, { front }, q = 1) {
  const { black, gloss, chrome, drl, low, indicator, tail, tailEnd, brake, reverse, lens, lensRed, darkMetal } = half, some = (n) => Math.max(3, Math.round(n * q));

  // ------------------------------------------------ front
  // The lens lies flush at its lower edge and dives under the lid of the wing at the upper
  const at = pt(), home = (p) => beltAt(p.u, p.v, at);
  const lensAt = (u, v, o) => {
    beltAt(u, v, o);
    const s = arcOf(v), f = (o.y - lampY(s, 0)) / Math.max(0.02, lampY(s, 1) - lampY(s, 0)), d = 0.003 + 0.022 * smoothstep(0.1, 1.1, f);
    o.x -= o.nx * d; o.y -= o.ny * d; o.z -= o.nz * d;
    return o;
  };
  const vs = front.vs.filter((v) => v > 2.6 && v < 5.6);
  new Sheet(lensAt, range(2.4, 9, some(46)), vs).panel([[(p) => F.lamp(home(p)), 1, -0.004]], lens, { edges: false });
  front.panel([[F.lamp, 1, -0.03]], gloss, { offset: -0.075, edges: false, ao: 0.35 });
  const guide = (part, f, s0, s1, depth, w, h, n) => endBar(part, rectSection(1, 1, 0.3, q < 1 ? 1 : 2), (t) => { const s = lerp(s0, s1, t); return { s, y: lampY(s, f), depth, w, h }; }, some(n));
  // The line along the lower edge, on a dark carrier with a bright edge
  guide(drl, 0.16, ...LAMP_END, 0.020, 0.008, 0.0068, 40);
  guide(gloss, 0.10, 0.715, 1.205, 0.045, 0.040, 0.012, 34);
  for (const s of STROKES) {
    const pts = range(0, 1, 3).map((t) => { const a = s + 0.034 * t, p = onEnd(a, lampY(a, lerp(0.36, 0.90, t))), d = 0.022 + 0.010 * t; return V(p.x - p.nx * d, p.y - p.ny * d, p.z - p.nz * d); }), N = onEnd(s, lampY(s, 0.5));
    stroke(drl, gloss, pts, V(N.nx, N.ny, N.nz), 0.0085, q);
  }
  // Two projectors look out between the strokes
  for (const s of EYES) {
    const p = onEnd(s + 0.012, lampY(s, 0.60)), r = 0.0135, x = V(0.10, -0.03, 1).normalize(), z = V().crossVectors(x, V(0, 1, 0)).normalize();
    const m = new THREE.Matrix4().makeBasis(x, V().crossVectors(z, x), z).setPosition(p.x - p.nx * 0.040, p.y - p.ny * 0.040, p.z - p.nz * 0.040), g = new Part(), dome = new Part();
    lathe(g, [[-0.030, r * 1.45], [0.004, r * 1.45], [0.007, r * 1.30], [0.004, r * 1.06], [-0.005, r]], some(28), { ao: 0.9 });
    transformInto(chrome, g, m);
    lathe(dome, [[-0.005, r], [0.0015, r * 0.86], [0.005, r * 0.55], [0.0064, r * 0.02]], some(24));
    transformInto(low, dome, m);
  }
  // Indicator under the lid, and ribs so that the bucket is not empty
  guide(indicator, 0.93, 0.98, 1.165, 0.034, 0.006, 0.0050, 16);
  if (q === 1) for (let k = 0; k < 14; k++) {
    const s = 0.775 + k * 0.029, p = onEnd(s, lampY(s, 0.45)), a = Math.atan2(p.nx, p.nz);
    box(darkMetal, 0.003, 0.030, 0.020, place(p.x - p.nx * 0.064, p.y - p.ny * 0.064, p.z - p.nz * 0.064, -0.6, a, 0), 0.0006, 0.5);
  }

  // ------------------------------------------------ rear
  // One thin line under the uppermost blade in a dark gutter. Its places in the picture run
  // along the outline, for the ripple in the shader.
  const line = (part, [s0, s1], y, depth, w, h, n) => {
    const g = new Part();
    endBar(g, rectSection(1, 1, 0.3, q < 1 ? 1 : 2), (t) => { const s = lerp(s0, s1, t); return { s, y: y(s), depth, w, h }; }, some(n), { rear: true });
    for (let k = 0; k < g.t.length; k += 2) { g.t[k] = s0 + g.t[k + 1]; g.t[k + 1] = 0.5; }
    part.add(g);
  };
  line(tail, LINE, lineY, 0.012, 0.010, 0.0110, 40);
  line(black, [0, 1.110], (s) => lineY(s) + 0.002, 0.038, 0.044, 0.022, 40);
  for (const s of TAIL_STROKES) {
    const pts = range(0, 1, 3).map((t) => { const a = s - 0.034 * t, p = onEnd(a, lineY(a) + 0.013 - 0.032 * t, true), l = Math.hypot(p.nx, p.nz); return V(p.x - (p.nx / l) * 0.014, p.y, p.z - (p.nz / l) * 0.014); }), N = onEnd(s, lineY(s), true);
    stroke(tailEnd, black, pts, V(N.nx, 0, N.nz).normalize(), 0.0100, q);
  }
  // Lit only under braking: a second line below the middle blade
  line(brake, BRAKE, brakeY, 0.018, 0.010, 0.0105, 30);
  line(black, [0, 0.880], (s) => brakeY(s) + 0.002, 0.040, 0.040, 0.018, 30);
  // And the reversing lamps below the lowest
  line(reverse, REVERSE, reverseY, 0.044, 0.009, 0.0085, 6);
  line(gloss, [0.190, 0.430], (s) => reverseY(s) + 0.002, 0.066, 0.040, 0.018, 6);
  // High in the middle, in the end of the deck below its lip
  endBar(brake, rectSection(0.006, 0.0055, 0.0015, 1), (t) => ({ s: 0.13 * t, y: 0.8865, depth: 0.0005 }), some(6), { rear: true });
}
// The name where the line is parted, on a dark bar
export function buildName(badge, gloss) {
  endBar(gloss, rectSection(0.010, 0.034, 0.004, 2), (t) => ({ s: lerp(0.0001, 0.108, t), y: lineY(0), depth: 0.014 }), 10, { rear: true });
  buildBadge(badge, [16, 2], (a, b) => {
    const x = lerp(0.086, -0.086, a), p = onEnd(Math.abs(x), lineY(0), true);
    return { x, y: lineY(0) + lerp(-0.0125, 0.0125, b), z: p.z + 0.0075, nx: 0, ny: 0, nz: -1 };
  }, BADGE.maker);
}
// A short bar of light on its dark carrier
function stroke(part, back, pts, N, w, q) {
  const n = pts.length - 1, t = V().subVectors(pts[n], pts[0]).normalize(), x = N.clone().addScaledVector(t, -N.dot(t)).normalize(), y = V().crossVectors(t, x);
  loft(part, rectSection(0.007, w, 0.0022, q < 1 ? 1 : 2), pts.map((o) => ({ o, x, y })));
  loft(back, rectSection(0.030, w + 0.006, 0.002, 1), pts.map((o) => ({ o: o.clone().addScaledVector(x, -0.018), x, y })), { ao: 0.7 });
}
