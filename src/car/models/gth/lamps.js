// Lamps with depth: buckets behind the skin, light guides, projectors, lenses.
import * as THREE from 'three';
import { lerp, smoothstep } from '../../../core/math.js';
import { box, lathe, loft, Part, place, rectSection, transformInto } from '../../exterior/mesher.js';
import { LAMP_ROW, TAIL_ROW, fields as F } from './body.js';
import { beltBar } from './structure.js';
import { arcEnd, arcOf, below, beltPoint } from './surface.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
// Matrix whose +X points out of the skin at (s, a), set back by `depth`.
function seat(row, s, a, depth, aim) {
  const p = beltPoint(row, s, a, depth);
  const x = (aim ?? V(p.nx, p.ny, p.nz)).clone().normalize();
  const z = V().crossVectors(x, V(0, 1, 0)).normalize(), y = V().crossVectors(z, x);
  return new THREE.Matrix4().makeBasis(x, y, z).setPosition(p.x, p.y, p.z);
}

// ---------------------------------------------------------------- where they are
// Upper-blade height below the crease, and how far it extends.
const S0 = 0.50, S1 = 1.215;
export const bladeA = [(s) => 0.0225 + 0.004 * smoothstep(0.62, 0.45, s), (s) => 0.0475 - 0.012 * smoothstep(1.02, 1.2, s) - 0.004 * smoothstep(0.75, 0.55, s)];
// Behind: distance along the outline from the middle, and down from the crease
export const TAIL_END = 0.80;
export const BRAKE = { s0: 0.285, s1: 0.700, a: (s) => 0.128 + 0.010 * (s - 0.28) };
export const REVERSE = (s) => 0.172 - 0.030 * (s - 0.47);

export function buildLamps(half, sheets, q = 1) {
  const { gloss, mirror: chrome, drl, low, indicator, tail, tailEnd, brake, reverse, lens, lensRed, black, darkMetal } = half;
  const { belt } = sheets, some = (n) => Math.max(3, Math.round(n * q));

  // ------------------------------------------------ front
  belt.panel([[F.lamp, 1, 0.0035]], lens, { offset: -0.001, edges: false });
  belt.panel([[F.lamp, 1, -0.02]], gloss, { offset: -0.060, edges: false, ao: 0.35 });
  const ends = [[S0, S1], [0.62, 1.12]];
  ends.forEach(([a, b], i) => {
    const at = (depth, da = 0) => (t) => ({ s: lerp(a, b, t), a: bladeA[i](lerp(a, b, t)) + da, depth, scale: 1 });
    // Light guide: a rounded bar with a dark carrier behind it
    beltBar(drl, LAMP_ROW, at(0.0115), rectSection(0.007, i ? 0.0078 : 0.0094, 0.0026, q < 1 ? 1 : 2), some(44));
    beltBar(gloss, LAMP_ROW, at(0.034, 0.0002), rectSection(0.036, 0.0110, 0.002, 1), some(36), { ao: 0.7 });
    if (q === 1) beltBar(chrome, LAMP_ROW, at(0.0185, -0.0078), rectSection(0.012, 0.0014), 30, { hard: true, ao: 0.8 });
  });
  // Indicator strip under the outer end of the lower blade
  beltBar(indicator, LAMP_ROW, (t) => ({ s: lerp(0.90, 1.10, t), a: 0.0605 - 0.010 * smoothstep(0.3, 1, t), depth: 0.018 }), rectSection(0.005, 0.0042, 0.0015, 1), some(16));
  // Three projector units sit deeper, between the blades
  for (const [s, r] of [[0.715, 0.0125], [0.815, 0.0135], [0.915, 0.0125]]) {
    const aim = V(0.10, -0.02, 1), a = (bladeA[0](s) + bladeA[1](s)) / 2;
    const m = seat(LAMP_ROW, s, a + 0.001, 0.030, aim);
    const g = new Part();
    lathe(g, [[-0.030, r * 1.35], [0.004, r * 1.35], [0.006, r * 1.22], [0.004, r * 1.05], [-0.004, r]], some(24), { ao: 0.9 });
    transformInto(chrome, g, m);
    const dome = new Part();
    lathe(dome, [[-0.004, r], [0.0015, r * 0.86], [0.005, r * 0.55], [0.0062, r * 0.02]], some(20));
    transformInto(low, dome, m);
  }
  // Lower tray with cooling ribs so the bucket floor is not empty
  if (q === 1) for (let k = 0; k < 9; k++) {
    const s = 0.62 + k * 0.055, m = seat(LAMP_ROW, s, 0.0585, 0.042);
    box(darkMetal, 0.030, 0.012, 0.004, m, 0.001, 0.6);
  }

  // ------------------------------------------------ rear
  // One unbroken bar of light that fills its opening, cut out of the skin itself. Its
  // places in the picture run along the outline and down, for the ripple in the shader.
  const down = below(TAIL_ROW), out = (p) => arcEnd - arcOf(p.v) - TAIL_END;
  const bar = { offset: -0.006, depth: 0.010, floor: 0, uvOf: (p) => [arcEnd - arcOf(p.v), down(p) / 0.036] };
  belt.panel([[F.tail, 1, -0.0035], [out, -1, 0]], tail, { ...bar, wall: tail });
  belt.panel([[F.tail, 1, -0.0035], [out, 1, 0]], tailEnd, { ...bar, wall: tailEnd });
  belt.panel([[F.tail, 1, 0.0035]], lensRed, { offset: -0.001, edges: false });
  belt.panel([[F.tail, 1, -0.012]], black, { offset: -0.030, edges: false, ao: 0.3 });
  // Brake blades and reversing lamps stand in the mesh, each in a dark trough
  const strip = (part, s0, s1, a, h, n) => {
    const rev = [];
    for (let k = 0; k <= n; k++) {
      const s = lerp(s0, s1, k / n), p = beltPoint(TAIL_ROW, arcEnd - s, a(s), 0.020);
      rev.push(V(p.x, p.y, p.z));
    }
    const frames = rev.map((o, k) => {
      const t = V().subVectors(rev[Math.min(k + 1, n)], rev[Math.max(k - 1, 0)]).normalize(), x = V(0, 0, -1);
      x.addScaledVector(t, -x.dot(t)).normalize();
      return { o, x, y: V().crossVectors(t, x) };
    });
    loft(part, rectSection(0.008, h, 0.003, 2), frames);
    loft(gloss, rectSection(0.022, h + 0.009, 0.003, 1), frames.map((f) => ({ ...f, o: f.o.clone().addScaledVector(f.x, -0.012) })), { ao: 0.7 });
  };
  strip(brake, BRAKE.s0, BRAKE.s1, BRAKE.a, 0.015, some(12));
  strip(reverse, 0.47, 0.66, REVERSE, 0.010, some(6));
  // High-level brake lamp at the end of the engine window
  box(brake, 0.10, 0.005, 0.006, place(0.05, 0.9885, -1.640), 0.0015);
}
