// The village on the south shore of the bay: a curved row of old boathouses standing with
// their feet in the water, boats kept downstairs, people living above, and houses in
// terraces up to the temple. It lies 25 degrees left of the way the road points from s 3980
// to 4200, so the player drives towards it. Also the oyster rafts and the pine islet.
import * as THREE from 'three';
import { clamp, lerp, rng } from '../../core/math.js';
import { Kit, LAYER } from './kit.js';
import { now } from '../../core/daytime.js';
import { LAMP, addLamp } from '../../fx/lamps.js';

const { PLAIN, CORR, GALV, WOOD, CONCRETE, NET, TARP, TILES, GLASS } = LAYER;

// Front line of the row, from the head of the bay round to the cape by the bridge.
const FRONT = [[-572, 386], [-576.5, 401], [-586.5, 415], [-600, 426.5], [-614.5, 435], [-627, 445.5], [-636, 457], [-646, 465], [-657, 470]];
const TIMBER = ['#a98d6c', '#8f7a62', '#b59a76', '#7d6c5a', '#c0a783', '#94826c', '#6b5a4a'], ROOFS = ['#59656c', '#4d575e', '#6a7075', '#6d5a4e', '#50616b', '#8f5038', '#7d4a3a'];

function row() {
  const curve = new THREE.CatmullRomCurve3(FRONT.map(([x, z]) => new THREE.Vector3(x, 0, z))), total = curve.getLength(), random = rng(1616), list = [];
  let at = 3.4;
  for (let i = 0; at < total - 3; i++) {
    const w = random.range(2.75, 3.6), u = (at + w) / total, p = curve.getPointAt(Math.min(1, u)), t = curve.getTangentAt(Math.min(1, u));
    if (at + w * 2 > total) break;
    // The water lies to the north-west: the front looks that way, each a little out of line.
    const back = random.range(-0.7, 0.9), nx = -t.z, nz = t.x, s = nx + nz < 0 ? 1 : -1;
    list.push({ i, x: p.x - nx * s * back, z: p.z - nz * s * back, yaw: Math.atan2(nx * s, nz * s) + random.range(-0.04, 0.04), w, depth: random.range(4.6, 5.8), eaves: random.range(5.1, 6.0), pitch: random.range(0.5, 0.62) });
    at += w * 2 + (i === 4 || i === 9 ? 5.5 : random.range(0.35, 0.9));
  }
  return list;
}
export const HOUSES = row();
// Skiffs with their stern under the houses, and a few on the open bay.
export const INLET_BOATS = [
  ...[1, 3, 6, 8, 10].filter((i) => HOUSES[i]).map((i) => { const h = HOUSES[i], d = i % 2 ? 1.6 : 0.2; return [i % 3 ? 'skiff' : 'skiffCabin', h.x + Math.sin(h.yaw) * d, h.z + Math.cos(h.yaw) * d, h.yaw, 'house']; }),
  ['skiffCabin', -604, 408, 2.2, 'house'], ['skiff', -596, 399, 2.5, 'house'], ['coastal', -642, 441, 2.0, 'house'],
];

// A band of `n` panes. By day they are dark and hold the sky; behind some hangs a curtain,
// and in pane `lamp` (counted from 1, 0 for none) one sees into a dim warm room.
function windows(k, x0, x1, y0, y1, z, n, frame, lamp, random) {
  const deep = k.plain ? 0.05 : 0.09, face = k.plain ? z + deep + 0.012 : z + 0.012, mid = (x0 + x1) / 2, half = (x1 - x0) / 2;
  k.use(WOOD, frame, 0.5);
  if (k.plain) k.box(mid, (y0 + y1) / 2, z + deep / 2, half + 0.09, (y1 - y0) / 2 + 0.09, deep / 2, 'z');
  else {
    for (const s of [1, -1]) k.box(mid + s * (half + 0.045), (y0 + y1) / 2, z + deep / 2, 0.05, (y1 - y0) / 2 + 0.09, deep / 2, 'zyY');
    k.box(mid, y1 + 0.05, z + deep * 0.6, half + 0.14, 0.05, deep * 0.6, 'z').box(mid, y0 - 0.05, z + deep * 0.8, half + 0.14, 0.05, deep * 0.8, 'z');
  }
  for (let q = 0; q < n; q++) {
    const a = lerp(x0, x1, q / n) + 0.03, b = lerp(x0, x1, (q + 1) / n) - 0.03, pane = (u0, v0, u1, v1, out = 0) => k.face([lerp(a, b, u0), lerp(y0, y1, v0), face + out], [lerp(a, b, u1), lerp(y0, y1, v0), face + out], [lerp(a, b, u1), lerp(y0, y1, v1), face + out], [lerp(a, b, u0), lerp(y0, y1, v1), face + out]);
    const drawn = random(), lit = q + 1 === lamp || drawn > 1 - 0.36 * now.lamps, more = 1 + 1.6 * now.lamps;
    if (lit && now.lamps) {
      const [wx, wy, wz] = k.world((a + b) / 2, (y0 + y1) / 2, face);
      if (wy < 9) addLamp({ x: wx, y: wy, z: wz, color: LAMP.warm, power: 0, hood: 0, glow: 0, glare: 1.1, sea: true });
    }
    if (lit && !k.plain) {
      // The far wall in lamplight, dark furniture below it, a curtain to one side.
      k.use(PLAIN, '#4a3020', 0, 1.0 * more); pane(0, 0.36, 1, 1); k.use(PLAIN, '#241912', 0, 0.5 * more); pane(0, 0, 1, 0.36);
      k.use(PLAIN, '#6e4b2a', 0, 1.7 * more); pane(0.34, 0.58, 0.68, 0.88, 0.004); k.use(PLAIN, '#3d3026', 0.02, 0.5 * more); pane(0.78, 0, 1, 1, 0.005);
    } else {
      if (lit) k.use(PLAIN, '#46301f', 0, 1.0 * more); else k.use(GLASS, '#ffffff', 0);
      pane(0, 0, 1, 1);
      if (!k.plain && !lit && drawn < 0.42) { k.use(TARP, drawn < 0.2 ? '#6f6a5e' : '#5a6468', 0.02); if (drawn < 0.3) pane(0, 0, 0.42, 1, 0.004); else pane(0.6, 0, 1, 1, 0.004); }
    }
    if (!k.plain) { k.use(WOOD, frame, 0.4); if (q) k.box(a - 0.03, (y0 + y1) / 2, z + 0.03, 0.035, (y1 - y0) / 2, 0.03, 'yYz'); k.box((a + b) / 2, lerp(y0, y1, 0.62), z + 0.022, (b - a) / 2, 0.018, 0.018, 'xXz'); }
  }
}

function house(k, h, ground) {
  const { w, depth: D, eaves: E, i } = h, random = rng(700 + i * 13), wall = TIMBER[i % TIMBER.length], floor = 2.75, ridge = E + w * h.pitch, warm = [2, 5, 8, 12].includes(i), tin = i % 5 === 3;
  k.push().move(h.x, 0, h.z).yaw(h.yaw).move(0, 0, -D);
  const land = ground(h.x - Math.sin(h.yaw) * D * 1.9, h.z - Math.cos(h.yaw) * D * 1.9);
  // Stone footings with weed on them, posts at the mouth, the slip sloping out of the water.
  k.marine().use(CONCRETE, '#8d8a80', 0.7);
  for (const s of [1, -1]) k.box(s * (w - 0.16), 0.0, 0, 0.2, 0.75, D, 'Y');
  k.box(0, land * 0.4, -D + 0.2, w, 1.1 + land * 0.4, 0.22, 'Y');
  k.face([-w + 0.3, -0.35, D - 1.2], [w - 0.3, -0.35, D - 1.2], [w - 0.3, 0.75, -D * 0.5], [-w + 0.3, 0.75, -D * 0.5]).marine(0);
  // Downstairs: walls to the sides, dark inside, open to the bay.
  const low = 0.7, bay = w - 0.55, head = 2.35;
  for (const s of [1, -1]) {
    k.use(tin ? CORR : WOOD, tin ? '#93a3a4' : wall, 0.75).box(s * w, (low + E) / 2, 0, 0.09, (E - low) / 2, D, 'yYzZ');
    k.open(0.35).use(WOOD, '#5b4c3d', 0.6).box(s * (w - 0.16), (low + floor) / 2, 0, 0.05, (floor - low) / 2, D - 0.2, 'yYzZ').open(1);
    k.marine().use(WOOD, '#7a6a57', 0.7).box(s * (bay + 0.16), 1.05, D - 0.06, 0.15, 1.5, 0.15, 'y').marine(0);
  }
  if (!k.least) k.marine().use(WOOD, '#76664f', 0.7).box(random.range(-0.3, 0.3), 1.05, D - 0.1, 0.11, 1.45, 0.11, 'y').marine(0);
  k.open(0.06).use(WOOD, '#3b322a', 0.6).box(0, 1.6, -D * 0.35, w - 0.2, 1.1, 0.05, 'yYxXz').open(0.18).use(WOOD, '#4a3e33', 0.6).box(0, floor - 0.12, 0, w - 0.1, 0.05, D - 0.1, 'YxXzZ').open(1);
  if (warm) {
    // A bulb under the beams, and its light on what is near.
    k.use(PLAIN, '#ffd08a', 0, 2.2).ball(0.3, 2.15, D - 2.2, 0.08, 6, 4);
    k.open(0.3).use(WOOD, '#a5744a', 0.3, 0.07).box(0, 1.55, -D * 0.35 + 0.07, w * 0.7, 0.85, 0.01, 'yYxXz').open(1);
  }
  // Upstairs, boarded, with a gable to the water and one to the lane.
  k.use(WOOD, '#7c6b56', 0.6).box(0, floor - 0.12, D + 0.02, w + 0.06, 0.16, 0.12);
  for (const s of [1, -1]) {
    const z = s * (D - 0.02), a = k.use(tin && s < 0 ? CORR : WOOD, wall, 0.7).vert(-w, s > 0 ? head : low, z, 0, 0, s, -w, head);
    k.vert(w, s > 0 ? head : low, z, 0, 0, s, w, head); k.vert(w, E, z, 0, 0, s, w, E); k.vert(0, ridge, z, 0, 0, s, 0, ridge); k.vert(-w, E, z, 0, 0, s, -w, E);
    k.tri(a, a + 1, a + 2); k.tri(a, a + 2, a + 4); k.tri(a + 4, a + 2, a + 3);
  }
  // Windows in a band, set back behind their frame.
  const n = w > 3.2 ? 4 : 3, y0 = floor + 0.55, y1 = floor + 1.75, half = w * 0.74, z = D;
  windows(k, -half, half, y0, y1, z, n, '#a89a80', warm ? 1 + (i % n) : 0, random);
  // Balcony with a rail; nets, floats or the washing over it.
  if (i % 3 !== 1) {
    const deep = 0.95, y = floor + 0.08;
    k.use(WOOD, '#85735c', 0.6).box(0, y, z + deep / 2 + 0.05, w * 0.94, 0.05, deep / 2);
    k.box(0, y + 0.9, z + deep, w * 0.94, 0.035, 0.03);
    if (k.least) k.use(WOOD, '#6f604d', 0.6).box(0, y + 0.45, z + deep, w * 0.94, 0.03, 0.02);
    else for (let q = 0; q <= 9; q++) k.box(lerp(-w * 0.92, w * 0.92, q / 9), y + 0.46, z + deep, 0.022, 0.44, 0.022, 'yY');
    for (const s of [1, -1]) k.box(s * w * 0.9, y - 0.5, z + deep * 0.5, 0.04, 0.05, deep * 0.55);
    const hang = (x, hw, hh, layer, colour) => k.use(layer, colour, 0.25).face([x - hw, y + 0.92 - hh, z + deep + 0.05], [x + hw, y + 0.95 - hh, z + deep + 0.05], [x + hw, y + 0.95, z + deep + 0.04], [x - hw, y + 0.95, z + deep + 0.04]);
    if (i % 3 === 0) hang(-w * 0.35, w * 0.36, 0.7, NET, random.pick(['#2f6f63', '#38586f', '#8a4a32']));
    else { hang(w * 0.3, 0.42, 0.75, TARP, '#e6e3da'); hang(w * 0.3 + 0.95, 0.38, 0.6, TARP, '#7fa3bd'); if (!k.least) hang(w * 0.3 - 0.9, 0.36, 0.68, TARP, '#d9b0a0'); }
  }
  if (i % 3 === 1) {
    // Without a balcony the gear hangs on the wall.
    const m = k.plain ? 2 : 6;
    for (let q = 0; q < m; q++) k.use(PLAIN, q % 3 ? '#e0622a' : '#e9c23a', 0.4).ball(-w * 0.8 + q * 0.32, head + 0.18 + 0.1 * (q % 2), z + 0.2, 0.16, 8, 6);
    k.use(WOOD, '#7c6b56', 0.5).box(0, y1 + 0.35, z + 0.32, half + 0.2, 0.03, 0.34);
  }
  // Tiled roof with a ridge, thick at the eaves.
  const over = 0.5, out = 0.6, dx = w + over, drop = E - over * h.pitch, zf = D + out, zb = -D - 0.5, thick = 0.13;
  for (const s of [1, -1]) {
    const f = (x, y, q) => [s * x, y, q], a = f(dx, drop, zf), b = f(dx, drop, zb), c = f(0, ridge, zb), d = f(0, ridge, zf);
    const up = (p) => [p[0], p[1] + thick, p[2]], len = zf - zb, slope = Math.hypot(dx, ridge - drop);
    k.use(tin ? CORR : TILES, tin ? '#7f6a5c' : ROOFS[(i * 3) % 5], 0.65);
    if (s > 0) k.face(up(a), up(b), up(c), up(d), [0, 0, len, slope]); else k.face(up(b), up(a), up(d), up(c), [0, 0, len, slope]);
    k.use(WOOD, '#8b7a63', 0.6);
    if (s > 0) k.face(a, up(a), up(d), d); else k.face(d, up(d), up(a), a);
    k.face(b, a, up(a), up(b)).open(0.4).face(a, b, c, d).open(1);
    if (!k.plain) for (let q = 1; q < 7; q++) { const e = q / 7; k.use(tin ? CORR : TILES, '#454f55', 0.6).box(s * lerp(dx, 0, e), lerp(drop, ridge, e) + thick + 0.012, (zf + zb) / 2, 0.035, 0.018, (zf - zb) / 2, 'yzZ'); }
  }
  k.use(tin ? GALV : TILES, tin ? '#ffffff' : '#3f474d', 0.5).box(0, ridge + thick + 0.05, (zf + zb) / 2, 0.16, 0.12, (zf - zb) / 2 + 0.05, 'y');
  if (i % 4 === 2) k.use(CONCRETE, '#b9b2a3', 0.7).box(w * 0.45, ridge - 0.1, -D * 0.4, 0.3, 0.9, 0.3, 'y');
  if (!k.least && i % 2) k.use(GALV, '#ffffff', 0.4).post(-w * 0.4, ridge - 0.6, -D * 0.6, 0.025, 2.6, 5).cyl(-w * 0.4 - 0.7, ridge + 1.75, -D * 0.6, -w * 0.4 + 0.7, ridge + 1.75, -D * 0.6, 0.015, 0.015, 4, 0).cyl(-w * 0.4 - 0.45, ridge + 1.95, -D * 0.6, -w * 0.4 + 0.45, ridge + 1.95, -D * 0.6, 0.012, 0.012, 4, 0);
  // Plank walk along the side to the water.
  if (i % 4 === 0 || i % 4 === 3) { k.use(WOOD, '#9a8870', 0.6).box(w * 0.5, 0.55, D + 2.2, 0.5, 0.05, 2.3); k.marine().use(WOOD, '#6e5f4c', 0.6); for (const q of [0.8, 2.4, 4.2]) k.box(w * 0.5 - 0.42, -0.1, D + q, 0.06, 0.7, 0.06, 'yY').box(w * 0.5 + 0.42, -0.1, D + q, 0.06, 0.7, 0.06, 'yY'); k.marine(0); }
  k.proxy(() => {
    k.use(PLAIN); for (const s of [1, -1]) k.box(s * w, (low + E) / 2, 0, 0.09, (E - low) / 2, D, 'y');
    k.box(0, (head + E) / 2, 0, w, (E - head) / 2, D - 0.05, 'y');
    for (const s of [1, -1]) k.face([0, ridge, zf], [s * dx, drop, zf], [s * dx, drop, zb], [0, ridge, zb]);
  });
  k.pop();
}

// The village above, on stone terraces: what shows over the railing of the bridge.
// [x, z, half width, half depth, storeys, walls, roof, lamp lit, direction it looks in, gable to the front]
const UPPER = [
  [-568, 424, 4.4, 3.4, 2, '#e9e4d8', 0, false, -2.0], [-581, 437, 3.8, 4.2, 2, '#c3ae88', 5, true, -2.3, true], [-596, 444.5, 4.8, 3.5, 2, '#eeeae0', 1, false, -2.45],
  [-572, 446, 4.4, 3.3, 2, '#d9cfb8', 5, false, -2.2], [-560, 437, 4.0, 3.2, 1, '#bfae8b', 3, false, -2.0], [-585.5, 455.5, 3.7, 4.0, 2, '#efece3', 2, false, -2.35, true],
  [-609, 463, 4.2, 3.2, 2, '#e6dfcf', 6, false, -2.5, false, 'lamp'], [-598, 465, 4.6, 3.3, 2, '#c9b896', 0, true, -2.4, false, 'back'], [-573, 460, 4.4, 3.4, 2, '#f0ede5', 1, false, -2.2],
  [-558, 454, 3.6, 4.0, 2, '#dcd2bc', 6, false, -2.05, true], [-614, 478, 4.0, 3.2, 1.35, '#e9e4d8', 2, false, -2.6, false, 'back'],
  // These three stand next to the road, which passes behind them.
  [-634, 477, 4.0, 3.1, 1.35, '#d6cbb2', 5, true, -2.7, false, 'back'], [-647, 482, 4.2, 3.1, 1.35, '#ebe7dc', 1, false, -2.75, false, 'lamp'],
];
// Tiled roof hipped on all four sides, its corners swept up: from half sizes W, D plus the
// overhang at height y up to half sizes w, d, `rise` metres higher.
function hip(k, W, D, y, over, w, d, rise, sweep = 0.75) {
  const n = k.least ? 2 : k.plain ? 3 : 6, sides = [[1, 0, 0, 1], [-1, 0, 0, -1], [0, -1, 1, 0], [0, 1, -1, 0]];
  k.use(TILES, '#4b555c', 0.55);
  // Along each side s runs from -1 to 1; (ax, az) is its direction, (ox, oz) points outwards.
  for (const [ax, az, ox, oz] of sides) k.patch(n, k.plain ? 1 : 3, (u, v) => {
    const s = lerp(-1, 1, u), x = ax * s + ox, z = az * s + oz, up = sweep * Math.abs(s) ** 4 * (1 - v);
    return [x * lerp(W + over, w, v), y + up + rise * v - v * (1 - v) * rise * 0.28, z * lerp(D + over, d, v)];
  }, [2 * W, rise * 1.4]);
  if (!k.least) k.open(0.35).use(WOOD, '#6d5a46', 0.5).face([-W - over, y - 0.06, -D - over], [W + over, y - 0.06, -D - over], [W + over, y - 0.06, D + over], [-W - over, y - 0.06, D + over]).open(1);
}
// The temple at the top and its pagoda. From s 3980 the brow of the hill hides the village,
// but not the tip of the pagoda: that is the first the player sees of it.
const TEMPLE = [-581, 474, -2.35], PAGODA = [-601, 481, -2.35];
function temple(k, [x, z, yaw], ground) {
  const W = 7.2, D = 6.2, H = 4.6, ridge = H + 5.6;
  k.push().move(x, ground(x, z) + 0.7, z).yaw(yaw);
  k.use(CONCRETE, '#99938a', 0.8).box(0, -1.3, 0, W + 1.4, 1.5, D + 1.4, 'y');
  k.open(0.6).use(WOOD, '#5b4634', 0.6).box(0, H / 2, 0, W, H / 2, D, 'yY').use(PLAIN, '#ddd7c9', 0.4).box(0, 2.6, D + 0.01, W * 0.96, 0.8, 0.02, 'zyYxX').open(1);
  for (let i = 0; i < 5; i++) k.use(WOOD, '#4a3829', 0.5).box(lerp(-W, W, i / 4), H / 2, D + 1.0, 0.17, H / 2, 0.17, 'yY');
  hip(k, W, D, H - 0.3, 2.0, W * 0.62, 0.05, 5.9);
  k.use(TILES, '#3a4248', 0.5).box(0, ridge + 0.2, 0, W * 0.62 + 0.3, 0.32, 0.24, 'y').box(W * 0.62 + 0.25, ridge + 0.55, 0, 0.14, 0.45, 0.3).box(-W * 0.62 - 0.25, ridge + 0.55, 0, 0.14, 0.45, 0.3);
  k.proxy(() => { k.use(PLAIN).box(0, H / 2, 0, W, H / 2, D, 'yY'); for (const q of [1, -1]) { k.face([-W - 2, H - 0.3, q * (D + 2)], [W + 2, H - 0.3, q * (D + 2)], [W * 0.62, ridge, 0], [-W * 0.62, ridge, 0]); k.face([q * (W + 2), H - 0.3, -D - 2], [q * (W + 2), H - 0.3, D + 2], [q * W * 0.62, ridge, 0], [q * W * 0.62, ridge, 0]); } });
  k.pop();
}
function pagoda(k, [x, z, yaw], ground) {
  k.push().move(x, ground(x, z) + 0.8, z).yaw(yaw);
  k.use(CONCRETE, '#a09a8e', 0.8).box(0, -1.2, 0, 5.0, 1.4, 5.0, 'y');
  let y = 0.2;
  const floors = [[3.3, 4.2, 2.3], [2.85, 3.7, 2.2], [2.4, 3.4, 2.1]];
  floors.forEach(([w, h, over], i) => {
    const next = floors[i + 1]?.[0] ?? 0.12, rise = i < 2 ? 1.25 : 2.6;
    k.open(0.75).use(PLAIN, '#e9e3d4', 0.3).box(0, y + h / 2, 0, w - 0.06, h / 2, w - 0.06, 'yY').use(WOOD, '#8f4a35', 0.45);
    // Posts and beams before the plaster, a dark door in the middle, a gallery round the upper floors.
    for (const sx of [1, -1]) for (const sz of [1, -1]) k.box(sx * w, y + h / 2, sz * w, 0.16, h / 2, 0.16, 'yY');
    if (!k.least) for (let q = 0; q < 4; q++) { k.push().yaw(q * Math.PI / 2); for (const s of [1, -1]) k.box(s * w * 0.36, y + h / 2, w, 0.1, h / 2, 0.07, 'yYz'); k.box(0, y + h - 0.55, w, w, 0.16, 0.1, 'z').box(0, y + 0.35, w, w, 0.12, 0.1, 'z').pop(); }
    if (i) k.use(WOOD, '#7d4433', 0.45).box(0, y + 0.42, 0, w + 0.75, 0.07, w + 0.75);
    k.open(0.4).use(WOOD, '#4d3527', 0.4); for (let q = 0; q < (k.least ? 0 : 4); q++) k.push().yaw(q * Math.PI / 2).box(0, y + h * 0.42, w - 0.02, w * 0.3, h * 0.3, 0.03, 'z').pop();
    k.open(1);
    hip(k, w, w, y + h - 0.12, over, next, next, rise, 0.55);
    y += h + rise - 0.35;
  });
  // The finial: a mast with nine rings.
  k.use(GALV, '#7f8a7c', 0.5).post(0, y + 0.2, 0, 0.13, 5.6, 6, 0, 0.05).turned(0, y + 0.2, 0, [[0.5, 0], [0.42, 0.3], [0.16, 0.5]], 8);
  if (!k.plain) for (let q = 0; q < 7; q++) k.turned(0, y + 1.3 + q * 0.45, 0, [[0.05, 0], [0.42 - q * 0.03, 0.02], [0.42 - q * 0.03, 0.1], [0.05, 0.12]], 8); else k.post(0, y + 1.3, 0, 0.32, 2.9, 5, 0, 0.18);
  k.proxy(() => { let h0 = 0; for (const [w, h, over] of floors) { k.use(PLAIN).box(0, h0 + h / 2, 0, w, h / 2, w, 'yY').box(0, h0 + h + 0.3, 0, w + over * 0.8, 0.3, w + over * 0.8); h0 += h + 0.9; } k.box(0, h0 + 2, 0, 0.14, 2.5, 0.14, 'yY'); });
  k.pop();
}
// What the road sees of a house from behind. In both of these z points out of the wall.
function strip(k, x0, y0, x1, y1, half, z) {
  const l = Math.hypot(x1 - x0, y1 - y0) / 2;
  k.push().move((x0 + x1) / 2, (y0 + y1) / 2, z).roll(Math.atan2(y1 - y0, x1 - x0));
  if (k.plain) k.face([-l, -half, 0.03], [l, -half, 0.03], [l, half, 0.03], [-l, half, 0.03]); else k.box(0, 0, 0.015, l, half, 0.035, 'zxX');
  k.pop();
}
function hood(k, x0, x1, y, z, tiles, deep = 0.55) {
  k.use(TILES, tiles, 0.6).face([x0, y, z + deep], [x1, y, z + deep], [x1, y + deep * 0.42, z], [x0, y + deep * 0.42, z]);
  if (k.plain) return;
  k.use(WOOD, '#4d4034', 0.5).box((x0 + x1) / 2, y - 0.03, z + deep - 0.02, (x1 - x0) / 2, 0.04, 0.025, 'z');
  for (const x of [x0 + 0.12, x1 - 0.12]) k.push().move(x, y - 0.12, z + deep * 0.42).pitch(-0.62).box(0, 0, 0, 0.03, 0.03, deep * 0.52).pop();
}
// The gable end: framed plaster, windows under their own small roofs, boards along the
// verge, a vent under the ridge, a drainpipe and the outdoor half of an air conditioner.
function gableWall(k, half, out, H, ridge, storeys, eave, drop, tiles, lamp, random) {
  const trim = '#4d4034', top = ridge + 0.12, wide = half + eave, slope = Math.atan2(top - drop, wide), run = Math.hypot(top - drop, wide) / 2, over = out + 0.57;
  const low = storeys < 2, rows = low ? [[-0.7, -0.12, 0.8, 1.95], [-0.33, 0.33, 2.9, 3.72]] : [[0.16, 0.72, 0.75, 1.95], [-0.66, -0.2, 3.6, 4.75], [0.2, 0.66, 3.6, 4.75]];
  for (const [i, [a, b, y0, y1]] of rows.entries()) windows(k, a * half, b * half, y0, y1, out, 2, '#6d5c4a', lamp && i === 1 ? 1 : 0, random);
  if (k.least) return;
  for (const [a, b, , y1] of low ? rows : [rows[0], [-0.66, 0.66, 0, 4.75]]) hood(k, a * half - 0.28, b * half + 0.28, y1 + 0.2, out - 0.03, tiles);
  k.use(WOOD, trim, 0.5);
  strip(k, -half, 2.42, half, 2.42, 0.09, out); strip(k, -half, H, half, H, 0.1, out);
  for (const u of low ? [-0.97, 0.97] : [-0.97, 0, 0.97]) strip(k, u * half, 2.42, u * half, H, 0.08, out);
  strip(k, 0, H, 0, ridge - 0.1, 0.08, out);
  for (const s of [1, -1]) {
    k.push().move(s * wide / 2, (top + drop) / 2 - 0.09, over).roll(-s * slope); if (k.plain) k.face([-run, -0.14, 0.03], [run, -0.14, 0.03], [run, 0.12, 0.03], [-run, 0.12, 0.03]); else k.box(0, 0, 0, run, 0.14, 0.03, 'xX'); k.pop();
    k.open(0.35).face([s * wide, drop - 0.03, out - 0.03], [s * wide, drop - 0.03, over], [0, top - 0.03, over], [0, top - 0.03, out - 0.03]).open(1);
  }
  const vent = H + (ridge - H) * 0.34;
  k.use(PLAIN, '#1d1a17', 0.2).face([-0.42, vent - 0.24, out + 0.06], [0.42, vent - 0.24, out + 0.06], [0.42, vent + 0.24, out + 0.06], [-0.42, vent + 0.24, out + 0.06]);
  if (k.plain) return;
  k.use(WOOD, trim, 0.4).box(0, vent + 0.28, out + 0.06, 0.52, 0.04, 0.07, 'z').box(0, vent - 0.28, out + 0.06, 0.52, 0.04, 0.07, 'z');
  for (let i = 0; i < 6; i++) k.box(-0.38 + i * 0.152, vent, out + 0.08, 0.028, 0.25, 0.02, 'zyY');
  k.use(PLAIN, '#75706a', 0.5).cyl(half - 0.14, 0, out + 0.08, half - 0.14, drop - 0.1, out + 0.08, 0.045, 0.045, 6, 0).cyl(half - 0.14, drop - 0.12, out + 0.08, half + eave * 0.7, drop + 0.02, out + 0.08, 0.04, 0.04, 6, 0);
  cooler(k, low ? half * 0.62 : -half * 0.42, low ? 2.86 : 2.95, out);
}
function cooler(k, x, y, z) {
  k.use(PLAIN, '#cfcfc6', 0.5).box(x, y, z + 0.27, 0.4, 0.28, 0.15).use(PLAIN, '#3a3d3e', 0.4).cyl(x - 0.08, y, z + 0.425, x - 0.08, y, z + 0.432, 0.21, 0.21, 12);
  k.use(GALV, '#7c7f7c', 0.6).box(x, y - 0.31, z + 0.22, 0.42, 0.025, 0.2, 'z').use(PLAIN, '#d8d4c6', 0.4).cyl(x + 0.5, y, z + 0.05, x + 0.5, y - 1.7, z + 0.05, 0.04, 0.04, 5, 0);
}
// The long wall at the back: kitchen door, small high windows, gas bottles, the washing.
function backWall(k, half, out, storeys, tiles, random) {
  windows(k, half * 0.12, half * 0.5, 1.05, 1.95, out, 2, '#6d5c4a', 0, random);
  for (const [a, b] of [[-0.72, -0.34], [0.26, 0.66]]) windows(k, a * half, b * half, storeys < 2 ? 2.92 : 3.65, storeys < 2 ? 3.6 : 4.7, out, 2, '#6d5c4a', 0, random);
  k.use(WOOD, '#8d8272', 0.5).box(-half * 0.28, 1.05, out + 0.03, 0.42, 1.0, 0.04, 'zy');
  if (k.least) return;
  k.use(WOOD, '#4d4034', 0.5); strip(k, -half, 2.42, half, 2.42, 0.09, out); for (const u of [-0.97, 0, 0.97]) strip(k, u * half, 2.42, u * half, storeys * 2.75 + 0.35, 0.08, out);
  k.use(GLASS, '#ffffff', 0).face([-half * 0.28 - 0.26, 1.15, out + 0.08], [-half * 0.28 + 0.26, 1.15, out + 0.08], [-half * 0.28 + 0.26, 1.85, out + 0.08], [-half * 0.28 - 0.26, 1.85, out + 0.08]);
  hood(k, -half * 0.28 - 0.8, half * 0.5 + 0.3, 2.2, out - 0.03, tiles, 0.8);
  k.use(PLAIN, '#9aa19f', 0.6); for (const x of [0.7, 0.8]) k.post(half * x, 0, out + 0.3, 0.17, 1.15, k.plain ? 5 : 9);
  // A pole of washing between two posts.
  const z = out + 1.9, y = 1.95;
  if (!k.plain) k.use(GALV, '#a5aaa6', 0.4).post(-half * 0.8, -0.4, z, 0.03, y + 0.5, 5, 0).post(half * 0.3, -0.4, z, 0.03, y + 0.5, 5, 0).cyl(-half * 0.85, y, z, half * 0.35, y, z, 0.02, 0.02, 5, 0);
  for (let i = 0; i < 5; i++) { const x = lerp(-half * 0.72, half * 0.22, i / 4), w = random.range(0.2, 0.36), h = random.range(0.5, 1.0); k.use(TARP, random.pick(['#e9e6dc', '#e9e6dc', '#7f9cb8', '#b7635a', '#c9c3a4']), 0.2).face([x - w, y - h, z + 0.05], [x + w, y - h, z + 0.09], [x + w, y, z], [x - w, y, z]); }
}
function villa(k, [x, z, w, d, storeys, wall, roof, lit, look, gable, road], ground) {
  // With its gable to the front the house stands a quarter turn round, windows in the gable.
  const yaw = gable ? look - Math.PI / 2 : look; if (gable) [w, d] = [d, w];
  const s = Math.sin(yaw), c = Math.cos(yaw), at = (a, b) => ground(x + a * c + b * s, z - a * s + b * c), corners = [at(-w, d), at(w, d), at(-w, -d), at(w, -d), at(0, 0)];
  const y = lerp(Math.min(...corners), Math.max(...corners), 0.42), foot = Math.min(...corners) - y - 0.8, H = storeys * 2.75 + 0.4, ridge = H + d * 0.55, eave = 0.75, drop = H - eave * 0.55;
  k.push().move(x, y, z).yaw(yaw);
  k.use(CONCRETE, '#8f897c', 0.8).box(0, foot / 2 + 0.1, 0.3, w + 1.1, 0.1 - foot / 2, d + 0.9, 'Y');
  k.use(WOOD, '#7d6a54', 0.6).box(0, 1.3, 0, w, 1.2, d, 'yY').use(PLAIN, wall, 0.34).box(0, (2.4 + H) / 2, 0, w - 0.03, (H - 2.4) / 2, d - 0.03, 'yY');
  for (const q of [1, -1]) { const a = k.use(PLAIN, wall, 0.34).vert(q * (w - 0.03), H, -d, q, 0, 0, 0, 0); k.vert(q * (w - 0.03), H, d, q, 0, 0, 2, 0); k.vert(q * (w - 0.03), ridge, 0, q, 0, 0, 1, 1); k.tri(a, a + 1, a + 2); }
  const random = rng(Math.round(x * 7 - z * 3));
  const fronts = gable ? [[Math.PI / 2, d, w], [0, w, d]] : [[0, w, d]];
  for (const [turn, half, out] of k.least ? fronts.slice(0, 1) : fronts) {
    k.push().yaw(turn);
    for (let j = 0; j < storeys; j++) for (const [a, b] of j ? [[-0.72, -0.2], [0.16, 0.7]] : [[-0.78, -0.12], [0.3, 0.72]]) {
      // Under a low upper floor the windows are only a band below the eaves.
      const y0 = j ? (storeys < 2 ? 3.12 : 3.7) : 0.6, y1 = y0 + (j ? (storeys < 2 ? 0.62 : 1.15) : 1.5);
      windows(k, a * half, b * half, y0, y1, out, 2, '#5f5142', lit && a < 0 && j === Math.ceil(storeys) - 1 && turn === fronts[0][0] ? 1 : 0, random);
    }
    k.pop();
  }
  const tiles = ROOFS[roof];
  if (road) { k.push().yaw(Math.PI / 2); gableWall(k, d, w, H, ridge, storeys, eave, drop, tiles, road === 'lamp', random); k.pop(); }
  if (road && storeys !== 2) { k.push().yaw(Math.PI); backWall(k, w, d, storeys, tiles, random); k.pop(); }
  const slab = (e, h0, h1, z0, z1, x0) => {
    for (const q of [1, -1]) {
      const p = (u, h, v) => [u * x0, h, q * v];
      k.use(TILES, tiles, 0.6); if (q > 0) k.face(p(-1, h0, z0), p(1, h0, z0), p(1, h1, z1), p(-1, h1, z1)); else k.face(p(1, h0, z0), p(-1, h0, z0), p(-1, h1, z1), p(1, h1, z1));
      if (!k.least) k.use(PLAIN, '#6f6456', 0.4).box(0, h0 - 0.05, q * z0, x0, 0.06, 0.04, 'zZ'.includes(e) ? '' : 'y');
    }
  };
  slab('', drop, ridge + 0.12, d + eave, 0, w + 0.6);
  k.use(TILES, '#3f474d', 0.5).box(0, ridge + 0.14, 0, w + 0.62, 0.13, 0.15, 'y');
  // Lean-to roof over the ground floor, on the side of the view.
  if (storeys > 1) k.use(TILES, tiles, 0.6).face([-w - 0.3, 2.55, d + 1.0], [w + 0.3, 2.55, d + 1.0], [w + 0.3, 3.05, d], [-w - 0.3, 3.05, d]);
  k.proxy(() => k.use(PLAIN).box(0, H / 2, 0, w, H / 2, d, 'yY').face([-w - 0.6, drop, d + eave], [w + 0.6, drop, d + eave], [w + 0.6, ridge, 0], [-w - 0.6, ridge, 0]).face([-w - 0.6, drop, -d - eave], [w + 0.6, drop, -d - eave], [w + 0.6, ridge, 0], [-w - 0.6, ridge, 0]));
  k.pop();
}

// Oyster raft: bamboo poles lashed crosswise over drums.
function raft(k, x, z, yaw, hx, hz, seed) {
  const random = rng(seed);
  k.push().move(x, 0.16, z).yaw(yaw);
  if (k.plain) {
    k.use(WOOD, '#b7a077', 0.5);
    for (const s of [-0.95, -0.32, 0.32, 0.95]) k.box(s * hx, 0.12, 0, 0.1, 0.07, hz).box(0, 0.2, s * hz, hx, 0.05, 0.1);
  } else {
    k.use(WOOD, '#bda67d', 0.5); for (let i = 0; i <= 6; i++) k.cyl(lerp(-hx, hx, i / 6), 0.1, -hz, lerp(-hx, hx, i / 6), 0.1, hz, 0.09, 0.07, 5, 0);
    k.use(WOOD, '#a8926c', 0.5); for (let i = 0; i <= 12; i++) k.cyl(-hx - 0.2, 0.24, lerp(-hz, hz, i / 12), hx + 0.2, 0.24, lerp(-hz, hz, i / 12) + random.range(-0.1, 0.1), 0.06, 0.05, 4, 0);
  }
  if (!k.least) for (let i = 0; i < 6; i++) { const a = (i % 3 - 1) * hx * 0.85, b = (i < 3 ? -1 : 1) * hz * 0.82; k.use(PLAIN, i % 2 ? '#2b3a46' : '#2f5f8f', 0.6).cyl(a - 0.5, 0, b, a + 0.5, 0, b, 0.3, 0.3, 7, 3); }
  k.pop();
}

// Lines of black floats, the way oysters and weed are hung in deeper water.
function floats(k, x, z, yaw, lines, count, pitch = 3.2) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  for (let j = 0; j < lines; j++) for (let i = 0; i < count; i++) {
    const a = (i - (count - 1) / 2) * pitch, b = (j - (lines - 1) / 2) * 9, end = i === 0 || i === count - 1, px = x + a * c + b * s, pz = z - a * s + b * c;
    k.use(PLAIN, end ? '#e2682c' : '#1d2226', 0.3);
    if (k.plain) k.box(px, 0.12, pz, end ? 0.4 : 0.32, 0.26, end ? 0.4 : 0.32, 'y'); else k.ball(px, 0.1, pz, end ? 0.5 : 0.38, 7, 4);
  }
}

// A rock with wind-bent pines and a small red gate.
function islet(k, cx, cz) {
  const random = rng(909), sides = k.least ? 8 : k.plain ? 11 : 20, rings = k.least ? [0, 0.6, 1] : [0, 0.3, 0.55, 0.74, 0.88, 1];
  k.marine().use(CONCRETE, '#7b7264', 0.8);
  const height = (r, a) => (1 - r ** 4) * (7.5 + 2.6 * Math.sin(a * 2 + 1)) - 1.4 * r + (r > 0.1 && r < 1 ? Math.sin(a * 5 + r * 7) * 1.0 + Math.sin(a * 11 + r * 3) * 0.8 : 0), R = (a) => 24 + 5 * Math.sin(a * 2 + 0.6) + 2.4 * Math.sin(a * 5) + 1.2 * Math.sin(a * 9 + 1);
  const P = (r, a) => [cx + Math.cos(a) * r * R(a) * 1.25, height(r, a), cz + Math.sin(a) * r * R(a) * 0.8];
  for (let q = 0; q + 1 < rings.length; q++) for (let i = 0; i < sides; i++) {
    const a = (i / sides) * 6.2832, b = ((i + 1) / sides) * 6.2832;
    if (rings[q] < 0.55) k.marine(0).use(NET, '#56683a', 0.4); else k.marine().use(CONCRETE, i % 3 ? '#80776a' : '#6e665b', 0.8);
    k.face(P(rings[q + 1], b), P(rings[q + 1], a), P(rings[q], a), P(rings[q], b));
  }
  k.marine(0);
  const trees = k.least ? 5 : 9;
  for (let i = 0; i < trees; i++) {
    const a = i * 2.4, r = 0.12 + 0.5 * (i / trees), [x, y, z] = P(r, a), h = random.range(4.5, 8), lean = random.range(0.8, 2.2);
    k.use(WOOD, '#6b5442', 0.3).cyl(x, y - 0.4, z, x + lean, y + h, z + lean * 0.3, 0.24, 0.12, 5, 0).use(NET, random.pick(['#35502c', '#2f4a2c', '#3f5a30']), 0);
    // Crowns shaped by the wind: clumps that run into each other, larger to the lee.
    for (let q = 0; q < (k.least ? 1 : 5); q++) k.ball(x + lean * 0.9 + (q - 1.6) * 0.95, y + h * 0.86 + Math.sin(q * 2.3 + i) * 0.7, z + Math.cos(q * 1.9 + i) * 1.0, (k.least ? 3.0 : 2.0) + 0.5 * Math.sin(q * 3.1 + i * 2), k.plain ? 6 : 8, k.plain ? 4 : 5, 0.5);
  }
  // The gate looks towards the harbour.
  const [gx, gy, gz] = P(0.72, -1.75);
  k.push().move(gx, gy - 0.3, gz).yaw(Math.PI).use(PLAIN, '#c23a24', 0.45);
  for (const s of [1, -1]) k.cyl(s * 1.45, 0, 0, s * 1.3, 4.3, 0, 0.17, 0.14, 8, 0);
  k.box(0, 3.4, 0, 1.75, 0.13, 0.1).box(0, 4.3, 0, 2.2, 0.15, 0.16).use(PLAIN, '#2a2624', 0.3).box(0, 4.5, 0, 2.4, 0.07, 0.24).pop();
}

export const INLET_SPOTS = [[-575, 9, 395], [-600, 9, 428], [-630, 9, 450], [-655, 9, 470], [-572, 25, 447], [-578, 28, 474], [-601, 35, 481], [-600, 21, 466], [-646, 17, 481], [-610, 3, 382]];

export function createInlet(ctx, yard, materials) {
  const { tier } = yard, { cheap } = tier, { world, quality } = ctx, group = new THREE.Group(), ground = (x, z) => world?.terrainHeight?.(x, z) ?? 1;
  group.name = 'harbour-inlet';
  const grade = { high: 'high', medium: 'far', low: 'low', lite: 'lite' }[quality?.tier] ?? 'high', simple = cheap ? 'lite' : 'far';
  const make = (name, level, reach, build, shadow = true, middle = null) => {
    const k = new Kit(2500, level); build(k);
    const mesh = k.mesh(`harbour-${name}`, materials.kit, { cheap, shadow }), { center } = mesh.geometry.boundingSphere;
    group.add(mesh);
    return { mesh, reach, triangles: k.triangles, x: (middle ?? center).x, z: (middle ?? center).z };
  };
  const bay = (k) => {
    for (const h of HOUSES) house(k, h, ground);
    for (const v of UPPER) villa(k, v, ground);
    temple(k, TEMPLE, ground);
    pagoda(k, PAGODA, ground);
    // Stone wall of the lane where houses leave a gap.
    k.marine().use(CONCRETE, '#9a958a', 0.8);
    for (let i = 0; i + 1 < HOUSES.length; i++) {
      const a = HOUSES[i], b = HOUSES[i + 1], back = (h) => [h.x - Math.sin(h.yaw) * h.depth * 1.6, h.z - Math.cos(h.yaw) * h.depth * 1.6], [ax, az] = back(a), [bx, bz] = back(b), top = 1.7;
      k.face([bx, -0.8, bz], [ax, -0.8, az], [ax, top, az], [bx, top, bz]);
    }
    k.marine(0);
    for (const [x, z, yaw] of [[-603, 372, 0.5], [-612, 382, 0.45], [-598, 385, 0.55], [-622, 396, 0.3]]) raft(k, x, z, yaw, 3.6, 5.6, Math.round(-x));
  };
  // Seen from the coast road between s 2950 and 3950, always from far above.
  const fields = (k) => { for (const [x, z, yaw, lines, n] of [[-690, -170, 0.9, 5, 20], [-745, -110, 0.9, 4, 16], [-420, -330, 0.25, 4, 18], [-820, 60, 1.3, 5, 18], [-800, 250, 1.4, 4, 16]]) floats(k, x, z, yaw, k.least ? Math.ceil(lines / 2) : lines, k.least ? Math.ceil(n / 2) : n, k.least ? 6.4 : 3.2); };
  const parts = [make('boathouses', grade, 470, bay)];
  // The village in its plainest form: for the reflection probe, and for the eye from afar.
  const plain = tier.mirror ? make('boathouses-plain', 'lite', 0, bay, false) : null;
  plain?.mesh.layers.set(2);
  if (yard.live) for (const h of HOUSES) { const s = Math.sin(h.yaw), c = Math.cos(h.yaw); yard.claim(h.x - s * h.depth, h.z - c * h.depth, h.w + 0.6, h.depth + 0.9, h.yaw, 'harbour'); }
  if (yard.live) for (const [x, z, w, d, , , , , yaw] of UPPER) yard.claim(x + Math.sin(yaw) * 2, z + Math.cos(yaw) * 2, w + 1.4, d + 3.2, yaw, 'harbour');
  if (yard.live) { yard.claim(TEMPLE[0], TEMPLE[1], 10, 9, TEMPLE[2], 'harbour'); yard.claim(PAGODA[0], PAGODA[1], 6, 6, PAGODA[2], 'harbour'); }
  parts.push(make('oyster-lines', cheap ? 'lite' : 'far', 900, fields, false, { x: -620, z: -60 }));
  parts.push(make('islet', cheap ? 'lite' : tier.props < 1 ? 'far' : 'high', 1500, (k) => islet(k, -40, 1010), false));
  return {
    group, houses: HOUSES, get triangles() { return parts.reduce((n, p) => n + p.triangles, 0); }, parts,
    // For the sight test: the ends and the middle of the row, at the height of the upper roofs.
    update(eye, zoom, sight) {
      const reach = clamp(quality?.reach ?? 1, 0.55, 1) / zoom;
      for (const p of parts) p.mesh.visible = (p !== parts[0] || sight.spot(0)) && Math.hypot(p.x - eye.x, p.z - eye.z) < p.reach * reach;
      if (plain) plain.mesh.visible = Math.hypot(plain.x - eye.x, plain.z - eye.z) < tier.mirror;
    },
  };
}
