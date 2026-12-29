// What throws the shadow of the Oroshi: a coarse shell a little inside the skin. `windows` is
// left out when someone sits in the car.
import { box, Part, place, Sheet } from '../../exterior/mesher.js';
import { canopyFields as C, edgeY, F, hollowAt, START } from './body.js';
import { flapField, MIRROR } from './details.js';
import { flowOf, LAST, TURN, wallAt } from './structure.js';
import { beltAt, canopyAt, NU, NV } from './surface.js';

const range = (a, b, n) => Array.from({ length: n + 1 }, (_, k) => a + ((b - a) * k) / n);

export function shadow(fine) {
  const opaque = new Part(), windows = new Part(), wing = new Part(), S = { offset: -0.020, edges: false }, L = { offset: -0.010, edges: false };
  const us = [0, 1.5, 3, 4.2, 5.4, 6.4, 7.2, 8.4, 9.6, NU - 1], vs = range(0, NV - 1, fine ? 66 : 44), arches = [[F.archF, 1, -0.012], [F.archR, 1, -0.012]];
  new Sheet(beltAt, us, vs).panel([...arches, [F.gap, 1, 0.012], [F.scoop, -1, 0], [flapField, -1, 0]], opaque, S);
  // The hollow in the door, or its floor would always lie in the shade of the skin over it.
  // Straight pieces cut across a hollow, so this lies deeper than the rest.
  const behind = (p) => Math.min(edgeY(p.z) - p.y + 0.012, START - p.z);
  new Sheet(hollowAt, us.filter((u) => u > 4), vs.filter((v) => v > 13 && v < 27.5)).panel([[behind, 1, 0], ...arches], opaque, { ...S, offset: -0.050 });

  // Floor, inner walls of the wheel wells, and the open tail: its hull and the wall in it
  const sheet = (part, rows) => {
    const ids = rows.map((r) => r.map((p) => part.vert(...p, 0, 1, 0)));
    for (let i = 1; i < ids.length; i++) for (let j = 1; j < ids[0].length; j++) part.quad(ids[i - 1][j - 1], ids[i][j - 1], ids[i][j], ids[i - 1][j]);
  };
  const plate = (part, ...p) => sheet(part, [[p[0], p[1]], [p[3], p[2]]]);
  plate(opaque, [0, 0.15, 1.7], [0.48, 0.15, 1.7], [0.48, 0.15, -1.1], [0, 0.15, -1.1]);
  plate(opaque, [0.48, 0.15, 0.95], [0.84, 0.15, 0.95], [0.84, 0.15, -0.95], [0.48, 0.15, -0.95]);
  for (const [x, z, y] of [[0.54, 1.36, 0.58], [0.45, -1.36, 0.76]]) plate(opaque, [x, 0.15, z - 0.42], [x, 0.15, z + 0.42], [x, y, z + 0.42], [x, y, z - 0.42]);
  const n = fine ? 6 : 4, up = ([x, y, z]) => [x, y + 0.015, z];
  for (const list of [range(0, TURN, n), range(TURN + 1e-4, LAST, n)]) sheet(opaque, list.map((s) => range(0, 1, 4).map((u) => up(flowOf(s)(u)))));
  sheet(opaque, range(0, LAST, 2 * n).map((s) => [0, 1].map((w) => wallAt(s, w, 0.03))));

  // Glass throws a shadow too when the car is seen from outside: a sun patch on the road next
  // to it looks like an error. From the seat the windows let the sun in.
  const can = new Sheet(canopyAt, range(0, 7, fine ? 14 : 10), range(1.34, -2.35, fine ? 32 : 20)), pane = (p) => Math.max(Math.min(C.in(p), C.head(p)), C.side(p));
  can.panel([[pane, -1, 0], [C.hidden, 1, 0]], opaque, L);
  can.panel([[pane, 1, 0], [C.hidden, 1, 0]], windows, L);
  // The shell is hollow: a low sun would come in through a wheel arch and out on the other
  // side. Two plates inside it, which someone in the car would notice, are among the windows.
  for (const z of [0.93, -1.72]) plate(windows, [0, 0.15, z], [0.84, 0.15, z], [0.84, 0.66, z], [0, 0.66, z]);

  const { inner, outer, y, z } = MIRROR;
  box(opaque, outer - inner, 0.050, 0.070, place((inner + outer) / 2, y, z + 0.040), 0.01);
  // The blade that rises from the deck, seen from its hinge (moveTail in details.js)
  box(wing, 1.20, 0.006, 0.116, place(0, -0.008, -0.062), 0.002);
  return { opaque, windows, wing };
}
