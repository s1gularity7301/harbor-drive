// What is drawn into the picture of the Hiten (exterior/picture.js). Shut lines and openings
// are not typed again: they are read off the fields that cut the real panels (body.js).
import { lerp } from '../../../core/math.js';
import { createPicture } from '../../exterior/picture.js';
import { PICTURE, pt } from '../../exterior/shape.js';
import { wheelFace } from '../../wheels.js';
import { F, range, SLOT, slotZ } from './body.js';
import { beltAt, beltUv, NU, REAR, rearAt, RIB, ROW, shape as skin } from './surface.js';
import { wheels } from './wheels.js';

// Where the skins lie in the picture of the light tiers. Behind the doors the first one is
// inside the car, so its share is free and the rear body has it. (The full car has beltUv,
// which leaves out the middle of the bonnet, and no picture on the rear body.)
export const DOOR_END = 27.7;
const TOP = 0.004, FOOT = (PICTURE.belt - 12) / PICTURE.h, FREE = beltUv({ u: 1, v: DOOR_END })[0] + 0.006;
export const frontUv = (p) => [beltUv(p)[0], lerp(TOP, FOOT, p.u / (NU - 1))];
export const rearUv = (p) => [lerp(FREE, 0.997, p.v / REAR.V), lerp(TOP, FOOT, p.u / REAR.U)];

// A skin as a net of points with their places in the picture, on which fields are looked up
const net = (at, us, vs, uvOf) => vs.map((v) => us.map((u) => { const p = at(u, v, pt()), [x, y] = uvOf(p); return Object.assign(p, { px: x * PICTURE.w, py: y * PICTURE.h }); }));
const between = (p, q, a, b) => [lerp(p.px, q.px, a / (a - b)), lerp(p.py, q.py, a / (a - b))];
function cells(g, nodes, field, visit) {
  const f = nodes.map((row) => row.map(field));
  g.beginPath();
  for (let j = 0; j < nodes.length - 1; j++) for (let i = 0; i < nodes[j].length - 1; i++) {
    const P = [nodes[j][i], nodes[j][i + 1], nodes[j + 1][i + 1], nodes[j + 1][i]], V = [f[j][i], f[j][i + 1], f[j + 1][i + 1], f[j + 1][i]];
    if (V.some((v) => v > 0)) visit(P, V);
  }
}
// All of the skin where a field is above zero. One path, so that the cells leave no seams.
function area(g, nodes, field, color) {
  cells(g, nodes, field, (P, V) => {
    const out = [];
    for (let k = 0; k < 4; k++) {
      const n = (k + 1) % 4;
      if (V[k] > 0) out.push([P[k].px, P[k].py]);
      if (V[k] > 0 !== V[n] > 0) out.push(between(P[k], P[n], V[k], V[n]));
    }
    out.forEach((p, k) => (k ? g.lineTo(...p) : g.moveTo(...p)));
    g.closePath();
  });
  g.fillStyle = color;
  g.fill();
}
// The line where it is zero, in strokes from wide and faint to thin and dark. Where a field
// leaps, it only ends there and has no line.
function line(g, nodes, field, strokes, where = () => true) {
  cells(g, nodes, field, (P, V) => {
    const ends = [];
    if (Math.max(...V) - Math.min(...V) > 0.3 || !P.every(where)) return;
    for (let k = 0; k < 4; k++) { const n = (k + 1) % 4; if (V[k] > 0 !== V[n] > 0) ends.push(between(P[k], P[n], V[k], V[n])); }
    for (let k = 0; k + 1 < ends.length; k += 2) { g.moveTo(...ends[k]); g.lineTo(...ends[k + 1]); }
  });
  for (const [width, color] of strokes) { g.lineWidth = width; g.strokeStyle = color; g.stroke(); }
}

export const picture = (kind) => createPicture(skin, kind, ({ g, small, full, face }) => {
  const place = full ? beltUv : frontUv, belt = net(beltAt, range(0, NU - 1, 120), range(0, DOOR_END, 260), place);
  // The real gaps of the full car only want the soft dark that gathers in them
  const thin = full ? [[6, 'rgba(0,0,0,.12)'], [3.5, 'rgba(0,0,0,.25)'], [1.8, 'rgba(0,0,0,.6)']] : [[small ? 4.5 : 3, '#030303']];
  line(g, belt, F.seam, thin);
  line(g, belt, F.door, thin);
  if (full) return;

  // Openings, dark inside; below the crease of the door the hollow comes out of the dark
  const deep = g.createLinearGradient(0, 380, 0, 632);
  deep.addColorStop(0, '#040405'); deep.addColorStop(0.55, '#0b0c0e'); deep.addColorStop(1, '#1b1d20');
  area(g, belt, F.hollow, deep);
  area(g, net(beltAt, range(ROW.crease, NU - 1, 130), range(0, 13.5, 300), place), (p) => -F.face(p), '#050506');
  area(g, belt, F.lamp, '#08090b');
  area(g, net(beltAt, range(ROW.fold, ROW.crease, 110), range(11.4, 17, 180), place), F.slits, '#050506');
  area(g, belt, F.outlet, '#040405');
  // Its floor climbs back to the bonnet, two vanes stand on it
  area(g, belt, (p) => Math.min(F.outlet(p), 1.46 - p.z), '#101113');
  area(g, belt, (p) => Math.min(F.outlet(p), 1.40 - p.z), '#1c1e21');
  for (const x of [0.105, 0.210]) line(g, belt, (p) => p.x - x, [[3, '#33353a']], (p) => F.outlet(p) > 0);
  const rear = net(rearAt, range(0, REAR.U, 112), range(0, REAR.V, 152), rearUv);
  area(g, rear, F.intake, '#050506');
  area(g, rear, F.vent, '#050506');
  line(g, rear, F.flap, thin);
  // The vane that floats in the slit of the hip
  area(g, rear, (p) => (p.u < RIB.crest || p.z < -0.9 ? -1 : Math.min(p.y - SLOT[0] - 0.03, SLOT[1] - 0.034 - p.y, 0.013 + 0.14 * (slotZ(p.y, 0) - slotZ(p.y, 1)) - Math.abs(p.z - slotZ(p.y, 0.46)))), '#1c1e21');

  face((ring) => wheelFace(g, ring, wheels));
});
