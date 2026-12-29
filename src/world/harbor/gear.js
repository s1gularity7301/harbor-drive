// Working gear on the quay: forklifts, cranes, lights, nets, racks and heaps, and
// where each of them stands.
import { lerp, rng } from '../../core/math.js';
import { LAYER } from './kit.js';
import { coil, crate, floatLine, netHeap, netPile, splitFish } from './fittings.js';
import { DECK, MARK } from './layout.js';
import { keiTruck } from './cars.js';
import { nobori } from './buildings.js';
import { LAMP, addLamp } from '../../fx/lamps.js';
import { now } from '../../core/daytime.js';

const { PLAIN, PAINT, GALV, RUST, WOOD, CONCRETE, NET, ROPE, TARP, MESH } = LAYER;
const Y = DECK, TIMBER = '#8c7a60'; // sawn beams, too narrow for the plank texture

function wheel(k, ...rest) { k.whole(() => tyreAndRim(k, ...rest)); }
function tyreAndRim(k, x, y, z, r, w, hub = '#a9adaf', lugs = 0) {
  const s = Math.sign(x);
  k.fewest = k.least ? 7 : 11; // nobody believes in a wheel with five corners
  k.push().move(x, y, z).roll(-s * Math.PI / 2);
  k.use(PLAIN, '#2a2b2c', 0.25).lathe([[r * 0.6, -w / 2, 1], [r * 0.66, -w * 0.53], [r * 0.93, -w * 0.5], [r * 0.985, -w * 0.4], [r * 0.985, w * 0.4], [r * 0.93, w * 0.5], [r * 0.66, w * 0.53], [r * 0.6, w / 2, 1]], 26);
  if (lugs && !k.plain) for (let i = 0; i < lugs; i++) for (const e of [1, -1]) { k.push().yaw(((i + (e > 0 ? 0 : 0.5)) / lugs) * Math.PI * 2).move(0, e * w * 0.24, r * 0.985).roll(e * 0.35); k.box(0, 0, 0, r * 0.045, w * 0.23, r * 0.035, 'z').pop(); }
  k.use(PAINT, hub, 0.2).lathe([[r * 0.62, w * 0.46, 1], [r * 0.585, w * 0.47, 1], [r * 0.56, w * 0.32], [r * 0.5, w * 0.16], [r * 0.3, w * 0.14, 1], [r * 0.27, w * 0.36, 1], [r * 0.2, w * 0.4], [0, w * 0.4]], 22);
  if (!k.plain) { k.use(GALV, '#8f9496', 0.3); for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; k.turned(Math.cos(a) * r * 0.4, w * 0.13, Math.sin(a) * r * 0.4, [[r * 0.045, 0], [r * 0.045, w * 0.1, 1], [0, w * 0.1]], 6); } }
  k.pop(); k.fewest = 0;
}

export function forklift(yard, x, z, yaw, lifted = 0.25, loaded = true) {
  const k = yard.small(x);
  k.at(x, Y, z, yaw, () => {
    if (k.plain) k.whole(() => farLift(k, lifted)); else lift(k, lifted);
    if (loaded) { pallet(k, 0, 0.12 + lifted, 1.5); for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) for (let q = 0; q < 3; q++) crate(k, -0.31 + i * 0.62, 0.27 + lifted + q * 0.27, 1.28 + j * 0.43, '#2c6db5', q === 2, 0, q === 2); }
    k.proxy(() => k.use(PLAIN).box(0, 0.6, -0.3, 0.5, 0.45, 0.85).box(0, 2.04, -0.35, 0.45, 0.02, 0.55).box(0, 1.1, 0.8, 0.33, 1.0, 0.05).box(0, 0.7 + lifted, 1.5, 0.6, 0.42, 0.42));
  });
  yard.solid(x, z, 0.55, 1.15, 2.0, { yaw, kind: 'vehicle' });
}

// Counterbalance truck: mast and forks in front, engine under the seat, the great weight behind.
function lift(k, up) {
  const BODY = '#d9771f', DARK = '#2f3335', IRON = '#565c5f';
  // Frame, step and floor.
  k.use(PAINT, DARK, 0.35).extrude([[-0.62, 0.17], [0.66, 0.17], [0.68, 0.42], [-0.62, 0.44]], 0.36, 0.02);
  for (const s of [1, -1]) k.rbox(s * 0.45, 0.27, -0.16, 0.1, 0.03, 0.26, 0.012).rbox(s * 0.52, 0.36, -0.16, 0.022, 0.1, 0.3, 0.012);
  k.use(PLAIN, '#26282a', 0.4).box(0, 0.45, 0.24, 0.42, 0.012, 0.24, 'y');
  // Engine cover with its seam and louvres, dashboard cowl, mudguards.
  k.use(PAINT, BODY, 0.28).extrude([[-0.64, 0.45], [0.06, 0.45], [0.05, 0.62], [-0.06, 0.86], [-0.13, 0.9], [-0.64, 0.93]], 0.49, 0.035);
  k.extrude([[0.46, 0.45], [0.68, 0.45], [0.68, 0.9], [0.63, 1.04], [0.55, 1.08], [0.48, 1.02]], 0.46, 0.03);
  const arc = []; for (let i = 0; i <= 9; i++) { const a = 0.15 + (i / 9) * 2.6; arc.push([0.42 + Math.cos(a) * 0.4, 0.31 + Math.sin(a) * 0.4]); } for (let i = 9; i >= 0; i--) { const a = 0.15 + (i / 9) * 2.6; arc.push([0.42 + Math.cos(a) * 0.365, 0.31 + Math.sin(a) * 0.365]); }
  for (const s of [1, -1]) {
    k.push().move(s * 0.5, 0, 0).use(PAINT, BODY, 0.3).extrude(arc, 0.115, 0.012).pop();
    k.use(PLAIN, '#15171a', 0.2); for (let i = 0; i < 5; i++) k.box(s * 0.491, 0.6 + i * 0.045, -0.42, 0.002, 0.012, 0.13);
    wheel(k, s * 0.5, 0.31, 0.42, 0.31, 0.2, '#d8d9d4', 13); wheel(k, s * 0.46, 0.25, -0.82, 0.25, 0.17, '#d8d9d4', 11);
  }
  // Counterweight, cast in one piece, with the radiator grille and the towing pin.
  k.use(PAINT, IRON, 0.22).extrude([[-0.62, 0.53], [-1.04, 0.53], [-1.08, 0.3], [-1.17, 0.31], [-1.225, 0.42], [-1.24, 0.62], [-1.225, 0.8], [-1.17, 0.94], [-1.06, 1.01], [-0.9, 1.03], [-0.62, 0.98]], 0.54, 0.075);
  k.use(PLAIN, '#101214', 0.2); for (let i = 0; i < 6; i++) k.box(0, 0.62 + i * 0.038, -1.239, 0.27, 0.011, 0.006, 'Z');
  k.use(PLAIN, '#e6e5dc', 0.35).box(-0.36, 0.5, -1.238, 0.09, 0.035, 0.004, 'Z').use(GALV, '#a5aaac', 0.2).turned(0, 0.4, -1.23, [[0.03, 0], [0.03, 0.09, 1], [0, 0.09]], 10);
  for (const s of [1, -1]) k.use(PLAIN, '#b3241c', 0.1).rbox(s * 0.43, 0.89, -1.16, 0.05, 0.03, 0.045, 0.012).use(PLAIN, '#d98a2a', 0.1).rbox(s * 0.33, 0.89, -1.17, 0.035, 0.03, 0.045, 0.012);
  // Seat, wheel, levers, dials.
  k.use(PLAIN, '#1f2123', 0.3).rbox(0, 0.97, -0.34, 0.25, 0.05, 0.25, 0.035).rbox(0, 1.03, -0.32, 0.17, 0.035, 0.2, 0.03); for (const s of [1, -1]) k.rbox(s * 0.2, 1.045, -0.32, 0.05, 0.05, 0.22, 0.035);
  k.push().move(0, 1.27, -0.59).pitch(-0.16).rbox(0, 0, 0, 0.24, 0.26, 0.05, 0.045).rbox(0, 0.02, 0.045, 0.16, 0.2, 0.03, 0.028).pop();
  k.use(PLAIN, '#222426', 0.2).cyl(0, 1.0, 0.52, 0, 1.2, 0.27, 0.028, 0.022, 10).push().move(0, 1.21, 0.255).pitch(0.62).ring(0, 0, 0, 0.17, 0.014, 26, 7).box(0, 0, 0, 0.16, 0.012, 0.008).turned(-0.13, 0, 0.012, [[0.018, 0], [0.024, 0.03], [0, 0.045]], 8).pop();
  k.rbox(0, 1.09, 0.6, 0.24, 0.035, 0.07, 0.015); for (let i = 0; i < 3; i++) k.use(GALV, '#a5aaac', 0.2).cyl(-0.24 - i * 0.055, 1.05, 0.56, -0.24 - i * 0.055, 1.2, 0.5, 0.007, 0.007, 5).use(PLAIN, ['#17191b', '#b3241c', '#17191b'][i], 0.1).ball(-0.24 - i * 0.055, 1.21, 0.497, 0.019, 9, 6);
  // Guard over the driver: four posts, bars across, lamps and the beacon.
  k.use(PAINT, DARK, 0.3);
  for (const s of [1, -1]) k.tube([[s * 0.47, 0.98, 0.6], [s * 0.465, 1.6, 0.42], [s * 0.455, 2.02, 0.29], [s * 0.45, 2.075, 0.24], [s * 0.45, 2.09, 0.16], [s * 0.45, 2.1, -0.78], [s * 0.45, 2.085, -0.86], [s * 0.455, 2.02, -0.91], [s * 0.47, 1.0, -1.04]], 0.031, 9);
  for (const q of [0.2, -0.82]) k.rbox(0, 2.09, q, 0.45, 0.024, 0.035, 0.012); for (let i = 0; i < 7; i++) k.rbox(-0.36 + i * 0.12, 2.095, -0.31, 0.012, 0.018, 0.5, 0.005);
  for (const s of [1, -1]) k.use(PLAIN, '#26282a', 0.2).push().move(s * 0.47, 1.78, 0.42).pitch(Math.PI / 2 - 0.1).lathe([[0, -0.05], [0.05, -0.04], [0.07, 0.03, 1], [0.063, 0.03, 1], [0.055, 0.015]], 16).use(PLAIN, '#e9eae4', 0, 0.12).lathe([[0.06, 0.022], [0.03, 0.03], [0, 0.032]], 16).pop();
  k.use(PLAIN, '#26282a', 0.2).turned(-0.3, 2.12, -0.75, [[0.05, 0], [0.05, 0.03, 1], [0, 0.03]], 14).use(PLAIN, '#e07b1c', 0, 0.15).turned(-0.3, 2.15, -0.75, [[0.043, 0], [0.043, 0.06], [0.034, 0.085], [0, 0.092]], 14);
  // Mast: outer and inner channel, two rams, chains, the carriage with its backrest.
  for (const s of [1, -1]) {
    k.use(PAINT, DARK, 0.3).rbox(s * 0.335, 1.09, 0.8, 0.02, 1.03, 0.075, 0.008).rbox(s * 0.31, 1.09, 0.735, 0.045, 1.03, 0.012, 0.006).rbox(s * 0.31, 1.09, 0.865, 0.045, 1.03, 0.012, 0.006);
    k.use(GALV, '#7f8486', 0.25).rbox(s * 0.27, 1.12 + up * 0.5, 0.805, 0.026, 1.0, 0.052, 0.006);
    k.use(PAINT, DARK, 0.3).post(s * 0.17, 0.12, 0.79, 0.037, 1.0, 12, 2).use(GALV, '#e4e8ea', 0).post(s * 0.17, 1.1, 0.79, 0.023, 1.0 + up * 0.5, 10);
    k.use(RUST, '#5e5853', 0.1).box(s * 0.1, 1.2 + up, 0.83, 0.016, 0.8 - up * 0.5, 0.004);
    k.use(PAINT, DARK, 0.3).cyl(s * 0.3, 0.42, 0.44, s * 0.31, 0.72, 0.74, 0.035, 0.035, 10).use(GALV, '#e4e8ea', 0).cyl(s * 0.31, 0.7, 0.72, s * 0.315, 0.78, 0.79, 0.019, 0.019, 8);
  }
  k.use(PAINT, DARK, 0.3); for (const h of [0.2, 1.05, 2.09]) k.rbox(0, h, 0.725, 0.33, 0.045, 0.018, 0.008); k.rbox(0, 2.1 + up * 0.5, 0.81, 0.27, 0.03, 0.03, 0.008);
  k.push().move(0, up, 0);
  for (const h of [0.2, 0.56]) k.rbox(0, h, 0.905, 0.5, 0.05, 0.022, 0.008); for (const s of [1, -1]) k.rbox(s * 0.2, 0.38, 0.88, 0.03, 0.24, 0.02, 0.006);
  k.tube([[-0.5, 0.2, 0.915], [-0.5, 1.2, 0.915], [0.5, 1.2, 0.915], [0.5, 0.2, 0.915]], 0.019, 8); for (let i = 0; i < 5; i++) k.box(-0.32 + i * 0.16, 0.9, 0.915, 0.012, 0.3, 0.01);
  for (const s of [1, -1]) k.push().move(s * 0.24, 0, 0).use(GALV, '#6b6a68', 0.35).extrude([[0.925, 0.6], [0.925, 0.075], [2.02, 0.075], [2.05, 0.085], [2.04, 0.093], [1.05, 0.118], [0.985, 0.14], [0.968, 0.19], [0.965, 0.6]], 0.055, 0.006).pop();
  k.pop();
}

// The same seen from afar or on weak computers.
function farLift(k, lifted) {
  k.use(PAINT, '#d9771f', 0.3).extrude([[-0.62, 0.3], [0.1, 0.3], [0.05, 0.62], [-0.1, 0.9], [-0.62, 0.93]], 0.49).extrude([[0.46, 0.42], [0.68, 0.42], [0.66, 1.03], [0.52, 1.07]], 0.46);
  k.use(PAINT, '#3a3f41', 0.3).box(0, 0.32, 0.3, 0.38, 0.12, 0.4).extrude([[-0.62, 0.5], [-1.06, 0.5], [-1.1, 0.3], [-1.2, 0.34], [-1.24, 0.62], [-1.17, 0.94], [-1.0, 1.02], [-0.62, 0.98]], 0.54);
  k.use(PAINT, '#2c2d2e', 0.5).rbox(0, 0.98, -0.42, 0.24, 0.07, 0.24, 0.05).push().move(0, 1.25, -0.68).pitch(-0.15).rbox(0, 0, 0, 0.23, 0.24, 0.05, 0.04).pop();
  k.use(PAINT, '#2c2d2e', 0.2).cyl(0, 0.85, 0.4, 0, 1.18, 0.18, 0.025, 0.02, 6).push().move(0, 1.19, 0.17).pitch(0.6).ring(0, 0, 0, 0.17, 0.016, 14, 5).pop();
  for (const s of [1, -1]) {
    k.use(PAINT, '#2c2d2e', 0.5).tube([[s * 0.47, 0.85, 0.45], [s * 0.45, 2.02, 0.2], [s * 0.45, 2.05, -0.85], [s * 0.47, 0.95, -1.05]], 0.032, 6);
    wheel(k, s * 0.5, 0.31, 0.42, 0.31, 0.2, '#d9771f'); wheel(k, s * 0.46, 0.25, -0.82, 0.25, 0.17, '#d9771f');
    k.use(PAINT, '#3b3c3c', 0.6).box(s * 0.3, 1.05, 0.78, 0.045, 1.02, 0.06).box(s * 0.22, 1.05 + lifted, 0.84, 0.03, 0.95, 0.04);
    k.use(RUST, '#8d8580', 0).box(s * 0.24, 0.09 + lifted, 1.42, 0.055, 0.022, 0.55).box(s * 0.24, 0.35 + lifted, 0.9, 0.055, 0.27, 0.022);
  }
  for (const q of [-0.7, -0.4, -0.1]) k.use(PAINT, '#2c2d2e', 0.3).box(0, 2.05, q, 0.45, 0.014, 0.03);
  k.use(PAINT, '#3b3c3c', 0.5).box(0, 2.05, 0.78, 0.34, 0.05, 0.06).box(0, 0.45 + lifted, 0.89, 0.42, 0.04, 0.02).box(0, 0.2 + lifted, 0.89, 0.42, 0.04, 0.02).use(GALV, '#ffffff', 0.1).post(0, 0.3, 0.8, 0.04, 1.4 + lifted, 7);
}

// Flat pallet of sawn boards: seven on top, three below, on notched bearers.
function pallet(k, x, y, z) {
  if (k.least) { k.whole(() => k.use(PLAIN, '#a08c68', 0.6).box(x, y + 0.062, z, 0.555, 0.05, 0.5)); return; }
  if (k.plain) {
    k.use(PLAIN, '#a08c68', 0.6);
    for (let i = 0; i < 5; i++) k.box(x - 0.48 + i * 0.24, y + 0.12, z, 0.07, 0.012, 0.5);
    for (const q of [-0.45, 0, 0.45]) k.box(x, y + 0.055, z + q, 0.55, 0.05, 0.04); return;
  }
  const tones = ['#b09a72', '#a18a63', '#bba67e', '#97825e', '#ad9468', '#8f7c5c'], turn = Math.abs(Math.round(x * 31 + (y + k.m[7]) * 47 + z * 17));
  const board = (i, cx, cy, cz, hx, hy, hz) => { k.use(PLAIN, tones[(turn + i * 5) % 6], 0.55); if (k.grade.round < 1) k.box(cx, cy, cz, hx, hy, hz); else k.rbox(cx, cy, cz, hx, hy, hz, 0.004); };
  for (let i = 0; i < 7; i++) board(i, x - 0.495 + i * 0.165, y + 0.123, z, i % 6 ? 0.047 : 0.06, 0.0105, 0.5);
  for (let i = 0; i < 3; i++) board(i + 3, x - 0.48 + i * 0.48, y + 0.0105, z, 0.05, 0.0105, 0.5);
  for (const [i, q] of [[1, -0.455], [4, 0], [2, 0.455]]) { board(i, x, y + 0.093, z + q, 0.555, 0.02, 0.036); for (const c of [-0.445, 0, 0.445]) k.box(x + c, y + 0.047, z + q, c ? 0.11 : 0.14, 0.027, 0.036, 'yY'); }
}

function handcart(yard, x, z, yaw, seed) {
  const k = yard.small(x), random = rng(seed);
  k.at(x, Y, z, yaw, () => {
    k.use(GALV, '#ffffff', 0.55);
    k.box(0, 0.36, 0, 0.42, 0.015, 0.72).tube([[-0.42, 0.36, 0.75], [-0.42, 0.36, -0.72], [-0.38, 0.62, -1.35], [0.38, 0.62, -1.35], [0.42, 0.36, -0.72], [0.42, 0.36, 0.75]], 0.018, 5).post(-0.38, 0, 0.6, 0.015, 0.36, 4, 0).post(0.38, 0, 0.6, 0.015, 0.36, 4, 0);
    for (const s of [1, -1]) wheel(k, s * 0.5, 0.24, -0.1, 0.24, 0.06, '#8d9396');
    for (let i = 0; i < 3; i++) { const n = random.int(0, 2); for (let q = 0; q < n; q++) crate(k, 0, 0.38 + q * 0.27, 0.46 - i * 0.44, random.pick(['#2c6db5', '#e3b62f']), false, 0); }
  });
}

function crane(yard, x, z, yaw) {
  const k = yard.big(x), H = 4.6, R = 5.4;
  k.at(x, Y, z, yaw, () => {
    k.use(CONCRETE, '#b7b3a7', 0.8).rbox(0, 0.2, 0, 0.95, 0.24, 0.95, 0.05);
    const round = k.plain ? 14 : 26;
    k.use(PAINT, '#d7a327', 0.7).post(0, 0.4, 0, 0.27, H, round, 1, 0.24).turned(0, 1.7, 0, [[0.25, 0], [0.4, 0.02, 1], [0.4, 0.075, 1], [0.385, 0.08, 1], [0.385, 0.1, 1], [0.4, 0.105, 1], [0.4, 0.16, 1], [0.25, 0.18]], round);
    k.rbox(0, H + 0.35, -0.25, 0.36, 0.38, 0.62, 0.04);
    if (!k.plain) {
      // Foot flange on its studs, with gussets; bolts through the joint of the column.
      k.turned(0, 0.44, 0, [[0.5, 0, 1], [0.5, 0.035, 1], [0.26, 0.04]], round);
      const flat = (a, r, y, build) => { k.push().yaw(a).move(0, y, r); build(); k.pop(); };
      for (let i = 0; i < 8; i++) flat(i * Math.PI / 4, 0.25, 0.475, () => k.extrude([[0, 0], [0.19, 0], [0.19, 0.03], [0.02, 0.24], [0, 0.24]], 0.007, 0));
      k.use(GALV, '#b8b3a8', 0.6);
      const stud = [[0.028, 0, 1], [0.028, 0.025, 1], [0.014, 0.027], [0.014, 0.07, 1], [0, 0.07]];
      for (let i = 0; i < 8; i++) { const a = (i + 0.5) * Math.PI / 4; k.turned(Math.sin(a) * 0.42, 0.475, Math.cos(a) * 0.42, stud, 6); }
      for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; k.turned(Math.sin(a) * 0.345, 1.855, Math.cos(a) * 0.345, [[0.022, 0, 1], [0.022, 0.018, 1], [0, 0.02]], 6); }
      // Rungs up the back, and the cable that runs up beside them.
      k.use(PAINT, '#d7a327', 0.7);
      for (let y = 2.15; y < H - 0.1; y += 0.32) k.tube([[-0.17, y, -0.17], [-0.17, y, -0.36], [0.17, y, -0.36], [0.17, y, -0.17]], 0.012, 6);
      k.use(PLAIN, '#1d1f20', 0.3).tube([[0.37, 1.55, 0.05], [0.33, 1.72, 0.2], [0.24, 1.98, 0.13], [0.2, 2.3, 0.16], [0.19, H + 0.1, 0.16]], 0.017, 7);
      // Slewing ring under the head, a service plate, a load plate with its rating.
      k.use(PLAIN, '#2b2a28', 0.5).turned(0, H - 0.08, 0, [[0.3, 0, 1], [0.34, 0.01, 1], [0.34, 0.05, 1], [0.3, 0.06, 1]], round);
      for (const q of [1, -1]) k.use(PAINT, '#c4941f', 0.6).rbox(q * 0.362, H + 0.36, -0.32, 0.006, 0.25, 0.38, 0.004);
      k.use(PLAIN, '#efece2', 0.3).box(0, 1.35, 0.272, 0.13, 0.09, 0.004, 'z').use(PLAIN, '#b8322a', 0.1).box(0, 1.39, 0.277, 0.1, 0.018, 0.001, 'zxXyY').use(PLAIN, '#26282a', 0.1).box(0, 1.33, 0.277, 0.09, 0.008, 0.001, 'zxXyY').box(-0.02, 1.3, 0.277, 0.07, 0.008, 0.001, 'zxXyY');
    }
    // Boom: two chords laced together, with a stay.
    const up = 1.2, a = [0, H + 0.35, 0.3], b = [0, H + 0.35 + up, R], hi = [0, H + 1.05, 0.1];
    k.use(PAINT, '#d7a327', 0.7).cyl(...a, ...b, 0.085, 0.07, k.plain ? 7 : 14).cyl(...hi, 0, b[1] + 0.05, R - 0.1, 0.05, 0.05, k.plain ? 6 : 10);
    for (let i = 0; i < 9; i++) { const t = i / 9, u = (i + 0.5) / 9; const p = [0, lerp(a[1], b[1], t), lerp(a[2], R, t)], q = [0, lerp(hi[1], b[1] + 0.05, u), lerp(hi[2], R - 0.1, u)]; k.cyl(...p, ...q, 0.022, 0.022, k.plain ? 4 : 7, 0); }
    k.use(PAINT, '#3c4648', 0.5).cyl(-0.25, H + 0.72, -0.35, 0.25, H + 0.72, -0.35, 0.2, 0.2, 12).use(GALV, '#5e5c57', 0).tube([[0, H + 0.9, -0.3], [0, b[1] + 0.16, R]], 0.012, 3).tube([[0, b[1] + 0.05, R + 0.05], [0, 3.0, R + 0.05]], 0.012, 3);
    k.use(PAINT, '#d7a327', 0.6).rbox(0, 2.85, R + 0.05, 0.1, 0.17, 0.08, 0.03).use(RUST, '#7c736c', 0).tube(k.plain ? [[0, 2.7, R + 0.05], [0.03, 2.55, R + 0.05], [0.1, 2.48, R + 0.05], [0.13, 2.56, R + 0.05]] : [[0, 2.7, R + 0.05], [0, 2.61, R + 0.05], [-0.045, 2.55, R + 0.05], [-0.05, 2.49, R + 0.05], [0, 2.44, R + 0.05], [0.065, 2.46, R + 0.05], [0.09, 2.53, R + 0.05]], 0.022, k.plain ? 5 : 8);
    k.use(PAINT, '#6d7a7e', 0.6).rbox(0.42, 1.25, 0, 0.12, 0.3, 0.2, 0.02);
    if (!k.plain) {
      // Sheaves on the hook block and at the tip; the control box has buttons under a hood.
      const sheave = (y, z, r) => k.push().move(0, y, z).roll(Math.PI / 2).lathe([[0, -0.03], [r, -0.03, 1], [r * 0.8, 0], [r, 0.03, 1], [0, 0.03]], 18).pop();
      k.use(PAINT, '#3c4648', 0.4); sheave(3.02, R + 0.05, 0.085); sheave(b[1] + 0.08, R, 0.12);
      for (const q of [1, -1]) k.use(PAINT, '#d7a327', 0.6).box(q * 0.05, b[1] + 0.03, R - 0.02, 0.008, 0.13, 0.15).box(q * 0.05, 2.98, R + 0.05, 0.008, 0.1, 0.05);
      k.use(PAINT, '#5d696d', 0.5).box(0.43, 1.565, 0, 0.15, 0.008, 0.23).rbox(0.543, 1.25, 0, 0.004, 0.26, 0.17, 0.003);
      [['#2f8f4f', 0.1], ['#c4342a', 0.02], ['#23262a', -0.06]].forEach(([c, z]) => k.use(PLAIN, c, 0.15).push().move(0.547, 1.38, z).roll(-Math.PI / 2).lathe([[0.022, 0, 1], [0.022, 0.014], [0, 0.018]], 12).pop());
      k.use(GALV, '#ffffff', 0.2).box(0.55, 1.16, 0.14, 0.006, 0.035, 0.01);
    }
    k.proxy(() => k.use(PLAIN).post(0, 0, 0, 0.27, H + 0.7, 6).box(0, H + 0.95, 2.8, 0.09, 0.3, 2.6));
  });
  yard.solid(x, z, 0.95, 0.95, 4.5, { yaw, kind: 'pole' });
}

function floodMast(yard, x, z, yaw = Math.PI) {
  const k = yard.big(x), H = 12.5;
  addLamp({ x: x + Math.sin(yaw) * 0.4, y: Y + H + 0.2, z: z + Math.cos(yaw) * 0.4, color: LAMP.flood, power: 320, reach: 38, glow: 0.9, glare: 9, sea: true });
  k.at(x, Y, z, yaw, () => {
    k.use(CONCRETE, '#b9b5a9', 0.75).box(0, 0.22, 0, 0.42, 0.24, 0.42, 'y').use(GALV, '#e6e8e6', 0.55).post(0, 0.4, 0, 0.13, H, 10, 1, 0.075);
    k.box(0, H + 0.1, 0, 1.15, 0.04, 0.04).use(PAINT, '#8b989c', 0.5).rbox(0.02, 1.5, 0.17, 0.16, 0.28, 0.08, 0.02);
    for (const q of [-1, -0.36, 0.36, 1]) k.push().move(q, H + 0.32, 0.06).pitch(0.75).use(PAINT, '#c9ccca', 0.4).rbox(0, 0, 0, 0.22, 0.17, 0.09, 0.03).use(PLAIN, '#f2f0e4', 0, now.lamps ? 7 : 0.2).box(0, 0, 0.093, 0.18, 0.13, 0.004).pop();
    k.proxy(() => k.use(PLAIN).post(0, 0, 0, 0.12, H, 5, 0, 0.08).box(0, H + 0.3, 0, 1.2, 0.17, 0.1));
  });
  yard.solid(x, z, 0.4, 0.4, 5, { kind: 'pole' });
}

// Heap of net on the ground with its float line thrown over the top.
function heap(yard, x, z, r, colour, seed, floats = '#e8692b') {
  const k = yard.small(x), random = rng(seed), h = r * random.range(0.5, 0.68), rz = r * random.range(0.75, 1.05), turn = random() * 3;
  k.push().move(x, Y, z).yaw(turn);
  if (k.plain) { netPile(k, 0, 0, 0, r, rz, h, colour, seed, 0, 0.1); netPile(k, r * 0.55, 0, rz * 0.5, r * 0.6, r * 0.5, h * 0.55, colour, seed + 1, 0, 0.12); } else {
    k.use(NET, colour, 0.25); netHeap(k, 0, 0, 0, r, rz, h, seed, 28, 11); netHeap(k, r * 0.55, 0, rz * 0.5, r * 0.6, r * 0.5, h * 0.55, seed + 1, 20, 8);
    // Over the packed net a loose layer that lets it show through and breaks up its outline.
    const loose = yard.net(x);
    loose.use(MESH, colour, 0).push().move(x, Y, z).yaw(turn); netHeap(loose, 0, 0, 0, r, rz, h, seed, 18, 6, 0.05); loose.pop();
  }
  const pts = [];
  for (let i = 0; i <= 9; i++) { const t = i / 9, a = t * 3.6 + 0.4, d = 0.95 - 0.55 * Math.sin(t * Math.PI); pts.push([Math.cos(a) * r * d, 0.09 + h * Math.sqrt(Math.max(0, 1 - d * d)) * 1.08, Math.sin(a) * rz * d]); }
  floatLine(k, pts, floats, k.plain ? 1 : 2);
  k.proxy(() => k.use(PLAIN).lathe([[r, 0], [r * 0.8, h * 0.6], [0, h]], 7));
  k.pop();
  yard.claim(x, z, r * 1.2, rz * 1.2, 0, 'nets');
}

// Nets hung over a pipe frame to dry, thick folds above and open mesh below.
export function netRack(yard, x, z, length, yaw, colour, seed) {
  const k = yard.small(x), n = yard.net(x), random = rng(seed), h = 2.25, bays = Math.round(length / 2.4);
  k.push().move(x, Y, z).yaw(yaw); n.push().move(x, Y, z).yaw(yaw);
  k.use(PAINT, '#9aa5a6', 0.85);
  for (let i = 0; i <= bays; i++) { const q = lerp(-length / 2, length / 2, i / bays); for (const s of [1, -1]) k.cyl(q, 0, s * 0.55, q, h, 0, 0.027, 0.027, 6, 0); }
  k.cyl(-length / 2 - 0.2, h, 0, length / 2 + 0.2, h, 0, 0.03, 0.03, 6).cyl(-length / 2, 0.7, 0.38, length / 2, 0.7, 0.38, 0.02, 0.02, 5, 0);
  const p = [random() * 6, random() * 6];
  const drop = (u) => 1.55 + 0.35 * Math.sin(u * 9 + p[0]) * Math.sin(u * 4 + p[1]);
  const ripple = (u, v) => 0.09 * Math.sin(u * length * 3.1 + p[1]) * (0.3 + v) + 0.05 * Math.sin(u * length * 7.3 + p[0]) * v;
  if (n.plain) {
    // No see-through netting here: folds with gaps between them let the sea show.
    const count = Math.round(length / (n.least ? 0.62 : 0.44)), w = (length / count) * 0.27;
    n.use(MESH, colour, 0, 0.05);
    for (let i = 0; i < count; i++) {
      const u = (i + 0.5 + random.range(-0.18, 0.18)) / count, q = lerp(-length / 2, length / 2, u), low = h - drop(u) * random.range(0.86, 1.04), lean = random.range(-0.1, 0.1), out = 0.12 + ripple(u, 1);
      n.face([q - w * 1.25 + lean, low, out], [q + w * 1.25 + lean, low, out], [q + w * 0.7, h, 0.04], [q - w * 0.7, h, 0.04]);
    }
  }
  for (const s of [1, -1]) {
    if (!n.plain) n.use(MESH, colour, 0).patch(Math.round(length * 3), 5, (u, v) => [lerp(-length / 2 + 0.1, length / 2 - 0.1, u), h + 0.035 - drop(u) * v, s * (0.04 + 0.18 * v) + ripple(u, v)], [length * 1.3, 2]);
    // Bunched along the rail.
    k.use(NET, colour, 0.2).patch(Math.round(length * 2.4), 3, (u, v) => [lerp(-length / 2 + 0.1, length / 2 - 0.1, u), h + 0.05 - (0.18 + 0.12 * Math.sin(u * 23 + p[0])) * v, s * (0.045 + 0.05 * v) + ripple(u, 0) * 0.5], [length, 0.35]);
  }
  for (let i = 0; i < length * 2; i++) { const u = random(); k.use(PLAIN, random.pick(['#e8692b', '#e8692b', '#e9b22b', '#e8e6dd']), 0.35).ball(lerp(-length / 2, length / 2, u), h - drop(u) - 0.02 + 0.05, 0.22 * (random() < 0.5 ? 1 : -1) + ripple(u, 1), 0.07, 7, 5, 1.3); }
  k.proxy(() => k.use(PLAIN).face([-length / 2, 1.2, 0.1], [length / 2, 1.2, 0.1], [length / 2, h, 0], [-length / 2, h, 0]));
  k.pop(); n.pop();
  yard.claim(x, z, length / 2 + 0.2, 0.8, yaw, 'rack');
  yard.solid(x, z, length / 2, 0.35, 2.2, { yaw, claim: false });
}

// Slatted trays of split fish in the sun.
function dryingRack(yard, x, z, yaw, seed) {
  const k = yard.small(x), n = yard.net(x), random = rng(seed);
  k.push().move(x, Y, z).yaw(yaw); n.push().move(x, Y, z).yaw(yaw);
  k.use(PLAIN, TIMBER, 0.6);
  k.whole(() => { for (const a of [1, -1]) for (const b of [1, -1]) k.box(a * 0.86, 0.5, b * 0.42, 0.025, 0.5, 0.025); }); // no tray may hang in the air
  for (const [h, tilt] of [[0.62, 0], [1.0, 0.12]]) {
    k.push().move(0, h, 0).pitch(tilt); n.push().move(0, h, 0).pitch(tilt);
    k.use(PLAIN, '#a8977a', 0.6).box(0, 0, 0.45, 0.92, 0.03, 0.02).box(0, 0, -0.45, 0.92, 0.03, 0.02).box(0.91, 0, 0, 0.02, 0.03, 0.45).box(-0.91, 0, 0, 0.02, 0.03, 0.45);
    n.use(MESH, '#3f7f9a', 0).face([-0.9, 0.0, 0.44], [0.9, 0.0, 0.44], [0.9, 0.0, -0.44], [-0.9, 0.0, -0.44]);
    if (k.plain) k.use(PLAIN, '#c9a883', 0.3).face([-0.88, 0.02, 0.42], [0.88, 0.02, 0.42], [0.88, 0.02, -0.42], [-0.88, 0.02, -0.42]);
    else for (let i = 0; i < 6; i++) for (let j = 0; j < 3; j++) {
      if (random() < 0.12) continue;
      const cx = -0.75 + i * 0.3, cz = -0.28 + j * 0.28, w = random.range(-0.15, 0.15), c = random.pick(['#d6b48a', '#c99f74', '#dcc3a0']);
      k.push().move(cx, 0.014, cz).yaw(w).move(0, 0, -0.125).pitch(-Math.PI / 2).use(PLAIN, c, 0.2);
      splitFish(k, [[0, 0.014], [0.022, 0.048], [0.06, 0.07], [0.12, 0.062], [0.175, 0.03], [0.2, 0.017], [0.25, 0.046]], 0.014);
      k.pop();
    }
    k.pop(); n.pop();
  }
  k.proxy(() => k.use(PLAIN).box(0, 1.0, 0, 0.9, 0.04, 0.44, 'yY').box(0, 0.62, 0, 0.9, 0.04, 0.44, 'yY').box(0.86, 0.5, 0.42, 0.03, 0.5, 0.03, 'yY').box(-0.86, 0.5, 0.42, 0.03, 0.5, 0.03, 'yY').box(0.86, 0.5, -0.42, 0.03, 0.5, 0.03, 'yY').box(-0.86, 0.5, -0.42, 0.03, 0.5, 0.03, 'yY'));
  k.pop(); n.pop();
  yard.claim(x, z, 1, 0.55, yaw, 'rack');
}

function tarpPile(yard, x, z, hx, hz, h, yaw, colour, seed) {
  const k = yard.small(x), random = rng(seed), p = [random() * 6, random() * 6, random() * 6];
  k.push().move(x, Y, z).yaw(yaw).use(TARP, colour, 0.35);
  const fall = (t) => Math.min(1, Math.max(0, (1 - Math.abs(t)) * 3.2));
  k.patch(18, 14, (u, v) => {
    const a = u * 2 - 1, b = v * 2 - 1, e = Math.min(fall(a), fall(b)), s = e * e * (3 - 2 * e);
    const lump = 0.86 + 0.14 * Math.sin(a * 3.1 + p[0]) * Math.cos(b * 2.7 + p[1]), fold = 0.05 * Math.sin((a * 9 + b * 5) + p[2]) * (1 - s);
    return [a * hx * (1.06 - 0.06 * s) + fold, h * s * lump + 0.02 + 0.05 * (1 - s) * Math.abs(Math.sin(a * 11 + b * 13)), b * hz * (1.06 - 0.06 * s) + fold];
  }, [hx * 2.6, hz * 2.6], true);
  // Lashings and weights.
  k.use(ROPE, '#e4dcc2', 0.3);
  for (const t of [-0.4, 0.35]) { const pts = []; for (let i = 0; i <= 10; i++) { const b = (i / 10) * 2 - 1, e = Math.min(fall(t), fall(b)), s = e * e * (3 - 2 * e); pts.push([t * hx, h * s * (0.86 + 0.14 * Math.sin(t * 3.1 + p[0]) * Math.cos(b * 2.7 + p[1])) + 0.045, b * hz * 1.04]); } k.tube(pts, 0.012, 4); }
  for (let i = 0; i < 5; i++) k.use(CONCRETE, '#b5b1a5', 0.6).box(random.range(-hx, hx), 0.07, (random() < 0.5 ? 1 : -1) * hz * 1.02, 0.17, 0.08, 0.08);
  k.proxy(() => k.use(PLAIN).box(0, h * 0.42, 0, hx * 0.75, h * 0.45, hz * 0.75, 'y'));
  k.pop();
  yard.solid(x, z, hx * 0.8, hz * 0.8, h * 0.8, { yaw });
}

// Octopus pots stacked on their sides, tied in rows.
export function pots(yard, x, z, yaw, across, high) {
  const k = yard.small(x);
  k.push().move(x, Y, z).yaw(yaw);
  if (k.plain) {
    // Far off, a stack of round mouths reads as one brown wedge.
    const h = high * 0.225, foot = across * 0.135, head = (across - high) * 0.135 + 0.1;
    k.use(NET, '#a8593a', 0.5);
    for (const s of [1, -1]) k.face([-s * foot, 0, s * 0.15], [s * foot, 0, s * 0.15], [s * head, h, s * 0.13], [-s * head, h, s * 0.13]).face([s * foot, 0, 0.15 * s], [s * foot, 0, -0.15 * s], [s * head, h, -0.13 * s], [s * head, h, 0.13 * s]);
    k.box(0, h - 0.02, 0, head, 0.02, 0.13);
  } else for (let j = 0; j < high; j++) for (let i = 0; i < across - j; i++) {
    k.push().move((i - (across - j - 1) / 2) * 0.27, 0.14 + j * 0.225, 0).pitch(Math.PI / 2);
    k.use(PLAIN, (i * 7 + j * 3) % 4 ? '#8a4a30' : '#6f3c2a', 0.7).lathe([[0.07, -0.16], [0.118, -0.14], [0.137, -0.04], [0.13, 0.06], [0.115, 0.115], [0.119, 0.14], [0.108, 0.15], [0.098, 0.142], [0.05, -0.05]], k.grade.round < 1 ? 9 : 13).pop();
  }
  k.proxy(() => k.use(PLAIN).box(0, high * 0.11, 0, across * 0.12, high * 0.11, 0.15));
  k.pop();
  yard.claim(x, z, across * 0.14, 0.2, yaw);
}

// Cages of floats, and marker poles with their flags lying ready.
function floatCage(yard, x, z, yaw, seed) {
  const k = yard.small(x), random = rng(seed);
  k.push().move(x, Y, z).yaw(yaw).use(PAINT, '#7d8a8c', 0.85);
  for (const a of [1, -1]) for (const b of [1, -1]) k.box(a * 1.2, 0.65, b * 0.7, 0.03, 0.65, 0.03);
  if (k.plain) k.use(PLAIN, '#d8662c', 0.4).box(0, 0.7, 0, 1.16, 0.62, 0.66).use(PLAIN, '#e9b22b', 0.4).box(0.3, 0.72, 0, 0.3, 0.61, 0.67);
  else for (const h of [0.1, 0.5, 0.9, 1.28]) k.box(0, h, 0.7, 1.2, 0.018, 0.012).box(0, h, -0.7, 1.2, 0.018, 0.012).box(1.2, h, 0, 0.012, 0.018, 0.7).box(-1.2, h, 0, 0.012, 0.018, 0.7);
  if (!k.plain) for (let j = 0; j < 3; j++) for (let i = 0; i < 4; i++) for (let q = 0; q < 2; q++) if (j < 2 || random() < 0.7) k.use(PLAIN, random.pick(['#e8692b', '#e8692b', '#e8692b', '#e9b22b', '#2f6fb5']), 0.45).ball(-0.86 + i * 0.57 + random.range(-0.04, 0.04), 0.3 + j * 0.48, -0.32 + q * 0.62 + random.range(-0.04, 0.04), 0.275, 11, 7);
  k.proxy(() => k.use(PLAIN).box(0, 0.7, 0, 1.2, 0.65, 0.7));
  k.pop();
  yard.solid(x, z, 1.2, 0.7, 1.3, { yaw });
}
function markerPoles(yard, x, z, yaw, seed) {
  const k = yard.small(x), random = rng(seed);
  k.push().move(x, Y, z).yaw(yaw);
  for (const q of [-1.3, 1.3]) k.use(PLAIN, TIMBER, 0.6).box(q, 0.3, 0, 0.05, 0.3, 0.05).box(q, 0.62, 0, 0.06, 0.03, 0.55);
  for (let i = 0; i < 9; i++) {
    const w = -0.42 + i * 0.105, a = random.range(-0.3, 0.3), c = random.pick(['#c8372c', '#e9b22b', '#1f2a33', '#e8692b']);
    k.use(PLAIN, '#c9b277', 0.5).cyl(-2.4 + a, 0.67 + random() * 0.06, w, 2.2 + a, 0.67 + random() * 0.05, w * 0.8, 0.02, 0.014, 5).use(PLAIN, '#e8e4d8', 0.4).cyl(-1.4 + a, 0.69, w, -1.0 + a, 0.69, w * 0.96, 0.075, 0.075, 8);
    k.use(TARP, c, 0.3).face([1.75 + a, 0.7, w * 0.8], [2.2 + a, 0.69, w * 0.8], [2.2 + a, 0.35, w * 0.8 + 0.06], [1.75 + a, 0.3, w * 0.8 + 0.04]);
  }
  k.pop();
  yard.claim(x, z, 2.5, 0.6, yaw);
}

// Big net buoys roped together in a double row.
export function buoys(yard, x, z, n, seed) {
  const k = yard.small(x), random = rng(seed), palette = ['#e8692b', '#e8692b', '#e9b22b', '#22262a', '#e8692b'];
  for (let j = 0; j < 2; j++) for (let i = 0; i < n - j; i++) {
    if (k.least) { const a = x + (i - (n - 1) / 2 + j * 0.5) * 0.86, y = Y + 0.4 + j * 0.62, r = 0.41; k.use(PLAIN, random.pick(palette), 0.5).box(a, y, z, r * 0.92, r * 0.62, r * 0.7, 'y').face([a - r * 0.5, y + r, z + r * 0.45], [a + r * 0.5, y + r, z + r * 0.45], [a + r * 0.5, y + r, z - r * 0.45], [a - r * 0.5, y + r, z - r * 0.45]); continue; }
    const r = 0.42, cx = x + (i - (n - 1) / 2 + j * 0.5) * 0.86, cy = Y + r - 0.02 + j * 0.62, cz = z + j * 0.1 + random.range(-0.05, 0.05);
    k.push().move(cx, cy, cz).yaw(random() * 6).pitch(random.range(0.9, 1.6));
    k.use(PLAIN, random.pick(palette), 0.6).ball(0, 0, 0, r, 24, k.plain ? 9 : 12).lathe([[0.15, r - 0.035], [0.12, r - 0.005], [0.1, r + 0.03], [0.095, r + 0.075], [0.085, r + 0.085], [0.045, r + 0.085, 1], [0.045, r + 0.05, 1], [0, r + 0.05]], 12).lathe([[r * 0.999, -0.012], [r + 0.004, 0], [r * 0.999, 0.012]], 24);
    k.pop();
  }
  k.use(ROPE, '#d8cfae', 0.3).tube(Array.from({ length: n * 2 + 1 }, (_, i) => [x + (i / 2 - n / 2) * 0.86, Y + 0.02 + 0.5 * (i % 2 ? 0 : 0.5), z - 0.42 - 0.1 * (i % 2)]), 0.02, 4);
  k.proxy(() => k.use(PLAIN).box(x, Y + 0.4, z, n * 0.42, 0.4, 0.36, 'y').box(x + 0.2, Y + 1.05, z + 0.1, (n - 1) * 0.42, 0.3, 0.3));
  yard.solid(x, z, n * 0.43, 0.42, 1.3);
}

export function pallets(yard, x, z, yaw, n) {
  const k = yard.small(x);
  k.push().move(x, Y, z).yaw(yaw);
  for (let i = 0; i < n; i++) { k.push().move(0.03 * Math.sin(i * 2.3), i * 0.135, 0.03 * Math.cos(i * 3.1)).yaw(0.05 * Math.sin(i * 1.7)); pallet(k, 0, 0, 0); k.pop(); }
  k.proxy(() => k.use(PLAIN).box(0, n * 0.0675, 0, 0.55, n * 0.0675, 0.5, 'y'));
  k.pop();
  yard.solid(x, z, 0.56, 0.52, n * 0.135, { yaw });
}

function blocks(yard, x, z, yaw, seed) {
  const k = yard.small(x), random = rng(seed);
  k.push().move(x, Y, z).yaw(yaw);
  for (let i = 0; i < 5; i++) k.use(CONCRETE, '#b3afa2', 0.8).rbox(-2 + (i % 3) * 1.25 + (i > 2 ? 0.6 : 0), 0.4 + (i > 2 ? 0.8 : 0), random.range(-0.08, 0.08), 0.58, 0.4, 0.5, 0.04).use(RUST, '#a8978a', 0).tube([[-0.14, 0, 0], [-0.12, 0.13, 0], [0.12, 0.13, 0], [0.14, 0, 0]].map(([a, b, c]) => [a - 2 + (i % 3) * 1.25 + (i > 2 ? 0.6 : 0), b + 0.8 + (i > 2 ? 0.8 : 0), c]), 0.014, 4);
  k.proxy(() => k.use(PLAIN).box(-0.75, 0.4, 0, 1.85, 0.4, 0.5, 'y').box(-0.75, 1.2, 0, 1.2, 0.4, 0.5));
  k.pop();
  const c = Math.cos(yaw), s = Math.sin(yaw);
  yard.solid(x - 0.75 * c, z + 0.75 * s, 1.85, 0.52, 1.5, { yaw });
}

// Sawn timber from one point to another in the plane z, with the grain along it.
function timber(k, x0, y0, x1, y1, z, w, d, colour = '#e8d9bb') {
  k.use(k.plain ? PLAIN : WOOD, k.plain ? TIMBER : colour, 0.5).push().move((x0 + x1) / 2, (y0 + y1) / 2, z).roll(Math.atan2(x0 - x1, y1 - y0)).rbox(0, 0, 0, w / 2, Math.hypot(x1 - x0, y1 - y0) / 2, d / 2, 0.008).pop();
}

// What a boat stands on ashore: sleepers under the keel and shores wedged against the bilge.
// `y` is the ground; on the slip, sloping by `tilt`, a carriage on wheels takes their place.
export function cradle(yard, x, z, yaw, shape, y = Y, tilt = 0) {
  const k = yard.small(x), build = () => stand(k, x, z, yaw, shape, y, tilt);
  // Thin or not, the shores are always drawn: without them the boat would float.
  if (k.plain) k.whole(build); else build();
}

function stand(k, x, z, yaw, shape, y, tilt) {
  const { length: L, beam: B, draft } = shape, up = draft + 0.24, screw = shape.run > 0, keel = up - draft - (screw ? 0.13 : 0.06);
  k.push().move(x, y, z).yaw(yaw).pitch(-tilt);
  for (const q of [-0.27, 0, 0.23]) {
    const at = L * q, low = -draft * 0.42, [nx, ny] = shape.facing(at, low), hx = shape.room(at, low) + nx * 0.02, hy = low + up + ny * 0.02;
    if (tilt) {
      k.use(PAINT, '#4d6470', 0.75).box(0, keel - 0.07, at, B * 0.5, 0.07, 0.06);
      if (!k.plain) k.box(0, keel - 0.004, at, B * 0.5, 0.004, 0.085).box(0, keel - 0.136, at, B * 0.5, 0.004, 0.085);
      for (const s of [1, -1]) k.push().move(s * (hx + 0.16), keel, at).roll(s * 0.12).box(0, (hy - keel) / 2, 0, 0.045, (hy - keel) / 2, 0.045).pop();
    } else {
      timber(k, -B * 0.5, keel / 2, B * 0.5, keel / 2, at, keel, 0.2);
      if (!k.plain) timber(k, -0.24, keel / 2 + 0.002, 0.24, keel / 2 + 0.002, at + 0.19, keel, 0.12, '#cdbb98');
      for (const s of [1, -1]) {
        timber(k, s * (hx + 0.34), keel, s * (hx + 0.05), hy - 0.03, at, 0.1, 0.08);
        // Wedges driven in at the foot.
        if (!k.plain) k.use(WOOD, '#f0e2c4', 0.4).push().move(s * (hx + 0.42), keel, at).yaw(s > 0 ? -Math.PI / 2 : Math.PI / 2).extrude([[-0.12, 0], [0.1, 0], [0.1, 0.055]], 0.04, 0).pop();
      }
    }
    // Pad of old carpet and rubber between the timber and the paint.
    if (!k.plain) for (const s of [1, -1]) k.push().move(s * hx, hy, at).roll(s * Math.asin(ny)).use(PLAIN, '#2a2b2c', 0.4).rbox(s * 0.014, 0, 0, 0.014, 0.12, 0.09, 0.01).use(WOOD, '#d8c8a6', 0.5).rbox(s * 0.045, 0, 0, 0.018, 0.1, 0.075, 0.006).pop();
  }
  if (tilt) for (const s of [1, -1]) {
    k.use(PAINT, '#4d6470', 0.75).box(s * B * 0.27, keel - 0.07, L * -0.02, 0.05, 0.068, L * 0.27);
    if (!k.plain) for (const q of [-0.24, 0.2]) k.push().move(s * B * 0.27 + s * 0.075, 0.02 - 0.02, L * q).roll(-Math.PI / 2).use(LAYER.RUST, '#b9aaa0', 0.3).lathe([[0, -0.035], [0.085, -0.035, 1], [0.085, 0.02], [0.11, 0.022], [0.11, 0.035, 1], [0, 0.035]], 16).pop();
  }
  k.pop();
}

// A small davit at the edge, for lifting skiffs and boxes out of the water.
function davit(yard, x, z, yaw) {
  const k = yard.small(x), H = 2.5, R = 2.7;
  k.at(x, Y, z, yaw, () => {
    k.use(CONCRETE, '#b7b3a7', 0.8);
    if (k.plain) k.box(0, 0.12, 0, 0.42, 0.12, 0.42, 'y'); else k.rbox(0, 0.1, 0, 0.42, 0.14, 0.42, 0.03);
    k.use(PAINT, '#3f7fa6', 0.75).post(0, 0.2, 0, 0.12, H, k.plain ? 6 : 18);
    if (!k.plain) {
      // Foot plate with studs, collar the arm turns in, hand winch with its crank and drum.
      k.rbox(0, 0.25, 0, 0.24, 0.012, 0.24, 0.005).turned(0, 1.7, 0, [[0.12, 0], [0.145, 0.01, 1], [0.145, 0.1, 1], [0.12, 0.11]], 18).turned(0, H - 0.02, 0, [[0.12, 0], [0.145, 0.01, 1], [0.145, 0.08, 1], [0.1, 0.1]], 18);
      k.use(GALV, '#c9c4b8', 0.6); for (const p of [1, -1]) for (const q of [1, -1]) k.turned(p * 0.18, 0.262, q * 0.18, [[0.024, 0, 1], [0.024, 0.02, 1], [0.012, 0.022], [0.012, 0.055, 1], [0, 0.055]], 6);
      k.use(PAINT, '#3c4648', 0.4).cyl(-0.24, 1.15, 0.24, 0.2, 1.15, 0.24, 0.075, 0.075, 16).use(GALV, '#ffffff', 0.3).tube([[0.2, 1.15, 0.24], [0.27, 1.15, 0.24], [0.27, 1.38, 0.3], [0.36, 1.38, 0.3]], 0.012, 7).use(PLAIN, '#23262a', 0.3).cyl(0.31, 1.38, 0.3, 0.42, 1.38, 0.3, 0.02, 0.02, 10);
    }
    const bends = k.plain ? 3 : 11, arm = []; for (let i = 0; i <= bends; i++) { const t = i / bends; arm.push([0, H + 0.1 + 0.95 * Math.sin(t * 1.75), R * t]); }
    k.tube(arm, 0.075, k.plain ? 4 : 14);
    const [, y, tip] = arm[arm.length - 1];
    if (!k.least) k.cyl(0, H * 0.62, 0.08, 0, H + 0.72, R * 0.36, 0.04, 0.04, k.plain ? 5 : 10, 0);
    k.use(PAINT, '#3c4648', 0.5).rbox(0.02, 1.15, 0.2, 0.17, 0.2, 0.14, 0.03).use(GALV, '#5e5c57', 0).cyl(0, y, tip - 0.04, 0, 1.35, tip - 0.04, 0.02, 0.02, 4, 0).use(PAINT, '#d7a327', 0.6).rbox(0, 1.3, tip - 0.04, 0.07, 0.12, 0.06, 0.02);
    k.proxy(() => k.use(PLAIN).post(0, 0, 0, 0.13, H + 0.4, 5).box(0, H + 0.85, R * 0.55, 0.07, 0.07, R * 0.45));
  });
  yard.solid(x, z, 0.42, 0.42, 2.6, { yaw, kind: 'pole' });
}

export function placeGear(yard) {
  const { signs } = yard, random = rng(2024);
  for (const x of [-494, -352, -243, -128, -8, 92, 186, 302]) floodMast(yard, x, 627.0, x % 5 ? Math.PI : Math.PI * 0.94);

  // Near the start line.
  for (const i of [0, 1, 2, 3, 6, 7]) nobori(yard, -446 + i * 9, 608.9, i % 2 ? 'banner2' : 'banner', 0.4);
  keiTruck(yard, -386, 612.4, -Math.PI / 2 + 0.03, { load: 'crates', seed: 3 });
  netRack(yard, -455, 612.8, 11, 0.02, '#2f5f58', 11); netRack(yard, -454, 616, 9.5, 0.0, '#46697a', 12);
  heap(yard, -442.5, 616.5, 1.5, '#3f5a50', 31); heap(yard, -439.4, 613.4, 1.15, '#6b4f3a', 33, '#e9b22b');
  heap(yard, -391.6, 625.4, 1.55, '#2f5f58', 35); heap(yard, -388.2, 623.4, 1.2, '#7a4a2e', 37, '#e8e6dd');
  tarpPile(yard, -424, 624.4, 2.1, 1.5, 1.35, 0.1, '#2f6fc0', 41);
  floatCage(yard, -417.5, 625.2, 0.12, 43); pots(yard, -412.8, 625.6, 0.05, 9, 5); pots(yard, -412.7, 625.0, 0.02, 8, 3);
  markerPoles(yard, -379.5, 624.6, 0.1, 47); handcart(yard, -397.5, 612.6, 1.1, 51); blocks(yard, -461.5, 625.2, 0.1, 53);
  dryingRack(yard, -434, 624.6, 0.05, 55); dryingRack(yard, -431.6, 624.4, -0.04, 56); dryingRack(yard, -429.2, 624.7, 0.02, 57);

  // By the market and the ice plant.
  keiTruck(yard, -298.6, 610.9, Math.PI / 2, { load: 'foam', seed: 5, colour: '#dfe3e3' });
  forklift(yard, -309.4, 628.2, -1.9, 0.12, true); handcart(yard, -349.8, 617.4, 0.3, 61); handcart(yard, -298.8, 624.6, 2.4, 62);
  crane(yard, -276.8, 626.9, 0.35);
  // Net-mending ground.
  heap(yard, -268, 617, 1.9, '#3f5a50', 71); heap(yard, -263.6, 619.8, 1.4, '#2f5f58', 73, '#e9b22b'); heap(yard, -259.5, 616.4, 1.6, '#6b4f3a', 75);
  netRack(yard, -251, 613.2, 9.6, 0.03, '#6b4f3a', 77); netRack(yard, -238.5, 613.6, 7.2, -0.03, '#2f5f58', 78);
  tarpPile(yard, -254, 624.2, 1.7, 1.2, 1.1, 0.4, '#3a7bc8', 79); floatCage(yard, -236, 624.9, 0.05, 81); blocks(yard, -230.4, 619.4, 1.4, 83);

  // Around the opening beside the co-op: what has just come out of the boats.
  davit(yard, -225.6, 630.2, 0.1); heap(yard, -228.2, 616.6, 1.5, '#46697a', 84, '#e9b22b');
  pallets(yard, -227.3, 611.4, 0.08, 5); pallets(yard, -208.2, 614.6, 0.12, 5);
  heap(yard, -188.4, 623.4, 1.6, '#3f5a50', 86); floatCage(yard, -182.6, 625.0, -0.05, 87);
  netRack(yard, -196.4, 625.4, 8, 0.03, '#46697a', 89);

  // Co-op yard.
  keiTruck(yard, -188.6, 614.6, Math.PI, { load: 'nets', seed: 7 }); keiTruck(yard, -186.0, 614.8, Math.PI - 0.04, { load: 'none', seed: 8, colour: '#7e9a8a' });
  for (const x of [-190, -187.3, -184.6]) yard.mark(MARK.LINE, x, 614.6, 0.06, 2.4, { colour: '#dcdad0', strength: 0.8 });
  for (let i = 0; i < 6; i++) dryingRack(yard, -153 + i * 2.35 + (i > 2 ? 0.8 : 0), 617.4 + (i % 2) * 0.2, random.range(-0.06, 0.06), 90 + i);
  for (let i = 0; i < 4; i++) dryingRack(yard, -151 + i * 2.35, 620.4, random.range(-0.06, 0.06), 100 + i);
  forklift(yard, -112, 620.6, 0.7, 0.5, true); heap(yard, -139.5, 624.9, 1.5, '#46697a', 110); pots(yard, -120, 624.8, 0.0, 10, 6); pots(yard, -120, 624.2, 0.0, 9, 4);
  heap(yard, -104.6, 623.8, 1.7, '#3f5a50', 111); tarpPile(yard, -98.4, 616.4, 1.9, 1.4, 1.25, -0.1, '#2f6fc0', 113); markerPoles(yard, -131.5, 613, 0.04, 114);

  // Net sheds.
  handcart(yard, -31.2, 622, 0.8, 121); heap(yard, -42.6, 621.6, 1.35, '#6b4f3a', 122); floatCage(yard, -19.5, 615, 1.5, 123); pots(yard, -45.4, 614, 1.5, 9, 5);
  netRack(yard, 4, 613, 12, 0.0, '#2f5f58', 124); netRack(yard, 4.4, 616.4, 10, 0.02, '#8a5a34', 125); heap(yard, 12.8, 618.6, 1.6, '#3f5a50', 126);
  keiTruck(yard, -14.6, 621.6, 2.5, { load: 'nets', seed: 9 }); tarpPile(yard, 52, 622.6, 2.2, 1.5, 1.3, 0.12, '#3d7a5e', 127); blocks(yard, 60, 616, 0.1, 128);
  markerPoles(yard, 40, 613.6, -0.05, 129); heap(yard, 40, 624.4, 1.5, '#46697a', 130, '#e9b22b');

  // Past the fuel point to the slipway.
  keiTruck(yard, 138.4, 620.4, 0.15, { load: 'crates', seed: 11 }); handcart(yard, 156, 622, 2, 131); heap(yard, 160.4, 616.6, 1.7, '#2f5f58', 132); heap(yard, 164.4, 618.4, 1.3, '#7a4a2e', 133);
  crane(yard, 172, 626.9, -0.3); netRack(yard, 184, 613, 10, 0.02, '#46697a', 134); pots(yard, 222, 624.6, 0, 9, 5); floatCage(yard, 226.5, 624.8, 0, 135);
  tarpPile(yard, 252, 623.8, 1.9, 1.3, 1.1, 0.3, '#2f6fc0', 136); heap(yard, 262, 616, 1.6, '#6b4f3a', 137); netRack(yard, 274, 613, 9, 0.05, '#2f5f58', 138);

  // Things that flick past close behind the parapet.
  buoys(yard, -70, 612.2, 7, 141); buoys(yard, 62, 612.4, 6, 142); buoys(yard, -224.4 + 14, 625.4, 6, 143); buoys(yard, 206 + 26, 612.2, 7, 144); buoys(yard, -465.6, 612.4, 5, 145);
  pallets(yard, -62.6, 612.4, 0.1, 7); pallets(yard, -61.2, 612.5, -0.1, 4); pallets(yard, 70.4, 613.2, 0.3, 6); pallets(yard, 24, 612.6, 0, 8); pallets(yard, 158, 612.6, 0.2, 7); pallets(yard, -273.6, 616.2, 0.1, 5); pallets(yard, 254, 612.6, 0, 6);
  pots(yard, 90, 612.6, 0, 10, 6); pots(yard, 90, 613.2, 0, 9, 4); pots(yard, -132, 611.8, 0, 9, 5); pots(yard, 296, 612.6, 0, 9, 6);

  // Coils, hoses and stains wherever people work.
  for (let i = 0; i < 46; i++) {
    const x = random.range(-490, 322), z = random.range(625.6, 628);
    if (!yard.ctx.placement?.isFree(x, z, 0.6)) continue;
    coil(yard.small(x), x, Y, z, random.range(0.24, 0.42), random.pick(['#d8cfae', '#3f7fb0', '#c9742e', '#b9b7ad', '#4d8a62']), random.int(3, 5));
  }
  for (let i = 0; i < 70; i++) {
    const x = random.range(-490, 322), z = random.range(610, 630), r = random.range(0.5, 1.7), t = random();
    if (t < 0.34) yard.puddle(x, z, r * 1.5, r * 0.8, random() * 3); else if (t < 0.62) yard.mark(MARK.DAMP, x, z, r * 1.8, r * 1.1, { yaw: random() * 3 }); else if (t < 0.85) yard.mark(MARK.OIL, x, z, r * 0.7, r * 0.5, { yaw: random() * 3 }); else yard.mark(MARK.GUANO, x, random.range(629, 631), r * 0.5, r * 0.5, { colour: '#d9d6cb' });
  }
  // Water standing in the open where the light catches it from the road.
  for (const [x, z, a, b] of [[-420, 618.5, 3.2, 1.3], [-400.5, 615.5, 2.6, 1.0], [-366, 617, 3.6, 1.5], [-272, 612.5, 2.4, 0.9], [-217, 616, 3.4, 1.4], [-168, 616, 3.0, 1.2], [-86, 615, 3.4, 1.4], [79, 616, 3.2, 1.3], [204, 615, 3.4, 1.2]]) yard.puddle(x, z, a, b, 0.2);

  // Lifebuoys and warning boards along the edge.
  for (const x of [-436, -368, -217, -88, 66, 204, 290]) {
    const k = yard.small(x);
    k.at(x, Y, 628.4, Math.PI, () => {
      k.use(PAINT, '#e2571f', 0.5).post(-0.45, 0, 0, 0.03, 1.9, 6).post(0.45, 0, 0, 0.03, 1.9, 6).box(0, 1.55, 0, 0.45, 0.36, 0.02);
      k.push().move(0, 0.95, 0.09).pitch(Math.PI / 2).use(PLAIN, '#e2571f', 0.3).ring(0, 0, 0, 0.29, 0.065, 16, 7).pop();
      k.sign(signs.rects.danger, 0, 1.55, 0.03, 0.4, 0.3);
    });
  }
}
