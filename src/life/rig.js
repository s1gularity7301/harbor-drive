// Skeletons and the pose they are in. A pose is the hip position plus one
// orientation per bone, all in the figure's own axes (+z forward, +x left, y up,
// origin on the ground), so poses blend by mixing quaternions and no joint
// hierarchy has to be unwound.
import { clamp, smoothstep } from '../core/math.js';
import { BONES } from './batch.js';

export const B = {
  HIPS: 0, SPINE: 1, CHEST: 2, NECK: 3, HEAD: 4,
  CLAV: 5, ARM: 6, FORE: 7, HAND: 8, // left; right side is +4
  THIGH: 13, SHIN: 14, FOOT: 15, TOE: 16, // left; right side is +4
};
export const HUMAN_BONES = 21;
const PARENT = [0, 0, 1, 2, 3, 2, 5, 6, 7, 2, 9, 10, 11, 0, 13, 14, 15, 0, 17, 18, 19];
export const SPREAD = 0.34; // arms hang this far from the body in the modelled pose, radians
const sinS = Math.sin(SPREAD), cosS = Math.cos(SPREAD);

export function createRig({ height = 1.7, shoulder = 0.176, hip = 0.09, head = 0.225, legs = 0.52, bulk = 1 } = {}) {
  const k = height / 1.7;
  const y = {
    ankle: 0.078 * k, hip: legs * height, crown: height,
    chin: height - head, eye: height - head * 0.5,
  };
  y.knee = y.ankle + (y.hip - y.ankle) * 0.485;
  y.neck = y.chin - 0.05 * k;
  y.shoulder = y.neck - 0.066 * k;
  const trunk = y.neck - y.hip;
  y.spine = y.hip + trunk * 0.2;
  y.chest = y.hip + trunk * 0.52;
  y.skull = y.chin + head * 0.16;
  const upper = 0.272 * k, fore = 0.238 * k, foot = 0.112 * k;
  const rest = new Float64Array(BONES * 3);
  const set = (b, x, yy, z) => { rest[b * 3] = x; rest[b * 3 + 1] = yy; rest[b * 3 + 2] = z; };
  set(B.HIPS, 0, y.hip + 0.03 * k, 0);
  set(B.SPINE, 0, y.spine, -0.012 * k);
  set(B.CHEST, 0, y.chest, -0.018 * k);
  set(B.NECK, 0, y.neck, -0.018 * k);
  set(B.HEAD, 0, y.skull, -0.006 * k);
  for (const [side, o] of [[1, 0], [-1, 4]]) {
    set(B.CLAV + o, side * 0.03 * k, y.shoulder + 0.03 * k, -0.01 * k);
    set(B.ARM + o, side * shoulder, y.shoulder, -0.014 * k);
    set(B.FORE + o, side * (shoulder + upper * sinS), y.shoulder - upper * cosS, -0.014 * k);
    set(B.HAND + o, side * (shoulder + (upper + fore) * sinS), y.shoulder - (upper + fore) * cosS, -0.014 * k);
    set(B.THIGH + o, side * hip, y.hip, 0);
    set(B.SHIN + o, side * hip, y.knee, 0.006 * k);
    set(B.FOOT + o, side * hip, y.ankle, -0.012 * k);
    set(B.TOE + o, side * hip, 0.018 * k, -0.012 * k + foot);
  }
  return {
    height, k, y, rest, shoulder, hip, head, upper, fore, foot, bulk,
    thigh: Math.hypot(y.hip - y.knee, 0.006 * k), shin: Math.hypot(y.knee - y.ankle, 0.018 * k),
    heel: 0.052 * k, armDir: [sinS, -cosS, 0],
  };
}

export const createPose = () => {
  const p = new Float64Array(3 + BONES * 4);
  for (let b = 0; b < BONES; b++) p[3 + b * 4 + 3] = 1;
  return p;
};

export function mixPose(out, a, b, t) {
  for (let i = 0; i < 3; i++) out[i] = a[i] + (b[i] - a[i]) * t;
  for (let o = 3; o < out.length; o += 4) {
    const s = a[o] * b[o] + a[o + 1] * b[o + 1] + a[o + 2] * b[o + 2] + a[o + 3] * b[o + 3] < 0 ? -t : t, r = 1 - t;
    const x = a[o] * r + b[o] * s, y = a[o + 1] * r + b[o + 1] * s, z = a[o + 2] * r + b[o + 2] * s, w = a[o + 3] * r + b[o + 3] * s;
    const l = 1 / (Math.sqrt(x * x + y * y + z * z + w * w) || 1);
    out[o] = x * l; out[o + 1] = y * l; out[o + 2] = z * l; out[o + 3] = w * l;
  }
}

// ---- One figure at a time is posed through this shared workspace.
const P = new Float64Array(BONES * 3); // joint positions of the current pose
let pose = null, rig = null;

export function begin(target, skeleton) {
  pose = target;
  rig = skeleton;
}

// Orientation yaw * pitch * roll: pitch + leans forward, yaw + turns left,
// roll + tips to the right.
export function turn(bone, pitch, yaw = 0, roll = 0) {
  const cp = Math.cos(pitch / 2), sp = Math.sin(pitch / 2), cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2);
  const cr = Math.cos(roll / 2), sr = Math.sin(roll / 2), o = 3 + bone * 4;
  const ax = cy * sp, ay = sy * cp, az = -sy * sp, aw = cy * cp;
  pose[o] = ax * cr + ay * sr;
  pose[o + 1] = ay * cr - ax * sr;
  pose[o + 2] = az * cr + aw * sr;
  pose[o + 3] = aw * cr - az * sr;
}

const v = new Float64Array(3);
function rotate(bone, x, y, z) {
  const o = 3 + bone * 4, qx = pose[o], qy = pose[o + 1], qz = pose[o + 2], qw = pose[o + 3];
  const tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x);
  v[0] = x + qw * tx + qy * tz - qz * ty;
  v[1] = y + qw * ty + qz * tx - qx * tz;
  v[2] = z + qw * tz + qx * ty - qy * tx;
}

// Position of a joint from its parent's position and orientation.
function place(bone) {
  const p = PARENT[bone] * 3, b = bone * 3, r = rig.rest;
  rotate(PARENT[bone], r[b] - r[p], r[b + 1] - r[p + 1], r[b + 2] - r[p + 2]);
  P[b] = P[p] + v[0]; P[b + 1] = P[p + 1] + v[1]; P[b + 2] = P[p + 2] + v[2];
}

export function hips(x, y, z, pitch = 0, yaw = 0, roll = 0) {
  pose[0] = P[0] = x;
  pose[1] = P[1] = y;
  pose[2] = P[2] = z;
  turn(B.HIPS, pitch, yaw, roll);
  place(B.THIGH);
  place(B.THIGH + 4);
}

// Spine and chest, absolute angles; call after hips and before the arms.
export function trunk(sp, sy, sr, cp, cy, cr) {
  turn(B.SPINE, sp, sy, sr);
  turn(B.CHEST, cp, cy, cr);
  place(B.SPINE);
  place(B.CHEST);
  place(B.NECK);
  shoulders(0, 0);
}

// Lift (+ up) of each shoulder in radians.
export function shoulders(left, right) {
  for (const [o, lift] of [[0, left], [4, -right]]) {
    const c = 3 + B.CHEST * 4, q = 3 + (B.CLAV + o) * 4, s = Math.sin(lift / 2), w = Math.cos(lift / 2);
    const x = pose[c], y = pose[c + 1], z = pose[c + 2], u = pose[c + 3];
    pose[q] = x * w + y * s; pose[q + 1] = y * w - x * s; pose[q + 2] = z * w + u * s; pose[q + 3] = u * w - z * s;
    place(B.CLAV + o);
    place(B.ARM + o);
  }
}

export function head(pitch, yaw, roll = 0, neckPitch = pitch * 0.5, neckYaw = yaw * 0.45) {
  turn(B.NECK, neckPitch, neckYaw, roll * 0.5);
  turn(B.HEAD, pitch, yaw, roll);
}

// Orientation that carries the rest frame (d0, forward) onto (d, f); f is squared up.
function aim(bone, d0x, d0y, d0z, dx, dy, dz, fx, fy, fz) {
  let k = fx * dx + fy * dy + fz * dz;
  fx -= k * dx; fy -= k * dy; fz -= k * dz;
  k = Math.sqrt(fx * fx + fy * fy + fz * fz);
  if (k < 1e-5) { fx = -dy; fy = dx; fz = 0; k = Math.sqrt(fx * fx + fy * fy) || 1; if (k === 1) { fx = 0; fy = 0; fz = 1; } }
  fx /= k; fy /= k; fz /= k;
  // Rest forward is +z made square to d0.
  let gx = -d0z * d0x, gy = -d0z * d0y, gz = 1 - d0z * d0z;
  k = 1 / Math.sqrt(gx * gx + gy * gy + gz * gz);
  gx *= k; gy *= k; gz *= k;
  const sx = dy * fz - dz * fy, sy = dz * fx - dx * fz, sz = dx * fy - dy * fx;
  const tx = d0y * gz - d0z * gy, ty = d0z * gx - d0x * gz, tz = d0x * gy - d0y * gx;
  const m00 = dx * d0x + fx * gx + sx * tx, m01 = dx * d0y + fx * gy + sx * ty, m02 = dx * d0z + fx * gz + sx * tz;
  const m10 = dy * d0x + fy * gx + sy * tx, m11 = dy * d0y + fy * gy + sy * ty, m12 = dy * d0z + fy * gz + sy * tz;
  const m20 = dz * d0x + fz * gx + sz * tx, m21 = dz * d0y + fz * gy + sz * ty, m22 = dz * d0z + fz * gz + sz * tz;
  const tr = m00 + m11 + m22, o = 3 + bone * 4;
  let x, y, z, w;
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; w = s / 4; x = (m21 - m12) / s; y = (m02 - m20) / s; z = (m10 - m01) / s; }
  else if (m00 > m11 && m00 > m22) { const s = Math.sqrt(1 + m00 - m11 - m22) * 2; w = (m21 - m12) / s; x = s / 4; y = (m01 + m10) / s; z = (m02 + m20) / s; }
  else if (m11 > m22) { const s = Math.sqrt(1 + m11 - m00 - m22) * 2; w = (m02 - m20) / s; x = (m01 + m10) / s; y = s / 4; z = (m12 + m21) / s; }
  else { const s = Math.sqrt(1 + m22 - m00 - m11) * 2; w = (m10 - m01) / s; x = (m02 + m20) / s; y = (m12 + m21) / s; z = s / 4; }
  pose[o] = x; pose[o + 1] = y; pose[o + 2] = z; pose[o + 3] = w;
}

// Leg with the ankle at a point; the knee points along `out` radians from ahead.
// pitch + points the toes down, bend + lifts them against the foot.
export function leg(side, ax, ay, az, pitch = 0, yaw = 0, out = 0, bend = 0) {
  const o = side > 0 ? 0 : 4, h = (B.THIGH + o) * 3, L1 = rig.thigh, L2 = rig.shin;
  let dx = ax - P[h], dy = ay - P[h + 1], dz = az - P[h + 2];
  let D = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
  dx /= D; dy /= D; dz /= D;
  D = clamp(D, Math.abs(L1 - L2) + 0.02, (L1 + L2) * 0.9985);
  const a = (L1 * L1 - L2 * L2 + D * D) / (2 * D), b = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  const t = yaw + side * out;
  let px = Math.sin(t), py = 0.15, pz = Math.cos(t);
  let k = px * dx + py * dy + pz * dz;
  px -= k * dx; py -= k * dy; pz -= k * dz;
  k = 1 / (Math.sqrt(px * px + py * py + pz * pz) || 1);
  px *= k; py *= k; pz *= k;
  const kx = dx * a + px * b, ky = dy * a + py * b, kz = dz * a + pz * b;
  const r = rig.rest, t0 = (B.THIGH + o) * 3, s0 = (B.SHIN + o) * 3, f0 = (B.FOOT + o) * 3;
  const i1 = 1 / L1, i2 = 1 / L2;
  aim(B.THIGH + o, 0, (r[s0 + 1] - r[t0 + 1]) * i1, (r[s0 + 2] - r[t0 + 2]) * i1, kx * i1, ky * i1, kz * i1, px, py, pz);
  aim(B.SHIN + o, 0, (r[f0 + 1] - r[s0 + 1]) * i2, (r[f0 + 2] - r[s0 + 2]) * i2,
    (dx * D - kx) * i2, (dy * D - ky) * i2, (dz * D - kz) * i2, px, py, pz);
  turn(B.FOOT + o, pitch, yaw);
  turn(B.TOE + o, pitch - bend, yaw);
}

// Arm from joint angles relative to the chest: swing + forward, out + away from
// the body, twist + brings the forearm across, roll turns the palm down.
export function arm(side, swing, out, elbow, twist = 0, roll = 0, wrist = 0) {
  const o = side > 0 ? 0 : 4;
  const so = Math.sin(out), co = Math.cos(out), ss = Math.sin(swing), cs = Math.cos(swing);
  const dx = side * so, dy = -co * cs, dz = co * ss;
  // Flexing direction: forward, turned inwards by twist.
  let fx = 0, fy = ss, fz = cs;
  let sx = dy * fz - dz * fy, sy = dz * fx - dx * fz, sz = dx * fy - dy * fx;
  const ct = Math.cos(twist), st = Math.sin(twist) * side;
  fx = fx * ct + sx * st; fy = fy * ct + sy * st; fz = fz * ct + sz * st;
  const ce = Math.cos(elbow), se = Math.sin(elbow);
  rotate(B.CHEST, dx, dy, dz);
  const ux = v[0], uy = v[1], uz = v[2];
  rotate(B.CHEST, fx, fy, fz);
  const gx = v[0], gy = v[1], gz = v[2];
  finishArm(o, side, ux, uy, uz, gx, gy, gz, ce, se, roll, wrist);
}

function finishArm(o, side, ux, uy, uz, gx, gy, gz, ce, se, roll, wrist) {
  const ex = ux * ce + gx * se, ey = uy * ce + gy * se, ez = uz * ce + gz * se;
  let hx = gx * ce - ux * se, hy = gy * ce - uy * se, hz = gz * ce - uz * se;
  aim(B.ARM + o, side * sinS, -cosS, 0, ux, uy, uz, gx, gy, gz);
  // The forearm takes half of the palm's turn.
  const spin = (angle) => {
    const c = Math.cos(angle), s = Math.sin(angle) * side;
    const cx = ey * hz - ez * hy, cy = ez * hx - ex * hz, cz = ex * hy - ey * hx;
    v[0] = hx * c + cx * s; v[1] = hy * c + cy * s; v[2] = hz * c + cz * s;
  };
  spin(roll * 0.5);
  aim(B.FORE + o, side * sinS, -cosS, 0, ex, ey, ez, v[0], v[1], v[2]);
  spin(roll);
  hx = v[0]; hy = v[1]; hz = v[2];
  // Wrist bends towards the palm (+), which faces inwards at rest.
  if (wrist) {
    const px = (ey * hz - ez * hy) * side, py = (ez * hx - ex * hz) * side, pz = (ex * hy - ey * hx) * side;
    const c = Math.cos(wrist), s = Math.sin(wrist);
    aim(B.HAND + o, side * sinS, -cosS, 0, ex * c + px * s, ey * c + py * s, ez * c + pz * s, hx, hy, hz);
  } else aim(B.HAND + o, side * sinS, -cosS, 0, ex, ey, ez, hx, hy, hz);
}

// Arm with the wrist at a point; the elbow is drawn towards the pole direction.
export function reach(side, x, y, z, px = side * 0.45, py = -1, pz = -0.35, roll = 0, wrist = 0) {
  const o = side > 0 ? 0 : 4, h = (B.ARM + o) * 3, L1 = rig.upper, L2 = rig.fore;
  let dx = x - P[h], dy = y - P[h + 1], dz = z - P[h + 2];
  let D = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6;
  dx /= D; dy /= D; dz /= D;
  D = clamp(D, 0.09, (L1 + L2) * 0.998);
  const a = (L1 * L1 - L2 * L2 + D * D) / (2 * D), b = Math.sqrt(Math.max(1e-8, L1 * L1 - a * a));
  let k = px * dx + py * dy + pz * dz;
  px -= k * dx; py -= k * dy; pz -= k * dz;
  k = 1 / (Math.sqrt(px * px + py * py + pz * pz) || 1);
  px *= k; py *= k; pz *= k;
  const ux = (dx * a + px * b) / L1, uy = (dy * a + py * b) / L1, uz = (dz * a + pz * b) / L1;
  const ex = (dx * D - dx * a - px * b) / L2, ey = (dy * D - dy * a - py * b) / L2, ez = (dz * D - dz * a - pz * b) / L2;
  const ce = clamp(ux * ex + uy * ey + uz * ez, -1, 1), se = Math.sqrt(1 - ce * ce);
  let gx = ex - ux * ce, gy = ey - uy * ce, gz = ez - uz * ce;
  k = Math.sqrt(gx * gx + gy * gy + gz * gz);
  if (k < 1e-4) { gx = -px; gy = -py; gz = -pz; } else { gx /= k; gy /= k; gz /= k; }
  finishArm(o, side, ux, uy, uz, gx, gy, gz, ce, se, roll, wrist);
}

// Metres covered by one full cycle (two steps) at a speed.
export function strideOf(skeleton, speed, factor = 1) {
  const s = skeleton.thigh + skeleton.shin;
  const walk = 1.66 * s * Math.pow(Math.max(0.15, speed) / 1.35, 0.52) * factor;
  const run = (1.35 + 0.33 * speed) * (s / 0.8) * factor;
  const r = smoothstep(1.9, 2.5, speed);
  return walk + (run - walk) * r;
}

// Walking and running in any direction (dx, dz) of the figure's own axes. The
// phase advances with the distance covered, and a planted foot moves back at
// exactly that rate, turning over its heel and ball, so it never slides.
export function gait(phase, speed, dx, dz, style) {
  const r = smoothstep(1.9, 2.5, speed), k = rig.k, c = strideOf(rig, speed, style.stride);
  const duty = 0.62 - 0.26 * r, travel = c * duty, ahead = 0.4 + 0.02 * r;
  const forward = dz, eager = Math.min(1, speed / 1.2);
  const L = rig.thigh + rig.shin, a0 = rig.y.ankle;
  const lead = Math.max(0, travel * ahead - 0.03 * k);
  const low = Math.min(rig.rest[1] - 0.01 * k - 0.03 * r, a0 + 0.012 * k + Math.sqrt(Math.max(0.2, L * L * 0.988 - lead * lead)) + rig.rest[1] - rig.y.hip);
  const w = phase * Math.PI * 2, mid = duty * 0.5 * Math.PI * 2;
  const bob = (1 - r) * 0.013 * k * (1 - Math.cos(2 * w)) * eager + r * 0.035 * k * (1 - Math.cos(2 * (w - mid)));
  const sway = Math.cos(w - mid) * (0.017 - 0.008 * r) * k;
  const swing = style.swing ?? 1, stoop = style.stoop ?? 0, hipSway = style.sway ?? 1;
  const yaw = -0.10 * Math.cos(w) * eager * forward, roll = 0.035 * hipSway * Math.cos(w - mid) * eager;
  hips(sway, low + bob - stoop * 0.05 * k, -0.01 * k + r * 0.02, 0.03 + 0.10 * r + stoop * 0.25, yaw, roll);
  const lean = 0.02 + r * 0.16 * forward + stoop * 0.55;
  trunk(lean, yaw * 0.2, -roll * 0.5, lean + 0.02 + stoop * 0.25, -yaw * (0.8 + 0.6 * r), -roll * 0.7);
  for (let s = 0; s < 2; s++) {
    const side = s === 0 ? 1 : -1;
    let ph = phase + s * 0.5;
    ph -= Math.floor(ph);
    const strike = -0.33 * (1 - r * 0.7) * eager * forward, lift = (0.72 + 0.25 * r) * eager * (0.35 + 0.65 * Math.max(0, forward));
    let pitch, along, y, bend = 0;
    if (ph < duty) {
      const u = ph / duty;
      const heel = 1 - smoothstep(0, 0.2, u), toe = smoothstep(0.55, 1, u);
      pitch = strike * heel + lift * toe * toe;
      along = travel * (ahead - u);
      const p = footPivot(pitch);
      y = p.y;
      along += p.z * (forward >= 0 ? 1 : -1) * Math.abs(forward);
      bend = pitch > 0 ? pitch * 0.9 : 0;
    } else {
      const u = (ph - duty) / (1 - duty);
      const p1 = footPivot(lift), z1 = travel * (ahead - 1) + p1.z * forward;
      const p0 = footPivot(strike), z0 = travel * ahead + p0.z * forward;
      const e = u - (0.86 * Math.sin(2 * Math.PI * u)) / (2 * Math.PI);
      along = z1 + (z0 - z1) * e;
      const q = Math.pow(u, 0.75);
      pitch = lift + (strike - lift) * q + r * 0.7 * Math.sin(Math.PI * Math.min(1, u * 1.5)) * (u < 0.667 ? 1 : 0) * forward;
      y = p1.y + (p0.y - p1.y) * u + ((0.035 + 0.02 * eager) * (1 - r) + 0.24 * r) * k * Math.sin(Math.PI * Math.pow(u, 0.8));
      bend = lift * 0.9 * Math.max(0, 1 - u * 3);
    }
    const spread = (style.spread ?? 0.055) * k + (1 - Math.abs(forward)) * 0.05 * k;
    leg(side, side * spread + along * dx, y, -0.012 * k + along * dz, pitch, side * 0.1, 0.04, bend);
    // Arms go against the legs.
    if (!style.armsBusy) {
      const c0 = Math.cos(w + (side > 0 ? Math.PI : 0) + 0.15);
      const reachOut = (0.30 + 0.28 * r) * swing * eager;
      arm(side, 0.03 + r * 0.05 + reachOut * c0 - stoop * 0.3, 0.10 + 0.08 * r + (style.wide ?? 0), 0.22 + 0.14 * eager * (1 + c0) * swing + 1.2 * r, 0.25 + 0.3 * r, 0.35);
    }
  }
  head(stoop * 0.35 + 0.02, 0);
}

const pivot = { y: 0, z: 0 };
// Where the ankle goes when the foot turns about its heel (toes up) or ball.
function footPivot(pitch) {
  const a = rig.y.ankle, c = Math.cos(pitch), s = Math.sin(pitch);
  if (pitch < 0) {
    // Heel below and behind the ankle: rest vector heel -> ankle is (a, heel).
    const h = rig.heel;
    pivot.y = a * c - h * s;
    pivot.z = a * s + h * c - h;
  } else {
    const b = rig.foot;
    pivot.y = a * c + b * s;
    pivot.z = a * s - b * c + b;
  }
  return pivot;
}

const Y0 = -0.012;
// Feet flat on the floor at (x, z) offsets.
export function stand(side, x, z, yaw = side * 0.18, out = 0.03, lift = 0) {
  if (lift > 0) { const p = footPivot(lift); leg(side, x, p.y, Y0 * rig.k + z + p.z, lift, yaw, out, lift * 0.9); }
  else leg(side, x, rig.y.ankle, Y0 * rig.k + z, 0, yaw, out);
}

// Joint positions of the pose being built (after the call that places them).
export const joint = (bone, out) => { place(bone); out[0] = P[bone * 3]; out[1] = P[bone * 3 + 1]; out[2] = P[bone * 3 + 2]; return out; };

// Bone matrices (rows of 3 x 4) of a finished pose into the texture row.
export function writeBones(target, skeleton, data, row, count = HUMAN_BONES, parents = PARENT) {
  const r = skeleton.rest;
  P[0] = target[0]; P[1] = target[1]; P[2] = target[2];
  let d = row * BONES * 12;
  for (let b = 0, o = 3; b < count; b++, o += 4) {
    const x = target[o], y = target[o + 1], z = target[o + 2], w = target[o + 3];
    const x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2, yy = y * y2, yz = y * z2, zz = z * z2, wx = w * x2, wy = w * y2, wz = w * z2;
    const m0 = 1 - yy - zz, m1 = xy - wz, m2 = xz + wy, m3 = xy + wz, m4 = 1 - xx - zz, m5 = yz - wx, m6 = xz - wy, m7 = yz + wx, m8 = 1 - xx - yy;
    const j = b * 3, rx = r[j], ry = r[j + 1], rz = r[j + 2];
    if (b > 0) {
      const p = parents[b], pj = p * 3, m = row * BONES * 12 + p * 12;
      const ox = rx - r[pj], oy = ry - r[pj + 1], oz = rz - r[pj + 2];
      P[j] = P[pj] + data[m] * ox + data[m + 1] * oy + data[m + 2] * oz;
      P[j + 1] = P[pj + 1] + data[m + 4] * ox + data[m + 5] * oy + data[m + 6] * oz;
      P[j + 2] = P[pj + 2] + data[m + 8] * ox + data[m + 9] * oy + data[m + 10] * oz;
    }
    data[d] = m0; data[d + 1] = m1; data[d + 2] = m2; data[d + 3] = P[j] - m0 * rx - m1 * ry - m2 * rz;
    data[d + 4] = m3; data[d + 5] = m4; data[d + 6] = m5; data[d + 7] = P[j + 1] - m3 * rx - m4 * ry - m5 * rz;
    data[d + 8] = m6; data[d + 9] = m7; data[d + 10] = m8; data[d + 11] = P[j + 2] - m6 * rx - m7 * ry - m8 * rz;
    d += 12;
  }
}

// ---- Skinning rules: which bones move a point of the modelled figure.
const ramp = (a, b, x) => smoothstep(a, b, x);

export function humanSkin(skeleton) {
  const { y, k, rest, upper, fore, foot } = skeleton;
  const S = [skeleton.shoulder, y.shoulder, -0.014 * k];
  const along = (x, yy, z) => (Math.abs(x) - S[0]) * sinS - (yy - S[1]) * cosS;
  const armShare = (x, yy, z) => {
    const t = along(x, yy, z);
    const qx = Math.abs(x) - S[0] - t * sinS, qy = yy - S[1] + t * cosS, qz = z - S[2];
    const off = Math.sqrt(qx * qx + qy * qy + qz * qz);
    return ramp(-0.06 * k, 0.066 * k, t) * (1 - ramp(0.085 * k, 0.125 * k, off));
  };
  const trunkSkin = (x, yy, z, out) => {
    if (yy < y.spine + 0.07 * k) {
      const up = ramp(y.spine - 0.06 * k, y.spine + 0.07 * k, yy);
      const down = (1 - ramp(y.hip - 0.11 * k, y.hip + 0.05 * k, yy)) * (1 - up);
      const left = ramp(-0.05 * k, 0.05 * k, x);
      out[0] = B.HIPS; out[1] = 1 - up - down;
      out[2] = B.SPINE; out[3] = up;
      out[4] = B.THIGH; out[5] = down * left;
      out[6] = B.THIGH + 4; out[7] = down * (1 - left);
      return;
    }
    const chest = ramp(y.chest - 0.07 * k, y.chest + 0.08 * k, yy);
    const o = x > 0 ? 0 : 4;
    const a = yy > y.chest ? armShare(x, yy, z) : 0;
    const c = yy > y.chest ? 0.75 * ramp(0.04 * k, S[0], Math.abs(x)) * ramp(S[1] - 0.12 * k, S[1], yy) * (1 - a) : 0;
    const n = 0.7 * ramp(y.neck + 0.005 * k, y.neck + 0.06 * k, yy) * (1 - ramp(0.06 * k, 0.1 * k, Math.abs(x)));
    if (chest < 1) { out[0] = B.CHEST; out[1] = chest * (1 - a); out[2] = B.SPINE; out[3] = 1 - chest; out[4] = B.ARM + o; out[5] = a * chest; return; }
    out[0] = B.CHEST; out[1] = (1 - a - c) * (1 - n);
    out[2] = B.CLAV + o; out[3] = c;
    out[4] = B.ARM + o; out[5] = a;
    out[6] = B.NECK; out[7] = (1 - a - c) * n;
  };
  return {
    trunk: trunkSkin,
    arm: (side) => (x, yy, z, out) => {
      const o = side > 0 ? 0 : 4, t = along(x, yy, z);
      if (t < 0.055 * k) { trunkSkin(x, yy, z, out); return; }
      const f = ramp(upper - 0.045 * k, upper + 0.045 * k, t);
      out[0] = B.ARM + o; out[1] = 1 - f;
      out[2] = B.FORE + o; out[3] = f;
    },
    hand: (side) => {
      const o = side > 0 ? 0 : 4;
      return (x, yy, z, out) => {
        const h = ramp(upper + fore - 0.022 * k, upper + fore + 0.012 * k, along(x, yy, z));
        out[0] = B.HAND + o; out[1] = h; out[2] = B.FORE + o; out[3] = 1 - h;
      };
    },
    leg: (side) => {
      const o = side > 0 ? 0 : 4;
      return (x, yy, z, out) => {
        if (yy > y.hip - 0.17 * k) {
          trunkSkin(x, yy, z, out);
          // Below the crotch each leg belongs to itself.
          if (yy < y.spine + 0.07 * k) {
            const own = 1 - ramp(y.hip - 0.17 * k, y.hip - 0.06 * k, yy), sum = out[5] + out[7];
            const l = side > 0 ? 1 : 0;
            out[5] = sum * (out[5] / (sum || 1) * (1 - own) + l * own);
            out[7] = sum - out[5];
          }
          return;
        }
        const s = 1 - ramp(y.knee - 0.055 * k, y.knee + 0.055 * k, yy);
        out[0] = B.THIGH + o; out[1] = 1 - s; out[2] = B.SHIN + o; out[3] = s;
      };
    },
    foot: (side) => {
      const o = side > 0 ? 0 : 4, ball = rest[(B.TOE) * 3 + 2];
      return (x, yy, z, out) => {
        const up = ramp(y.ankle - 0.005 * k, y.ankle + 0.07 * k, yy), t = ramp(ball - 0.022 * k, ball + 0.022 * k, z) * (1 - up);
        out[0] = B.FOOT + o; out[1] = (1 - up) * (1 - t); out[2] = B.TOE + o; out[3] = t; out[4] = B.SHIN + o; out[5] = up;
      };
    },
    // Cloth hanging from the waist follows both thighs, more in the middle.
    skirt: (x, yy, z, out) => {
      const down = 1 - ramp(y.hip - 0.1 * k, y.hip + 0.06 * k, yy), left = ramp(-0.11 * k, 0.11 * k, x);
      const knee = 0.35 * (1 - ramp(y.knee - 0.1 * k, y.knee + 0.12 * k, yy));
      out[0] = B.HIPS; out[1] = 1 - down * 0.92;
      out[2] = B.THIGH; out[3] = down * left * (0.92 - knee);
      out[4] = B.THIGH + 4; out[5] = down * (1 - left) * (0.92 - knee);
      out[6] = left > 0.5 ? B.SHIN : B.SHIN + 4; out[7] = down * knee;
    },
    neck: (x, yy, z, out) => {
      const h = ramp(y.neck + 0.02 * k, y.skull + 0.03 * k, yy), c = 1 - ramp(y.neck - 0.02 * k, y.neck + 0.03 * k, yy);
      out[0] = B.HEAD; out[1] = h; out[2] = B.NECK; out[3] = (1 - h) * (1 - c); out[4] = B.CHEST; out[5] = (1 - h) * c;
    },
    fixed: (bone) => (x, yy, z, out) => { out[0] = bone; out[1] = 1; },
  };
}
