// The skins of the Hiten in numbers. Two bodies, one flowing into the other:
//   belt   nose, bonnet, front wings and doors in one closed skin (exterior/shape.js)
//   rear   hips, deck and tail; its leading edge stands proud of the door like a blade
// and the canopy, which sinks between them. Every row is given by a few sections; what lies
// in between is interpolated, so that there are no waves.
import { clamp, lerp, smoothstep } from '../../../core/math.js';
import { createShape, Net, pt } from '../../exterior/shape.js';

// Smooth curve through [[z, value], ...], falling or rising z, without overshoot.
export function curve(keys) {
  const K = [...keys].sort((a, b) => a[0] - b[0]), n = K.length;
  const d = K.slice(1).map((k, i) => (k[1] - K[i][1]) / (k[0] - K[i][0]));
  const m = K.map((k, i) => {
    if (i === 0) return d[0];
    if (i === n - 1) return d[n - 2];
    if (d[i - 1] * d[i] <= 0) return 0;
    const a = K[i][0] - K[i - 1][0], b = K[i + 1][0] - K[i][0], w = 2 * b + a, q = b + 2 * a;
    return (w + q) / (w / d[i - 1] + q / d[i]);
  });
  return (z) => {
    if (z <= K[0][0]) return K[0][1];
    if (z >= K[n - 1][0]) return K[n - 1][1];
    let i = 0;
    while (K[i + 1][0] < z) i++;
    const h = K[i + 1][0] - K[i][0], t = (z - K[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return K[i][1] * (2 * t3 - 3 * t2 + 1) + m[i] * h * (t3 - 2 * t2 + t) + K[i + 1][1] * (3 * t2 - 2 * t3) + m[i + 1] * h * (t3 - t2);
  };
}
// Quarter of a superellipse from the crest (a = 0) to the widest place (a = 1): shares of
// the way out and of the way down. n = 2 is round, more is fuller.
const bow = (a, n) => { const t = a * Math.PI / 2; return [Math.sin(t) ** (2 / n), 1 - Math.cos(t) ** (2 / n)]; };

// ---------------------------------------------------------------- nose, front wings, doors
// Stations round the outline, from the middle of the nose to where the skin closes inside
// the rear body: [x, z, z of the point on the centreline it is joined to]
const RING = [
  [0, 2.335, 2.040], [0.09, 2.334, 2.035], [0.18, 2.328, 2.020], [0.27, 2.318, 1.998], [0.36, 2.303, 1.970], [0.45, 2.281, 1.937], [0.54, 2.253, 1.900], [0.625, 2.217, 1.857], [0.705, 2.168, 1.810],
  [0.78, 2.105, 1.757], [0.845, 2.030, 1.700], [0.900, 1.940, 1.635], [0.942, 1.835, 1.565], [0.972, 1.710, 1.485], [0.992, 1.570, 1.395], [1.003, 1.420, 1.295], [1.002, 1.270, 1.185], [0.990, 1.120, 1.070],
  [0.965, 0.980, 0.950], [0.930, 0.840, 0.825], [0.892, 0.700, 0.695], [0.862, 0.550, 0.550], [0.846, 0.380, 0.380], [0.840, 0.200, 0.200], [0.840, 0.000, 0.000], [0.845, -0.200, -0.200], [0.855, -0.400, -0.400],
  [0.868, -0.600, -0.600], [0.872, -0.780, -0.740], [0.800, -0.950, -0.830], [0.600, -1.040, -0.900], [0.300, -1.070, -0.940], [0, -1.075, -0.960],
];
const by = (keys) => { const f = curve(keys); return RING.map((_, j) => f(j)); };

// Lines of the front, by z or by station of the outline:
//   fold    edge of the bonnet from the corner of the screen to the tip; the field between the
//           two folds lies lower
//   crease  starts as the upper edge of the lamp, runs over the wheel and dies in the door
//   edge    where the face of the nose turns under; further back the widest place
export const ROW = { fold: 5, crest: 9, crease: 12, edge: 16, mouth: 18 };
const foldX = curve([[2.36, 0.085], [2.30, 0.130], [2.18, 0.222], [1.95, 0.330], [1.70, 0.420], [1.40, 0.510], [1.13, 0.590], [0.95, 0.655], [0.80, 0.670]]);
const foldY = curve([[2.33, 0.4530], [2.28, 0.4640], [2.18, 0.4900], [1.95, 0.550], [1.70, 0.624], [1.40, 0.716], [1.13, 0.772], [0.95, 0.783], [0.30, 0.785], [-0.20, 0.800], [-0.60, 0.830], [-0.75, 0.780], [-1.0, 0.560]]);
const sunk = (z) => 0.0165 * smoothstep(2.34, 2.10, z) * smoothstep(0.70, 0.95, z);
const fieldY = (x, z) => foldY(z) - sunk(z) + 0.0045 * smoothstep(0.80, 1.2, z) * (1 - Math.min(1, x / foldX(z)) ** 2);
const hollowBy = by([[0, 0], [11, 0], [13, 0.002], [16, 0.003], [18, 0.004], [21, 0], [32, 0]]);
const creaseD = by([[0, 0.011], [2, 0.020], [4, 0.038], [5.3, 0.047], [8, 0.049], [12, 0.050], [14, 0.046], [16, 0.046], [18, 0.049], [20, 0.040], [22, 0.026], [32, 0.02]]);
const creaseY = by([[0, 0.4520], [2, 0.4615], [4, 0.495], [5.3, 0.526], [6.35, 0.550], [7.4, 0.577], [9, 0.626], [10.8, 0.681], [12.4, 0.732], [13.4, 0.761], [14.4, 0.782], [15.3, 0.790], [16.2, 0.785], [17, 0.773], [18, 0.758], [19, 0.746], [20, 0.738], [22, 0.734], [32, 0.70]]);
const creased = by([[0, 1], [17, 1], [22.5, 0], [32, 0]]);   // how much of it is an edge there
const crestD = by([[0, 0.020], [2, 0.036], [4, 0.074], [6, 0.112], [8, 0.146], [10, 0.168], [12, 0.178], [14, 0.192], [15, 0.200], [16, 0.204], [17, 0.200], [18, 0.185], [19, 0.155], [20, 0.117], [21, 0.088], [22, 0.074], [24, 0.074], [26, 0.092], [27, 0.115], [28, 0.140], [30, 0.110], [32, 0.060]]);
const crestY = by([[0, 0.4545], [2, 0.4665], [4, 0.505], [6, 0.557], [8, 0.616], [10, 0.688], [12, 0.763], [13, 0.802], [14, 0.827], [15, 0.836], [16, 0.824], [17, 0.803], [18, 0.791], [19, 0.786], [20, 0.785], [22, 0.788], [24, 0.802], [26, 0.838], [27, 0.856], [28, 0.800], [29, 0.660], [30, 0.590], [32, 0.560]]);
const edgeY = by([[0, 0.4390], [2, 0.4440], [4, 0.466], [5.6, 0.496], [7.7, 0.534], [9.1, 0.570], [10.7, 0.612], [12, 0.636], [13.5, 0.648], [15, 0.652], [17, 0.625], [19, 0.608], [21, 0.635], [24, 0.650], [26, 0.680], [27, 0.700], [28, 0.640], [30, 0.460], [32, 0.440]]);
const edged = by([[0, 1], [9, 1], [13, 0], [32, 0]]);
const full = by([[0, 2], [8, 2.1], [15, 2.3], [32, 2.2]]);

const line = RING.map(([x, z, q]) => ({ x, z, l: Math.hypot(x, z - q), at: (d) => { const l = Math.hypot(x, z - q); return [x * (1 - d / l), z - ((z - q) * d) / l]; } }));
// Where the fold crosses the line from the outline to the centre. Round the tip it keeps its
// distance from the crease instead: the field ends round
const foldD = line.map((s, j) => { let lo = 0, hi = s.l; for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2, [x, z] = s.at(m); if (x > foldX(z)) lo = m; else hi = m; } const near = creaseD[j] + 0.030; return near + Math.log(1 + Math.exp((lo - near) / 0.010)) * 0.010; });
const crestAt = RING.map((_, j) => [Math.min(crestD[j], lerp(creaseD[j], foldD[j], 0.70)), crestY[j]]);
const rowOf = (f) => { const p = RING.map((_, j) => f(j, line[j])); return { d: p.map((a) => a[0]), y: p.map((a) => a[1]) }; };
const field = (f, off = 0) => rowOf((j, s) => { const d = Math.min(s.l, lerp(s.l, foldD[j], f) + off), [x, z] = s.at(d); return [d, fieldY(x, z)]; });
const foldAt = (j) => { const [, z] = line[j].at(foldD[j]); return [foldD[j], foldY(z)]; };
const flank = (t, S) => rowOf((j) => { const a = foldAt(j), b = crestAt[j]; return [lerp(a[0], b[0], t), lerp(a[1], b[1], S)]; });
// Over the wing: where there is no crease, a round shoulder
const creaseAt = (j) => { const [o, w] = bow(0.55, full[j]); return [lerp(crestD[j] * (1 - o), creaseD[j], creased[j]), lerp(lerp(crestY[j], edgeY[j], w), creaseY[j], creased[j])]; };
const toward = (a, b, r) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [a[0] + ((b[0] - a[0]) * r) / l, a[1] + ((b[1] - a[1]) * r) / l]; };
const wing = (f) => rowOf((j) => f(j, crestAt[j], creaseAt(j), [0, edgeY[j]]));
const upper = (j, a, k) => [lerp(a[0], k[0], 0.52), lerp(a[1], k[1], 0.40)];
const lower = (j, k, e) => { const [o, w] = bow(0.80, full[j]), s = creased[j]; return [lerp(crestD[j] * (1 - o), lerp(k[0], e[0], 0.55) + hollowBy[j], s), lerp(lerp(crestY[j], edgeY[j], w), lerp(k[1], e[1], 0.55), s)]; };
const row = (d, y) => ({ d: by(d), y: by(y) });
const ROWS = [
  field(0), field(0.10), field(0.55), field(1, 0.042), field(1, 0.013), rowOf((j) => foldAt(j)),           // 0-5: field, bevel, fold
  flank(0.05, 0.004), flank(0.40, 0.27), flank(0.74, 0.76), rowOf((j) => crestAt[j]),                      // 6-9: up to the crest
  wing((j, a, k) => upper(j, a, k)), wing((j, a, k) => toward(k, upper(j, a, k), 0.007)), wing((j, a, k) => k), // 10-12: out to the crease
  wing((j, a, k, e) => toward(k, lower(j, k, e), 0.007)), wing((j, a, k, e) => lower(j, k, e)),            // 13, 14: below it
  wing((j, a, k, e) => toward(e, lower(j, k, e), lerp(0.030, 0.006, edged[j]))), wing((j, a, k, e) => e),
  rowOf((j) => [0.004 * edged[j], edgeY[j] - lerp(0.050, 0.007, edged[j])]),                               // 15-17: the edge
  row([[0, 0.030], [6, 0.028], [9, 0.024], [11, 0.014], [14, 0.002], [17, 0.002], [19, -0.004], [21, -0.012], [24, -0.003], [32, 0]], [[0, 0.396], [3, 0.402], [5, 0.440], [7, 0.468], [9, 0.488], [11, 0.496], [13, 0.484], [15, 0.468], [17, 0.468], [19, 0.485], [21, 0.520], [24, 0.545], [27, 0.590], [30, 0.38], [32, 0.37]]),
  row([[0, 0.046], [6, 0.038], [10, 0.022], [12, 0.010], [14, 0.004], [17, 0.006], [19, -0.008], [21, -0.014], [24, 0.008], [32, 0.02]], [[0, 0.312], [6, 0.324], [10, 0.340], [14, 0.336], [18, 0.336], [21, 0.370], [27, 0.400], [32, 0.28]]),
  row([[0, 0.066], [6, 0.062], [8, 0.058], [10, 0.046], [12, 0.032], [14, 0.022], [17, 0.018], [19, 0.000], [21, -0.012], [24, 0.015], [32, 0.03]], [[0, 0.212], [12, 0.212], [15, 0.212], [17, 0.205], [19, 0.196], [32, 0.196]]),
];

// Glass and engine cover: one black drop. It has to enclose the lining of the shared cabin.
const CAN = {
  z0: 1.35, dz: 0.3,
  // z      1.35  1.05  .75   .45    .15    -.15   -.45   -.75   -1.05  -1.35  -1.65  -1.95  -2.25
  top:    [0.590, .765, .925, 1.068, 1.161, 1.199, 1.192, 1.144, 1.076, 1.006, 0.936, 0.862, 0.780],
  railX:  [0.420, .640, .746, .694, .634, .584, .536, .464, .372, .300, .240, .184, .130],
  railY:  [0.540, .705, .862, .992, 1.082, 1.122, 1.114, 1.062, .992, .924, .858, .790, .700],
  baseX:  [0.420, .640, .806, .808, .806, .796, .770, .690, .560, .450, .372, .300, .220],
  baseY:  [0.480, .640, .738, .764, .772, .786, .808, .826, .820, .806, .790, .760, .660],
  fall: [0.10, 0.42],
};
const pillar = (z) => { const t = smoothstep(0.35, -0.3, z); return [0.010 + 0.010 * t, 0.010 + 0.010 * t]; };
// Height field on a coarse grid, for what only asks how high the bonnet is
const TOP = Array.from({ length: 6 }, (_, i) => Array.from({ length: 20 }, (_, k) => { const z = 2.5 - k * 0.25; return i * 0.2 <= foldX(z) ? fieldY(i * 0.2, z) : foldY(z) + 0.01; }));
const base = createShape({ top: { z0: 2.5, dz: 0.25, dx: 0.2, rows: TOP }, out: RING.map(([x, z]) => [x, z]), inner: RING.map(([, , z]) => [0, z]), rows: ROWS, fit: [0, -1, 0, 0], line: ROW.edge, flank: [9, 28], nose: 9, tail: 28, canopy: CAN, pillar });
export const { NU, NV, beltAt, beltV, beltUv, canopyAt, canopyGap, pillarBand } = base;

// Height of the skin at a place seen from above. The rows run round the nose, so (u, v) has
// to be looked for in both directions at once.
export function onTop(x, z, p = pt()) {
  let u = x < foldX(z) ? 3 : 8, v = z > 1.9 ? 6 : beltV(ROW.edge, { z: Math.min(z, 1.9) });
  const a = pt(), b = pt(), e = 0.01;
  for (let k = 0; k < 30; k++) {
    beltAt(u, v, p); beltAt(u + e, v, a); beltAt(u, v + e, b);
    const xu = (a.x - p.x) / e, zu = (a.z - p.z) / e, xv = (b.x - p.x) / e, zv = (b.z - p.z) / e, dx = x - p.x, dz = z - p.z, d = xu * zv - xv * zu || 1e-6;
    if (Math.abs(dx) + Math.abs(dz) < 1e-5) break;
    u = clamp(u + clamp((dx * zv - dz * xv) / d, -0.8, 0.8), 0, ROW.edge); v = clamp(v + clamp((dz * xu - dx * zu) / d, -1, 1), 0, NV - 1);
  }
  return beltAt(u, v, p);
}

const low = pt();
export const shape = { ...base, topY: (x, z) => (z < 1.9 && Math.abs(x) < 0.9 ? onTop(Math.abs(x), z, low).y : base.topY(x, z)) };

// ---------------------------------------------------------------- rear body
// Rows run from the middle of the deck over the hip to the sill, stations from the leading
// edge to the tail. Both ends are edges of the car, so every row has its own first and last
// point; between them it follows the sections.
//   crease  from the top of the intake over the wheel into the upper corner of the tail lamp
export const RIB = { crest: 6, crease: 9, side: 12 };
const hipX = curve([[-0.60, 0.795], [-0.95, 0.822], [-1.38, 0.836], [-1.80, 0.832], [-2.24, 0.815]]);
const hipY = curve([[-0.62, 0.832], [-0.80, 0.886], [-0.95, 0.923], [-1.15, 0.952], [-1.38, 0.966], [-1.60, 0.962], [-1.80, 0.947], [-2.05, 0.924], [-2.24, 0.908]]);
const ribX = curve([[-0.585, 0.850], [-0.80, 0.916], [-0.95, 0.942], [-1.15, 0.960], [-1.38, 0.968], [-1.80, 0.957], [-2.232, 0.912]]);
const ribY = curve([[-0.585, 0.803], [-0.80, 0.845], [-0.95, 0.866], [-1.15, 0.883], [-1.38, 0.890], [-1.60, 0.888], [-1.80, 0.880], [-2.232, 0.853]]);
const sideX = curve([[-0.42, 0.898], [-0.60, 0.954], [-0.80, 0.982], [-1.00, 0.996], [-1.38, 1.004], [-1.80, 0.988], [-2.15, 0.945]]);
const deckY = curve([[-0.66, 0.700], [-1.00, 0.780], [-1.40, 0.850], [-1.80, 0.888], [-2.24, 0.903]]);
const sideY = curve([[-0.42, 0.665], [-1.00, 0.695], [-1.38, 0.712], [-1.80, 0.708], [-2.15, 0.712]]);
const footY = curve([[-0.40, 0.190], [-0.90, 0.190], [-1.38, 0.250], [-1.75, 0.330], [-1.85, 0.345]]);
const REAR_ROWS = 17;
const near3 = (a, b, r) => { const l = Math.hypot(...a.map((c, k) => b[k] - c)); return a.map((c, k) => c + ((b[k] - c) * r) / l); };
// Rows 7 to 11 from crest, crease and side: a round top, an edge, a slightly hollow flank
const ribbed = (c, k, w, hollow) => { const s1 = c.map((a, i) => lerp(a, k[i], i === 1 ? 0.46 : 0.54)), h = k.map((a, i) => lerp(a, w[i], 0.5) - (i ? 0 : hollow)); return [s1, near3(k, s1, 0.005), k, near3(k, h, 0.005), h]; };
const section = (z) => {
  const xc = hipX(z), yc = hipY(z), xo = sideX(z), yo = sideY(z), y0 = footY(z), out = [];
  for (const f of [0, 0.08, 0.36, 0.60, 0.80, 0.915, 1]) out.push([xc * f, lerp(deckY(z), yc, smoothstep(0.30, 1.05, f) ** 0.9)]);
  out.push(...ribbed([xc, yc], [ribX(z), ribY(z)], [xo, yo], 0.016), [xo, yo]);
  for (const [f, d] of [[0.25, 0], [0.50, 0.004], [0.76, 0.014], [1, 0.032]]) out.push([xo - d, lerp(yo, y0, f)]);
  return out;
};
const EDGE = [ // leading edge
  [0, 0.700, -0.66], [0.07, 0.700, -0.66], [0.30, 0.705, -0.66], [0.49, 0.735, -0.66], [0.65, 0.785, -0.66], [0.735, 0.815, -0.66], [0.795, 0.830, -0.638],
  ...ribbed([0.795, 0.830, -0.638], [0.850, 0.803, -0.585], [0.897, 0.665, -0.425], -0.006),
  [0.897, 0.665, -0.425], [0.905, 0.572, -0.352], [0.905, 0.468, -0.312], [0.901, 0.342, -0.318], [0.894, 0.192, -0.400],
];
const TAIL = [
  [0, 0.904, -2.170], [0.07, 0.904, -2.172], [0.30, 0.905, -2.186], [0.49, 0.909, -2.206], [0.655, 0.915, -2.224], [0.750, 0.915, -2.234], [0.815, 0.908, -2.240],
  ...ribbed([0.815, 0.908, -2.240], [0.912, 0.853, -2.232], [0.945, 0.712, -2.150], 0.007),
  [0.945, 0.712, -2.150], [0.946, 0.616, -2.073], [0.942, 0.522, -1.990], [0.936, 0.430, -1.905], [0.930, 0.345, -1.825],
];
// The leading edge from the side: z by y
export const leadZ = curve(EDGE.slice(6).map(([, y, z]) => [y, z]));
const KEYS = [-0.80, -1.05, -1.38, -1.72, -1.98].map((z) => [z, section(z)]), REAR_V = 20;
const rearRow = EDGE.map((e, i) => {
  const t = TAIL[i], inner = KEYS.filter(([z]) => z < e[2] - 0.10 && z > t[2] + 0.10);
  const along = (a) => curve([[e[2], e[a]], ...inner.map(([z, s]) => [z, s[i][a]]), [t[2], t[a]]]), X = along(0), Y = along(1);
  return (j) => { const z = lerp(e[2], t[2], j / (REAR_V - 1)); return [X(z), Y(z), z]; };
});
const rearNet = new Net(REAR_ROWS, REAR_V, (i, j) => {
  const a = clamp(i, 0, REAR_ROWS - 1), b = clamp(j, 0, REAR_V - 1), p = rearRow[a](b);
  if (i < 0) { const q = rearRow[1](b); return [-q[0], q[1], q[2]]; } // no ridge down the middle
  if (i !== a) { const q = rearRow[a - 1](b); return p.map((c, k) => 2 * c - q[k]); }
  if (j !== b) { const q = rearRow[a](j < 0 ? 1 : REAR_V - 2); return p.map((c, k) => 2 * c - q[k]); }
  return p;
});
export const REAR = { U: REAR_ROWS - 1, V: REAR_V - 1 };
export const rearAt = (u, v, out) => { rearNet.eval(u, v, out); out.u = u; out.v = v; return out; };
