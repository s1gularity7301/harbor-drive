// Lamps of the Oroshi: a thin leaf on each wing whose line of light runs on into the crest,
// and one line round the tail with a row of blades under it.
import * as THREE from 'three';
import { lerp, smoothstep } from '../../../core/math.js';
import { lathe, loft, Part, rectSection, transformInto } from '../../exterior/mesher.js';
import { BADGE, buildBadge, onBonnet } from '../../exterior/pieces.js';
import { pt } from '../../exterior/shape.js';
import { F, GLOW_END, glowY, LAMP } from './body.js';
import { arcEnd, arcOf, onSkin, topAt } from './surface.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const range = (a, b, n) => Array.from({ length: n + 1 }, (_, k) => a + ((b - a) * k) / n);

// Bar through places on the skin, `depth` under it; the section is [outwards, across]
function bar(part, places, depth, section, scale = () => 1) {
  const m = places.length - 1, deep = typeof depth === 'function' ? depth : () => depth;
  const O = places.map((p, k) => { const d = deep(k / m); return V(p.x - p.nx * d, p.y - p.ny * d, p.z - p.nz * d); });
  const frames = places.map((p, k) => {
    const t = O[Math.min(k + 1, m)].clone().sub(O[Math.max(k - 1, 0)]).normalize(), x = V(p.nx, p.ny, p.nz), f = scale(k / m);
    if (p.x < 1e-3) { x.x = 0; t.set(Math.sign(t.x), 0, 0); }
    x.addScaledVector(t, -x.dot(t)).normalize();
    return { o: O[k], x, y: V().crossVectors(t, x), sx: f, sy: f };
  });
  loft(part, section, frames);
}

// ---------------------------------------------------------------- front
const UPPER = LAMP.slice(0, 27), LOWER = LAMP.slice(27).reverse();
// In the leaf: k from its inner tip (0) to the outer one (26), f from the upper edge to the lower
export const inLeaf = (k, f) => {
  const a = Math.min(Math.floor(k), 25), t = k - a, side = (line) => [0, 1].map((j) => lerp(line[a][j], line[a + 1][j], t));
  const p = side(UPPER), q = side(LOWER);
  return onSkin(lerp(p[0], q[0], f), lerp(p[1], q[1], f), false, 0, pt());
};

// The three projectors, places along the leaf
export const EYES = [11.6, 15.2, 18.6];
// The line of light: a places along the upper edge of the leaf, then b in the crest of the wing
export const guideOf = (a, b) => {
  const [s0, y0] = UPPER.at(-1);
  return [
    ...range(0.9, 24.4, a).map((k) => inLeaf(k, lerp(0.17, 0.42, smoothstep(22, 25.6, k)))),
    ...range(0.03, 1, b).map((t) => onSkin(s0 - 0.030 + 0.225 * t, y0 - 0.0058 + 0.0405 * t + 0.003 * t * t, false, 0, pt())),
  ];
};

function buildFront({ gloss, chrome, darkMetal, drl, low, lens, indicator }, { nose }, q) {
  const some = (n) => Math.max(3, Math.round(n * q));
  nose.panel([[F.lamp, 1, -0.004]], gloss, { offset: -0.044, edges: false, ao: 0.55 });
  nose.panel([[F.lamp, 1, 0.0006]], lens, { offset: -0.0028, edges: false });

  // One fine line along the upper edge. At the tip of the leaf it rises out of the housing
  // and lies on in the crest of the wing, where it thins out.
  const na = some(44), guide = guideOf(na, some(20));
  const t0 = na / (guide.length - 1), out = (t) => smoothstep(t0 - 0.24, t0 + 0.03, t), thin = (t) => lerp(0.45, 1, smoothstep(0, 0.15, t)) * lerp(1, 0.35, smoothstep(t0, 1, t));
  bar(drl, guide, (t) => lerp(0.0075, 0.0008, out(t)), rectSection(0.0050, 0.0046, 0.0014, 2), thin);
  bar(gloss, guide, (t) => lerp(0.0125, 0.0016, out(t)), rectSection(0.0050, 0.0084, 0.001, 1), thin);

  // Three projectors, each a lens in a bright ring at the end of its barrel
  const ring = new Part(), tube = new Part(), eye = new Part(), seg = q < 1 ? 14 : 28;
  lathe(tube, [[-0.034, 0.0130], [-0.003, 0.0130], [-0.003, 0.0122]], seg);
  lathe(ring, [[-0.003, 0.0124], [0.0008, 0.0122], [0.0014, 0.0116], [0.0006, 0.0104], [-0.0030, 0.0098]], seg);
  lathe(eye, [[-0.0028, 0.0100], [-0.0006, 0.0088], [0.0012, 0.0066], [0.0022, 0.0036], [0.0025, 0.0002]], seg);
  for (const k of EYES) {
    const p = inLeaf(k, 0.62), n = V(p.nx, p.ny, p.nz), at = V(p.x, p.y, p.z).addScaledVector(n, -0.0135), look = V(0.20, -0.02, 1).normalize();
    const m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(V(1, 0, 0), look)).setPosition(at);
    transformInto(darkMetal, tube, m); transformInto(chrome, ring, m); transformInto(low, eye, m);
  }
  // Fine ribs on the floor beside them, and the turn signal at the outer end
  for (const k of range(5.5, 23, some(28))) bar(darkMetal, range(0.36, 0.98, 4).map((f) => inLeaf(k, f)), 0.036, rectSection(0.010, 0.0016));
  bar(indicator, range(20.4, 24.4, some(9)).map((k) => inLeaf(k, 0.62)), 0.014, rectSection(0.006, 0.0070, 0.0016, 2));
}

// ---------------------------------------------------------------- tail
export const TAIL_END = 0.80;
function buildTail({ gloss, satin, tail, tailEnd, brake, reverse, indicator, lens, lensRed }, { belt, rough }, q) {
  const some = (n) => Math.max(3, Math.round(n * q)), sOf = (p) => arcEnd - arcOf(p.v), place = (s, dy) => onSkin(s, glowY(s) + dy, true, 0, pt());
  rough.panel([[F.slot, 1, -0.008], [(p) => p.y - glowY(sOf(p)) + 0.014, 1, 0]], gloss, { offset: -0.034, edges: false, ao: 0.5 });
  // Under it, where the tail is open, a dark sill closes the lamp
  bar(satin, range(0, 0.98, some(60)).map((s) => place(s, -0.0142)), 0.0165, rectSection(0.036, 0.0040, 0.0014, 2));

  // One even line: its place in the picture is the same all along, so the shader draws no ripple
  const glow = (part, from, to, n, scale) => {
    const first = part.count;
    bar(part, range(from, to, some(n)).map((s) => place(s, 0.0050)), 0.0095, rectSection(0.0060, 0.0052, 0.0014, 2), scale);
    for (let k = first; k < part.count; k++) { part.t[k * 2] = 0.5125; part.t[k * 2 + 1] = 0.5; }
  };
  glow(tail, 0, TAIL_END, 60);
  glow(tailEnd, TAIL_END, GLOW_END - 0.02, 24, (t) => lerp(1, 0.4, smoothstep(0.4, 1, t)));
  // Below, a row of slanting blades: brake, reversing and turn signal
  const blade = (part, s, long) => {
    const lean = 0.0045, deep = 0.018, c = [[s, 0.0010], [s + long, 0.0010], [s + long + lean, -0.0095], [s + lean, -0.0095]].map(([a, dy]) => place(Math.max(a, 0), dy));
    // The place on the skin, d inside it and `low` further down
    const at = (p, d, low = 0) => [p.x - p.nx * d, p.y - p.ny * d - low, p.z - p.nz * d], face = (to, list) => to.quad(...list.map(([p, d, low]) => to.vert(...at(p, d, low), p.nx, p.ny, p.nz, 0.5125, 0.5)));
    face(part, c.map((p) => [p, deep]));
    // Its upper edge glows with the tail lamp
    face(tail, [[c[0], deep - 0.0006], [c[1], deep - 0.0006], [c[1], deep - 0.0006, 0.0024], [c[0], deep - 0.0006, 0.0024]]);
    for (let k = 0; k < 4; k++) {
      const a = c[k], b = c[(k + 1) % 4], n = V(a.nx, a.ny, a.nz).cross(V(b.x - a.x, b.y - a.y, b.z - a.z)).normalize();
      gloss.quad(...[at(a, deep), at(b, deep), at(b, 0.033), at(a, 0.033)].map((w, i) => gloss.vert(...w, n.x, n.y, n.z, w[2], w[1], i < 2 ? 0.8 : 0.3)));
    }
  };
  for (let s = 0.004; s < 1.16; s += 0.0262) {
    const part = s > 0.65 && s < 0.70 ? reverse : s < 0.84 ? brake : indicator;
    blade(part, s, 0.0205);
  }
  const pane = [[F.slot, 1, 0.0006], [(p) => p.y - glowY(sOf(p)) + 0.0125, 1, 0]], 
    clear = (p) => Math.min(0.0262 - Math.abs(sOf(p) - 0.6835), glowY(sOf(p)) + 0.0016 - p.y);
  rough.panel([...pane, [clear, -1, 0]], lensRed, { offset: -0.0042, edges: false });
  rough.panel([...pane, [clear, 1, 0]], lens, { offset: -0.0042, edges: false });
}

// The maker's mark on the nose, both names on the deck ahead of the tail edge
export function buildBadges(badge) {
  const deck = (x0, half, z0, z1) => (a, b) => { const x = x0 + lerp(half, -half, a), p = topAt(Math.abs(x), lerp(z0, z1, b), pt()); if (x < 0) { p.x = x; p.nx = -p.nx; } return p; };
  buildBadge(badge, [10, 8], onBonnet({ topAt }, 0.034, 2.262, 2.212), BADGE.mark);
  buildBadge(badge, [24, 3], deck(0, 0.112, -2.418, -2.382), BADGE.maker);
  buildBadge(badge, [10, 3], deck(-0.500, 0.050, -2.412, -2.389), BADGE.model(6));
}

export function buildLamps(half, sheets, q = 1) {
  buildFront(half, sheets, q);
  buildTail(half, sheets, q);
}
