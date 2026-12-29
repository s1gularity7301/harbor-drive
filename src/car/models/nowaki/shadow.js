import { box, Part, place, Sheet } from '../../exterior/mesher.js';
import { canopyFields as C, fields as F, range } from './body.js';
import { MIRROR } from './details.js';
import { beltAt, canopyAt, doorAt, NV, topAt } from './surface.js';

// The shell that throws the car's shadow, a little inside the skin. `windows` is left out
// when someone sits in the car.
export function shadow(fine) {
  const opaque = new Part(), windows = new Part(), wing = new Part(), S = { offset: -0.020, edges: false };
  const rows = [1.3, 2, 3, 4, 5, 6.5, 8, 9.5, 11, 12.5, 14, 15];
  new Sheet(doorAt, rows, range(0, NV - 1, fine ? 66 : 40)).panel([[F.archF, 1, -0.012], [F.archR, 1, -0.012], [F.gap, 1, 0.012]], opaque, S);
  if (fine) new Sheet(beltAt, range(3, 12, 12), range(9, 14, 24)).panel([[F.door, 1, 0], [F.gap, 1, 0.012], [F.apart, 1, 0.022], [F.lip, 1, 0.01]], opaque, S); // the box in the door
  new Sheet(topAt, range(0, 0.78, 6), range(2.40, 0.62, fine ? 14 : 8)).panel([[F.bonnet, 1, -0.02], [F.gap, 1, 0]], opaque, S);
  new Sheet(topAt, range(0, 0.78, 6), range(-0.7, -2.2, fine ? 12 : 8)).panel([[F.deck, 1, -0.02], [F.gap, 1, 0.012]], opaque, S);
  const quad = (...p) => opaque.quad(...p.map((q) => opaque.vert(...q, 0, 1, 0)));
  quad([0, 0.15, 1.7], [0.48, 0.15, 1.7], [0.48, 0.15, -1.7], [0, 0.15, -1.7]);
  quad([0.48, 0.15, 0.9], [0.86, 0.15, 0.9], [0.86, 0.15, -0.9], [0.48, 0.15, -0.9]);
  for (const [x, z, y] of [[0.49, 1.33, 0.58], [0.46, -1.33, 0.76]]) quad([x, 0.15, z - 0.42], [x, 0.15, z + 0.42], [x, y, z + 0.42], [x, y, z - 0.42]);
  // Glass throws a shadow too when the car is seen from outside: a sun patch on the
  // road next to it looks like an error. From the seat the windows let the sun in.
  const can = new Sheet(canopyAt, range(0, 7, fine ? 14 : 10), range(1.30, -2.10, fine ? 28 : 18)), L = { offset: -0.010, edges: false };
  can.panel([[C.visor, -1, 0], [C.hidden, 1, 0]], opaque, L);
  can.panel([[C.visor, 1, 0], [C.in, -1, 0], [C.out, -1, 0], [C.hidden, 1, 0]], opaque, L);
  can.panel([[C.visor, 1, 0], [C.in, 1, 0], [C.hidden, 1, 0]], windows, L);
  can.panel([[C.visor, 1, 0], [C.out, 1, 0], [C.hidden, 1, 0], [C.body, 1, 0]], windows, L);
  // The shell is hollow: a low sun would come in through a wheel arch and out under the
  // tail, as a slit of light in the shadow. Three plates inside it, which someone in the
  // car would notice, so they are among the windows.
  const plate = (...p) => windows.quad(...p.map((q) => windows.vert(...q, 0, 1, 0)));
  plate([0, 0.62, -0.70], [0.76, 0.62, -0.70], [0.76, 0.62, -1.95], [0, 0.62, -1.95]);
  for (const [x0, x1, y, z] of [[0, 0.89, 0.20, -1.80], [0.48, 0.90, 0.15, 0.92]]) plate([x0, y, z], [x1, y, z], [x1, 0.62, z], [x0, 0.62, z]);
  box(opaque, 0.15, 0.055, 0.10, place(MIRROR.x, MIRROR.y, MIRROR.z + 0.03), 0.02);
  box(wing, 1.40, 0.008, 0.064, place(0, 0, -0.034), 0.002);
  return { opaque, windows, wing };
}
