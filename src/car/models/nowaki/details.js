// Tail pipes, badges, mirrors, the filler cap, the spine of the engine cover and the lip
// that rises along the tail.
import * as THREE from 'three';
import { lerp, smoothstep } from '../../../core/math.js';
import { lathe, loft, Part, rectSection, Sheet, skin, transformInto, tube } from '../../exterior/mesher.js';
import { BADGE, buildBadge, onBonnet, superellipse } from '../../exterior/pieces.js';
import { BONE } from '../../exterior/rig.js';
import { pt } from '../../exterior/shape.js';
import { CAP, PIPE, PORTS, range } from './body.js';
import { rounded } from './structure.js';
import { beltAt, beltV, canopyAt, shape, topY } from './surface.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export const PLATE_AT = { y: 0.494, z: -2.206 };

// ---------------------------------------------------------------- mirrors
// On the tops of the front wings, as on the old racers: a flat, angular drop of 68 mm on an
// arm like a knife. SHELL is its outline from behind, [outwards, down, radius, steps].
export const MIRROR = { x: 0.868, y: 0.936, z: 0.985 }, EDGE = 0.022, NOSE = 0.112;
const SHELL = (n) => [[0.088, -0.010, 0.007, n], [0.060, 0.029, 0.012, n], [-0.050, 0.034, 0.014, n], [-0.082, 0.012, 0.010, n], [-0.066, -0.025, 0.012, n], [0.050, -0.034, 0.014, n]];
// fine: 2 everything, 1 light, 0 lightest
export function buildMirrors({ shell, gloss, carbon, mirror, indicator }, fine) {
  const { x, y, z } = MIRROR, yaw = 0.13, X = V(Math.cos(yaw), 0, -Math.sin(yaw)), Y = V(0, -1, 0), B = V(-Math.sin(yaw), 0, -Math.cos(yaw));
  const at = (d, a = 0, b = 0) => V(x, y, z).addScaledVector(B, d).addScaledVector(X, a).addScaledVector(Y, b);
  const sect = rounded(SHELL([0, 1, 5][fine]));
  // From the nose, which lies low and a little inwards, to the rim
  const size = (u) => Math.max(0.03, (1 - (1 - u) ** 1.9) ** 0.72), way = (u) => lerp(-NOSE, EDGE, u);
  const ring = (d, s, r = s, off = 0) => ({ o: at(d, -0.012 * off, 0.010 * off), x: X, y: Y, sx: s, sy: r });
  loft(shell, sect, range(0, 1, [3, 5, 14][fine]).map((t) => { const u = 1 - Math.cos((t * Math.PI) / 2); return ring(way(u), size(u), size(u), 1 - size(u)); }), { caps: false, ao: 0.95 });
  // A thin dark rim round the sunk glass
  loft(gloss, sect, (fine > 1 ? [[EDGE, 1], [EDGE + 0.003, 0.990, 0.98], [EDGE + 0.003, 0.945, 0.89], [EDGE - 0.008, 0.930, 0.87]] : [[EDGE, 1], [EDGE - 0.003, 0.93, 0.87]]).map((r) => ring(...r)), { caps: false });
  // Convex, turned up a little so that the horizon crosses it
  const W = 0.080, H = 0.030, glass = (a, b, ao = 1) => { const p = at(EDGE - 0.004, a, b), n = V(-0.10 + 0.11 * (a / W), 0.055 - 0.115 * (b / H) + 0.022 * (a / W), -1).normalize(); return mirror.vert(p.x, p.y, p.z, n.x, n.y, n.z, 0, 0, ao); };
  if (fine) {
    const mid = glass(0, 0), edge = sect.map(([a, b]) => glass(a * 0.94, b * 0.88));
    edge.forEach((v, k) => mirror.tri(mid, v, edge[(k + 1) % edge.length]));
  } else {
    // Four bands: sky, haze, road; the shader of lite goes by the last number
    const row = (b, l, r, ao) => [glass(l, b, ao), glass(r, b, ao)];
    const rows = [row(-0.026, -0.058, 0.046, 1), row(-0.016, -0.066, 0.070, 0.80), row(0.004, -0.074, 0.072, 0.55), row(0.004, -0.074, 0.072, 0.45), row(0.018, -0.066, 0.062, 0.20), row(0.028, -0.048, 0.052, 0)];
    for (const k of [0, 1, 3, 4]) mirror.quad(rows[k][0], rows[k][1], rows[k + 1][1], rows[k + 1][0]);
  }
  // Repeater along the outer ridge
  if (fine > 1) tube(indicator, range(0.30, 0.94, 10).map((u) => at(way(u), 0.0865 * size(u) - 0.012 * (1 - size(u)), -0.010 * size(u) + 0.010 * (1 - size(u)))), 0.0026, 6);
  const knife = fine > 1 ? [[0.031, 0], [0.022, 0.0019], [0.006, 0.0027], [-0.014, 0.0022], [-0.031, 0], [-0.014, -0.0022], [0.006, -0.0027], [0.022, -0.0019]] : [[0.031, 0], [0, 0.0028], [-0.031, 0], [0, -0.0028]];
  loft(carbon, knife, range(0, 1, [1, 3, 8][fine]).map((t) => ({ o: V(lerp(0.798, 0.852, t), lerp(0.834, 0.908, t), z + lerp(0.046, 0.024, t)), x: V(0, 0, 1), y: V(0.80, -0.60, 0), sx: lerp(1.25, 0.80, t), sy: 1 })), { caps: false });
}

export function buildBadges(badge) {
  buildBadge(badge, [10, 8], onBonnet(shape, 0.040, 2.268, 2.196), BADGE.mark);
}

// ---------------------------------------------------------------- exhausts
export const EXHAUST = { x: PIPE.x, y: PIPE.y, z: -2.243 };
export function buildExhaust({ titanium, black, gloss }, fine = true) {
  const { x, y, z } = EXHAUST, X = V(1, 0, 0), Y = V(0, -1, 0), n = fine ? 40 : 14;
  const oval = superellipse(n, PIPE.w - 0.012, PIPE.h - 0.012, 2.6);
  const at = (d, w, h = w) => ({ o: V(x, y, z + d), x: X, y: Y, sx: w, sy: h });
  loft(titanium, oval, fine ? [at(0.16, 0.95), at(0.03, 1), at(0.004, 1), at(0.001, 0.992, 0.985), at(0, 0.975, 0.95), at(0.0008, 0.955, 0.915), at(0.005, 0.945, 0.895), at(0.045, 0.935, 0.875)] : [at(0.06, 1), at(0.001, 1), at(0, 0.93, 0.88), at(0.03, 0.92, 0.86)], { caps: false, uvScale: 3.4 });
  loft(black, oval, [at(0.044, 0.935, 0.875), at(0.12, 0.90, 0.82)], { caps: false, ao: 0.2 });
  const mid = black.vert(x, y, z + 0.118, 0, 0, -1, 0, 0, 0.04), rim = oval.map(([a, b]) => black.vert(x + a * 0.92, y - b * 0.85, z + 0.118, 0, 0, -1, 0, 0, 0.04));
  rim.forEach((a, k) => black.tri(mid, a, rim[(k + 1) % n]));
  if (!fine) return;
  // Dark collar in the board, and the wall that splits the flow inside
  const collar = superellipse(n, PIPE.w + 0.007, PIPE.h + 0.007, 2.6);
  loft(gloss, collar, [at(0.034, 1), at(0.026, 1), at(0.023, 0.975, 0.95), at(0.024, 0.925, 0.85), at(0.05, 0.92, 0.84)], { caps: false });
  loft(titanium, rectSection(0.004, 2 * (PIPE.h - 0.012) * 0.86), [0.020, 0.11].map((d) => ({ o: V(x, y, z + d), x: X, y: Y })), { hard: true, ao: 0.6 });
}

// ---------------------------------------------------------------- filler caps
// Bare metal, sunk into a round hole in each haunch
export function buildFiller({ brushed, black, darkMetal }, q = 1) {
  const p = CAP.at, x = V(p.nx, p.ny, p.nz), z = V().crossVectors(x, V(0, 1, 0)).normalize();
  const m = new THREE.Matrix4().makeBasis(x, V().crossVectors(z, x), z).setPosition(p.x - p.nx * 0.004, p.y - p.ny * 0.004, p.z - p.nz * 0.004), g = new Part(), n = Math.round(44 * q);
  lathe(g, [[-0.020, 0.0385], [-0.0055, 0.0385], [-0.0035, 0.0368], [-0.0035, 0.0305], [-0.0050, 0.0290]], n, { crease: 0.5 });
  lathe(g, [[-0.012, 0.0280], [-0.0030, 0.0280], [-0.0012, 0.0262], [-0.0012, 0.0200], [-0.0040, 0.0180], [-0.0040, 0.0005]], n, { crease: 0.5 });
  // The bar one takes hold of
  loft(g, rectSection(0.008, 0.0085, 0.0025, 2), [-0.0190, -0.0170, 0.0170, 0.0190].map((a, k) => ({ o: V(-0.0010, 0, a), x: V(1, 0, 0), y: V(0, 1, 0), sx: k % 3 ? 1 : 0.7, sy: k % 3 ? 1 : 0.7 })));
  transformInto(brushed, g, m);
  const dark = new Part();
  lathe(dark, [[-0.018, 0.047], [-0.018, 0.030]], n, { ao: 0.2 });
  transformInto(black, dark, m);
  if (q === 1) for (let k = 0; k < 6; k++) {
    const s = new Part(), a = (k + 0.5) * Math.PI / 3;
    lathe(s, [[-0.0036, 0.0024], [-0.0022, 0.0022], [-0.0026, 0.0003]], 8);
    transformInto(darkMetal, s, m.clone().multiply(new THREE.Matrix4().setPosition(0, Math.cos(a) * 0.0337, Math.sin(a) * 0.0337)));
  }
}

// ---------------------------------------------------------------- engine cover
// A spine grows out of the roof, runs down the middle and fades before the lip of the tail
const crown = (z) => Math.max(canopyAt(0, z, pt()).y, z < -1.6 ? topY(0, z) : 0);
export function buildSpine(shell, n = 60) {
  const section = n < 8 ? [[1, -0.30], [0.55, 0.95], [-0.55, 0.95], [-1, -0.30]] : [[1, -0.30], [0.80, 0.30], [0.60, 0.86], [0.46, 0.99], [0.30, 1], [-0.30, 1], [-0.46, 0.99], [-0.60, 0.86], [-0.80, 0.30], [-1, -0.30]];
  const frames = range(-2.050, 0.02, n).map((z) => {
    const t = smoothstep(0.02, -0.42, z) * smoothstep(-2.05, -1.66, z);
    const y = (crown(z + 0.03) + crown(z) * 2 + crown(z - 0.03)) / 4;
    return { o: V(0, y - 0.004, z), x: V(1, 0, 0), y: V(0, 1, 0), sx: lerp(0.075, 0.038, smoothstep(-0.2, -1.9, z)), sy: 0.0005 + 0.021 * t };
  });
  loft(shell, section, frames, { caps: false });
}
// Behind each slot of the cover a lip and two slats; below them the dark bay with a red
// cam cover on each side
export function buildPorts({ black, darkMetal, wrinkle, shell }, q = 1) {
  new Sheet(canopyAt, range(0, 3, 8), range(-0.44, -1.74, 13)).panel([], black, { offset: -0.085, edges: false, ao: 0.12 });
  const on = (x, z, d) => { let a = 0, b = 3; const p = pt(); for (let k = 0; k < 22; k++) { const m = (a + b) / 2; if (canopyAt(m, z, p).x < x) a = m; else b = m; } return [p.x - p.nx * d, p.y - p.ny * d, p.z - p.nz * d]; };
  loft(wrinkle, rectSection(0.105, 0.05, 0.016, q < 1 ? 1 : 3), range(-0.56, -1.50, 6).map((z) => { const [x, y] = on(lerp(0.235, 0.125, (-0.56 - z) / 0.94), z, 0.066); return { o: V(x, y, z), x: V(-1, 0.25, 0).normalize(), y: V(0.25, 1, 0).normalize() }; }), { ao: 0.8 });
  for (const [a, b, c, d] of PORTS) {
    const n = Math.max(3, Math.round(10 * q)), rows = [];
    for (const f of range(0, 1, n)) {
      const x = lerp(a[0] - 0.004, b[0] + 0.004, f), z1 = lerp(d[1], c[1], f);
      // A lip that stands up behind the slot and catches the air
      const up = smoothstep(0, 0.18, f) * smoothstep(1, 0.82, f), top = (h) => h * up + 0.0012 * (1 - up);
      rows.push([[z1 + 0.012, 0.030], [z1 + 0.004, 0.006], [z1 + 0.001, top(-0.0035)], [z1 - 0.004, top(-0.0065)], [z1 - 0.012, top(-0.0050)], [z1 - 0.034, 0.0012]].map(([z, h]) => on(x, z, h)));
    }
    skin(shell, rows, { closed: false, caps: false, ao: (p, t, k) => (k < 0.3 ? 0.1 : 1) });
    // Two slats across it
    for (const f of [0.36, 0.70]) skin(darkMetal, range(0, 1, n).map((t) => { const x = lerp(a[0] - 0.008, b[0] + 0.008, t), z = lerp(lerp(a[1], b[1], t), lerp(d[1], c[1], t), f); return [on(x, z + 0.010, 0.022), on(x, z - 0.004, 0.006), on(x, z - 0.007, 0.007)]; }), { closed: false, caps: false, ao: 0.8 });
  }
}

// ---------------------------------------------------------------- the lip of the tail
// Flush with the end of the deck at rest; lift and tilt go from 0 to 1. Without its
// brackets for weak machines.
const TAIL_LIP = [0.9085, -2.150];
const SLOPE = 0.10;
export function moveLip(bones, lift, tilt) {
  bones[BONE.wing].makeRotationX(0.10 * lift + 0.26 * tilt).setPosition(0, TAIL_LIP[0] + 0.040 * lift, TAIL_LIP[1]);
}
export function buildLip({ shell, satin, darkMetal }, n = 40) {
  const p = pt(), edge = (x) => beltAt(5.35, beltV(5.35, { rearX: Math.max(Math.abs(x), 0.004) }), p), span = 0.705;
  // Its upper side sweeps up to the edge at the back; carbon below
  const top = [[-0.5, 0.55], [-0.5, 1.25], [-0.47, 1.45], [-0.42, 1.42], [-0.20, 0.82], [0.10, 0.48], [0.40, 0.36], [0.47, 0.28], [0.5, 0.05]], low = [[0.5, 0.05], [0.44, -0.35], [-0.44, -0.35], [-0.5, 0.10], [-0.5, 0.55], [0, 0.10]];
  const frames = range(-span, span, n).map((x) => {
    const e = edge(x), tip = smoothstep(0.90, 1, Math.abs(x) / span), w = lerp(0.066, 0.030, tip);
    // It lies on the deck, which rises a little to its end
    return { o: V(x, e.y + 0.0045 - SLOPE * w / 2 - TAIL_LIP[0], e.z + 0.004 + w / 2 - TAIL_LIP[1]), x: V(0, -SLOPE, 1).normalize(), y: V(0, 1, SLOPE).normalize(), sx: w, sy: 0.0085 * (1 - 0.45 * tip) };
  });
  skin(shell, frames.map(({ o, sx, sy }) => top.map(([a, b]) => [o.x, o.y + b * sy - SLOPE * a * sx, o.z + a * sx])), { closed: false, caps: false });
  loft(satin, low, frames, { hard: true });
  if (darkMetal) for (const s of [-1, 1]) for (const x of [0.22, 0.52]) loft(darkMetal, rectSection(0.020, 0.007, 0.002, 1), [-0.062, -0.008].map((y) => ({ o: V(s * x, y, -0.012), x: V(0, 0, 1), y: V(1, 0, 0) })), { hard: true });
}
