// What shows through the glass from outside: seats, dash, wheel, driver. Plain shapes
// in dark colours; the real cockpit is only drawn from inside.
import * as THREE from 'three';
import { CAR } from '../../core/carSpec.js';
import { lerp, smoothstep } from '../../core/math.js';
import { box, loft, ngon, Part, place, rectSection, Sheet, skin, transformInto, tube } from './mesher.js';
import { pt } from './shape.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const range = (a, b, n) => Array.from({ length: n + 1 }, (_, k) => a + ((b - a) * k) / n);
const SEAT = { x: 0.37, z: -0.12 };
const { steeringWheel: SW } = CAR;
const round = (n, w, h, e = 2.5) => ngon(n, 1).map(([c, s]) => [Math.sign(c) * Math.abs(c) ** (2 / e) * w, Math.sign(s) * Math.abs(s) ** (2 / e) * h]);

// parts: cloth, trim, dash, suit, glove, helmet, stripe, visor, shell. fine: 0, 1 or 2.
// C: signed fields on the canopy: in, out, head, hidden (see a car's body.js)
export function buildCabin(half, full, fine, { canopyAt, topY }, C) {
  const { trim, dash, cloth } = half;
  const o = pt(), inner = (z, u = 6) => canopyAt(u, z, o).x - 0.03;
  // One dark deck at the height of the belt line hides everything below it: dash at
  // the front, door tops at the sides, parcel shelf behind.
  const deck = [];
  for (const z of range(0.98, -0.62, fine ? 10 : 6)) {
    const w = inner(z), front = smoothstep(0.42, 0.66, z);
    const row = [0, 0.2, 0.5, 0.86, 1].map((f) => [w * f, lerp(f < 0.8 ? 0.60 : 0.725, Math.min(0.765, topY(w * f, z) + 0.01), front) + 0.02 * front * (1 - f), z]);
    deck.push(row);
  }
  skin(dash, deck, { closed: false, caps: false, ao: (p) => 0.45 + 0.55 * smoothstep(0.62, 0.76, p[1]) });
  // Bulkhead behind the seats and the lining of roof and pillars, facing inwards
  const back = range(0, 6, fine ? 6 : 3).map((u) => { canopyAt(u, -0.56, o); return [[o.x, o.y - 0.02, -0.56], [o.x, 0.55, -0.54]]; });
  skin(trim, back, { closed: false, caps: false, ao: 0.4 });
  const lining = new Sheet(canopyAt, range(0, 7, fine ? 10 : 6), range(1.2, -0.62, fine ? 14 : 8)), S = { flip: true, edges: false, ao: 0.5 };
  lining.panel([[C.in, 1, -0.012], [C.head, -1, -0.02]], trim, { ...S, offset: -0.02 });
  if (fine) lining.panel([[C.in, -1, -0.003], [C.out, -1, -0.003], [C.hidden, 1, 0]], trim, { ...S, offset: -0.007 });

  // Seats: a shell with wings and a head-rest, leaning back
  const lean = (y) => SEAT.z - 0.10 - (y - 0.30) * 0.30, n = fine ? 10 : 5, seat = [];
  for (let k = 0; k <= n; k++) {
    const t = k / n, y = lerp(0.48, 1.035, t);
    const w = lerp(0.245, 0.235, t) * (1 - 0.46 * smoothstep(0.62, 0.80, t)) * (1 - 0.25 * smoothstep(0.92, 1, t));
    const wing = 0.085 * (1 - smoothstep(0.55, 0.75, t)) + 0.02;
    seat.push({ y, w, wing, z: lean(y) });
  }
  const face = seat.map(({ y, w, wing, z }) => (fine ? [-1, -0.9, -0.6, 0, 0.6, 0.9, 1] : [-1, -0.7, 0, 0.7, 1]).map((f) => [SEAT.x - w * f, y, z + wing * Math.abs(f) ** 3]));
  skin(cloth, face, { closed: false, caps: false, ao: (p) => 0.4 + 0.6 * smoothstep(0.62, 0.95, p[1]) });
  skin(trim, face.map((r) => r.map(([x, y, z]) => [x, y, z - 0.035]).reverse()), { closed: false, caps: false, ao: 0.7 });

  // Steering wheel: `wheel` turns about its own axis, which is its local z
  const wheel = new Part(), m = fine ? 22 : 12, k = fine ? 6 : 4;
  const rim = ngon(m, SW.radius).map(([x, y]) => V(x, Math.max(y, -0.148), 0));
  rim.push(rim[0].clone());
  tube(wheel, rim, 0.0155, k, { caps: false, up: V(0, 0, 1) });
  box(wheel, 0.30, 0.030, 0.012, place(0, 0, 0), 0.002);
  if (fine) box(wheel, 0.085, 0.070, 0.030, place(0, 0, 0.008), 0.004);
  // Instrument hood ahead of it
  box(full.trim, 0.36, 0.105, 0.17, place(SW.x, 0.775, SW.z + 0.17, 0.12), 0.012, 0.8);
  return { wheel };
}

// The driver, in the driver's seat with both hands on the wheel at a quarter to three.
export function buildDriver(full, fine) {
  const { suit, helmet, visor, glove, trim } = full, X = SEAT.x;
  const n = fine ? 12 : 7;
  const chest = [[0.50, 0.150, 0.110, -0.02], [0.66, 0.158, 0.118, -0.055], [0.80, 0.192, 0.112, -0.095], [0.862, 0.172, 0.088, -0.115], [0.895, 0.078, 0.064, -0.122], [0.925, 0.062, 0.060, -0.118]];
  loft(suit, round(n, 1, 1), chest.map(([y, w, d, z]) => ({ o: V(X, y, z - 0.035), x: V(1, 0, 0), y: V(0, 0, -1), sx: w, sy: d })), { caps: false, ao: 0.8 });
  // Open-chin helmet: a round shell a little longer than wide, with a chin bar
  const shell = [], hy = 1.005, hz = -0.125;
  for (let k = 0, m = fine ? 9 : 5; k <= m; k++) {
    const a = lerp(-0.98, Math.PI / 2 - 0.02, k / m), low = smoothstep(-0.1, -0.98, a);
    shell.push({ o: V(X, hy + Math.sin(a) * 0.128, hz + 0.018 * low), x: V(1, 0, 0), y: V(0, 0, -1), sx: Math.cos(a) * 0.121 + 0.012 * low, sy: Math.cos(a) * 0.142 + 0.016 * low });
  }
  loft(helmet, round(fine ? 18 : 9, 1, 1, 2.2), shell, { caps: false });
  if (fine) {
    const band = [];
    for (let k = 0; k <= 10; k++) { const a = lerp(0.62, 2.75, k / 10); band.push([-1, 1].map((s) => [X - s * 0.022, hy + Math.sin(a) * 0.1295, hz + Math.cos(a) * 0.1435])); }
    skin(full.stripe, band.reverse(), { closed: false, caps: false });
  }
  const glass = [], bulge = (x) => Math.sign(x) * Math.abs(x) ** (2 / 2.2); // the shell's own section
  for (let j = 0, r = fine ? 3 : 1; j <= r; j++) {
    const a = lerp(0.40, -0.30, j / r), row = [];
    for (let k = 0, m = fine ? 10 : 4; k <= m; k++) { const b = lerp(-1.25, 1.25, k / m); row.push([X + bulge(Math.sin(b)) * Math.cos(a) * 0.1265, hy + Math.sin(a) * 0.130, hz + bulge(Math.cos(b)) * Math.cos(a) * 0.1485]); }
    glass.push(row);
  }
  skin(visor, glass.reverse(), { closed: false, caps: false });
  // Arms: shoulder, elbow, wrist
  const c = Math.cos(SW.tilt), d = Math.sin(SW.tilt);
  for (const s of [1, -1]) {
    const hand = V(SW.x + s * 0.178, SW.y + 0.012 * c, SW.z - 0.012 * d), wrist = V(SW.x + s * 0.186, SW.y - 0.032, SW.z - 0.080);
    const path = [V(X + s * 0.165, 0.842, -0.135), V(X + s * 0.232, 0.765, 0.015), V(X + s * 0.248, 0.690, 0.150), V(X + s * 0.222, 0.705, 0.280), wrist];
    tube(suit, path, (t) => lerp(0.060, 0.034, t), fine ? 9 : 5, { ao: 0.85 });
    const g = new Part();
    loft(g, round(fine ? 8 : 5, 1, 1), [[-0.055, 0.031, 0.028], [-0.02, 0.040, 0.030], [0.015, 0.044, 0.034], [0.034, 0.030, 0.026]].map(([z, w, h]) => ({ o: V(0, 0, z), x: V(1, 0, 0), y: V(0, -1, 0), sx: h, sy: w })));
    transformInto(glove, g, place(hand.x, hand.y, hand.z, -0.35, 0, 0));
    if (fine) { // harness
      const belt = [0.93, 0.86, 0.78, 0.68, 0.58].map((y, k) => [X + s * lerp(0.062, 0.05, k / 4), y - (k ? 0 : 0.012), [-0.17, -0.036, 0.018, 0.032, 0.054][k]]);
      skin(trim, belt.map(([x, y, z]) => [[x + 0.024, y, z], [x - 0.024, y, z]]), { closed: false, caps: false });
    }
  }
}
