// Everything dark: wheel wells, suspension, flat floor, diffuser, splitter, skirts,
// intake ducts and grilles.
import * as THREE from 'three';
import { clamp, lerp, smoothstep } from '../../../core/math.js';
import { box, lathe, loft, Part, place, rectSection, Sheet, skin, transformInto } from '../../exterior/mesher.js';
import { pt } from '../../exterior/shape.js';
import { beltBar as bar, FLOOR, floorPan, skinX as flank, wheelWell } from '../../exterior/under.js';
import { ARCH, fields as F } from './body.js';
import { arcEnd, beltAt, beltPoint, beltV, shape, topAt, vOfArc } from './surface.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const beltBar = (...a) => bar(shape, ...a);
const skinX = (z, y) => flank(shape, z, y);

const Z0 = -1.5, Z1 = -2.215, WIDE = 0.60, TRAY = 0.352;
export const ramp = (t) => FLOOR + 0.215 * (t * t * (1.6 - 0.6 * t));
export function diffuser(carbon, black, n = 16, half = true) {
  // Under-surface with a central keel; its outer edge turns up as a fence beside the
  // tyre, so nothing hides the rear wheels from behind.
  const rows = [], b = pt();
  const limit = (x) => Math.max(Z1, beltAt(12.6, beltV(12.6, { rearX: Math.max(x, 0.02) }), b).z + 0.012);
  for (let k = 0; k <= n; k++) {
    const t = k / n, row = [];
    const wide = lerp(0.47, WIDE, smoothstep(0.24, 0.45, t));
    for (const f of n > 8 ? [0, 0.12, 0.13, 0.4, 0.78, 0.955, 0.99, 1] : [0, 0.5, 0.97, 1]) {
      const y = f === 1 ? Math.max(ramp(t), TRAY * smoothstep(0.2, 0.32, t)) : ramp(t) * (f < 0.125 ? 0.88 : 1) + (f < 0.125 ? 0.012 : 0);
      row.unshift([wide * f, y, lerp(Z0, limit(wide * f), t)]);
    }
    rows.push(row);
  }
  skin(carbon, rows, { closed: false, caps: false, ao: (p) => 0.35 + 0.65 * smoothstep(-1.75, -2.2, p[2]) });
  // Five fins, 12 mm thick, that stop at the edge of the diffuser. The middle one is
  // shared by the two halves.
  const q = pt(), m = Math.max(3, n * 0.75 | 0);
  for (const [x, len] of [[0, 0.60], [0.235, 0.58], [0.465, 0.50]]) {
    const frames = [], end = beltAt(12.6, beltV(12.6, { rearX: x + 0.02 }), q).z + 0.004;
    for (let k = 0; k <= m; k++) {
      const u = k / m, z = lerp(end + len, end, u), t = clamp((Z0 - z) / (Z0 - Z1), 0, 1);
      const y1 = ramp(t) + 0.008, y0 = Math.max(Math.min(FLOOR + 0.004, y1 - 0.012), y1 - 0.040);
      frames.push({ o: V(x + 0.02 * u * (x / 0.6), (y0 + y1) / 2, z), x: V(-1, 0, 0), y: V(0, 1, 0), sx: 1, sy: y1 - y0 });
    }
    const section = x ? rectSection(0.012, 1) : [[0, -0.5], [0, 0.5], [-0.006, 0.5], [-0.006, -0.5]];
    loft(black, section, frames, { hard: true, ao: 0.4 });
  }
  // Closing panel between the ramp exit and the lower edge of the bumper, then a tray
  // from that edge forward to the wheel well.
  const lip = [], tray = [], p = pt(), j = n > 8 ? 14 : 5;
  const turn = beltV(12.9, { rearX: WIDE });
  for (let k = 0; k <= j; k++) {
    beltAt(12.9, lerp(21, turn, k / j), p);
    lip.push([[Math.min(p.x, WIDE), Math.max(ramp(1), TRAY * smoothstep(0.96, 1, p.x / WIDE)) - 0.002, Math.max(Z1, p.z + 0.02)], [p.x, p.y + 0.012, p.z + 0.004]]);
  }
  skin(black, lip, { closed: false, caps: false, ao: 0.4 });
  for (let k = 0; k <= j; k++) {
    beltAt(12.9, lerp(turn, 15.75, k / j), p);
    tray.push([[lerp(WIDE, p.x - 0.01, k / j), TRAY + 0.004, Math.max(p.z + 0.01, -1.70)], [p.x, p.y + 0.006, p.z + 0.004]]);
  }
  skin(black, tray, { closed: false, caps: false, ao: 0.25 });
  // Rain light housing in the middle of the diffuser
  if (half) box(carbon, 0.10, 0.045, 0.05, place(0, 0.318, -2.206), 0.006);
}

function splitter(carbon, q0 = 1) {
  const blade = [[0.030, 0.002], [0.030, 0.0065], [0.026, 0.009], [-0.12, 0.010], [-0.12, -0.002], [0.022, -0.002]];
  beltBar(carbon, 12.6, (t) => ({ s: lerp(0, 1.44, t), a: 0.008, depth: lerp(0, 0.020, smoothstep(0.8, 1, t)) }), blade, Math.round(40 * q0), { hard: true });
  // End fence in front of the wheel
  const q = beltPoint(12.6, 1.40, 0, -0.004);
  box(carbon, 0.006, 0.046, 0.12, place(q.x + 0.008, q.y + 0.016, q.z + 0.035, 0, 0.10, 0), 0.002, 0.7);
  // Side skirt: a thin blade that turns up ahead of the rear wheel
  const p = pt(), frames = [], n = Math.round(26 * q0);
  for (let k = 0; k <= n; k++) {
    const z = lerp(0.925, -0.925, k / n);
    beltAt(12.3, beltV(12.3, { z }), p);
    const lift = 0.055 * smoothstep(-0.62, -0.93, z), flare = 0.026 * smoothstep(0.93, 0.5, z);
    frames.push({ o: V(p.x + flare - 0.05, 0.118 + lift, z), x: V(1, 0.25 * smoothstep(-0.6, -0.93, z), 0).normalize(), y: V(-0.25 * smoothstep(-0.6, -0.93, z), 1, 0).normalize().negate(), sx: 1, sy: 1 });
  }
  loft(carbon, q0 < 1 ? rectSection(0.10, 0.011) : rectSection(0.10, 0.011, 0.004, 2), frames, { hard: q0 < 1 });
}

export { splitter };
export function buildStructure(half, sheets, q = 1) {
  const some = (n) => Math.max(2, Math.round(n * q));
  const { black, satin, mesh, paint, darkMetal, gloss, anodised } = half;
  wheelWell(shape, black, darkMetal, ARCH[0], 0.50, true, q);
  wheelWell(shape, black, darkMetal, ARCH[1], 0.47, false, q);
  floorPan(shape, black, ARCH);
  diffuser(satin, black, some(16));
  splitter(satin, q);

  // Grilles: the skin's own shape, set back inside each opening, with a closed box behind.
  const { belt, top } = sheets;
  const back = (field, depth, plate) => {
    belt.panel([[field, 1, -0.003]], mesh, { edges: false, offset: -depth, ao: 0.6 });
    belt.panel([[field, 1, -0.02]], black, { offset: -plate, edges: false, ao: 0.10 });
  };
  back(F.mouth, 0.075, 0.13);
  back(F.mesh, 0.045, 0.10);
  // The side intake is an open duct: dark behind its gills
  belt.panel([[F.intake, 1, -0.03]], black, { offset: -0.10, edges: false, ao: 0.12 });
  // Seen from the driver's seat, past the end of the door
  belt.panel([[F.intake, 1, -0.10], [F.archR, 1, 0.01]], black, { offset: -0.105, flip: true, edges: false, ao: 0.10 });
  belt.panel([[F.vent, 1, -0.02]], black, { offset: -0.05, edges: false, ao: 0.12 });
  belt.panel([[F.curtain, 1, -0.02]], black, { offset: -0.05, edges: false, ao: 0.12 });
  belt.panel([[F.handle, 1, -0.006]], black, { offset: -0.017, edges: false, ao: 0.4 });

  // Vertical blades in the nose intake
  for (const s of [0.335]) {
    const frames = [], v = vOfArc(s), p = pt();
    for (let k = 0; k <= 12; k++) {
      let lo = 6, hi = 12.5;
      const y = lerp(0.390, 0.188, k / 12);
      for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (beltAt(m, v, p).y > y) lo = m; else hi = m; }
      frames.push({ o: V(p.x + 0.018 * (k / 12 - 0.5), p.y, p.z - 0.034), x: V(1, 0, 0), y: V(0, 0, 1) });
    }
    // Leading edge rounded, thicker at the root
    loft(paint, [[0.0085, -0.045], [0.0085, 0.010], [0.0062, 0.021], [0.0025, 0.0275], [-0.0025, 0.0275], [-0.0062, 0.021], [-0.0085, 0.010], [-0.0085, -0.045]], frames, { caps: false, ao: 0.85 });
  }
  // Lower cross blade in carbon, so the intake reads as two layers
  beltBar(satin, 7, (t) => ({ s: lerp(0, 0.80, t), a: 0.150 - 0.006 * t, depth: 0.035 }), rectSection(0.055, 0.006, 0.0025, 2), some(26));

  // Gills across the side intake: the same fins as the corner vents
  for (const [y, z0, z1] of [[0.425, -0.540, -0.768], [0.515, -0.528, -0.792], [0.605, -0.585, -0.804], [0.690, -0.645, -0.808]]) {
    const frames = [];
    for (let k = 0; k <= 8; k++) {
      const z = lerp(z0, z1, k / 8), yy = y + 0.030 * (k / 8), a = skinX(z, yy);
      frames.push({ o: V(a - 0.052, yy, z), x: V(1, -0.12, 0).normalize(), y: V(-0.12, -1, 0).normalize() });
    }
    loft(satin, [[0.030, -0.0012], [0.030, 0.0012], [-0.028, 0.0035], [-0.028, -0.0035]], frames, { hard: true, caps: false, ao: 0.85 });
  }
  // Fins in the corner vents, rear and front
  for (const [s, y] of [[0.972, 0.515], [0.982, 0.565], [0.992, 0.612], [-1.028, 0.31], [-1.022, 0.36], [-1.013, 0.405]]) {
    const v = vOfArc(s > 0 ? arcEnd - s : -s), p = pt();
    let lo = 6, hi = 12.5;
    for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (beltAt(m, v, p).y > y) lo = m; else hi = m; }
    const m = new THREE.Matrix4().makeBasis(V(p.nx, 0, p.nz).normalize(), V(0, 1, 0), V(-p.nz, 0, p.nx).normalize());
    m.setPosition(p.x - p.nx * 0.022, y, p.z - p.nz * 0.022);
    box(satin, 0.030, 0.005, 0.11, m, 0.0015, 0.4);
  }

  // Parking sensors and rear reflectors break up the plain bumper skins
  for (const [s, y] of [[-0.62, 0.452], [-0.905, 0.505], [0.40, 0.452], [0.80, 0.470]]) {
    const v = vOfArc(s > 0 ? arcEnd - s : -s), p = pt();
    let lo = 4.5, hi = 12.5;
    for (let i = 0; i < 26; i++) { const m = (lo + hi) / 2; if (beltAt(m, v, p).y > y) lo = m; else hi = m; }
    const x = V(p.nx, p.ny, p.nz), z = V().crossVectors(x, V(0, 1, 0)).normalize(), at = new THREE.Matrix4().makeBasis(x, V().crossVectors(z, x), z).setPosition(p.x, p.y, p.z);
    for (const [part, prof] of [[gloss, [[-0.001, 0.0118], [0.0004, 0.0112], [0.0004, 0.0096], [-0.001, 0.0094]]], [paint, [[-0.001, 0.0092], [0.0006, 0.0086], [0.0009, 0.0002]]]]) {
      const g = new Part();
      lathe(g, prof, 20);
      transformInto(part, g, at);
    }
  }
  { // rear reflector, in the plain part of the bumper
    const heights = (s) => lerp(0.4805, 0.4685, (s - 0.50) / 0.30), rows = [];
    for (let k = 0; k <= 10; k++) {
      const s = lerp(0.80, 0.50, k / 10), v = vOfArc(arcEnd - s), row = [];
      for (const dy of [0.0055, -0.0055]) {
        let lo = 4.5, hi = 12.5;
        const p = pt();
        for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (beltAt(m, v, p).y > heights(s) + dy) lo = m; else hi = m; }
        row.push([p.x + p.nx * 0.0015, p.y + p.ny * 0.0015, p.z + p.nz * 0.0015]);
      }
      rows.push(row);
    }
    skin(anodised, rows, { closed: false, caps: false });
  }

  // S-duct: a ramp climbing out of the nose to the rear edge of the slot
  const rampRows = [];
  for (let k = 0; k <= 12; k++) {
    const t = k / 12, z = lerp(1.985, 1.858, t), row = [];
    for (let i = 0; i <= 10; i++) {
      const x = 0.25 * (i / 10), o = topAt(x, z, pt());
      row.push([x, o.y - 0.085 * (1 - t) ** 1.7 - 0.004 - 0.02 * smoothstep(0.235, 0.25, x), z]);
    }
    rampRows.push(row);
  }
  skin(satin, rampRows, { closed: false, caps: false, ao: (p, t) => 0.15 + 0.75 * t });
  top.panel([[F.slot, 1, -0.03]], black, { offset: -0.10, edges: false, ao: 0.1 });

  // Door-handle blade, flush in its recess
  const fine = (a, b, n) => Array.from({ length: n + 1 }, (_, k) => a + ((b - a) * k) / n);
  const v0 = beltV(7, { z: -0.19 }), v1 = beltV(7, { z: -0.42 });
  new Sheet(beltAt, fine(4.6, 8, some(40)), fine(v0, v1, some(40))).panel([[F.handle, 1, 0.0032]], paint, { offset: -0.0025, ao: 0.95, wall: black, depth: 0.008 });
}
