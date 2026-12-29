import { box, Part, place, Sheet } from '../../exterior/mesher.js';
import { buildButtress, canopyFields as C, fields as F } from './body.js';
import { MIRROR } from './details.js';
import { beltAt, NV, canopyAt, topAt } from './surface.js';

const range = (a, b, n) => Array.from({ length: n + 1 }, (_, k) => a + ((b - a) * k) / n);

// The shell that throws the car's shadow, a little inside the skin. `windows` is left out
// when someone sits in the car.
export function shadow(fine) {
  const opaque = new Part(), windows = new Part(), wing = new Part(), S = { offset: -0.020, edges: false };
  new Sheet(beltAt, [1.3, 2, 3, 4, 5, 6.5, 8, 9.5, 11, 12.3, 13], range(0, NV - 1, fine ? 66 : 40))
    .panel([[F.archF, 1, -0.012], [F.archR, 1, -0.012], [F.gap, 1, 0.012]], opaque, S);
  new Sheet(topAt, range(0, 0.78, 6), range(2.36, 0.62, fine ? 14 : 8)).panel([[F.bonnet, 1, -0.02], [F.cowl, 1, 0]], opaque, S);
  new Sheet(topAt, range(0, 0.78, 6), range(-0.7, -2.2, fine ? 12 : 8)).panel([[F.deck, 1, -0.02], [F.gap, 1, 0.012]], opaque, S);
  const quad = (...p) => opaque.quad(...p.map((q) => opaque.vert(...q, 0, 1, 0)));
  quad([0, 0.15, 1.7], [0.48, 0.15, 1.7], [0.48, 0.15, -1.7], [0, 0.15, -1.7]);
  quad([0.48, 0.15, 0.9], [0.86, 0.15, 0.9], [0.86, 0.15, -0.9], [0.48, 0.15, -0.9]);
  for (const [x, z] of [[0.49, 1.33], [0.46, -1.33]]) quad([x, 0.15, z - 0.42], [x, 0.15, z + 0.42], [x, 0.76, z + 0.42], [x, 0.76, z - 0.42]);
  // Glass throws a shadow too when the car is seen from outside: a sun patch on the
  // road next to it looks like an error. From the seat the windows let the sun in.
  const can = new Sheet(canopyAt, range(0, 7, fine ? 14 : 10), range(1.30, -2.06, fine ? 28 : 18)), L = { offset: -0.010, edges: false };
  can.panel([[C.in, -1, 0], [C.out, -1, 0], [C.butt, 1, 0], [C.hidden, 1, 0]], opaque, L);
  can.panel([[C.in, 1, 0], [C.head, -1, 0], [C.hidden, 1, 0], [C.butt, 1, 0]], opaque, L);
  can.panel([[C.out, 1, 0], [C.rearSide, 1, 0], [C.butt, 1, 0], [C.hidden, 1, 0], [C.body, 1, 0]], opaque, L);
  can.panel([[C.hidden, 1, 0], [C.butt, -1, 0]], opaque, L);
  can.panel([[C.in, 1, 0], [C.head, 1, 0], [C.hidden, 1, 0]], windows, L);
  can.panel([[C.out, 1, 0], [C.rearSide, -1, 0], [C.hidden, 1, 0], [C.body, 1, 0]], windows, L);
  buildButtress(opaque, 12, 2, -0.004);
  // The shell is hollow: a low sun came in beside the rear windows or through the wheel
  // arch and out under the tail, as a slit of light in the shadow. Three plates inside it,
  // which someone in the car would notice, so they are among the windows.
  const plate = (...p) => windows.quad(...p.map((q) => windows.vert(...q, 0, 1, 0)));
  plate([0, 0.62, -0.70], [0.76, 0.62, -0.70], [0.76, 0.62, -1.95], [0, 0.62, -1.95]);
  for (const [x0, x1, y, z] of [[0, 0.89, 0.20, -1.80], [0.48, 0.94, 0.15, 0.92]]) plate([x0, y, z], [x1, y, z], [x1, 0.62, z], [x0, 0.62, z]);
  box(opaque, 0.19, 0.10, 0.09, place(MIRROR.x, MIRROR.y, MIRROR.z + 0.02, 0, 0.13, 0), 0.03);
  // Both wing elements follow the main one
  box(wing, 1.22, 0.012, 0.18, place(0, 0.006, 0, 0.17), 0.002);
  box(wing, 1.18, 0.010, 0.11, place(0, 0.050, -0.148, 0.32), 0.002);
  return { opaque, windows, wing };
}
