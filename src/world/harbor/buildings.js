// The working buildings on the quay: fish market, ice plant, co-op office, net
// sheds, fuel point and the winch hut above the slipway.
import { lerp, rng } from '../../core/math.js';
import { LAYER } from './kit.js';
import { DECK, EDGE, MARK, SLIPWAY } from './layout.js';

const { PLAIN, PAINT, CORR, GALV, RUST, WOOD, CONCRETE, FOAM, TILES, RUBBER, GLASS, SHUTTER, FISH } = LAYER;

// Upright rectangle on a wall, seen from outside: centre, half sizes, facing yaw.
export function onWall(k, x, y, z, yaw, build) { k.push().move(x, y, z).yaw(yaw); build(k); k.pop(); }

// Sliding window in an aluminium frame that stands proud of the wall: two or more sashes
// one behind the other, a latch where they meet, and curtains drawn more or less.
export function windowUnit(k, hw, hh, { sill = true, bars = 2, sky = 1 } = {}) {
  const at = (i) => lerp(-hw, hw, i / bars);
  k.open(sky);
  if (k.plain) {
    k.use(GALV, '#ffffff', 0.35).box(0, 0, 0.02, hw + 0.05, hh + 0.05, 0.035, 'z');
    k.fit = true;
    for (let i = 0; i < bars; i++) { const o = i % 2 ? 0.062 : 0.07; k.use(GLASS, '#ffffff', 0).face([at(i) + 0.025, -hh, o], [at(i + 1) - 0.025, -hh, o], [at(i + 1) - 0.025, hh, o], [at(i) + 0.025, hh, o]); }
    k.fit = false;
    if (sill) k.use(CONCRETE, '#cfcbbf', 0.8).box(0, -hh - 0.09, 0.07, hw + 0.12, 0.035, 0.09, 'z');
    k.open(1);
    return;
  }
  // Which way the curtains hang follows from where the window is.
  const whim = Math.abs(Math.sin(k.m[3] * 12.9 + k.m[7] * 78.2 + k.m[11] * 37.7) * 43758.5) % 1, cloth = ['#d9cfb4', '#c7cfc6', '#cbb9a0', '#e2ddcf'][Math.floor(whim * 97) % 4];
  k.use(GALV, '#e9e9e4', 0.3);
  for (const q of [1, -1]) k.box(q * (hw + 0.025), 0, 0.05, 0.027, hh + 0.05, 0.05, 'z').box(0, q * (hh + 0.025), 0.05, hw, 0.027, 0.052, 'zxX');
  for (let i = 0; i < bars; i++) {
    const a = at(i) - (i ? 0.018 : 0), b = at(i + 1) + (i + 1 < bars ? 0.018 : 0), o = i % 2 ? 0.05 : 0.072, m = (a + b) / 2, w = (b - a) / 2;
    k.use(GALV, '#dfe0dc', 0.2);
    for (const q of [1, -1]) k.box(m + q * (w - 0.018), 0, o, 0.018, hh, 0.012, 'yYz').box(m, q * (hh - 0.02), o, w - 0.036, 0.02, 0.012, 'xXz');
    k.fit = true; k.use(GLASS, '#ffffff', 0).face([a + 0.036, -hh + 0.04, o], [b - 0.036, -hh + 0.04, o], [b - 0.036, hh - 0.04, o], [a + 0.036, hh - 0.04, o]); k.fit = false;
    // Folds of cloth close behind the pane, in its shadow and under the same shine.
    const cover = [0.42, 0.16, 0.8, 0.3, 0][(Math.floor(whim * 50) + i * 2) % 5], from = i ? b - 0.036 : a + 0.036, run = (i ? -1 : 1) * 2 * (w - 0.036) * cover, n = Math.round(Math.abs(run) / 0.055);
    for (let q = 0; q < n; q++) { const x0 = from + (run * q) / n, x1 = from + (run * (q + 1)) / n, l = Math.min(x0, x1), h = Math.max(x0, x1); k.open(sky * (q % 2 ? 0.36 : 0.24)).use(PLAIN, cloth, 0.004).face([l, -hh + 0.04, o + 0.001], [h, -hh + 0.04, o + 0.001], [h, hh - 0.04, o + 0.001], [l, hh - 0.04, o + 0.001]); }
    k.open(sky);
  }
  if (bars > 1) k.use(GALV, '#b9b9b4', 0.1).box(at(1), 0.02, 0.092, 0.012, 0.035, 0.008, 'z');
  if (sill) k.use(CONCRETE, '#cfcbbf', 0.8).rbox(0, -hh - 0.085, 0.075, hw + 0.12, 0.032, 0.1, 0.012);
  k.open(1);
}

// Trim that closes a corner of corrugated sheet. sx, sz: which way the corner points.
function corner(k, x, z, y0, y1, sx, sz, colour, w = 0.075) {
  if (k.plain) return;
  const y = (y0 + y1) / 2, h = (y1 - y0) / 2;
  k.use(PAINT, colour, 0.6).box(x - sx * (w - 0.012), y, z + sz * 0.012, w, h, 0.012, sz > 0 ? 'z' : 'Z').box(x + sx * 0.012, y, z - sz * (w - 0.012), 0.012, h, w, sx > 0 ? 'x' : 'X');
  for (let q = y0 + 0.3; q < y1; q += 0.6) k.use(GALV, '#a9a8a2', 0.3).box(x - sx * w, q, z + sz * 0.027, 0.008, 0.008, 0.004, sz > 0 ? 'z' : 'Z').box(x + sx * 0.027, q, z - sz * w, 0.004, 0.008, 0.008, sx > 0 ? 'x' : 'X');
}

// Rain pipe through points, held by a clip every metre and a bit. (nx, nz) points off the wall.
function downpipe(k, points, nx, nz, colour = '#c9c6ba', r = 0.045) {
  if (k.plain) return;
  k.use(PAINT, colour, 0.5).tube(points, r, 10);
  const a = points[points.length - 2], b = points[points.length - 1], n = Math.max(1, Math.floor(Math.abs(a[1] - b[1]) / 1.3));
  for (let i = 0; i < n; i++) {
    const y = lerp(a[1], b[1], (i + 0.5) / n);
    k.use(GALV, '#ffffff', 0.45).turned(a[0], y - 0.012, a[2], [[r + 0.006, 0, 1], [r + 0.006, 0.024, 1]], 10).box(a[0] - nx * (r + 0.02), y, a[2] - nz * (r + 0.02), 0.012 + Math.abs(nx) * 0.02, 0.012, 0.012 + Math.abs(nz) * 0.02);
  }
}

// Foot plate of a steel post with its anchor bolts.
function footPlate(k, x, y, z, half = 0.16, bolts = 0.11) {
  if (k.plain) return;
  k.use(GALV, '#c9c9c4', 0.6).box(x, y + 0.008, z, half, 0.008, half, 'y');
  for (const p of [1, -1]) for (const q of [1, -1]) k.turned(x + p * bolts, y + 0.016, z + q * bolts, [[0.02, 0, 1], [0.02, 0.016, 1], [0.01, 0.017], [0.01, 0.045, 1], [0, 0.045]], 6);
}

function airUnit(k, x, y, z, yaw) {
  onWall(k, x, y, z, yaw, () => {
    k.use(PAINT, '#dcdad0', 0.5).rbox(0, 0.32, 0.2, 0.41, 0.3, 0.15, 0.03);
    k.use(PLAIN, '#17191b', 0.2).push().move(-0.1, 0.32, 0.352).pitch(Math.PI / 2).lathe([[0.235, 0, 1], [0.21, 0.004], [0, 0.004]], k.plain ? 14 : 22).pop();
    k.use(GALV, '#ffffff', 0.5).box(-0.3, 0.01, 0.2, 0.03, 0.02, 0.16).box(0.3, 0.01, 0.2, 0.03, 0.02, 0.16);
    if (k.plain) return;
    // Fan behind its guard, louvres, pipes in their duct, label.
    for (let i = 0; i < 4; i++) k.push().move(-0.1, 0.32, 0.36).roll(i * Math.PI / 2 + 0.4).use(PLAIN, '#6a6d6e', 0.2).face([0.03, -0.03, 0], [0.19, -0.075, 0.004], [0.2, 0.05, 0.012], [0.03, 0.03, 0.008]).pop();
    k.use(PLAIN, '#e6e4da', 0.2);
    for (const q of [0.07, 0.12, 0.17, 0.225]) k.push().move(-0.1, 0.32, 0.372).pitch(Math.PI / 2).ring(0, 0, 0, q, 0.0035, 20, 3).pop();
    for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI; k.tube([[-0.1 + Math.cos(a) * 0.23, 0.32 + Math.sin(a) * 0.23, 0.37], [-0.1 - Math.cos(a) * 0.23, 0.32 - Math.sin(a) * 0.23, 0.37]], 0.0035, 3); }
    for (let i = 0; i < 6; i++) k.push().move(0.275, 0.16 + i * 0.065, 0.352).pitch(-0.5).box(0, 0, 0, 0.09, 0.003, 0.014).pop();
    k.use(PLAIN, '#d9d5c6', 0.4).tube([[0.36, 0.16, 0.12], [0.5, 0.16, 0.1], [0.55, 0.22, 0.05], [0.55, 2.3, 0.05]], 0.032, 7);
    k.use(PLAIN, '#4a6f96', 0.1).box(0.29, 0.56, 0.351, 0.06, 0.016, 0.001, 'z');
  });
}

// Gabled roof over [x0, x1] x [z0, z1] with its ridge along x.
export function gable(k, x0, x1, z0, z1, eave, ridge, over, colour, wear, under = 0.42) {
  const zm = (z0 + z1) / 2, run = (z1 - z0) / 2, pitch = (ridge - eave) / run, a = x0 - over, b = x1 + over;
  for (const s of [1, -1]) {
    const ze = zm + s * (run + over), ye = eave - over * pitch, len = Math.hypot(run + over, ridge - ye);
    k.use(CORR, colour, wear);
    const p = [[a, ye, ze], [b, ye, ze], [b, ridge, zm], [a, ridge, zm]];
    const u = (b - a) / 1.216, v = len / 2.4;
    if (s > 0) k.face(...p, [0, 0, u, v]); else k.face(p[1], p[0], p[3], p[2], [0, 0, u, v]);
    // The underside is its own surface, because so little sky reaches it.
    k.open(under);
    const q = p.map(([x, y, z]) => [x, y - 0.14, z]);
    if (s > 0) k.face(q[1], q[0], q[3], q[2], [0, 0, u, v]); else k.face(...q, [0, 0, u, v]);
    k.open(1);
    if (k.plain) { k.use(GALV, '#ffffff', 0.5).box((a + b) / 2, ye - 0.08, ze + s * 0.06, (b - a) / 2, 0.06, 0.07, 'Y'); continue; }
    // Half-round gutter on its hooks, and boards that close the ends of the sheets.
    const trough = [];
    for (let i = 0; i <= 6; i++) { const w = Math.PI + (i / 6) * Math.PI; trough.push([ze + s * 0.055 + Math.cos(w) * 0.07, ye - 0.04 + Math.sin(w) * 0.07]); }
    k.use(GALV, '#e2e2dc', 0.5).patch(6, 1, (p, q) => { const [z, y] = trough[Math.round(p * 6)]; return [lerp(a, b, q), y, z]; }, [0.25, b - a]);
    for (let x = a + 0.3; x < b; x += 1.2) k.box(x, ye - 0.035, ze + s * 0.055, 0.012, 0.005, 0.078).box(x, ye - 0.03, ze - s * 0.03, 0.012, 0.045, 0.006);
    k.use(PAINT, '#7f8b88', 0.6);
    for (const x of [a, b]) k.push().move(x, (ye + ridge) / 2 - 0.05, (ze + zm) / 2).pitch(Math.atan2(ye - ridge, zm - ze)).box(0, 0, 0, 0.016, 0.115, len / 2).pop();
  }
  k.use(CORR, colour, wear + 0.1);
  k.box((a + b) / 2, ridge + 0.02, zm, (b - a) / 2, 0.04, 0.2);
}

export function market(yard) {
  const x0 = -347, x1 = -302, z0 = 613.6, z1 = 626.4, eave = DECK + 4.5, ridge = DECK + 6.3, zm = (z0 + z1) / 2;
  const k = yard.big(x0), s = yard.small(x0), { rects } = yard.signs, random = rng(140);
  gable(k, x0, x1, z0, z1, eave, ridge, 0.9, '#8f4a37', 0.78);
  // Steel frame every five metres.
  const bays = 9;
  for (let i = 0; i <= bays; i++) {
    const x = lerp(x0, x1, i / bays), ends = i === 0 || i === bays;
    for (const z of [z0, z1]) {
      k.use(PAINT, '#8fa3a0', 0.52);
      if (k.plain) {
        k.box(x, DECK + 2.2, z, 0.09, 2.3, 0.012, 'yY').box(x, DECK + 2.2, z - 0.09, 0.09, 2.3, 0.012, 'yY').box(x, DECK + 2.2, z + 0.09, 0.09, 2.3, 0.012, 'yY').box(x, DECK + 2.2, z, 0.012, 2.3, 0.08, 'yY');
        k.use(CONCRETE, '#b9b5a9', 0.8).box(x, DECK + 0.25, z, 0.22, 0.25, 0.22, 'y');
      } else {
        // Rolled steel, two flanges and a web, bolted down on a kerb with a painted band.
        for (const e of [1, -1]) k.box(x, DECK + 2.5, z + e * 0.1, 0.1, 2.0, 0.008, 'yY');
        k.box(x, DECK + 2.5, z, 0.006, 2.0, 0.094, 'yYzZ').box(x, DECK + 4.46, z, 0.13, 0.012, 0.15);
        for (const e of [1, -1]) k.push().move(x + e * 0.006, DECK + 0.5, z).extrude([[-0.092, 0], [0.092, 0], [0.03, 0.14], [-0.03, 0.14]], 0.005, 0).pop();
        k.use(CONCRETE, '#b9b5a9', 0.8).rbox(x, DECK + 0.24, z, 0.22, 0.26, 0.22, 0.03).use(PAINT, '#d8a51c', 0.85).rbox(x, DECK + 0.33, z, 0.2225, 0.075, 0.2225, 0.03);
        footPlate(k, x, DECK + 0.5, z, 0.17, 0.13);
        const e = z < zm ? -1 : 1, out = z + e * 0.9;
        if (i % 3 === 0) downpipe(k, [[x + 0.16, eave - 0.36, out], [x + 0.16, eave - 0.46, out - e * 0.12], [x + 0.16, eave - 0.62, z + e * 0.2], [x + 0.16, eave - 0.76, z + e * 0.16], [x + 0.16, DECK + 0.12, z + e * 0.16]], 0, e, '#b7b5aa');
      }
      yard.solid(x, z, 0.24, 0.24, 4.4, { kind: 'pole', claim: false });
    }
    k.open(0.5).use(PAINT, '#8fa3a0', 0.75);
    k.cyl(x, eave, z0, x, eave, z1, 0.05, 0.05, 4, 0);
    for (const q of [1, -1]) {
      k.cyl(x, eave - 0.05, zm + q * 6.4, x, ridge - 0.12, zm, 0.06, 0.06, 4, 0);
      for (const t of [0.33, 0.66]) k.cyl(x, eave, zm + q * 6.4 * (1 - t), x, lerp(eave, ridge, t) - 0.1, zm + q * 6.4 * (1 - t), 0.03, 0.03, 4, 0);
      k.cyl(x, eave, zm + q * 6.4 * 0.34, x, lerp(eave, ridge, 0.33) - 0.1, zm + q * 6.4 * 0.67, 0.026, 0.026, 4, 0);
      // Knee braces open the side bays.
      if (!ends) for (const e of [1, -1]) k.cyl(x, eave - 0.9, zm + q * 6.4, x + e * 0.8, eave - 0.1, zm + q * 6.4, 0.03, 0.03, 4, 0);
    }
    k.open(1);
  }
  k.open(0.45).use(PAINT, '#8fa3a0', 0.7);
  for (const q of [1, -1]) for (const t of [0.02, 0.35, 0.68]) k.box((x0 + x1) / 2, lerp(eave, ridge, t) - 0.03, zm + q * 6.4 * (1 - t), 22.5, 0.05, 0.035, 'xX');
  k.open(1);
  // Boards: a long one to the road, one on each gable, and slatted gable ends.
  for (const [x, yaw] of [[x0 - 0.92, -Math.PI / 2], [x1 + 0.92, Math.PI / 2]]) {
    k.use(CORR, '#8f4a37', 0.7);
    const y = eave - 0.24, f = Math.sign(x - (x0 + x1) / 2), tri = [k.vert(x, y, z0 - 0.9, f, 0, 0, 0, 0), k.vert(x, y, z1 + 0.9, f, 0, 0, 14.6 / 1.216, 0), k.vert(x, ridge, zm, f, 0, 0, 7.3 / 1.216, 0.85)];
    k.tri(...tri);
    onWall(k, x + f * 0.07, eave + 0.32, zm, yaw, () => { k.use(WOOD, '#e6dfcf', 0.5).box(0, 0, 0, 3.55, 0.5, 0.05, 'z').sign(rects.market, 0, 0, 0.055, 3.5, 0.455); });
  }
  onWall(k, x0 + 15, eave - 0.2, z0 - 0.98, Math.PI, () => k.use(WOOD, '#e6dfcf', 0.5).box(0, 0, 0, 5.1, 0.7, 0.05).sign(rects.market, 0, 0, 0.055, 5.0, 0.65));
  onWall(k, x1 - 8, eave - 0.15, z0 - 0.98, Math.PI, () => k.use(WOOD, '#e6dfcf', 0.5).box(0, 0, 0, 2.65, 0.32, 0.04).sign(rects.coop, 0, 0, 0.045, 2.6, 0.277));

  // Hosed-down floor with open gutters.
  k.push();
  const nx = 18, nz = 6;
  k.use(CONCRETE, '#7d7a72', 0.4);
  k.patch(nx, nz, (u, v) => [lerp(x0 - 0.4, x1 + 0.4, u), DECK + 0.035, lerp(z0 - 0.3, z1 + 0.3, v)], [45.8, 13.4], true, (u, v) => 0.45 + 0.5 * Math.min(1, 6 * Math.min(v, 1 - v, u * 3.4, (1 - u) * 3.4)) ** 2 * 0.9);
  k.pop();
  for (const z of [z0 + 1.5, z1 - 1.5]) k.open(0.6).use(RUBBER, '#8a8a86', 0.2).box((x0 + x1) / 2, DECK + 0.036, z, 22.4, 0.004, 0.13, 'y').open(1);
  for (let i = 0; i < 26; i++) yard.mark(random() < 0.55 ? MARK.PUDDLE : MARK.DAMP, random.range(x0, x1), random.range(z0, z1), random.range(1.2, 3.6), random.range(0.7, 1.9), { colour: '#101517', yaw: random() * 3, y: DECK + 0.042, strength: 1, sky: 0.6 });
  yard.mark(MARK.FILM, (x0 + x1) / 2, zm, 23, 7, { colour: '#12181a', y: DECK + 0.039, strength: 1, sky: 0.7 });

  // Lamps: enamel shades on long cords.
  for (let i = 0; i < bays; i++) for (const z of [zm - 3.1, zm + 3.1]) {
    const x = lerp(x0, x1, (i + 0.5) / bays), y = DECK + 3.25;
    s.open(0.6).use(RUBBER, '#ffffff', 0).cyl(x, y + 0.2, z, x, eave + 0.7, z, 0.012, 0.012, 3, 0);
    s.use(PAINT, '#2e5a52', 0.3).turned(x, y, z, [[0.27, 0], [0.24, 0.06], [0.08, 0.16], [0.05, 0.24], [0, 0.25]], 12);
    s.use(PLAIN, '#ffe2ae', 0, 5).ball(x, y + 0.03, z, 0.075, 8, 5).open(1);
  }
  // Sorting tables with the catch, blue tanks, weighing scale.
  s.open(0.75);
  for (const [x, z, n] of [[-341, zm - 1.2, 2], [-334, zm + 1.6, 3], [-324.5, zm - 1.6, 3], [-313, zm + 1.2, 2]]) for (let i = 0; i < n; i++) {
    const cx = x + i * 2.05;
    s.use(GALV, '#ffffff', 0.15).box(cx, DECK + 0.83, z, 1.0, 0.02, 0.55).box(cx, DECK + 0.9, z + 0.55, 1.0, 0.07, 0.012).box(cx, DECK + 0.9, z - 0.55, 1.0, 0.07, 0.012).box(cx - 1, DECK + 0.9, z, 0.012, 0.07, 0.55).box(cx + 1, DECK + 0.9, z, 0.012, 0.07, 0.55);
    s.use(FISH, '#ffffff', 0).face([cx - 0.97, DECK + 0.9, z + 0.53], [cx + 0.97, DECK + 0.9, z + 0.53], [cx + 0.97, DECK + 0.9, z - 0.53], [cx - 0.97, DECK + 0.9, z - 0.53]);
    s.use(GALV, '#ffffff', 0.3);
    for (const q of [1, -1]) for (const e of [1, -1]) s.cyl(cx + q * 0.9, DECK + 0.04, z + e * 0.45, cx + q * 0.9, DECK + 0.82, z + e * 0.45, 0.022, 0.022, 5, 0);
    s.box(cx, DECK + 0.25, z, 0.9, 0.012, 0.45);
  }
  for (const [x, z, c] of [[-345, zm + 4, '#2c68ad'], [-343.4, zm + 4.1, '#2c68ad'], [-319, zm + 4.2, '#2c68ad'], [-317.4, zm + 4.2, '#d8d6cc'], [-315.8, zm + 4.1, '#2c68ad'], [-305, zm - 3.6, '#2c68ad'], [-305, zm - 2.1, '#d8d6cc']]) {
    s.use(PLAIN, c, 0.45).rbox(x, DECK + 0.5, z, 0.68, 0.36, 0.55, 0.07).use(PLAIN, c, 0.6).box(x, DECK + 0.09, z, 0.55, 0.06, 0.08).box(x, DECK + 0.09, z + 0.42, 0.55, 0.06, 0.08).box(x, DECK + 0.09, z - 0.42, 0.55, 0.06, 0.08);
    s.use(FISH, random.pick(['#ffffff', '#cfe0ea']), 0).face([x - 0.58, DECK + 0.862, z + 0.45], [x + 0.58, DECK + 0.862, z + 0.45], [x + 0.58, DECK + 0.862, z - 0.45], [x - 0.58, DECK + 0.862, z - 0.45]);
  }
  onWall(s, -328, DECK, zm + 4.6, 0.5, () => {
    s.use(PAINT, '#3f6f63', 0.5).box(0, 0.09, 0, 0.35, 0.07, 0.45, 'y').box(0, 0.6, -0.36, 0.06, 0.5, 0.05).use(PAINT, '#e8e6da', 0.3).rbox(0, 1.18, -0.36, 0.2, 0.2, 0.08, 0.03);
  });
  onWall(s, -337.5, DECK + 1.7, z0 + 0.14, 0, () => s.use(WOOD, '#cfc4ad', 0.3).box(0, 0, 0, 0.98, 0.64, 0.03).sign(rects.prices, 0, 0, 0.035, 0.94, 0.6).push().yaw(Math.PI).sign(rects.prices, 0, 0, 0.035, 0.94, 0.6).pop());
  s.open(1);
  // Banners towards the road.
  for (const [x, r] of [[-346.5, 'banner'], [-344.9, 'banner2'], [-325.5, 'banner'], [-323.9, 'banner2'], [-303.5, 'banner']]) nobori(yard, x, z0 - 1.55, r);
  // The roof and posts are all that needs to cast.
  k.proxy(() => {
    k.use(PLAIN);
    for (const q of [1, -1]) { const ze = zm + q * 7.3; k.face([x0 - 0.9, eave - 0.24, ze], [x1 + 0.9, eave - 0.24, ze], [x1 + 0.9, ridge, zm], [x0 - 0.9, ridge, zm]); }
    for (let i = 0; i <= bays; i++) for (const z of [z0, z1]) k.box(lerp(x0, x1, i / bays), DECK + 2.2, z, 0.09, 2.2, 0.09, 'yY');
    for (const x of [-339, -332, -322.5, -312]) k.box(x, DECK + 0.45, x === -339 || x === -322.5 ? zm - 1.4 : zm + 1.4, 2.6, 0.45, 0.55, 'y');
  });
  yard.claim((x0 + x1) / 2, zm, 23.4, 7.3, 0, 'market');
}

// Pressed steel door in its frame, with hinges, vent, closer and a lever handle.
function steelDoor(k, colour, hw, hh) {
  if (k.plain) { k.use(PAINT, colour, 0.75).box(0, 0, 0.03, hw, hh, 0.03, 'z').use(GALV, '#ffffff', 0.2).box(hw * 0.73, 0, 0.09, 0.03, 0.07, 0.03); return; }
  k.use(PAINT, '#c9ccc6', 0.55);
  for (const q of [1, -1]) k.rbox(q * (hw + 0.025), 0.02, 0.035, 0.03, hh + 0.03, 0.045, 0.008);
  k.rbox(0, hh + 0.02, 0.035, hw, 0.03, 0.045, 0.008).use(PLAIN, '#17181a', 0.2).box(0, 0, 0.012, hw, hh, 0.004, 'xXyYz');
  k.use(PAINT, colour, 0.65).rbox(0, -0.004, 0.036, hw - 0.007, hh - 0.012, 0.018, 0.006).rbox(0, hh * 0.45, 0.055, hw * 0.72, hh * 0.32, 0.006, 0.005);
  k.use(PLAIN, '#26282a', 0.3).box(0, -hh * 0.62, 0.0545, hw * 0.6, 0.1, 0.001, 'xXyYz').use(PAINT, colour, 0.6);
  for (let i = 0; i < 5; i++) k.push().move(0, -hh * 0.62 - 0.08 + i * 0.04, 0.06).pitch(-0.7).box(0, 0, 0, hw * 0.6, 0.003, 0.018, 'xX').pop();
  k.use(GALV, '#ffffff', 0.2).rbox(hw * 0.78, -0.05, 0.058, 0.022, 0.09, 0.005, 0.004).tube([[hw * 0.78, -0.02, 0.06], [hw * 0.78, -0.02, 0.1], [hw * 0.5, -0.025, 0.1]], 0.009, 7);
  for (const q of [-0.72, 0, 0.72]) k.post(-hw + 0.004, q * hh - 0.045, 0.06, 0.009, 0.09, 7, 3);
}

export function icePlant(yard) {
  const x0 = -294.5, x1 = -286, z0 = 615.4, z1 = 626, h = 9, xm = (x0 + x1) / 2, zm = (z0 + z1) / 2;
  const k = yard.big(xm), s = yard.small(xm), { rects } = yard.signs, y = DECK;
  k.use(CORR, '#e6e3d8', 0.5).box(xm, y + h / 2 + 0.4, zm, (x1 - x0) / 2, h / 2 - 0.4, (z1 - z0) / 2, 'yY');
  k.use(CONCRETE, '#b3afa3', 0.8).box(xm, y + 0.4, zm, (x1 - x0) / 2 + 0.05, 0.4, (z1 - z0) / 2 + 0.05, 'y');
  k.use(PAINT, '#8e9b9c', 0.7).box(xm, y + h + 0.1, zm, (x1 - x0) / 2 + 0.12, 0.14, (z1 - z0) / 2 + 0.12, 'y');
  if (!k.plain) {
    // Flashings at the corners, over the kerb and halfway up, rain pipes, a louvred vent.
    for (const a of [1, -1]) for (const b of [1, -1]) corner(k, a > 0 ? x1 : x0, b > 0 ? z1 : z0, y + 0.8, y + h, a, b, '#c4c7c1', 0.1);
    k.use(PAINT, '#b9beba', 0.6);
    for (const v of [0.82, 4.62]) for (const q of [1, -1]) k.push().move(xm, y + v, q > 0 ? z1 : z0).pitch(q * 0.5).box(0, 0, q * 0.03, (x1 - x0) / 2 + 0.03, 0.006, 0.05).pop().push().move(q > 0 ? x1 : x0, y + v, zm).roll(-q * 0.5).box(q * 0.03, 0, 0, 0.05, 0.006, (z1 - z0) / 2 + 0.03).pop();
    downpipe(k, [[x0 + 0.5, y + h + 0.02, z0 - 0.16], [x0 + 0.5, y + h - 0.2, z0 - 0.09], [x0 + 0.5, y + 0.18, z0 - 0.09]], 0, -1, '#a9b0ad', 0.055);
    downpipe(k, [[x0 - 0.16, y + h + 0.02, z1 - 0.5], [x0 - 0.09, y + h - 0.2, z1 - 0.5], [x0 - 0.09, y + 0.18, z1 - 0.5]], -1, 0, '#a9b0ad', 0.055);
    onWall(k, x0, y + 3.7, zm - 3.4, -Math.PI / 2, () => {
      k.use(GALV, '#dfe1dd', 0.5).box(0, 0.52, 0.05, 0.66, 0.03, 0.06).box(0, -0.52, 0.05, 0.66, 0.03, 0.06).box(0.63, 0, 0.05, 0.03, 0.5, 0.06).box(-0.63, 0, 0.05, 0.03, 0.5, 0.06).use(PLAIN, '#191a1a', 0.3).box(0, 0, 0.012, 0.6, 0.5, 0.004, 'xXyYz').use(GALV, '#cfd2ce', 0.5);
      for (let i = 0; i < 9; i++) k.push().move(0, -0.44 + i * 0.11, 0.055).pitch(-0.65).box(0, 0, 0, 0.6, 0.004, 0.055, 'xX').pop();
    });
    // Switch box with its conduit, and a bulkhead lamp beside the door.
    onWall(k, x0, y + 1.5, zm - 0.35, -Math.PI / 2, () => {
      k.use(PAINT, '#c9cbc4', 0.45).rbox(0, 0, 0.09, 0.2, 0.28, 0.08, 0.015).use(GALV, '#ffffff', 0.2).box(0.14, 0, 0.176, 0.014, 0.045, 0.008).box(0, 0.29, 0.1, 0.22, 0.008, 0.11).use(GALV, '#b9bab6', 0.4).tube([[-0.08, 0.28, 0.08], [-0.08, 3.6, 0.08]], 0.018, 7).tube([[0.06, 0.28, 0.08], [0.06, 1.5, 0.08], [0.16, 1.62, 0.08], [0.55, 1.62, 0.08]], 0.014, 6);
      k.use(PAINT, '#4a5458', 0.4).turned(0.7, 1.55, 0.1, [[0, 0.12], [0.09, 0.1], [0.12, 0.02], [0.12, 0, 1]], 14).use(PLAIN, '#efece0', 0).ball(0.7, 1.54, 0.1, 0.075, 10, 6);
    });
  }
  // Condensers, handrail and pipes on the roof.
  for (const [x, z] of [[-292.3, 618.6], [-292.3, 621.4]]) {
    k.use(PAINT, '#c9cfcc', 0.7).rbox(x, y + h + 0.95, z, 1.2, 0.7, 1.0, 0.04);
    k.use(RUBBER, '#ffffff', 0.2).turned(x, y + h + 1.66, z, [[0.72, 0, 1], [0.7, 0.05], [0.6, 0.02], [0, 0.02]], 14);
  }
  k.use(GALV, '#ffffff', 0.5);
  const top = y + h + 0.2, rail = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  for (const q of [0.55, 1.05]) k.tube(rail.map(([x, z]) => [x, top + q, z]), 0.022, 4, true);
  for (let i = 0; i < 4; i++) { const [a, b] = rail[i], [c, d] = rail[(i + 1) % 4]; for (let t = 0; t < 1; t += 0.25) k.post(lerp(a, c, t), top, lerp(b, d, t), 0.02, 1.05, 4, 0); }
  k.use(PAINT, '#6f8fa0', 0.6).tube([[x0 - 0.14, y + 0.6, zm - 2.4], [x0 - 0.14, y + h + 0.5, zm - 2.4], [x0 + 1, y + h + 0.6, zm - 2.4]], 0.075, 7).tube([[x0 - 0.14, y + 0.6, zm - 2.1], [x0 - 0.14, y + h + 0.3, zm - 2.1], [x0 + 1, y + h + 0.4, zm - 2.1]], 0.05, 6);
  // Caged ladder on the landward side.
  k.use(RUST, '#d8cdbf', 0);
  for (const q of [1, -1]) k.cyl(x1 - 1.2 + q * 0.22, y + 2, z0 - 0.16, x1 - 1.2 + q * 0.22, top + 1, z0 - 0.16, 0.022, 0.022, 4, 0);
  for (let i = 0; i < 22; i++) k.cyl(x1 - 1.42, y + 2.1 + i * 0.32, z0 - 0.16, x1 - 0.98, y + 2.1 + i * 0.32, z0 - 0.16, 0.013, 0.013, 3, 0);
  for (let i = 0; i < 6; i++) { const p = []; for (let a = 0; a <= 6; a++) { const w = Math.PI * (a / 6); p.push([x1 - 1.2 + Math.cos(w) * 0.34, y + 4 + i * 1.05, z0 - 0.16 - Math.sin(w) * 0.62]); } k.tube(p, 0.014, 3); }
  // Signs: the character for ice, towards the start line and the road.
  onWall(k, x0 - 0.03, y + 6.3, zm + 1.6, -Math.PI / 2, () => k.use(PAINT, '#1f5ca6', 0.4).box(0, 0, 0.03, 1.45, 1.45, 0.05, 'z').sign(rects.ice, 0, 0, 0.085, 1.42, 1.42));
  onWall(k, xm - 1.2, y + 6.4, z0 - 0.03, Math.PI, () => k.use(PAINT, '#1f5ca6', 0.4).box(0, 0, 0.03, 1.35, 1.35, 0.05, 'z').sign(rects.ice, 0, 0, 0.085, 1.32, 1.32));
  // Big insulated door with a strip curtain, small door, meter box.
  onWall(k, x0 - 0.02, y + 1.75, zm + 1.7, -Math.PI / 2, () => {
    if (k.plain) {
      k.use(GALV, '#ffffff', 0.55).box(0, 0, 0.05, 1.25, 1.4, 0.07, 'z').box(-1.2, 1.56, 0.1, 2.7, 0.06, 0.05);
      k.use(PAINT, '#d8d5c8', 0.8).box(-0.0, 0, 0.13, 1.12, 1.28, 0.02, 'z').use(GALV, '#ffffff', 0.2).box(0.95, 0, 0.18, 0.03, 0.22, 0.04);
      return;
    }
    // Insulated leaf hung from a track: steel edge, pressed ribs, rubber apron, lever handle.
    k.use(GALV, '#ffffff', 0.45);
    for (const q of [1, -1]) k.box(q * 1.2, 0, 0.05, 0.05, 1.4, 0.055, 'yz');
    k.box(0, 1.36, 0.05, 1.15, 0.05, 0.055, 'z').box(-1.2, 1.62, 0.13, 2.75, 0.008, 0.075).box(-1.2, 1.55, 0.2, 2.75, 0.075, 0.006).box(-1.2, 1.55, 0.05, 2.75, 0.075, 0.006);
    for (const q of [-3.6, -2.4, -1.2, 0, 1.2]) k.box(q, 1.68, 0.09, 0.03, 0.06, 0.09, 'z');
    k.rbox(0, 0.02, 0.17, 1.16, 1.3, 0.055, 0.02);
    k.use(PAINT, '#d8d5c8', 0.7).rbox(0, 0.02, 0.18, 1.1, 1.24, 0.058, 0.02);
    for (const q of [-0.82, -0.41, 0, 0.41]) k.rbox(q, 0.02, 0.236, 0.03, 1.14, 0.01, 0.008);
    k.use(PLAIN, '#232425', 0.3).box(0, -1.31, 0.18, 1.14, 0.06, 0.03);
    for (const q of [-0.75, 0.75]) k.use(GALV, '#ffffff', 0.35).box(q, 1.36, 0.245, 0.05, 0.2, 0.006).push().move(q, 1.56, 0.13).pitch(Math.PI / 2).lathe([[0, -0.03], [0.055, -0.03, 1], [0.055, 0.03, 1], [0, 0.03]], 14).pop();
    k.use(GALV, '#ffffff', 0.2).box(0.93, -0.05, 0.245, 0.05, 0.16, 0.008).tube([[0.93, 0.05, 0.25], [0.93, 0.05, 0.31], [0.9, -0.02, 0.33], [0.72, -0.1, 0.34]], 0.016, 7).use(PLAIN, '#a3342a', 0.3).ball(0.71, -0.105, 0.34, 0.028, 8, 6);
    k.use(PAINT, '#d8a51c', 0.6).box(0, -1.02, 0.24, 1.05, 0.07, 0.002, 'z').use(PLAIN, '#1d1c1a', 0.4); for (let i = 0; i < 9; i++) k.push().move(-0.96 + i * 0.24, -1.02, 0.2425).roll(-0.6).box(0, 0, 0, 0.035, 0.08, 0.001, 'zxXyY').pop();
  });
  onWall(k, xm + 1.4, y + 1.1, z0 - 0.02, Math.PI, () => { steelDoor(k, '#5d7d8c', 0.45, 1.05); });
  // Chute: gallery out over the edge, then a spout that swings above the boats.
  const cy = y + 5.2, cx = xm + 0.6, out = EDGE + 2.4;
  k.use(CORR, '#8fa7ad', 0.85).box(cx, cy, (z1 + EDGE - 0.6) / 2, 0.75, 0.8, (EDGE - 0.6 - z1) / 2, 'z');
  if (!k.plain) {
    for (const a of [1, -1]) for (const b of [1, -1]) k.use(PAINT, '#7c9197', 0.7).box(cx + a * 0.72, cy + b * 0.77, (z1 + EDGE - 0.6) / 2, 0.045, 0.045, (EDGE - 0.6 - z1) / 2 + 0.01, 'z');
    k.box(cx, cy, EDGE - 0.61, 0.78, 0.83, 0.02, 'z').use(PLAIN, '#121314', 0.3).box(cx, cy - 0.12, EDGE - 0.586, 0.36, 0.42, 0.002, 'z');
    for (const q of [1, -1]) footPlate(k, cx + q * 0.7, y, EDGE - 1.2, 0.17, 0.125);
  }
  k.use(PAINT, '#6c7f86', 0.8);
  for (const q of [1, -1]) k.cyl(cx + q * 0.7, y, EDGE - 1.2, cx + q * 0.6, cy - 0.8, EDGE - 1.4, 0.08, 0.07, 14).cyl(cx + q * 0.7, y + 1.6, EDGE - 1.22, cx - q * 0.62, cy - 1, EDGE - 1.38, 0.025, 0.025, 4);
  k.use(PAINT, '#c98a2b', 0.8).push().move(cx, cy - 0.1, EDGE - 0.7).pitch(0.42).box(0, -0.3, (out - EDGE + 0.7) / 2, 0.32, 0.03, (out - EDGE + 0.7) / 2).box(0.32, -0.12, (out - EDGE + 0.7) / 2, 0.02, 0.2, (out - EDGE + 0.7) / 2).box(-0.32, -0.12, (out - EDGE + 0.7) / 2, 0.02, 0.2, (out - EDGE + 0.7) / 2).pop();
  if (k.plain) k.use(RUBBER, '#ffffff', 0.4).cyl(cx, cy - 1.6, out - 0.2, cx, cy - 2.9, out, 0.24, 0.2, 10, 0);
  else {
    // Sleeve of rubberised cloth between hoops.
    const sleeve = [[0.25, 0]]; for (let i = 0; i < 6; i++) sleeve.push([0.255 - i * 0.007, -0.02 - i * 0.215], [0.215 - i * 0.007, -0.125 - i * 0.215]); sleeve.push([0.215, -1.3]);
    k.push().move(cx, cy - 1.6, out - 0.2).pitch(-0.15).use(PLAIN, '#37393a', 0.35).lathe(sleeve, 18).use(GALV, '#ffffff', 0.3).lathe([[0.262, 0.03, 1], [0.27, 0, 1], [0.262, -0.03, 1]], 18).pop();
  }
  k.use(GALV, '#77756f', 0).tube([[cx, cy + 0.7, EDGE - 1], [cx, cy - 1.3, out - 0.2]], 0.014, 3);
  // Damp at its feet and crushed ice that missed.
  yard.mark(MARK.DAMP, cx, 629, 3.2, 2.6, { strength: 1 }); yard.puddle(cx - 1.2, 629.4, 1.7, 0.9, 0.3); yard.puddle(x0 - 1.6, 623.8, 1.6, 1.1, 1);
  s.use(FOAM, '#f4f8fa', 0.05).patch(8, 4, (u, v) => { const a = u * 6.283, r = Math.sqrt(1 - v) * (0.75 + 0.12 * Math.sin(a * 3)); return [cx + 1.2 + Math.cos(a) * r, y + 0.26 * Math.sin(v * 1.57), 630 + Math.sin(a) * r * 0.6]; }, [3, 1]);
  for (const z of [617.2, 618.3]) airUnit(k, x1 + 0.02, y, z, Math.PI / 2);
  yard.wallMark(MARK.RUST, x0 - 0.02, zm - 1.2, -Math.PI / 2, 1.4, y + 4.6, y + h, { strength: 0.9 });
  yard.wallMark(MARK.RUST, xm + 2.2, z0 - 0.02, Math.PI, 1.8, y + 3.6, y + h, { strength: 0.9 });
  k.proxy(() => { k.use(PLAIN).box(xm, y + h / 2, zm, (x1 - x0) / 2, h / 2 + 0.2, (z1 - z0) / 2, 'y').box(-292.3, y + h + 0.9, 620, 1.2, 0.75, 2.4, 'y').box(cx, cy, 629, 0.75, 0.8, 3); });
  yard.solid(xm, zm, (x1 - x0) / 2, (z1 - z0) / 2, h, { kind: 'wall' });
  for (const q of [1, -1]) yard.solid(cx + q * 0.7, EDGE - 1.2, 0.12, 0.12, 4, { kind: 'pole' });
}

export function office(yard) {
  const x0 = -203, x1 = -192.6, z0 = 612, z1 = 620, h = 6.9, xm = (x0 + x1) / 2, zm = (z0 + z1) / 2, k = yard.big(xm), s = yard.small(xm), y = DECK, { rects } = yard.signs;
  const hx = (x1 - x0) / 2, hz = (z1 - z0) / 2;
  k.use(CONCRETE, '#e6e1d4', 0.42).box(xm, y + 5.15, zm, hx, 1.75, hz, 'yY').use(TILES, '#c9d3d2', 0.45).box(xm, y + 1.7, zm, hx + 0.02, 1.7, hz + 0.02, 'yY');
  k.use(CONCRETE, '#c3beb1', 0.85).box(xm, y + 3.45, zm, hx + 0.12, 0.12, hz + 0.12).box(xm, y + h + 0.15, zm, hx + 0.1, 0.32, 0.1 + hz, 'yY').box(xm, y + h - 0.02, zm, hx, 0.05, hz, 'y');
  for (const [x, z, a, b] of [[xm, z0 - 0.02, hx + 0.1, 0.09], [xm, z1 + 0.02, hx + 0.1, 0.09], [x0 - 0.02, zm, 0.09, hz + 0.1], [x1 + 0.02, zm, 0.09, hz + 0.1]]) k.box(x, y + h + 0.48, z, a, 0.05, b);
  const faces = [[xm, z0, Math.PI, hx], [xm, z1, 0, hx], [x0, zm, -Math.PI / 2, hz], [x1, zm, Math.PI / 2, hz]];
  faces.forEach(([x, z, yaw, half], f) => onWall(k, x, y, z, yaw, () => {
    const n = half > 4.5 ? 4 : 3;
    for (let i = 0; i < n; i++) {
      const c = lerp(-half, half, (i + 0.5) / n);
      k.push().move(c, 4.95, 0); windowUnit(k, 0.8, 0.62); k.pop();
      if (f === 0 && i === 1) continue;
      if (f === 1 && i === 2) continue;
      k.push().move(c, 1.75, 0.02); windowUnit(k, 0.82, 0.7); k.pop();
    }
  }));
  // Entrance under a canopy on the road side, clock and lettering above.
  const door = lerp(hx, -hx, 1.5 / 4);
  for (const [z, yaw, c] of [[z0 - 0.02, Math.PI, -door], [z1 + 0.02, 0, lerp(-hx, hx, 2.5 / 4)]]) onWall(k, xm, y, z, yaw, () => {
    k.push().move(c, 1.12, 0); windowUnit(k, 0.92, 1.08, { sill: false }); k.pop();
    k.use(CONCRETE, '#cfcabd', 0.8).rbox(c, 2.75, 0.75, 1.5, 0.08, 0.78, 0.015).use(PAINT, '#7b8a8e', 0.6).post(c - 1.35, 0, 1.4, 0.04, 2.7, 12, 0).post(c + 1.35, 0, 1.4, 0.04, 2.7, 12, 0);
    if (!k.plain) {
      // Metal trim round the canopy, door pulls, mat, letter flap, foot plates.
      k.use(GALV, '#cfd1cc', 0.4).box(c, 2.85, 0.76, 1.53, 0.012, 0.8).box(c, 2.8, 1.545, 1.53, 0.06, 0.008, 'z').use(GALV, '#ffffff', 0.1);
      for (const q of [1, -1]) k.tube([[c + q * 0.07, 0.9, 0.09], [c + q * 0.07, 0.9, 0.14], [c + q * 0.07, 1.35, 0.14], [c + q * 0.07, 1.35, 0.09]], 0.012, 7).post(c + q * 1.35, 0.12, 1.4, 0.075, 0.012, 12);
      k.use(PLAIN, '#3c4a40', 0.6).rbox(c, 0.128, 0.62, 0.62, 0.01, 0.36, 0.008);
    }
    k.use(CONCRETE, '#b9b4a7', 0.7).box(c, 0.06, 0.8, 1.6, 0.06, 0.8, 'y');
  });
  onWall(k, xm, y + 6.35, z0 - 0.04, Math.PI, () => k.use(PAINT, '#274b78', 0.4).box(0.4, 0, 0.04, 3.7, 0.4, 0.04, 'z').sign(rects.coop, 0.4, 0, 0.085, 3.65, 0.36).sign(rects.clock, -4.25, 0, 0.09, 0.42, 0.42));
  onWall(k, x0 - 0.04, y + 6.35, zm, -Math.PI / 2, () => k.use(PAINT, '#274b78', 0.4).box(0, 0, 0.04, 3.3, 0.36, 0.04, 'z').sign(rects.coop, 0, 0, 0.085, 3.25, 0.32));
  if (!k.plain) {
    // Rain pipes, and hoods over the kitchen vents.
    for (const [px, pz, nz] of [[x0 + 0.25, z0 - 0.08, -1], [x1 - 0.25, z0 - 0.08, -1], [x0 + 0.25, z1 + 0.08, 1], [x1 - 0.25, z1 + 0.08, 1]]) downpipe(k, [[px, y + h - 0.1, pz + nz * 0.06], [px, y + h - 0.35, pz], [px, y + 0.15, pz]], 0, nz, '#d6d2c5', 0.05);
    for (const [q, v] of [[-1.55, 2.75], [2.35, 2.75], [2.35, 5.9]]) onWall(k, xm + q, y + v, z0 - 0.02, Math.PI, () => k.use(GALV, '#e6e7e3', 0.35).push().pitch(Math.PI / 2).lathe([[0.12, 0, 1], [0.12, 0.05]], 16).pop().push().move(0, 0.01, 0.05).lathe([[0.12, -0.02], [0.115, 0.06], [0.07, 0.11], [0, 0.125]], 12, Math.PI, 0).pop());
  }
  // Roof gear: water tank, aerials, stair head, loudspeakers.
  k.use(PLAIN, '#e4e2d8', 0.6).turned(x1 - 2, y + h + 0.6, z1 - 2, [[0.7, 0, 1], [0.75, 1.2], [0.6, 1.5], [0, 1.6]], 14).use(PAINT, '#8a9698', 0.7).box(x1 - 2, y + h + 0.3, z1 - 2, 0.8, 0.3, 0.8, 'y');
  k.use(PAINT, '#d7d4c9', 0.6).post(x0 + 1.4, y + h, z1 - 1.4, 0.05, 4.2, 7);
  for (const a of [0.4, 2.5, 4.6]) k.push().move(x0 + 1.4, y + h + 3.7, z1 - 1.4).yaw(a).use(PAINT, '#d9d9d2', 0.4).cyl(0, 0, 0.12, 0, 0, 0.5, 0.05, 0.2, 10, 2).pop();
  for (const [x, z, yaw] of [[x1 + 0.02, zm - 2.6, Math.PI / 2], [x1 + 0.02, zm - 1.5, Math.PI / 2], [x0 + 2, z1 + 0.02, 0]]) airUnit(k, x, y, z, yaw);
  // Notice board by the door, bicycle-height clutter on the sea side.
  onWall(s, x0 + 1.2, y, z0 - 0.8, Math.PI, () => { s.use(WOOD, '#a8977a', 0.6).post(-0.75, 0, 0, 0.05, 1.95, 6).post(0.75, 0, 0, 0.05, 1.95, 6).box(0, 1.98, 0.05, 0.95, 0.03, 0.2).sign(rects.notice, 0, 1.35, 0.04, 0.72, 0.56).use(WOOD, '#a8977a', 0.6).box(0, 1.35, 0, 0.75, 0.59, 0.03, 'Z'); });
  yard.wallMark(MARK.RUST, x0 - 0.03, zm + 1, -Math.PI / 2, 2.4, y + 3.8, y + 6, { strength: 0.6 });
  k.proxy(() => k.use(PLAIN).box(xm, y + h / 2 + 0.2, zm, hx, h / 2 + 0.3, hz, 'y').box(x1 - 2, y + h + 1.1, z1 - 2, 0.7, 1, 0.7, 'y'));
  yard.solid(xm, zm, hx, hz, h, { kind: 'wall' });
  yard.claim(xm, zm, hx + 1.6, hz + 1.6, 0, 'office');
}

// Small corrugated store with a shutter, gable to the road.
export function shed(yard, xm, zm, { hx = 3.8, hz = 3.6, h = 3.1, colour = '#7d918f', roof = '#6d7a7c', board = null, open = false, seed = 1 } = {}) {
  const k = yard.big(xm), random = rng(seed), y = DECK, ridge = h + hx * 0.42;
  k.use(CORR, colour, 0.85);
  k.face([xm - hx, y, zm - hz], [xm - hx, y, zm + hz], [xm - hx, y + h, zm + hz], [xm - hx, y + h, zm - hz]).face([xm + hx, y, zm + hz], [xm + hx, y, zm - hz], [xm + hx, y + h, zm - hz], [xm + hx, y + h, zm + hz]);
  for (const s of [1, -1]) {
    const z = zm + s * hz, u = (2 * hx) / 1.216, v = h / 2.4;
    const p = [[xm - hx, y], [xm + hx, y], [xm + hx, y + h], [xm, y + ridge], [xm - hx, y + h]], first = k.count;
    p.forEach(([a, b]) => k.vert(a, b, z, 0, 0, s, ((a - xm + hx) / (2 * hx)) * u, ((b - y) / h) * v));
    for (let i = 1; i < 4; i++) k.tri(first, first + i, first + i + 1);
  }
  for (const s of [1, -1]) {
    const xe = xm + s * (hx + 0.35), ye = y + h - 0.35 * 0.42, len = Math.hypot(hx + 0.35, y + ridge - ye);
    k.use(CORR, roof, 0.85);
    const a = [xe, ye, zm + hz + 0.35], b = [xe, ye, zm - hz - 0.35], c = [xm, y + ridge + 0.03, zm - hz - 0.35], d = [xm, y + ridge + 0.03, zm + hz + 0.35], uv = [0, 0, (2 * hz + 0.7) / 1.216, len / 2.4];
    if (s > 0) k.face(a, b, c, d, uv); else k.face(b, a, d, c, uv);
    if (k.plain) { k.use(GALV, '#ffffff', 0.7).box(xe + s * 0.05, ye - 0.06, zm, 0.06, 0.05, hz + 0.35, 'Y'); continue; }
    // The other side of the sheets, purlin ends, boards up the gables, gutter and its pipe.
    k.open(0.35).use(CORR, roof, 0.7); const low = (p) => [p[0], p[1] - 0.03, p[2]]; k.face(low(b), low(a), low(d), low(c), uv).open(1);
    k.use(PAINT, roof, 0.7);
    for (const q of [1, -1]) k.push().move((xe + xm) / 2, (ye + y + ridge) / 2 - 0.05, zm + q * (hz + 0.35)).roll(Math.atan2(y + ridge - ye, xm - xe)).box(0, 0, 0, len / 2, 0.085, 0.014).pop();
    const trough = (p) => { const w = Math.PI + p * Math.PI; return [xe + s * 0.05 + Math.cos(w) * 0.06, ye - 0.035 + Math.sin(w) * 0.06]; };
    k.use(GALV, '#dcdcd6', 0.65).patch(6, 1, (p, q) => [...trough(p), lerp(zm - hz - 0.35, zm + hz + 0.35, q)], [0.2, 2 * hz]);
    for (let z = zm - hz; z <= zm + hz; z += 0.9) k.box(xe + s * 0.04, ye - 0.03, z, 0.07, 0.005, 0.012);
    downpipe(k, [[xe + s * 0.05, ye - 0.09, zm - hz + 0.3], [xe + s * 0.02, ye - 0.18, zm - hz + 0.3], [xm + s * (hx + 0.06), ye - 0.36, zm - hz + 0.3], [xm + s * (hx + 0.06), y + 0.12, zm - hz + 0.3]], s, 0, '#a9aca6', 0.038);
    // Footing under the walls, trims at the corners.
    k.use(CONCRETE, '#a9a59a', 0.85).box(xm + s * hx, y + 0.07, zm, 0.05, 0.07, hz + 0.05, 'y');
    for (const q of [1, -1]) { corner(k, xm + s * hx, zm + q * hz, y + 0.12, y + h - 0.08, s, q, colour, 0.07); k.use(CONCRETE, '#a9a59a', 0.85).box(xm + s * (1.62 + hx) / 2, y + 0.07, zm + q * hz, (hx - 1.62) / 2, 0.07, 0.05, 'y'); }
  }
  k.use(CORR, roof, 0.9).box(xm, y + ridge + 0.05, zm, 0.16, 0.03, hz + 0.36);
  for (const [z, yaw] of [[zm + hz, 0], [zm - hz, Math.PI]]) onWall(k, xm, y, z, yaw, () => {
    if (yaw === 0 && open) {
      k.open(0.25).use(PLAIN, '#23211d', 0).face([-1.5, 0, 0.012], [1.5, 0, 0.012], [1.5, 2.45, 0.012], [-1.5, 2.45, 0.012]).open(1);
      k.use(SHUTTER, '#b9bdb9', 0.8).box(0, 2.6, 0.12, 1.6, 0.2, 0.14, 'z');
    } else k.use(SHUTTER, '#b9bdb9', 0.85).face([-1.5, 0, 0.03], [1.5, 0, 0.03], [1.5, 2.5, 0.03], [-1.5, 2.5, 0.03]);
    if (k.plain) k.use(GALV, '#ffffff', 0.7).box(-1.56, 1.25, 0.04, 0.05, 1.28, 0.05, 'z').box(1.56, 1.25, 0.04, 0.05, 1.28, 0.05, 'z').box(0, 2.56, 0.05, 1.62, 0.07, 0.07, 'z');
    else {
      // Guides, the box the shutter rolls into, its foot rail with lock and pull.
      k.use(GALV, '#e2e3df', 0.6);
      for (const q of [1, -1]) k.box(q * 1.575, 1.25, 0.05, 0.045, 1.25, 0.05, 'yz').box(q * 1.515, 1.25, 0.082, 0.02, 1.25, 0.018, 'y');
      if (!(yaw === 0 && open)) {
        k.rbox(0, 2.66, 0.13, 1.64, 0.17, 0.16, 0.03).rbox(0, 0.05, 0.05, 1.49, 0.05, 0.03, 0.01).use(PLAIN, '#26282a', 0.3).box(-0.4, 0.06, 0.084, 0.09, 0.02, 0.006, 'z').box(0.4, 0.06, 0.084, 0.09, 0.02, 0.006, 'z');
        k.use(GALV, '#ffffff', 0.15).push().move(0, 0.85, 0.04).pitch(Math.PI / 2).lathe([[0.055, 0, 1], [0.055, 0.014, 1], [0.022, 0.016], [0.02, 0.024, 1], [0, 0.024]], 14).pop();
      }
    }
    if (board && yaw !== 0) k.use(WOOD, '#e2dac6', 0.6).box(0, 3.25, 0.04, 1.5, 0.29, 0.03, 'z').sign(yard.signs.rects[board], 0, 3.25, 0.075, 1.46, 0.27);
  });
  // A window low on the sunny side, half patched over.
  onWall(k, xm - hx, y + 1.7, zm + 0.6, -Math.PI / 2, () => windowUnit(k, 0.6, 0.45));
  if (random() < 0.7) onWall(k, xm - hx, y + 0.9, zm - 1.8, -Math.PI / 2, () => k.use(RUST, '#cbb7a5', 0).box(0, 0, 0.015, 0.7, 0.9, 0.012, 'z'));
  yard.wallMark(MARK.RUST, xm - hx - 0.02, zm, -Math.PI / 2, hz * 0.8, y + 0.8, y + h, { strength: 0.8 });
  k.proxy(() => {
    k.use(PLAIN).box(xm, y + h / 2, zm, hx, h / 2, hz, 'yY');
    for (const s of [1, -1]) k.face([xm + s * hx, y + h, zm - hz], [xm + s * hx, y + h, zm + hz], [xm, y + ridge, zm + hz], [xm, y + ridge, zm - hz]);
  });
  yard.solid(xm, zm, hx, hz, h, { kind: 'wall' });
  yard.claim(xm, zm, hx + 0.6, hz + 0.6, 0, 'shed');
}

// Fuel pump: cabinet on a plinth, dial under glass, nozzle in its holster, hose in a loop.
function pump(s, x, y, z) {
  if (s.plain) {
    s.use(PAINT, '#d24a2e', 0.5).box(x, y + 0.49, z, 0.32, 0.49, 0.23, 'yY').box(x, y + 1.5, z, 0.34, 0.045, 0.25).use(PAINT, '#ecebe3', 0.4).box(x, y + 1.22, z, 0.32, 0.24, 0.23, 'yY').use(PLAIN, '#26292c', 0.2).box(x, y + 1.25, z, 0.23, 0.13, 0.235, 'xXyY');
    return;
  }
  s.use(CONCRETE, '#aba79b', 0.8).rbox(x, y + 0.06, z, 0.44, 0.07, 0.34, 0.02);
  s.use(PAINT, '#d24a2e', 0.4).rbox(x, y + 0.56, z, 0.32, 0.43, 0.23, 0.02).use(PAINT, '#ecebe3', 0.4).rbox(x, y + 1.22, z, 0.32, 0.24, 0.23, 0.03).use(PAINT, '#d24a2e', 0.4).rbox(x, y + 1.5, z, 0.34, 0.045, 0.25, 0.02);
  s.use(PLAIN, '#1a1b1c', 0.2).box(x, y + 0.985, z, 0.315, 0.006, 0.225);
  for (const q of [1, -1]) onWall(s, x, y, z + q * 0.23, q > 0 ? 0 : Math.PI, () => {
    // Counter window, keys, louvres and a locked panel.
    s.use(PLAIN, '#26292c', 0.25).rbox(-0.04, 1.25, 0.004, 0.23, 0.13, 0.012, 0.01).use(PLAIN, '#b7c4b4', 0).box(-0.04, 1.29, 0.0165, 0.19, 0.055, 0.001, 'zxXyY').use(PLAIN, '#1c2322', 0);
    for (let i = 0; i < 7; i++) if (i !== 4) s.box(-0.18 + i * 0.045, 1.29, 0.018, 0.013, 0.03, 0.0005, 'zxXyY');
    s.use(PLAIN, '#d5d6d2', 0.2); for (let i = 0; i < 4; i++) s.rbox(-0.17 + i * 0.085, 1.17, 0.018, 0.026, 0.017, 0.006, 0.004);
    s.use(PAINT, '#c5432a', 0.4).rbox(0, 0.55, 0.002, 0.27, 0.36, 0.008, 0.006).use(PLAIN, '#2a1a16', 0.3); for (let i = 0; i < 5; i++) s.box(0, 0.32 + i * 0.045, 0.011, 0.17, 0.009, 0.001, 'zxXyY');
    s.use(GALV, '#ffffff', 0.15).push().move(0.22, 0.62, 0.008).pitch(Math.PI / 2).lathe([[0.016, 0], [0.016, 0.008, 1], [0, 0.008]], 10).pop();
  });
  const h = x + 0.32;
  s.use(PLAIN, '#26292c', 0.3).rbox(h + 0.025, y + 1.12, z, 0.03, 0.15, 0.06, 0.012);
  // Nozzle: body, spout down in the holster, lever inside its guard.
  s.use(PLAIN, '#2f6d4a', 0.3).tube([[h + 0.09, y + 1.24, z], [h + 0.09, y + 1.05, z], [h + 0.1, y + 0.96, z]], 0.026, 9).use(GALV, '#ffffff', 0.15).tube([[h + 0.09, y + 1.24, z], [h + 0.08, y + 1.3, z], [h + 0.045, y + 1.31, z], [h + 0.03, y + 1.2, z]], 0.013, 8).use(PLAIN, '#1d1e20', 0.2).tube([[h + 0.115, y + 1.2, z], [h + 0.165, y + 1.15, z], [h + 0.16, y + 1.03, z], [h + 0.115, y + 0.98, z]], 0.007, 5);
  const loop = []; for (let i = 0; i <= 18; i++) { const t = i / 18, a = t * Math.PI; loop.push([h + 0.1 + 0.2 * Math.sin(a), lerp(y + 0.96, y + 1.34, t) - 0.82 * Math.sin(a) ** 0.8, z + 0.05 * Math.sin(a * 2) - 0.1 * t]); }
  s.use(PLAIN, '#1b1c1e', 0.35).tube(loop, 0.018, 8).use(GALV, '#ffffff', 0.2).cyl(h - 0.01, y + 1.34, z - 0.1, h + 0.1, y + 1.34, z - 0.1, 0.022, 0.022, 9);
}

export function fuelPoint(yard) {
  const x = 112, z = 623, y = DECK, k = yard.big(x), s = yard.small(x), { rects } = yard.signs;
  // Bunded tank on saddles.
  k.use(CONCRETE, '#bcb7aa', 0.85);
  for (const [a, b, hx, hz] of [[x + 5, z - 1.9, 2.6, 0.12], [x + 5, z + 1.9, 2.6, 0.12], [x + 2.4, z, 0.12, 1.9], [x + 7.6, z, 0.12, 1.9]]) k.box(a, y + 0.4, b, hx, 0.4, hz, 'y');
  for (const q of [-1.2, 1.2]) k.box(x + 5 + q, y + 0.35, z, 0.16, 0.35, 0.8, 'y');
  const round = 32;
  k.fewest = 14;
  k.use(PAINT, '#dfe3df', 0.42).cyl(x + 3.1, y + 1.55, z, x + 6.9, y + 1.55, z, 0.95, 0.95, round, 0);
  for (const e of [1, -1]) k.push().move(x + 5 + e * 1.9, y + 1.55, z).roll(-e * Math.PI / 2).lathe([[0.95, 0], [0.93, 0.07], [0.8, 0.2], [0.45, 0.32], [0, 0.36]], round).pop();
  k.use(PAINT, '#b8322a', 0.45).cyl(x + 4.6, y + 1.55, z, x + 5.4, y + 1.55, z, 0.957, 0.957, round, 0);
  k.fewest = 0;
  k.use(GALV, '#ffffff', 0.4).tube([[x + 3.4, y + 2.45, z], [x + 3.4, y + 2.9, z], [x + 2.1, y + 2.9, z], [x + 2.1, y + 0.7, z]], 0.035, k.plain ? 6 : 9);
  if (!k.plain) {
    // Weld seams, straps over the saddles, manhole, vent with its cowl, level gauge, ladder.
    const hoop = (a, w, r, colour, wear) => k.use(PAINT, colour, wear).push().move(a, y + 1.55, z).roll(Math.PI / 2).lathe([[r - 0.012, -w, 1], [r, -w, 1], [r, w, 1], [r - 0.012, w, 1]], round).pop();
    for (const q of [-1.9, -0.6, 0.6, 1.9]) hoop(x + 5 + q, 0.008, 0.955, '#d0d4d0', 0.6);
    for (const q of [-1.2, 1.2]) { hoop(x + 5 + q, 0.05, 0.962, '#6d787a', 0.6); k.use(PAINT, '#6d787a', 0.6).box(x + 5 + q, y + 0.72, z, 0.12, 0.02, 0.78); }
    k.use(PAINT, '#dfe3df', 0.5).turned(x + 5.8, y + 2.45, z, [[0.24, 0], [0.24, 0.09, 1], [0.3, 0.09, 1], [0.3, 0.14, 1], [0, 0.15]], 20).use(GALV, '#ffffff', 0.3);
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; k.post(x + 5.8 + Math.cos(a) * 0.265, y + 2.58, z + Math.sin(a) * 0.265, 0.016, 0.022, 6); }
    k.tube([[x + 6.5, y + 2.4, z], [x + 6.5, y + 3.15, z], [x + 6.56, y + 3.24, z], [x + 6.66, y + 3.22, z], [x + 6.68, y + 3.14, z]], 0.025, 8);
    k.use(PAINT, '#2f3a40', 0.3).push().move(x + 3.9, y + 1.75, z - 0.95).pitch(-Math.PI / 2).lathe([[0.1, 0, 1], [0.1, 0.05, 1], [0.085, 0.055]], 16).use(PLAIN, '#f2f1ea', 0).lathe([[0.086, 0.048], [0, 0.048]], 16).pop().use(PLAIN, '#b8322a', 0).box(x + 3.91, y + 1.78, z - 1.0, 0.004, 0.045, 0.002);
    k.use(GALV, '#d9dad6', 0.5);
    for (const q of [1, -1]) k.tube([[x + 7.1 + q * 0.2, y + 0.75, z - 1.12], [x + 7.1 + q * 0.2, y + 2.7, z - 0.86], [x + 7.1 + q * 0.2, y + 2.95, z - 0.6], [x + 7.1 + q * 0.2, y + 2.95, z]], 0.02, 7);
    for (let i = 0; i < 7; i++) k.cyl(x + 6.9, y + 0.95 + i * 0.28, z - 1.093 + i * 0.037, x + 7.3, y + 0.95 + i * 0.28, z - 1.093 + i * 0.037, 0.013, 0.013, 6, 0);
    // Valve in the line to the pump.
    k.use(PAINT, '#6d787a', 0.4).turned(x + 2.1, y + 1.3, z, [[0.07, -0.1, 1], [0.07, -0.08, 1], [0.05, -0.07], [0.055, 0], [0.05, 0.07], [0.07, 0.08, 1], [0.07, 0.1, 1]], 12).cyl(x + 2.1, y + 1.3, z, x + 2.1, y + 1.3, z - 0.16, 0.014, 0.014, 6).use(PAINT, '#b8322a', 0.4).push().move(x + 2.1, y + 1.3, z - 0.16).pitch(Math.PI / 2).ring(0, 0, 0, 0.075, 0.01, 14, 5).pop().box(x + 2.1, y + 1.3, z - 0.16, 0.07, 0.007, 0.005).box(x + 2.1, y + 1.3, z - 0.16, 0.007, 0.07, 0.005);
  }
  // Pump, canopy and boards.
  k.use(PAINT, '#e4e4de', 0.5);
  for (const e of [1, -1]) { k.post(x + e * 1.5, y, z, 0.07, 3.1, k.plain ? 8 : 16, 0); footPlate(k, x + e * 1.5, y, z, 0.16, 0.115); k.use(PAINT, '#e4e4de', 0.5); }
  k.use(PAINT, '#b8322a', 0.55).rbox(x, y + 3.2, z, 2.3, 0.16, 1.5, 0.03);
  if (!k.plain) {
    // Pale band and drip edge on the fascia, ribbed ceiling, a strip light.
    k.use(PAINT, '#efece2', 0.45);
    for (const q of [1, -1]) k.box(x, y + 3.2, z + q * 1.502, 2.27, 0.035, 0.002, q > 0 ? 'z' : 'Z').box(x + q * 2.302, y + 3.2, z, 0.002, 0.035, 1.47, q > 0 ? 'x' : 'X');
    k.use(GALV, '#e2e3de', 0.4).box(x, y + 3.375, z, 2.33, 0.012, 1.53).open(0.45).use(PAINT, '#dedcd1', 0.5);
    for (let i = 0; i < 9; i++) k.box(x - 2.0 + i * 0.5, y + 3.035, z, 0.02, 0.01, 1.42, 'Y');
    k.rbox(x, y + 3.0, z, 0.62, 0.03, 0.09, 0.015).use(PLAIN, '#f3f2ea', 0).box(x, y + 2.968, z, 0.57, 0.004, 0.06, 'Y').open(1);
  }
  pump(s, x, y, z);
  for (const [yaw, dz] of [[Math.PI, -1.53], [0, 1.53]]) onWall(k, x, y + 3.75, z + dz * 0.98, yaw, () => k.use(PAINT, '#b8322a', 0.4).box(0, 0, 0, 1.3, 0.5, 0.03, 'z').sign(rects.fuel, 0, 0, 0.035, 1.27, 0.476));
  onWall(k, x + 5, y + 1.7, z - 2.02, Math.PI, () => k.use(PAINT, '#f0eee6', 0.4).box(0, -0.95, 0, 0.42, 0.32, 0.015).sign(rects.fire, 0, -0.95, 0.02, 0.4, 0.3));
  s.use(PAINT, '#c4342a', 0.3).turned(x - 1.9, y, z - 0.6, [[0.1, 0], [0.105, 0.02], [0.105, 0.46], [0.09, 0.53], [0.045, 0.58], [0.03, 0.6], [0.03, 0.68], [0, 0.69]], 16);
  if (!s.plain) s.use(PLAIN, '#1c1d1f', 0.3).tube([[x - 1.9, y + 0.64, z - 0.57], [x - 1.86, y + 0.6, z - 0.5], [x - 1.8, y + 0.4, z - 0.49], [x - 1.8, y + 0.2, z - 0.5]], 0.012, 6).box(x - 1.9, y + 0.72, z - 0.58, 0.012, 0.012, 0.07).use(PLAIN, '#efece2', 0.2).turned(x - 1.9, y + 0.2, z - 0.6, [[0.1065, 0], [0.1065, 0.16]], 16);
  yard.mark(MARK.OIL, x + 0.6, z + 1.5, 1.4, 1.0); yard.mark(MARK.OIL, x - 0.8, z - 1.4, 0.9, 0.7);
  k.proxy(() => k.use(PLAIN).box(x + 5, y + 1.5, z, 2, 0.9, 0.8).box(x, y + 3.2, z, 2.3, 0.16, 1.5).box(x + 5, y + 0.4, z, 2.6, 0.4, 1.9, 'yY'));
  yard.solid(x + 5, z, 2.8, 2.1, 2.6, { kind: 'wall' }); yard.solid(x, z, 0.4, 0.35, 1.5); for (const e of [1, -1]) yard.solid(x + e * 1.5, z, 0.1, 0.1, 3, { kind: 'pole' });
}

export function winchHut(yard) {
  const { x, z0 } = SLIPWAY, k = yard.big(x), { rects } = yard.signs, z = z0 - 3.2, y = yard.ctx.world.terrainHeight(x - 3, z) + 0.05;
  k.at(x - 3.4, y, z, 0, () => {
    k.use(CONCRETE, '#b7b2a5', 0.8).box(0, -0.15, 0, 1.75, 0.3, 1.6, 'y');
    k.use(WOOD, '#b7a78f', 0.6).box(0, 1.3, 0, 1.5, 1.2, 1.35, 'yY');
    k.use(CORR, '#8a5340', 0.9).push().move(0, 2.75, 0).pitch(0.16).box(0, 0, 0, 1.85, 0.03, 1.8).pop();
    k.push().move(0, 1.4, 1.36); windowUnit(k, 0.9, 0.55, { bars: 3 }); k.pop();
    onWall(k, 1.5, 0.98, 0.2, Math.PI / 2, () => k.use(PAINT, '#4f6b62', 0.8).box(0, 0, 0.02, 0.42, 0.95, 0.025, 'z'));
    onWall(k, -1.51, 1.5, 0, -Math.PI / 2, () => k.sign(rects.keepout, 0, 0, 0.03, 0.8, 0.3));
    k.proxy(() => k.use(PLAIN).box(0, 1.35, 0, 1.6, 1.35, 1.45, 'y'));
  });
  // Winch with its cable running down the rails.
  k.at(x + 2.6, y, z + 1.6, 0, () => {
    k.use(PAINT, '#56707a', 0.85).box(0, 0.12, 0, 0.9, 0.12, 0.6, 'y').box(0.75, 0.55, 0, 0.06, 0.4, 0.4).box(-0.75, 0.55, 0, 0.06, 0.4, 0.4);
    k.use(RUST, '#a89a8c', 0).cyl(-0.7, 0.62, 0, 0.7, 0.62, 0, 0.24, 0.24, 12, 0).use(PAINT, '#56707a', 0.8).cyl(0.82, 0.62, 0, 0.95, 0.62, 0, 0.45, 0.45, 16).rbox(1.25, 0.45, 0, 0.26, 0.28, 0.3, 0.04);
  });
  yard.solid(x - 3.4, z, 1.6, 1.5, 2.6, { kind: 'wall', y }); yard.solid(x + 2.6, z + 1.6, 1.4, 0.7, 1, { y });
}

// Tall cloth banner on a pole and its arm, facing the road.
export function nobori(yard, x, z, rect, lean = 0) {
  const s = yard.small(x), [u0, v0, u1, v1] = yard.signs.rects[rect], y = DECK;
  s.use(CONCRETE, '#b9b5a9', 0.6).turned(x, y, z, [[0.2, 0], [0.18, 0.12], [0.03, 0.14]], 10);
  s.use(PLAIN, '#e9e7df', 0.2).post(x, y, z, 0.018, 2.95, 5).cyl(x, y + 2.87, z, x - 0.62, y + 2.87, z, 0.012, 0.012, 4);
  const cols = s.plain ? 1 : 3, rows = s.plain ? 1 : 7, cloth = s.boards ?? s;
  for (const f of [1, -1]) {
    // The sea side is printed too, so it reads from the quay as well.
    const id = [];
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const a = i / cols, b = j / rows, sway = (0.05 * Math.sin(a * 4 + b * 5 + x) + lean * 0.2) * (1 - b * 0.7) * (0.3 + a);
            if (!id.length) cloth.use(LAYER.SIGN, '#ffffff', 0.15);
      id.push(cloth.vert(x - 0.03 - a * 0.57, y + 0.95 + b * 1.9, z + sway + f * 0.004, 0.1 * Math.cos(b * 5 + x), 0, f, f < 0 ? lerp(u0, u1, a) : lerp(u1, u0, a), lerp(v0, v1, b)));
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const q = j * (cols + 1) + i; cloth.quad(id[q], id[q + 1], id[q + cols + 2], id[q + cols + 1]); }
  }
}

export const buildBuildings = (yard) => {
  market(yard); icePlant(yard); office(yard);
  shed(yard, -36, 615.4, { board: 'shed1', colour: '#8b9a97', roof: '#5f6f72', seed: 3 });
  shed(yard, -26.6, 615.6, { board: 'shed2', colour: '#9a7a62', roof: '#7a4435', h: 2.8, seed: 5, open: true });
  shed(yard, 148, 616, { board: 'shed3', hx: 4.6, hz: 4, h: 3.5, colour: '#6f8f96', roof: '#8a4a38', seed: 7, open: true });
  fuelPoint(yard); winchHut(yard);
};
