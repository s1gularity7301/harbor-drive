// What throws the shadow of the Hiten: a light shell a little inside the skin.
import { lerp } from '../../../core/math.js';
import { box, Part, place, Sheet, skin } from '../../exterior/mesher.js';
import { ARCH, canopyFields as C, edgeAt, F, hollowAt, range } from './body.js';
import { FIN, finLoop, flapAt, MIRROR, NECK, WING, wingAt } from './details.js';
import { beltLines, beltRows, canopyRows, rearLines, rearRows } from './simple.js';
import { lip, LIP_END } from './structure.js';
import { beltAt, canopyAt, rearAt } from './surface.js';

// `windows` is left out when someone sits in the car.
export function shadow(fine) {
  const opaque = new Part(), windows = new Part(), wing = new Part(), S = { offset: -0.020, edges: false }, open = { closed: false, caps: false };
  new Sheet(beltAt, beltRows(fine ? 13 : 10), beltLines(fine ? 48 : 30)).panel([[F.gap, 1, 0.010], [F.arch, 1, -0.012], [F.hollow, -1, 0.010]], opaque, S);
  skin(opaque, range(0.98, -0.70, fine ? 8 : 5).map((z) => hollowAt(z).filter((_, k) => !(k % 2)).map(([x, y]) => [x - 0.030, y, z])), open);
  const us = rearRows(fine ? 12 : 9);
  new Sheet(rearAt, us, rearLines(fine ? 18 : 11)).panel([[F.rearGap, 1, 0.010], [F.rearArch, 1, -0.012]], opaque, S);
  // The shell is closed behind the leading edge of the rear body and across the tail
  const edge = (end) => us.filter((u) => end || u > 5).map((u) => { const { p, n } = edgeAt(u, end); return p.addScaledVector(n, -0.020); });
  skin(opaque, [edge(0).map((p) => [p.x - 0.12, p.y, p.z]), edge(0).map((p) => p.toArray())], open);
  skin(opaque, [edge(1).map((p) => p.toArray()), edge(1).map((p) => [p.x * 0.3, lerp(p.y, 0.62, 0.7), p.z + 0.05])], open);
  const quad = (part, ...p) => part.quad(...p.map((q) => part.vert(...q, 0, 1, 0)));
  // Floor, climbing under the tail, and the inner walls of the wheel wells
  const [f, r] = ARCH;
  quad(opaque, [0, 0.12, 2.1], [0.62, 0.12, 2.1], [0.62, 0.12, -0.9], [0, 0.12, -0.9]);
  quad(opaque, [0.62, 0.12, f.z - f.r], [0.92, 0.12, f.z - f.r], [0.92, 0.12, r.z + r.r], [0.62, 0.12, r.z + r.r]);
  quad(opaque, [0, 0.14, -0.9], [0.58, 0.14, -0.9], [0.58, 0.44, -2.12], [0, 0.44, -2.12]);
  for (const [x, a] of [[0.64, f], [0.58, r]]) quad(opaque, [x, 0.13, a.z - a.r], [x, 0.13, a.z + a.r], [x, a.y + a.r - 0.03, a.z + a.r], [x, a.y + a.r - 0.03, a.z - a.r]);
  // Splitter
  skin(opaque, range(0, LIP_END, fine ? 12 : 6).map(lip).map((e) => [-0.12, e.s - 0.01].map((d) => [e.x + e.nx * d, e.up, e.z + e.nz * d])), open);
  // Glass throws a shadow too when the car is seen from outside: a sun patch on the
  // road next to it looks like an error. From the seat the windows let the sun in.
  const can = new Sheet(canopyAt, canopyRows(fine ? 12 : 9), range(1.24, -2.02, fine ? 28 : 18)), L = { offset: -0.010, edges: false };
  can.panel([[C.in, -1, 0], [C.out, -1, 0], [C.hidden, 1, 0]], opaque, L);
  can.panel([[C.in, 1, 0], [C.head, -1, 0]], opaque, L);
  can.panel([[C.out, 1, 0], [C.rearSide, 1, 0]], opaque, L);
  can.panel([[C.out, 1, 0], [C.rearSide, -1, 0], [C.cover, 1, 0]], opaque, L);
  can.panel([[C.in, 1, 0], [C.head, 1, 0], [C.hidden, 1, 0]], windows, L);
  can.panel([[C.out, 1, 0], [C.rearSide, -1, 0], [C.cover, -1, 0], [C.hidden, 1, 0]], windows, L);
  // Left half of scoop and fin
  skin(opaque, range(FIN.z0, FIN.z1, fine ? 9 : 6).map((z) => { const e = finLoop(z, 3, 0.004); return e.slice(0, (e.length + 1) / 2).filter((_, k) => !(k % 2)); }), open);
  // The shell is hollow: a low sun would come in through a wheel arch and out under the tail,
  // as a slit of light in the shadow. Plates inside it, which someone in the car would notice,
  // so they are among the windows.
  quad(windows, [0, 0.62, -0.70], [0.76, 0.62, -0.70], [0.76, 0.62, -1.95], [0, 0.62, -1.95]);
  for (const [x0, x1, y, z] of [[0, 0.88, 0.20, -1.80], [0.48, 0.90, 0.15, f.z - f.r - 0.03]]) quad(windows, [x0, y, z], [x1, y, z], [x1, 0.62, z], [x0, 0.62, z]);
  box(opaque, MIRROR.w * 2, MIRROR.h * 1.8, 0.06, place(MIRROR.x, MIRROR.y, MIRROR.z + 0.03), 0.015);
  // The wing with its end plates, and the necks that hold it
  skin(wing, range(-1, 1, fine ? 8 : 4).map((f) => { const [a, b] = [wingAt(Math.abs(f)).le, flapAt(Math.abs(f)).te]; return [a, b].map(([y, z]) => [f * WING.half, y - WING.y, z - WING.z]); }), open);
  for (const s of [-1, 1]) quad(wing, ...[[1.232, -1.775], [1.296, -2.29], [1.166, -2.27], [1.216, -1.775]].map(([y, z]) => [s * WING.half, y - WING.y, z - WING.z]));
  skin(opaque, NECK.filter((_, k) => k % 3 === 0).map(([y, z, w]) => [[WING.x, y, z - w / 2], [WING.x, y, z + w / 2]]), open);
  return { opaque, windows, wing };
}
