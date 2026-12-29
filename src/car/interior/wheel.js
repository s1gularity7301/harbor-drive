import { TAU, smoothstep } from '../../core/math.js';
import { Kit, norm, pillow, plate, roundBox, roundPath, skin, stitches } from './geo.js';
import { gustOutlines } from '../exterior/emblem.js';
import { button, FACE, INK, knob, legend, mirrorPath, mm, ring, screw, sewn } from './parts.js';

const D = Math.PI / 180;
const gauss = (x, w) => Math.exp(-(x * x) / (w * w));

// Rim centre line: a circle flattened at the bottom and slightly at the top, so
// the road stays clear above the instruments. Face space, metres.
export function rimPoint(a) {
  const c = Math.cos(a), s = Math.sin(a), h = s < 0 ? 0.1465 : 0.1695, p = 15;
  const r = ((1 / 0.178) ** p + (Math.abs(s) / h) ** p) ** (-1 / p);
  return [r * c, r * s, 0];
}

function rimFrame(a) {
  const e = 1e-3, p = rimPoint(a), q = rimPoint(a + e), o = rimPoint(a - e);
  const t = norm([q[0] - o[0], q[1] - o[1], 0]);
  return { p, n: [t[1], -t[0], 0], t };
}

// Section point at angle psi: 0 outward, 90 towards the driver, 180 inward.
export function rimSurface(a, psi, lift = 0) {
  const { p, n } = rimFrame(a), deg = a / D, side = Math.abs(((deg + 90) % 360 + 360) % 360 - 180) - 90; // 0 at 3 and 9 o'clock, + up
  const grip = gauss(side + 4, 34), flat = smoothstep(-52, -66, side);
  const inner = 0.0152 + 0.0012 * grip - 0.0022 * flat, outer = 0.0145 - 0.001 * flat, deep = 0.0162 + 0.0016 * grip - 0.002 * flat;
  const c = Math.cos(psi), s = Math.sin(psi), k = 2 / 2.35;
  let u = Math.sign(c) * Math.abs(c) ** k * (c > 0 ? outer : inner), v = Math.sign(s) * Math.abs(s) ** k * deep;
  // Thumb rests at ten and two, and a hollow below them where the thumb wraps.
  const rest = 0.0085 * gauss(side - 33, 10) * gauss(psi / D - 138, 42);
  const hollow = -0.0025 * gauss(side - 12, 9) * gauss(psi / D - 130, 50);
  // Shallow finger grooves behind the rim.
  const groove = -0.0009 * gauss(psi / D - 262, 45) * grip * (0.5 - 0.5 * Math.cos(side * 0.42));
  const d = rest + hollow + groove + lift;
  u += c * d; v += s * d;
  return [p[0] + n[0] * u, p[1] + n[1] * u, v];
}

function rimPiece(a0, a1, n, m, lift = 0) {
  const rows = [];
  for (let j = 0; j <= n; j++) {
    const a = a0 + ((a1 - a0) * j) / n;
    rows.push(Array.from({ length: m }, (_, i) => rimSurface(a, (i / m) * TAU, lift)));
  }
  return skin(rows, { closeU: true, flip: false });
}

function rimBand(a, width, m) {
  const h = width / 0.17 / 2, rows = [[-1, -0.0008], [-1, 0.0004], [-0.75, 0.0009], [0.75, 0.0009], [1, 0.0004], [1, -0.0008]].map(([k, l]) =>
    Array.from({ length: m }, (_, i) => rimSurface(a + h * k, (i / m) * TAU, l)));
  return skin(rows, { closeU: true });
}

export const LED_COUNT = 14;

export function buildWheel(legends, fine) {
  const turning = new Kit(), fixed = new Kit(), paddle = new Kit(), dial = new Kit();
  const q = fine ? 1 : 0.4, seg = (n) => Math.max(3, Math.round(n * q)), M = fine ? 24 : 10;

  // Rim: carbon crown and base, suede grips.
  const cuts = [[52, 128, 'carbon'], [128, 240, 'suede'], [240, 300, 'carbon'], [300, 412, 'suede']];
  for (const [a, b, mat] of cuts) {
    turning.add(mat, rimPiece(a * D, b * D, seg((b - a) * 0.45), M));
    turning.add('alu', rimBand(a * D, 0.0032, M));
  }
  // Red centre mark over the outside of the crown.
  {
    const rows = [];
    for (let j = 0; j <= 4; j++) rows.push(Array.from({ length: 9 }, (_, i) => rimSurface((88.6 + j * 0.7) * D, (-70 + i * 14.5) * D, 0.0005)));
    turning.add('matte', skin(rows), INK.red);
  }
  if (fine) {
    for (const [a, b] of [[130, 238], [302, 410]]) {
      for (const [ps, sl] of [[146, 0.75], [146, -0.75]]) {
        const n = 90, pts = [], ups = [];
        for (let j = 0; j <= n; j++) {
          const f = (a + ((b - a) * j) / n) * D, p = rimSurface(f, ps * D, 0.0003), o = rimSurface(f, ps * D, 0.004);
          pts.push(p); ups.push(norm([o[0] - p[0], o[1] - p[1], o[2] - p[2]]));
        }
        turning.add('matte', stitches(pts, ups, { len: 0.0062, gap: -0.0012, r: 0.00062, slant: sl }), INK.thread).thin = true;
      }
    }
  }

  // Shift lights sit in a gloss channel along the crown.
  const leds = [];
  {
    const rows = [], n = seg(30);
    for (let j = 0; j <= n; j++) {
      const a = (62 + (56 * j) / n) * D;
      rows.push([[62, 0.0001], [68, 0.0007], [75, 0.0009], [105, 0.0009], [112, 0.0007], [118, 0.0001]].map(([ps, l]) => rimSurface(a, ps * D, l)));
    }
    turning.add('gloss', skin(rows), INK.black);
    for (let i = 0; i < LED_COUNT; i++) {
      const a = (90 + ((LED_COUNT - 1) / 2 - i) * 3.6) * D;
      leds.push({ p: rimSurface(a, 90 * D, 0.0011), angle: a - Math.PI / 2 });
    }
  }

  // Spider: one carbon plate dished towards the column.
  const dish = (p) => { p[2] -= 0.013 * (1 - smoothstep(0.055, 0.158, Math.hypot(p[0], p[1]))); };
  const spider = roundPath(mirrorPath(mm([[0, -146], [36, -146, 2], [30, -104, 24], [46, -66, 26], [82, -48, 24], [126, -42, 30], [168, -34, 3], [169, 14, 3], [124, 13, 34], [74, 27, 24], [40, 35, 16], [0, 36]])), fine ? 6 : 2, true);
  const slot = roundPath(mm([[-17, -132, 6], [17, -132, 6], [13, -98, 6], [18, -72, 9], [-18, -72, 9], [-13, -98, 6]]), fine ? 5 : 2, true);
  turning.add('carbon', plate(spider, -0.006, 0.0045, 0.0022, fine ? 3 : 1, { holes: [slot], maxEdge: fine ? 0.032 : 0.05 }).warp(dish));
  if (fine) turning.add('alu', plate(roundPath(mm([[-19.5, -134, 8], [19.5, -134, 8], [15.5, -98, 8], [21, -69.5, 10], [-21, -69.5, 10], [-15.5, -98, 8]]), 5, true), 0.002, 0.0062, 0.0008, 2, { holes: [slot], cap: 'front', maxEdge: 0.012 }).warp(dish));

  // Airbag cover with a stitched crown panel.
  const padOutline = roundPath(mirrorPath(mm([[0, -56], [30, -55, 14], [52, -30, 20], [59, 4, 14], [48, 26, 14], [0, 31]])), fine ? 7 : 3, true);
  const pad = pillow(padOutline, 0.022, { rings: seg(10), power: 3.4, edge: 0.012, centre: [0, -0.012] });
  turning.add('leather', pad.move(0, 0, -0.0065));
  if (fine) {
    const top = (x, y) => {
      // Height of the cover at a point, from the same dome formula.
      let t = 0;
      const a = Math.atan2(y + 0.012, x), d = Math.hypot(x, y + 0.012);
      let best = 9;
      for (const p of padOutline) { const e = Math.abs(Math.atan2(Math.sin(Math.atan2(p[1] + 0.012, p[0]) - a), Math.cos(Math.atan2(p[1] + 0.012, p[0]) - a))); if (e < best) { best = e; t = d / Math.hypot(p[0], p[1] + 0.012); } }
      return 0.022 * (1 - Math.min(1, t) ** 3.4) ** (1 / 2.2) - 0.0065;
    };
    const arcs = [[[-46, 14], [-30, 5], [-24, -12], [-28, -34], [-24, -47]], [[46, 14], [30, 5], [24, -12], [28, -34], [24, -47]]];
    for (const line of arcs) {
      const pts = [], n = 40, c = line.map(([x, y]) => [x / 1000, y / 1000]);
      for (let i = 0; i <= n; i++) {
        const t = (i / n) * (c.length - 1), k = Math.min(c.length - 2, Math.floor(t)), f = t - k;
        const p0 = c[Math.max(0, k - 1)], p1 = c[k], p2 = c[k + 1], p3 = c[Math.min(c.length - 1, k + 2)];
        const cr = (a, b, d, e) => 0.5 * (2 * b + (d - a) * f + (2 * a - 5 * b + 4 * d - e) * f * f + (3 * b - a - 3 * d + e) * f * f * f);
        const x = cr(p0[0], p1[0], p2[0], p3[0]), y = cr(p0[1], p1[1], p2[1], p3[1]);
        pts.push([x, y, top(x, y) + 0.0003]);
      }
      sewn(turning, pts, [0, 0, 1], line[0][0] < 0 ? 0.0022 : -0.0022, { len: 0.0046, gap: 0.0022, r: 0.0006 });
    }
  }

  // Emblem: the gust, raised, in a turned ring.
  const ez = 0.0158;
  turning.add('alu', ring(0.0148, 0.0168, 0.0022, 0.0006, fine ? 48 : 16).move(0, -0.01, ez - 0.0012));
  turning.add('gloss', ring(0.0002, 0.0149, 0.0008, 0.0002, fine ? 40 : 14).move(0, -0.01, ez - 0.0006), INK.black);
  for (const o of gustOutlines(fine ? 0.19 : 0.23, fine ? 14 : 5)) turning.add('alu', plate(o.map(([x, y]) => [x * 0.0122, y * 0.0122 - 0.0100]), 0, 0.0013, 0.0004, fine ? 2 : 1, { cap: 'front' }).move(0, 0, ez));

  // Control pods.
  for (const s of [-1, 1]) {
    const pod = roundPath(mm([[72, -38, 8], [112, -35, 20], [152, -30, 6], [153, 8, 6], [116, 6, 20], [74, 15, 8]]).map(([x, y, r]) => [x * s, y, r]), fine ? 5 : 2, true);
    const lift = (p) => { dish(p); p[2] += 0.0015; };
    turning.add('gloss', plate(pod, 0.002, 0.0085, 0.0018, fine ? 3 : 1, { cap: 'front', maxEdge: 0.016 }).warp(lift), INK.black);
    const zAt = (x, y) => { const p = [x, y, 0.0085]; lift(p); return p[2]; };
    const at = (x, y) => ({ x: (x * s) / 1000, y: y / 1000, z: zAt((x * s) / 1000, y / 1000) });
    const icons = s < 0 ? [['left', 137, -1], ['beam', 137, -19], ['wash', 116, -4], ['horn', 116, -22]] : [['right', 137, -1], ['radio', 137, -19], ['voice', 116, -4], ['exhaust', 116, -22]];
    if (!fine) { // printed signs and a plain knob
      for (const [icon, x, y] of icons) { const p = at(x, y); legend(turning, legends, icon, p.x, p.y, p.z + 0.0006, 0.0125); }
      const p = at(90, -12);
      turning.add('gloss', ring(0.0002, 0.0118, 0.0115, 0.0012, 12).move(p.x, p.y, p.z), s < 0 ? INK.soft : INK.red);
      continue;
    }
    for (const [icon, x, y] of icons) {
      const turn = icon === 'left' || icon === 'right';
      button(turning, legends, { ...at(x, y), w: 0.0175, h: 0.0145, d: turn ? 0.0032 : 0.0022, icon, color: turn ? [0.3, 0.95, 0.4] : [0.85, 0.88, 0.9], scale: 0.8, n: 2 });
    }
    // Rotary collars; the drive-mode knob itself turns, so it is a separate mesh.
    const k = at(90, -12);
    turning.add('alu', ring(0.0128, 0.0146, 0.003, 0.0008).move(k.x, k.y, k.z - 0.001));
    if (s < 0) {
      turning.add('matte', knob(0.0118, 0.0095).move(k.x, k.y, k.z), INK.soft);
      legend(turning, legends, 'wiper', k.x, k.y, k.z + 0.0098, 0.011);
    } else {
      dial.add('gloss', knob(0.0118, 0.0115), INK.red);
      dial.add('gloss', roundBox(0.0026, 0.012, 0.0016, 0.0006, 1).move(0, 0.0045, 0.0112), INK.white);
      dial.at = [k.x, k.y, k.z];
      // Colour-coded stops: words this small cannot be read, the display names the mode.
      [[34, [0.9, 0.93, 1]], [0, [1, 0.55, 0.08]], [-34, [1, 0.12, 0.08]]].forEach(([a, c]) => legend(turning, legends, 'dot', k.x - Math.sin(a * D) * 0.0178, k.y + Math.cos(a * D) * 0.0178, k.z + 0.0004, 0.0058, c));
    }
    for (const [x, y] of [[80, -33], [148, 3.5], [147, -27]]) { const p = at(x, y); turning.add('alu', screw(0.0022).move(p.x, p.y, p.z - 0.0002)); }
  }

  // Column shroud and paddle carriers do not turn.
  const shroud = [[-0.012, 0.026, 0.024, -0.004], [-0.018, 0.033, 0.029, -0.006], [-0.03, 0.036, 0.031, -0.007], [-0.07, 0.044, 0.036, -0.012], [-0.16, 0.054, 0.040, -0.018], [-0.3, 0.066, 0.046, -0.022]]
    .map(([z, a, b, y]) => Array.from({ length: fine ? 40 : 14 }, (_, i) => { const t = (i / (fine ? 40 : 14)) * TAU; return [Math.cos(t) * a, Math.sin(t) * b + y, z]; }));
  fixed.add('matte', skin(shroud, { closeU: true }), INK.soft);
  // Forked carriers reach out from the shroud and clamp the paddles.
  for (const s of [-1, 1]) {
    const arm = roundPath(mm([[20, -20, 2], [52, -17, 14], [70, -27, 5], [92, -25, 5], [90, 3, 5], [70, 7, 5], [52, 2, 14], [20, 6, 2]]).map(([x, y, r]) => [x * s, y, r]), fine ? 4 : 1, true);
    fixed.add('alu', plate(arm, -0.0505, -0.0405, 0.002, fine ? 2 : 1), [0.34, 0.34, 0.36]);
    if (fine) for (const y of [-19, -2]) fixed.add('alu', screw(0.0036).move(0.081 * s, y / 1000, -0.0408));
  }

  // Paddle blade, drawn for the driver's right; the left one is its mirror.
  const blade = roundPath(mm([[60, -24, 5], [92, -36, 14], [118, -64, 16], [142, -60, 12], [157, -18, 40], [154, 52, 40], [140, 102, 8], [123, 104, 8], [117, 44, 40], [104, 9, 22], [60, 6, 5]]), fine ? 5 : 2, true);
  paddle.add('carbon', plate(blade, -0.002, 0.002, 0.0016, fine ? 3 : 1, { maxEdge: fine ? 0.022 : 0.05 }).warp((p) => {
    p[2] += -0.043 + 0.2 * Math.max(0, p[0] - 0.075) ** 1.5 + 0.35 * Math.max(0, p[1] - 0.02) ** 2;
  }));
  return { turning, fixed, paddle, dial, leds };
}

export { FACE };
