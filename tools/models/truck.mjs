// A small cab-over farm and harbour truck with drop sides, our own design. 3.38 x 1.48 x 1.77 m.
import { bead, draw, on, pictureOf, pit, roadDust } from './detail.mjs';
import { car, dashboard, handles, mirrors, plate, seats, wheel, wipers } from './car.mjs';
import { boxes } from './bake.mjs';
import { box, pipe, rod, smax, union } from './sdf.mjs';

export function truck() {
  const spec = {
    room: [0.86, 0.12, 1.84, 0.24, 1.80], low: 0.26, belt: 1.0, middle: 0.75,
    side: [[0.345, 0.30, 0.04], [1.42, 0.25, 0.12], [1.66, 0.36, 0.08, 0.008], [1.690, 0.78, 0.12, 0.01], [1.605, 1.07, 0.03], [0.335, 1.07, 0.03]],
    cabin: [[0.335, 0.96], [1.645, 0.96, 0, 0.004], [1.59, 1.07, 0, 0.026], [1.17, 1.685, 0.17, 0.018], [0.44, 1.715, 0.10, 0.004], [0.335, 1.55, 0.05]],
    section: [[0, 0.24], [0.64, 0.24, 0.05], [0.705, 0.33, 0.05, 0.004], [0.735, 0.60, 0.1], [0.738, 0.90, 0.02, 0.004], [0.712, 1.06, 0.03], [0.64, 1.14, 0.03], [0, 1.14]],
    cabinSection: [[0, 0.9], [0.722, 0.9], [0.710, 1.06, 0, 0.008], [0.650, 1.60, 0.11, 0.01], [0.50, 1.735, 0.1], [0, 1.755]],
    plan: [[0.2, 0.985], [0.9, 1.0], [1.25, 0.98], [1.48, 0.93], [1.62, 0.84], [1.70, 0.72], [1.8, 0.5]], cabinPlan: [[0.3, 0.965], [0.6, 1.0], [1.0, 1.0], [1.3, 0.975], [1.6, 0.93]],
    bow: [0.13, 0], cabinBow: [0.24, 0], crown: 0.045, edge: 0.045, cabinEdge: 0.07, join: 0.012, near: 3600, far: 330, least: 170,
    arches: [1.10], wheelY: 0.262, arch: 0.302, lift: 0.008, lip: 0.006, archIn: 0.42, cavity: { y: 0.66, z0: 0.38, z1: 1.40 },
    windows: [[[0.47, 1.09, 0.03], [1.38, 1.065, 0.03], [1.42, 1.11, 0.02], [1.09, 1.565, 0.06, 0.006], [0.48, 1.58, 0.035]]],
    windscreen: [[0, 1.095], [0.63, 1.115, 0.06], [0.565, 1.575, 0.08], [0, 1.61]], rearWindow: [[0, 1.14], [0.52, 1.14, 0.05], [0.50, 1.53, 0.05], [0, 1.545]],
    lamps: [
      { shape: [[0.42, 0.645, 0.09], [0.60, 0.645, 0.09], [0.60, 0.825, 0.09], [0.42, 0.825, 0.09]], y0: 0.58, y1: 0.89, z: 1.42, deep: 0.05, cls: 'chrome', bowls: [[0.51, 0.735, 0.082]] },
      { shape: [[0.615, 0.675, 0.015], [0.80, 0.68, 0.015], [0.80, 0.80, 0.015], [0.615, 0.795, 0.015]], y0: 0.6, y1: 0.86, z: 1.42, cls: 'amber' },
    ],
    grilles: [{ shape: [[-0.1, 0.655], [0.36, 0.657, 0.015], [0.36, 0.735, 0.015], [-0.1, 0.735]], y0: 0.655, y1: 0.735, bars: 3, cls: 'trim', deep: 0.045 }],
    bumpers: [{ y0: 0.31, y1: 0.55, z: 1.38, out: 0.022, cls: 'trim', near: 620, round: 0.03 }],
  };
  const { parts, outer, face } = car(spec), w = 0.735, back = -1.69, head = 0.295;
  parts.push(...mirrors({ x: 0.83, y: 1.15, z: 1.30, w: 0.065, h: 0.095, d: 0.035, foot: [0.69, 1.11, 1.28] }), ...handles(outer, [[0.88, 0.52]], 'rubber'), wipers(outer, { y: 1.10, xs: [[-0.02, -1], [0.55, -1]], len: 0.46, lean: 0.06 }));
  parts.push(seats({ z: 0.78, y: 0.80, back: 0.50, tilt: 0.1 }), ...dashboard({ z: 1.32, y: 0.99, w: 0.62, x: -0.33, deep: 0.13 }), ...plate({ y: 0.42, z: 1.732 }), ...plate({ y: 0.40, z: back - 0.012, rear: true }));
  // Bed: floor, drop sides with a rolled top edge, corner posts, head board with the guard frame.
  const gate = (x, y, z, cx, cz, hx, hz) => Math.min(box(cx, 0.795, cz, hx, 0.135, hz, 0.006)(x, y, z), box(cx, 0.938, cz, hx + 0.008, 0.013, hz + 0.008, 0.010)(x, y, z));
  const t = 0.03;
  parts.push(
    { name: 'plain bed', near: 0, far: 1, cls: ([, y], n) => (y < 0.67 && n[1] > 0.5 ? 'deck' : 'paint'), mesh: () => boxes([-w, 0.6, back, w, 0.665, head, 'lrbu'], [w - t, 0.665, back, w, 0.95, head, 'lrubf'], [-w, 0.665, back, t - w, 0.95, head, 'lrubf'], [t - w, 0.665, back, w - t, 0.95, back + t, 'ubf'], [t - w, 0.665, head - t, w - t, 0.95, head, 'ub']) },
    { name: 'plain frame', near: 0, far: 1, cls: 'under', mesh: () => boxes([-0.4, 0.42, back + 0.05, 0.4, 0.6, 0.4, 'lrb'], [-0.62, 0.34, -0.17, 0.62, 0.55, 0.3, 'lrb']) },
    { name: 'plain lamps', near: 0, far: 1, cls: ([x]) => (Math.abs(x) > 0.655 ? 'amber' : 'red'), mesh: () => boxes([0.56, 0.5, back - 0.02, 0.655, 0.57, back, 'b'], [0.658, 0.5, back - 0.02, 0.735, 0.57, back, 'bl'], [-0.655, 0.5, back - 0.02, -0.56, 0.57, back, 'b'], [-0.735, 0.5, back - 0.02, -0.658, 0.57, back, 'br']) },
    { name: 'bed', cls: ([, y], n) => (y > 0.655 && y < 0.68 && n[1] > 0.5 ? 'deck' : n[1] < -0.6 ? 'under' : 'paint'), uv: true, near: 760, far: 0, cell: 0.011, box: [0, 0.55, back - 0.05, w + 0.03, 1.0, head + 0.05], limit: [0.004, 1],
      f: (x, y, z) => Math.min(box(0, 0.630, (back + head) / 2, w - 0.004, 0.034, (head - back) / 2 - 0.004, 0.006)(x, y, z), gate(x, y, z, w - 0.016, (back + head) / 2, 0.015, (head - back) / 2 - 0.035), gate(x, y, z, 0, back + 0.016, w - 0.035, 0.015), gate(x, y, z, 0, head - 0.016, w - 0.035, 0.015)) },
    { name: 'posts', cls: 'steel', near: 240, far: 0, cell: 0.009, box: [0.5, 0.5, back - 0.05, w + 0.05, 1.7, head + 0.05], f: union(box(w - 0.012, 0.79, back + 0.012, 0.018, 0.17, 0.020, 0.006), box(w - 0.012, 0.79, head - 0.012, 0.018, 0.17, 0.020, 0.006), box(w + 0.006, 0.875, -0.10, 0.012, 0.042, 0.026, 0.006), box(w + 0.006, 0.875, -1.25, 0.012, 0.042, 0.026, 0.006), box(w - 0.10, 0.875, back - 0.006, 0.026, 0.042, 0.012, 0.006)) },
    { name: 'guard', cls: 'steel', near: 240, far: 0, cell: 0.008, box: [0, 0.9, head - 0.08, 0.76, 1.68, head + 0.05], f: union(pipe([[0.69, 0.92, head - 0.02], [0.69, 1.62, head - 0.02], [0, 1.62, head - 0.02]], 0.017, 0.02), rod([0, 1.10, head - 0.02], [0.69, 1.10, head - 0.02], 0.011), rod([0.34, 0.95, head - 0.02], [0.34, 1.62, head - 0.02], 0.010)) },
    { name: 'frame', cls: 'under', near: 300, far: 0, cell: 0.016, box: [0, 0.18, back, 0.74, 0.62, 1.0], f: union(box(0.36, 0.50, -0.40, 0.035, 0.055, 1.24, 0.008), box(0, 0.52, -1.52, 0.60, 0.04, 0.03, 0.006), box(0, 0.52, -0.10, 0.60, 0.04, 0.03, 0.006), rod([0, 0.262, -0.86], [0.62, 0.262, -0.86], 0.036), box(0, 0.27, -0.86, 0.10, 0.09, 0.10, 0.05), box(0.52, 0.44, 0.02, 0.13, 0.10, 0.19, 0.03), box(0.05, 0.36, 0.55, 0.30, 0.16, 0.45, 0.05)) },
    { name: 'flaps', cls: 'rubber', near: 60, far: 0, cell: 0.012, box: [0.5, 0.12, -1.32, 0.75, 0.62, -1.16], f: box(0.63, 0.36, -1.235, 0.088, 0.21, 0.010, 0.003) },
    { name: 'rear lamps', cls: ([x]) => (x < 0.555 ? 'clear' : x < 0.655 ? 'red' : 'amber'), near: 90, far: 0, cell: 0.009, uv: false, box: [0.4, 0.44, back - 0.06, 0.76, 0.6, back + 0.06], f: union(box(0.505, 0.535, back - 0.004, 0.046, 0.038, 0.022, 0.006), box(0.605, 0.535, back - 0.004, 0.046, 0.038, 0.022, 0.006), box(0.700, 0.535, back - 0.004, 0.042, 0.038, 0.022, 0.006)) },
  );
  for (const z of [1.10, -0.86]) parts.push(...wheel({ r: 0.262, w: 0.145, x: 0.705, z, face: z > 0 ? face(z) : undefined, rim: 0.165 }));
  const frame = pictureOf({ z0: -1.8, z1: 1.8, x1: 0.8 }), { side, front, rear, top } = on, ribs = [];
  for (let i = 0; i < 9; i++) ribs.push(bead('side', -1.60 + i * 0.205, 0.70, -1.60 + i * 0.205 + 0.045, 0.905, { r: 0.018, depth: -0.011, soft: 0.009 }));
  for (let i = 0; i < 4; i++) ribs.push(bead('rear', 0.70, i * 0.19 - 0.02, 0.905, i * 0.19 + 0.025, { r: 0.018, depth: -0.011, soft: 0.009 }));
  const strokes = [...ribs,
    side([[1.46, 1.08], [1.42, 0.80, 0.1], [1.44, 0.62, 0.05], [1.34, 0.56, 0.06], [1.10, 0.60, 0.25], [0.82, 0.46, 0.15], [0.74, 0.32, 0.06], [0.46, 0.32, 0.05], [0.42, 0.38, 0.05], [0.42, 1.64]]), side([[0.42, 1.635], [1.05, 1.625, 0.1], [1.45, 1.09]]),
    side([[0.3, 0.835], [1.72, 0.835]], { width: 0.05, depth: -0.004, soft: 0.012 }), pit('side', 0.44, 0.855, 0.61, 0.91), bead('side', 0.50, 0.42, 0.74, 0.62, { r: 0.05, depth: 0.004, soft: 0.008 }),
    front([[1.035, -0.02], [1.025, 0.60, 0.08], [0.88, 0.66, 0.1], [0.84, 0.9]]), front([[0.565, -0.02], [0.565, 0.9]]), bead('front', 0.80, -0.1, 0.88, 0.30, { depth: 0.006, dark: 0.5 }), ...[0.12, 0.30, 0.48].map((x) => top([[0.50, x], [1.05, x]], { width: 0.03, depth: -0.006, soft: 0.012 })), top([[0.45, 0.555], [1.05, 0.56]], { width: 0.02, depth: 0.008, dark: 0.55 }),
    ...Array.from({ length: 9 }, (_, i) => top([[back, i * 0.09], [head, i * 0.09]], { width: 0.012, depth: -0.005, soft: 0.006 })),
  ];
  void smax;
  return { name: 'truck', parts, outer, views: frame.views, picture: () => draw(frame, strokes, roadDust({ sill: 0.22, top: 0.72, wheels: [1.10, -0.86], amount: 1.25 })) };
}
