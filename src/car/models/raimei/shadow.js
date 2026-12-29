import { box, Part, place, Sheet } from '../../exterior/mesher.js';
import { canopyFields as C, F, range } from './body.js';
import { PLATE_AT, WING } from './details.js';
import { SPLITTER } from './structure.js';
import { BEND, canopyAt, EDGE, flankSkin, foldS, hipSkin, noseSkin, topY, upperAt } from './surface.js';

// The shell that throws the car's shadow, a little inside the skin. `windows` is left out
// when someone sits in the car.
export function shadow(fine) {
  const opaque = new Part(), windows = new Part(), wing = new Part(), S = { offset: -0.018, edges: false }, n = (k) => (fine ? k : Math.round(k * 0.6));
  const arches = [[F.archF, 1, -0.010], [F.archR, 1, -0.010]];
  new Sheet(upperAt, [0, 1, 2, 2.6, 3, 3.5, EDGE - BEND, EDGE + BEND], [-0.5, ...range(0, 1, n(30)), 2]).panel([[F.gap, 1, 0.012], ...arches], opaque, S);
  new Sheet(noseSkin, [0, 0.35, 0.7, 1], range(0, foldS(1.33), n(16))).panel([[F.mouth, -1, -0.01], [F.duct, -1, -0.01], ...arches], opaque, S);
  new Sheet(flankSkin, [0, 1, 2, 3, 4, 5], range(-1.32, 1, n(24))).panel(arches, opaque, S);
  new Sheet(hipSkin, [0, 0.5, 1, 1.5, 2], [...range(0, 1, n(20)), 2]).panel([[F.hip, 1, -0.01], ...arches], opaque, S);
  const quad = (part, ...p) => part.quad(...p.map((q) => part.vert(...q, 0, 1, 0)));
  // Splitter, floor, inner walls of the wheel wells, tail and diffuser
  for (let k = 1; k < SPLITTER.length; k++) { const [a, b] = [SPLITTER[k - 1], SPLITTER[k]]; quad(opaque, a, b, [b[0] * 0.8, b[1], 1.72], [a[0] * 0.8, a[1], 1.72]); }
  quad(opaque, [0, 0.13, 1.74], [0.54, 0.13, 1.74], [0.54, 0.13, -1.75], [0, 0.13, -1.75]);
  quad(opaque, [0.54, 0.13, 0.95], [0.88, 0.13, 0.95], [0.88, 0.13, -0.92], [0.54, 0.13, -0.92]);
  for (const [x, z, y] of [[0.55, 1.36, 0.62], [0.46, -1.36, 0.80]]) quad(opaque, [x, 0.13, z - 0.40], [x, 0.13, z + 0.40], [x, y, z + 0.40], [x, y, z - 0.40]);
  const back = PLATE_AT.z + 0.05;
  quad(opaque, [0, 0.36, back], [0.86, 0.36, back + 0.08], [0.86, 0.90, back + 0.02], [0, 0.90, back]);
  quad(opaque, [0, 0.13, -1.60], [0.80, 0.20, -1.80], [0.78, 0.37, back + 0.03], [0, 0.37, back]);
  // Glass throws a shadow too when the car is seen from outside: a sun patch on the
  // road next to it looks like an error. From the seat the windows let the sun in.
  const can = new Sheet(canopyAt, range(0, 7, n(14)), range(1.40, -2.20, n(28))), L = { offset: -0.010, edges: false };
  can.panel([[C.in, 1, 0], [C.head, 1, 0], [C.hidden, 1, 0]], windows, L);
  can.panel([[C.out, 1, 0], [C.rearSide, -1, 0], [C.hidden, 1, 0]], windows, L);
  can.panel([[(p) => Math.max(Math.min(C.in(p), C.head(p)), Math.min(C.out(p), -C.rearSide(p))), -1, 0], [C.hidden, 1, 0]], opaque, L);
  // The shell is hollow: a low sun would come in through a wheel arch and out under the
  // tail, as a slit of light in the shadow. Plates inside it, which someone in the car
  // would notice, so they are among the windows.
  quad(windows, [0, 0.64, -0.70], [0.74, 0.64, -0.70], [0.74, 0.64, -1.95], [0, 0.64, -1.95]);
  for (const [x0, x1, y, z] of [[0, 0.90, 0.20, -1.80], [0.48, 0.88, 0.15, 0.94]]) quad(windows, [x0, y, z], [x1, y, z], [x1, 0.62, z], [x0, 0.62, z]);
  box(opaque, 0.17, 0.06, 0.09, place(0.955, 0.895, 0.69), 0.02);
  box(wing, 1.36, 0.008, 0.10, place(0, topY(0.3, WING.at[1]) - WING.at[0] - 0.01, -0.06), 0.002);
  return { opaque, windows, wing };
}
