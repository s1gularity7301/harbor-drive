// Pieces that every car has: door mirrors, wipers, number plate, badges and the small
// print, the shadow under the car. `shape` is what createShape (shape.js) returns.
import * as THREE from 'three';
import { lerp, smoothstep } from '../../core/math.js';
import { canvas, texture } from '../materials.js';
import { drawGust } from './emblem.js';
import { box, loft, place, rectSection, tube } from './mesher.js';
import { pt } from './shape.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const superellipse = (n, w, h, e = 2.6) => Array.from({ length: n }, (_, k) => {
  const t = (k / n) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
  return [Math.sign(c) * Math.abs(c) ** (2 / e) * w, Math.sign(s) * Math.abs(s) ** (2 / e) * h];
});

// ---------------------------------------------------------------- mirrors
// at: { x, y, z } middle of the glass; w, h: half its shell; arm: from and to, [x, y] at the
// body and under the shell; back: how far behind the mirror the arm starts.
// fine: 2 everything, 1 light, 0 lightest (shell and glass colour only)
export function buildMirrors({ paint, gloss, carbon, mirror, indicator }, fine, { x, y, z, w = 0.108, h = 0.059, arm: [from, to], back = 0 }) {
  const yaw = 0.13, wide = w / 0.108, tall = h / 0.059, K = [3, 5, 16][fine], N = [8, 14, 36][fine];
  const X = V(Math.cos(yaw), 0, -Math.sin(yaw)), Y = V(0, -1, 0), Zb = V(-Math.sin(yaw), 0, -Math.cos(yaw));
  const at = (d, dx = 0, dy = 0) => V(x, y, z).addScaledVector(Zb, d).addScaledVector(X, dx).addScaledVector(Y, dy);
  const shell = [];
  for (let k = 0; k <= K; k++) {
    const u = 1 - Math.cos((k / K) * Math.PI / 2), s = (1 - (1 - u) ** 2.2) ** 0.52;
    shell.push({ o: at(lerp(-0.082, 0.028, u), 0.010 * (1 - s), 0.010 * (1 - s)), x: X, y: Y, sx: Math.max(s, 0.02), sy: Math.max(s, 0.02) });
  }
  const sect = superellipse(N, w, h);
  // The painted shell ends in a black 12 mm rim, then a gap and the glass
  const rim = (part, list) => loft(part, sect, list.map(([d, s, r = s]) => ({ o: at(d), x: X, y: Y, sx: s, sy: r })), { caps: false });
  loft(paint, sect, shell, { caps: false, ao: 0.95 });
  if (fine) {
    rim(gloss, fine > 1 ? [[0.028, 1], [0.033, 0.994], [0.036, 0.975, 0.96], [0.036, 0.905, 0.84], [0.034, 0.893, 0.815]] : [[0.028, 1], [0.036, 0.975, 0.96], [0.034, 0.893, 0.815]]);
    rim(gloss, [[0.034, 0.893, 0.815], [0.022, 0.880, 0.795]]);
  } else rim(carbon, [[0.028, 1], [0.031, 0.89, 0.80]]);
  // Convex glass, turned up a little so that the horizon crosses it, seen from behind the
  // car as from the seat, and a little askew. a: outwards, b: down
  const W = (fine ? 0.0958 : 0.101) * wide, H = (fine ? 0.0480 : 0.052) * tall, c = at(fine ? 0.0275 : 0.0285);
  const glass = (a, b, ao = 1) => {
    const p = c.clone().addScaledVector(X, a).addScaledVector(Y, b), n = V(-0.10 + 0.11 * (a / W), 0.055 - 0.115 * (b / H) + 0.022 * (a / W), -1).normalize();
    return mirror.vert(p.x, p.y, p.z, n.x, n.y, n.z, 0, 0, ao);
  };
  if (fine) {
    const mid = glass(0, 0), ring = superellipse(N, W, H).map(([a, b]) => glass(a, b));
    ring.forEach((a, k) => mirror.tri(mid, a, ring[(k + 1) % ring.length]));
  } else {
    // Four bands: sky, haze, road, and what the shader makes of them goes by the last number
    const row = (b, w, ao, lean = 0) => [glass(-w * W, (b + lean) * H, ao), glass(w * W, (b - lean) * H, ao)];
    const rows = [row(-1, 0.72, 1), row(-0.55, 0.97, 0.80), row(0.14, 1, 0.55, 0.05), row(0.14, 1, 0.45, 0.05), row(0.6, 0.95, 0.20), row(1, 0.70, 0)];
    for (const k of [0, 1, 3, 4]) mirror.quad(rows[k][0], rows[k][1], rows[k + 1][1], rows[k + 1][0]);
  }
  const J = [2, 4, 10][fine];
  if (fine > 1) {
    // Repeater let into the leading edge
    const rep = [];
    for (let k = 0; k <= 10; k++) {
      const a = lerp(0.005, 0.092 * wide, k / 10), u = Math.min(1, Math.abs(a) / (0.102 * wide));
      rep.push(at(-0.082 + 0.110 * (1 - Math.sqrt(Math.max(0, 1 - u ** 2.3))) - 0.0005, a + 0.002, 0.006));
    }
    tube(indicator, rep, 0.0032, 6);
  }
  // Arm from the door shoulder: a slim aerofoil
  const arm = [];
  for (let k = 0; k <= J; k++) {
    const t = k / J, e = smoothstep(0, 1, t);
    arm.push({ o: V(lerp(from[0], to[0], t), lerp(from[1], to[1], e), z + 0.012 - 0.02 * t - back * (1 - t)), x: V(0, 0, 1), y: V(lerp(0.9, 0.35, t), -0.5, 0).normalize(), sx: lerp(1.25, 0.9, t), sy: lerp(1.3, 1, t) });
  }
  loft(carbon, fine < 2 ? [[0.034, 0], [0, 0.0066], [-0.036, 0], [0, -0.0066]] : [[0.034, 0], [0.026, 0.0048], [0.008, 0.0066], [-0.018, 0.0042], [-0.036, 0], [-0.018, -0.0042], [0.008, -0.0066], [0.026, -0.0048]], arm, { caps: false });
}

// ---------------------------------------------------------------- wipers
const onScreen = ({ canopyAt }, x, z, lift, o = pt()) => {
  let lo = 0, hi = 6;
  for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (canopyAt(m, z, o).x < Math.abs(x)) lo = m; else hi = m; }
  const s = x < 0 ? -1 : 1;
  return V(s * (o.x + o.nx * lift), o.y + o.ny * lift, o.z + o.nz * lift);
};
const screenBase = (shape, x) => { // z where the glass meets the cowl
  let lo = 0.5, hi = 1.3;
  for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (onScreen(shape, x, m, 0).y > shape.topY(x, m)) lo = m; else hi = m; }
  return lo;
};
// sweeps: [pivot, from, to], places across the car (x)
export function buildWipers(full, shape, sweeps = [[0.40, 0.60, 0.02], [-0.22, -0.02, -0.58]]) {
  const { topY } = shape;
  for (const [pivot, from, to] of sweeps) {
    const pts = [], n = 18;
    for (let k = 0; k <= n; k++) {
      const x = lerp(from, to, k / n);
      pts.push(onScreen(shape, x, screenBase(shape, x) - 0.050 - 0.030 * (k / n), 0.007));
    }
    loft(full.rubber, rectSection(0.0045, 0.012), pts.map((o, k) => frame(pts, k)), { hard: true });
    const arm = [], base = V(pivot, topY(pivot, screenBase(shape, pivot) + 0.03) - 0.012, screenBase(shape, pivot) + 0.028);
    for (let k = 0; k <= 10; k++) {
      const t = k / 10, x = lerp(pivot, lerp(from, to, 0.52), t);
      const q = onScreen(shape, x, screenBase(shape, x) - 0.045 * t, 0.020 + 0.010 * Math.sin(t * Math.PI));
      arm.push(t < 0.12 ? base.clone().lerp(q, t / 0.12) : q);
    }
    loft(full.gloss, rectSection(0.013, 0.007, 0.002, 1), arm.map((o, k) => frame(arm, k)), {});
    tube(full.gloss, [base.clone().add(V(0, -0.012, 0)), base.clone().add(V(0, 0.012, 0))], 0.013, 14, { up: V(0, 0, 1) });
  }
}
function frame(pts, k) {
  const t = V().subVectors(pts[Math.min(k + 1, pts.length - 1)], pts[Math.max(k - 1, 0)]).normalize();
  const up = V(0, 0.93, 0.36), x = V().crossVectors(up, t).normalize();
  return { o: pts[k], x, y: V().crossVectors(t, x) };
}

// ---------------------------------------------------------------- number plates
export const drawPlate = (g, w, h) => {
  g.fillStyle = '#f3f4ef';
  g.fillRect(0, 0, w, h);
  g.strokeStyle = 'rgba(0,0,0,.16)';
  g.lineWidth = 6;
  g.strokeRect(9, 9, w - 18, h - 18);
  g.fillStyle = '#0d5a3a';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const jp = '"Yu Gothic UI","Meiryo","MS Gothic",sans-serif';
  g.font = `700 66px ${jp}`;
  g.fillText('潮凪', 178, 58);
  g.font = '700 70px "Arial Narrow",Arial,sans-serif';
  g.fillText('330', 312, 60);
  g.font = `700 60px ${jp}`;
  g.fillText('る', 46, 168);
  g.font = '700 150px "Arial Narrow",Arial,sans-serif';
  g.save();
  g.translate(292, 172);
  g.scale(1.02, 1);
  g.fillText('80-31', 0, 0);
  g.restore();
  for (const x of [96, 416]) {
    g.fillStyle = '#8d9290';
    g.beginPath();
    g.arc(x, 36, 11, 0, 7);
    g.fill();
  }
};
// The rear plate, 330 by 165 mm, in its thin frame
export function buildPlate(plate, holder, { x = 0, y, z, w = 0.330, h = 0.165, tilt = 0.06 }) {
  const m = place(x, y, z, tilt, Math.PI, 0), n = V(0, 0, 1).transformDirection(m);
  const ids = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => {
    const p = V((a * w) / 2, (b * h) / 2, 0.0045).applyMatrix4(m);
    return plate.vert(p.x, p.y, p.z, n.x, n.y, n.z, (a + 1) / 2, (b + 1) / 2);
  });
  plate.quad(...ids);
  box(holder, w + 0.014, h + 0.014, 0.008, m, 0.002);
}

// ---------------------------------------------------------------- badges
// KAZE, drawn as strokes so it matches nobody's typeface
export function drawName(g) {
  g.lineWidth = 20;
  g.lineCap = 'butt';
  g.lineJoin = 'miter';
  const L = (pts) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
  L([[60, 0], [60, 120]]); L([[170, 0], [84, 60], [170, 120]]);
  L([[290, 120], [350, 6], [410, 120]]);
  L([[530, 10], [644, 10], [540, 110], [656, 110]]);
  L([[886, 10], [776, 10], [776, 110], [886, 110]]); L([[776, 60], [868, 60]]);
}
const DECAL = { plate: [0, 516, 512, 256], label: [528, 520, 480, 64] };
// From 0 to 1 across one of those pieces to places in the whole picture
export const decalUv = (part, name) => {
  const [x, y, w, h] = DECAL[name], { t } = part;
  for (let k = 0; k < t.length; k += 2) { t[k] = (x + 2 + t[k] * (w - 4)) / 1024; t[k + 1] = 1 - (y + 2 + (1 - t[k + 1]) * (h - 4)) / 1024; }
  return part;
};
// model: the name of the car, as written on its tail
export function decalTexture(model) {
  // All small print of the car: nose and tail badges above; number plate and the lettering
  // of the brake calipers below. Clear parts are white too, or edges would turn dark.
  const t = texture(canvas(1024, 1024, (g) => {
    g.fillStyle = 'rgba(255,255,255,.005)';
    g.fillRect(0, 0, 1024, 512);
    g.save();
    g.translate(DECAL.plate[0], DECAL.plate[1]);
    drawPlate(g, 512, 256);
    g.restore();
    g.save();
    g.beginPath(); g.rect(...DECAL.label); g.clip();
    g.fillStyle = 'rgba(10,10,10,.005)';
    g.fillRect(...DECAL.label);
    g.fillStyle = '#0a0a0a';
    g.font = '900 52px Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.translate(DECAL.label[0] + 240, DECAL.label[1] + 34);
    g.scale(1.6, 1);
    g.fillText('K A Z E', 0, 0);
    g.restore();
    g.fillStyle = '#fff';
    g.strokeStyle = '#fff';
    g.lineCap = 'round';
    drawGust(g, 128, 128, 112);
    g.save();
    g.translate(0, 330);
    drawName(g);
    g.restore();
    // Model name
    g.font = 'italic 700 92px Arial, sans-serif';
    g.fillText(model, 330, 160);
  }), { srgb: true, aniso: 16 });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// Pieces of that sheet laid on the skin: the maker's mark on the bonnet and lettering on
// the tail, in the row `row` between two heights.
export const BADGE = { mark: [8, 20, 248, 236], maker: [36, 320, 910, 460], model: (letters) => [326, 88, 334 + letters * 59, 170] };
export function buildBadge(badge, [nx, ny], at, [x0, y0, x1, y1]) {
  const ids = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const p = at(i / nx, j / ny), u = lerp(x0, x1, i / nx) / 1024, v = 1 - lerp(y1, y0, j / ny) / 1024;
    ids.push(badge.vert(p.x + p.nx * 0.0012, p.y + p.ny * 0.0012, p.z + p.nz * 0.0012, p.nx, p.ny, p.nz, u, v));
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const o = j * (nx + 1) + i;
    badge.quad(ids[o], ids[o + 1], ids[o + nx + 2], ids[o + nx + 1]);
  }
}
export const onBonnet = ({ topAt }, half, z0, z1) => (a, b) => {
  const x = lerp(-half, half, a), p = topAt(Math.abs(x), lerp(z0, z1, b), pt());
  if (x < 0) { p.x = x; p.nx = -p.nx; }
  return p;
};
export const onTail = ({ beltAt, beltV }, cx, half, y0, y1, row = 5.4) => (a, b) => {
  const x = cx + lerp(half, -half, a), y = lerp(y0, y1, b), v = beltV(row, { rearX: Math.abs(x) }), p = pt();
  let lo = row - 1.9, hi = row + 1.6;
  for (let k = 0; k < 20; k++) { const m = (lo + hi) / 2; if (beltAt(m, v, p).y > y) lo = m; else hi = m; }
  if (x < 0) { p.x = -p.x; p.nx = -p.nx; }
  return p;
};

// ---------------------------------------------------------------- contact shadow
const shadowPicture = (wheelbase) => {
  const wz = Math.round((wheelbase / 2) * 512 / 5.4);
  const tex = texture(canvas(256, 512, (g, w, h) => {
    g.fillStyle = '#000';
    const blot = (x, y, rx, ry, blur, a) => {
      g.filter = `blur(${blur}px)`;
      g.globalAlpha = a;
      g.beginPath();
      g.roundRect(x - rx, y - ry, rx * 2, ry * 2, Math.min(rx, ry) * 0.6);
      g.fill();
    };
    // 2.6 m by 5.4 m; the texture is about 1 px per cm
    blot(w / 2, h / 2 + 2, 84, 206, 15, 0.62);
    blot(w / 2, h / 2 + 2, 74, 190, 9, 0.45);
    for (const x of [-1, 1]) for (const y of [-1, 1]) {
      blot(w / 2 + x * 82, h / 2 + y * wz, 15, 22, 7, 0.55); // under each tyre
      blot(w / 2 + x * 82, h / 2 + y * wz, 13, 11, 3, 0.85);
    }
    g.filter = 'none';
    g.globalAlpha = 1;
  }));
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
};
export function contactShadow() {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 5.4).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: shadowPicture(2.66), color: 0x000000, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  mesh.name = 'contactShadow';
  mesh.renderOrder = -1;
  mesh.wear = ({ spec }) => { mesh.material.map.dispose(); mesh.material.map = shadowPicture(spec.wheelbase); };
  return mesh;
}
