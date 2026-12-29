// The V8 hybrid under the rear window: plenums, runners, cam covers, brace, cables.
import * as THREE from 'three';
import { lerp, smoothstep } from '../../core/math.js';
import { box, lathe, loft, ngon, Part, place, rectSection, transformInto, tube } from './mesher.js';
import { pt } from './shape.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const bolt = (part, x, y, z, r = 0.006, rx = 0, rz = 0) => {
  const g = new Part();
  loft(g, ngon(6, r), [{ o: V(0, 0, 0), x: V(0, 0, 1), y: V(1, 0, 0) }, { o: V(0, r * 0.9, 0), x: V(0, 0, 1), y: V(1, 0, 0) }], { flat: true });
  transformInto(part, g, place(x, y, z, rx, 0, rz));
};

// windowHalf(z): half width of the engine window
export function buildEngine(half, { canopyAt }, windowHalf) {
  const { black, satin, carbon, wrinkle, cast, brushed, darkMetal, anodised, rubber, cable, gloss } = half;
  const Z0 = -0.62, Z1 = -1.68;

  // Bay: floor, sloped carbon side walls, bulkheads
  box(black, 0.92, 0.02, 1.2, place(0.23, 0.56, -1.15), 0.002, 0.25);
  {
    const frames = [];
    for (let k = 0; k <= 10; k++) {
      const z = lerp(Z0 + 0.03, Z1 - 0.04, k / 10), w = windowHalf(z) + 0.035;
      const o = pt();
      let lo = 0, hi = 3;
      for (let i = 0; i < 20; i++) { const m = (lo + hi) / 2; if (canopyAt(m, z, o).x < w) lo = m; else hi = m; }
      frames.push([w, o.y - 0.028, z]);
    }
    const base = frames.map((f) => [carbon.vert(f[0], f[1], f[2], -0.94, 0.34, 0, f[2], f[1], 0.8), carbon.vert(f[0] - 0.02, 0.57, f[2], -0.94, 0.34, 0, f[2], 0.57, 0.25)]);
    for (let k = 1; k < base.length; k++) carbon.quad(base[k - 1][0], base[k][0], base[k][1], base[k - 1][1]);
  }
  box(satin, 0.42, 0.50, 0.012, place(0.21, 0.80, Z0 + 0.012), 0.002, 0.5);
  box(satin, 0.17, 0.30, 0.012, place(0.085, 0.72, Z1 - 0.015), 0.002, 0.5);

  // Crankcase and heads
  box(cast, 0.20, 0.20, 0.62, place(0.10, 0.665, -1.02), 0.012, 0.45);
  const bank = -0.62; // lean of the cylinder bank
  const head = new Part();
  box(head, 0.15, 0.10, 0.60, place(0, -0.055, 0), 0.010, 0.55);
  transformInto(cast, head, place(0.245, 0.775, -1.02, 0, 0, bank));
  // Cam cover: crackle finish, raised centre rib, coil packs and fixings
  const cover = new Part();
  loft(cover, rectSection(0.150, 0.058, 0.022, 4), [-0.305, -0.298, 0.298, 0.305].map((z, k) => ({ o: V(0, 0.022, z), x: V(1, 0, 0), y: V(0, 1, 0), sx: k % 3 ? 1 : 0.94, sy: k % 3 ? 1 : 0.86 })));
  for (const x of [-0.042, 0.042]) loft(cover, rectSection(0.026, 0.012, 0.005, 2), [-0.27, 0.27].map((z) => ({ o: V(x, 0.053, z), x: V(1, 0, 0), y: V(0, 1, 0) })));
  transformInto(wrinkle, cover, place(0.262, 0.800, -1.02, 0, 0, bank));
  const at = place(0.262, 0.800, -1.02, 0, 0, bank);
  for (let k = 0; k < 4; k++) {
    const z = -0.21 + k * 0.14, coil = new Part();
    loft(coil, rectSection(0.030, 0.040, 0.007, 2), [0.045, 0.082].map((y) => ({ o: V(0, y, z), x: V(0, 0, 1), y: V(1, 0, 0) })));
    transformInto(rubber, coil, at);
    const plug = new Part();
    box(plug, 0.014, 0.010, 0.020, place(0.020, 0.070, z), 0.002);
    transformInto(gloss, plug, at);
  }
  for (let k = 0; k < 6; k++) for (const x of [-0.069, 0.069]) {
    const g = new Part();
    bolt(g, x, 0.046, -0.275 + k * 0.11, 0.0058);
    transformInto(darkMetal, g, at);
  }
  tube(rubber, [V(0.300, 0.905, -0.77), V(0.303, 0.905, -0.92), V(0.300, 0.903, -1.27), V(0.27, 0.86, -1.36)], 0.006, 6);

  // Intake plenum per bank: long, tapered, ribbed, with trumpets into the valley
  const ply = [];
  for (let k = 0; k <= 26; k++) {
    const t = k / 26, z = lerp(-0.735, -1.295, t);
    const end = Math.min(1, smoothstep(0, 0.07, t) * 0.45 + 0.55, smoothstep(1, 0.90, t) * 0.4 + 0.6);
    const rib = 1 + 0.028 * Math.max(0, Math.cos((t * 8 + 0.5) * Math.PI * 2)) * (t > 0.08 && t < 0.92 ? 1 : 0);
    ply.push({ o: V(0.112, 0.921 - 0.050 * t, z), x: V(1, 0.10, 0).normalize(), y: V(-0.10, 1, 0).normalize().negate(), sx: end * rib * lerp(1, 0.9, t), sy: end * rib });
  }
  loft(wrinkle, rectSection(0.150, 0.098, 0.036, 5), ply);
  // Carbon lid and fixings on each plenum
  loft(carbon, rectSection(0.072, 0.007, 0.003, 2), [-0.79, -1.24].map((z) => ({ o: V(0.112, 0.9745 - 0.050 * ((-0.735 - z) / 0.56), z), x: V(1, 0.10, 0).normalize(), y: V(-0.10, 1, 0).normalize().negate() })));
  for (const z of [-0.80, -0.94, -1.08, -1.23]) for (const x of [0.082, 0.142]) bolt(darkMetal, x, 0.9775 - 0.05 * ((-0.735 - z) / 0.56), z, 0.0055);
  for (let k = 0; k < 4; k++) {
    const z = -0.81 - k * 0.14;
    tube(brushed, [V(0.150, 0.895, z), V(0.190, 0.872, z), V(0.214, 0.835, z), V(0.216, 0.80, z)], 0.0215, 14, { ao: 0.8 });
    tube(rubber, [V(0.1885, 0.873, z), V(0.199, 0.863, z)], 0.0255, 14);
  }
  // Valley spine with fuel rail and injectors
  box(brushed, 0.028, 0.020, 0.52, place(0.014, 0.893, -1.02), 0.004, 0.8);
  tube(anodised, [V(0.026, 0.912, -0.76), V(0.026, 0.885, -1.28)], 0.0085, 10);
  for (let k = 0; k < 4; k++) bolt(darkMetal, 0.026, 0.912 - 0.006 * k, -0.80 - k * 0.14, 0.012);

  // Throttle bodies and air boxes at the back, fed from the side intakes
  tube(brushed, [V(0.112, 0.868, -1.29), V(0.118, 0.862, -1.335)], 0.037, 20);
  tube(anodised, [V(0.1165, 0.8635, -1.322), V(0.1175, 0.8625, -1.331)], 0.0405, 20);
  tube(rubber, [V(0.118, 0.862, -1.335), V(0.128, 0.850, -1.39), V(0.170, 0.820, -1.44), V(0.250, 0.765, -1.42), V(0.33, 0.70, -1.34)], 0.036, 16);
  // Gearbox with the electric motor on its flank
  const gb = new Part();
  lathe(gb, [[-0.16, 0.02], [-0.16, 0.105], [-0.02, 0.120], [0.02, 0.135], [0.14, 0.135], [0.16, 0.12], [0.16, 0.02]], 28, { ao: 0.6 });
  transformInto(cast, gb, new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(0, 0.70, -1.50));
  for (let k = 0; k < 7; k++) box(cast, 0.10, 0.008, 0.18, place(0.05, 0.825 - Math.abs(k - 3) * 0.004, -1.43 - k * 0.020, Math.PI / 2, 0, 0, [1, 0.2, 0.12]), 0.001, 0.6);
  const inv = new Part();
  box(inv, 0.17, 0.05, 0.19, place(0, 0, 0), 0.008);
  for (let k = 0; k < 8; k++) box(inv, 0.150, 0.010, 0.006, place(0, 0.030, -0.075 + k * 0.0215), 0.001);
  transformInto(darkMetal, inv, place(0.0, 0.865, -1.535, -0.10));
  // High-voltage cables
  tube(cable, [V(0.050, 0.885, -1.475), V(0.075, 0.905, -1.42), V(0.155, 0.885, -1.375), V(0.245, 0.875, -1.36), V(0.335, 0.84, -1.24), V(0.345, 0.76, -1.10)], 0.0085, 8);
  tube(cable, [V(0.030, 0.885, -1.475), V(0.060, 0.895, -1.40), V(0.150, 0.868, -1.352), V(0.235, 0.858, -1.335), V(0.320, 0.825, -1.22), V(0.330, 0.75, -1.08)], 0.0085, 8);

  // Strut brace: carbon tubes from the bulkhead to the rear towers, machined ends
  const brace = [V(0.035, 1.012, -0.655), V(0.355, 0.915, -1.30)];
  tube(carbon, brace, 0.0135, 14, { uvScale: 1 });
  tube(brushed, [brace[1].clone().lerp(brace[0], 0.055), brace[1]], 0.0165, 14);
  tube(brushed, [brace[0], brace[0].clone().lerp(brace[1], 0.05)], 0.0165, 14);
  tube(carbon, [V(0, 0.945, -1.375), V(0.355, 0.915, -1.30)], 0.0115, 12);
  box(anodised, 0.10, 0.012, 0.055, place(0.0, 1.012, -0.650), 0.004);
  const tower = new Part();
  lathe(tower, [[-0.05, 0.055], [0.0, 0.055], [0.006, 0.050], [0.008, 0.028], [0.020, 0.026], [0.022, 0.002]], 28);
  transformInto(anodised, tower, new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(0.350, 0.890, -1.30));
  // Oil filler and coolant cap
  const cap = new Part();
  lathe(cap, [[0, 0.024], [0.014, 0.024], [0.017, 0.020], [0.017, 0.001]], 20);
  transformInto(gloss, cap, new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(0.300, 0.905, -0.72));
  transformInto(gloss, cap, new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(0.255, 0.880, -1.46));
  box(black, 0.09, 0.08, 0.10, place(0.265, 0.835, -1.47), 0.012, 0.8);
}

// Louvre blades across the engine window, each following the canopy section.
export function buildLouvres(part, steps, { canopyAt }, windowHalf) {
  const p = pt();
  for (const z of [-0.93, -1.06, -1.19, -1.32, -1.45]) {
    const w = windowHalf(z) - 0.012, frames = [];
    for (let k = 0; k <= steps; k++) {
      const x = (w * k) / steps;
      let lo = 0, hi = 3;
      for (let i = 0; i < 22; i++) { const m = (lo + hi) / 2; if (canopyAt(m, z, p).x < x) lo = m; else hi = m; }
      const fade = 1 - 0.55 * smoothstep(0.78, 1, k / steps);
      const f = V(0, 0.10, -1).normalize(), t = V(1, -p.nx / (p.ny || 1), 0).normalize();
      const y = V().crossVectors(t, f).normalize();
      frames.push({ o: V(x, p.y + 0.0055 * fade, z), x: f, y, sx: fade, sy: 1 });
    }
    loft(part, [[0.034, -0.0030], [0.036, 0.0012], [-0.020, 0.0050], [-0.036, 0.0030], [-0.036, -0.0050], [-0.020, -0.0062]], frames, { hard: true });
  }
}
