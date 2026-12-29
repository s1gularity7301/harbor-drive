import { CAT, CAT_POSES, CAT_PARENTS } from './animals.js';
import { begin, createPose, writeBones } from './rig.js';
const paws = { FL: [4, 0.036, 0, 0.125], FR: [6, -0.036, 0, 0.125], HL: [8, 0.036, 0, -0.146], HR: [10, -0.036, 0, -0.146], HLheel: [8, .036, .03, -.17], pelvis: [0, 0, 0.14, -0.14], chest: [1, 0, 0.145, 0.08], head: [2, 0, 0.27, 0.25], tail: [13, 0, 0.21, -0.45], tailm: [11, 0, .21, -.26] };
for (const [name, fn] of Object.entries(CAT_POSES)) {
  const p = createPose(), d = new Float32Array(24 * 12 * 2);
  begin(p, CAT); fn(p, 0.3, { bend: 0.6, sleep: 1, side: 1, seed: 1, phase: 0.0, gait: 1 });
  writeBones(p, CAT, d, 0, 14, CAT_PARENTS);
  console.log(name, Object.entries(paws).map(([k, [b, x, y, z]]) => { const o = b * 12, m = d; // columns
    return k + ':' + [0, 1, 2].map((i) => (m[o + i * 4] * x + m[o + i * 4 + 1] * y + m[o + i * 4 + 2] * z + m[o + i * 4 + 3]).toFixed(3) + '|' + (m[o + i] * x + m[o + 3 + i] * y + m[o + 6 + i] * z + m[o + 9 + i]).toFixed(3)).join(','); }).join('  '));
}
