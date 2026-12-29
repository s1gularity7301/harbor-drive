// What people do with their bodies. Each clip writes a whole pose for a time t;
// people.js blends from one clip to the next.
import { clamp, smoothstep } from '../core/math.js';
import { B, arm, begin, gait, head, hips, leg, reach, shoulders, stand, trunk } from './rig.js';

const sin = Math.sin, cos = Math.cos;
// Slow wandering value in -1..1, different for every seed.
export const drift = (t, seed) => 0.55 * sin(t + seed * 7.13) + 0.3 * sin(t * 2.17 + seed * 3.7) + 0.15 * sin(t * 4.3 + seed);
const settle = (x) => clamp(x * 2.6, -1, 1);

// Weight resting on one leg, then the other; the free knee is loose.
function footing(rig, t, p, lean = 0) {
  const k = rig.k, stoop = p.stoop, raw = settle(sin(t * 0.21 + p.seed * 9)), w = raw * (1 - Math.abs(raw) * 0.12) * (p.calm ?? 1);
  const breath = sin(t * 1.55 + p.seed * 5);
  hips(w * 0.03 * k, rig.rest[1] - (0.012 + 0.008 * Math.abs(w) + stoop * 0.045) * k, -0.004 * k - stoop * 0.03, 0.02 + stoop * 0.22, w * -0.05, w * 0.05);
  trunk(0.0 + stoop * 0.5 + lean * 0.6, w * -0.03, -w * 0.035, 0.035 + stoop * 0.72 + lean + breath * 0.008, w * 0.02, -w * 0.02);
  shoulders(breath * 0.012 + 0.02, breath * 0.012 + 0.02);
  const free = 0.5 + 0.5 * w;
  stand(1, (0.082 + 0.03 * (1 - free)) * k, (0.03 - 0.05 * free) * k, 0.16 + 0.12 * (1 - free), 0.05, 0);
  stand(-1, (-0.082 - 0.03 * free) * k, (-0.02 + 0.05 * free) * k, -0.16 - 0.12 * free, 0.05, 0);
  return w;
}

const loose = (t, p, side) => arm(side, 0.02 - p.stoop * 0.45 + 0.02 * sin(t * 0.8 + side + p.seed), 0.09 + (p.wide ?? 0), 0.2 + 0.03 * sin(t * 0.6 + p.seed * 3 + side), 0.3, 0.4);

const glance = (t, p, amount = 0.45, pitch = 0) => {
  const a = settle(drift(t * 0.33, p.seed)) * amount;
  head(0.03 + p.stoop * 0.3 + pitch + 0.05 * drift(t * 0.4, p.seed + 4), a, a * -0.08);
};

function seat(rig, height, t, p, lean, ahead = 0.36) {
  const k = rig.k, shift = 0.01 * drift(t * 0.2, p.seed);
  hips(shift, height + 0.085 * k, 0, -0.1 + lean * 0.35, 0, 0);
  trunk(0.02 + lean * 0.75, 0, shift * 2, 0.05 + lean, 0.04 * drift(t * 0.23, p.seed + 2), 0);
  for (const s of [1, -1]) leg(s, s * (0.10 + 0.012 * s * drift(t * 0.13, p.seed)) * k, rig.y.ankle, (ahead + 0.03 * s * p.odd) * k, 0, s * 0.2, 0.18);
}

export const CLIPS = {
  stand(rig, t, p) {
    footing(rig, t, p);
    loose(t, p, 1); loose(t, p, -1);
    glance(t, p, 0.7);
  },
  behind(rig, t, p) {
    footing(rig, t, p);
    const y = rig.y.hip + 0.1 * rig.k, z = -0.17 * rig.k;
    reach(1, -0.02, y, z, 0.8, -0.3, -0.6, 0.9); reach(-1, 0.03, y - 0.03, z - 0.02, -0.8, -0.3, -0.6, 0.9);
    glance(t, p, 0.6, -0.03);
  },
  folded(rig, t, p) {
    footing(rig, t, p, -0.03);
    const y = rig.y.chest + 0.045 * rig.k + 0.004 * sin(t * 1.55), k = rig.k;
    reach(1, -0.085 * k, y, 0.185 * k, 0.75, -0.75, 0.1, 0.9); reach(-1, 0.095 * k, y + 0.025 * k, 0.2 * k, -0.75, -0.75, 0.1, 0.9);
    glance(t, p, 0.4, 0.02 + 0.05 * Math.max(0, sin(t * 1.1 + p.seed * 8)) ** 6);
  },
  // Talking with one hand, now and then with both.
  chat(rig, t, p) {
    const k = rig.k, talk = smoothstep(-0.15, 0.35, sin(t * 0.55 + p.seed * 6.3)), both = smoothstep(0.3, 0.7, sin(t * 0.27 + p.seed));
    footing(rig, t, p, 0.02 * talk);
    const beat = talk * (0.6 * sin(t * 4.6) + 0.4 * sin(t * 7.1 + 1));
    const lift = 0.35 * talk + 0.12 * talk * sin(t * 1.3 + p.seed);
    arm(-1, 0.12 + lift + 0.10 * beat, 0.16 + 0.1 * talk, 0.35 + 1.15 * talk + 0.18 * beat, 0.35 - 0.3 * talk, 0.3 - 0.9 * talk, -0.15 * beat);
    if (both > 0.01) arm(1, 0.05 + lift * both + 0.08 * beat * both, 0.12 + 0.08 * both, 0.25 + 1.1 * talk * both, 0.35, 0.3 - 0.8 * talk * both); else loose(t, p, 1);
    head(0.03 + 0.05 * beat * talk + 0.07 * (1 - talk) * Math.max(0, sin(t * 2.4)) ** 4, 0.14 * drift(t * 0.7, p.seed), 0.05 * drift(t * 0.5, p.seed + 1));
    void k;
  },
  phone(rig, t, p) {
    const k = rig.k;
    footing(rig, t, p);
    reach(-1, -0.045 * k, rig.y.chest + (0.07 + 0.004 * sin(t * 0.9)) * k, 0.27 * k, -0.4, -1, -0.1, -0.55, 0.2);
    if (p.odd > 0) loose(t, p, 1); else reach(1, 0.02 * k, rig.y.chest + (0.06 + 0.006 * sin(t * 5) * sin(t * 1.1)) * k, 0.28 * k, 0.4, -1, -0.1, 0.2, 0.1);
    head(0.5 + 0.03 * drift(t * 0.5, p.seed), -0.08, 0);
  },
  photo(rig, t, p) {
    const k = rig.k, up = Math.max(smoothstep(-0.55, -0.2, sin(t * 0.5 + p.seed * 4)), smoothstep(0, 1, p.aim ?? 0)), low = rig.y.chest - 0.02 * k, eye = rig.y.eye - 0.035 * k;
    footing(rig, t * 0.5, p, 0.05 * up);
    const y = low + (eye - low) * up, z = (0.24 - 0.05 * up) * k;
    reach(1, 0.068 * k, y, z, 0.5, -1, 0.05, 0.6, 0.25); reach(-1, -0.068 * k, y + 0.012 * k, z, -0.5, -1, 0.05, 0.6, 0.25);
    head(0.32 - 0.3 * up, 0.22 * drift(t * 0.3, p.seed) * (1 - up), 0.05 * up);
  },
  sweep(rig, t, p) {
    const k = rig.k, s = sin(t * 2.5 + p.seed), c = cos(t * 2.5 + p.seed);
    hips(0.02 * s, rig.rest[1] - 0.035 * k, -0.02, 0.08, 0.10 * s, 0.02 * s);
    trunk(0.14, 0.12 * s, 0, 0.26, 0.2 * s, -0.03 * s);
    stand(1, 0.12 * k, 0.09 * k, 0.3, 0.1); stand(-1, -0.11 * k, -0.08 * k, -0.35, 0.1, 0.12 + 0.1 * Math.max(0, s));
    const h = broom(rig, t, p);
    reach(-1, h.top[0], h.top[1], h.top[2], -0.9, -0.5, -0.4, 0.7);
    reach(1, h.low[0], h.low[1], h.low[2], 0.8, -0.8, -0.2, 0.3);
    head(0.46, 0.16 * s, 0.02 * c);
  },
  sit(rig, t, p) {
    const k = rig.k, h = p.seat ?? 0.42;
    seat(rig, h, t, p, 0.02 + p.stoop * 0.5);
    const y = h + 0.16 * k;
    reach(1, 0.085 * k, y, (0.24 + 0.01 * sin(t * 0.7)) * k, 0.6, -0.7, -0.6, 0.9); reach(-1, -0.075 * k, y + 0.005, 0.22 * k, -0.6, -0.7, -0.6, 0.9);
    glance(t, p, 0.65);
  },
  // Seated on a crate, working a needle through a net.
  mend(rig, t, p) {
    const k = rig.k, h = p.seat ?? 0.32, w = t * 2.1 + p.seed * 5, pull = smoothstep(0.2, 0.9, sin(w));
    seat(rig, h, t, p, 0.3, 0.4);
    const y = h + 0.24 * k;
    reach(1, 0.075 * k, y + 0.01 * sin(w * 0.5) * k, 0.33 * k, 0.8, -0.8, -0.2, 0.7);
    reach(-1, (-0.05 - 0.12 * pull) * k, y + (0.02 + 0.11 * pull + 0.012 * sin(w * 3)) * k, (0.35 - 0.05 * pull) * k, -0.9, -0.7, -0.2, 0.4);
    head(0.5 + 0.04 * sin(w * 0.5), 0.06 * sin(w * 0.25), 0);
  },
  angle(rig, t, p) {
    const k = rig.k, tug = Math.max(0, sin(t * 0.37 + p.seed * 3)) ** 24;
    footing(rig, t, p, -0.02 - 0.08 * tug);
    reach(-1, -0.10 * k, rig.y.hip + (0.12 + 0.1 * tug) * k, 0.25 * k, -0.8, -0.8, -0.3, 0.5); reach(1, -0.05 * k, rig.y.hip + (0.2 + 0.13 * tug) * k, 0.45 * k, 0.8, -0.9, 0, 0.5);
    head(0.14, 0.25 * drift(t * 0.25, p.seed), 0);
  },
  hail(rig, t, p) {
    footing(rig, t, p);
    loose(t, p, 1);
    arm(-1, 2.35, 0.32, 0.55 + 0.1 * sin(t * 7), 0.1 + 0.42 * sin(t * 7), 0.1);
    shoulders(0, 0.18);
    arm(-1, 2.35, 0.32, 0.55 + 0.1 * sin(t * 7), 0.1 + 0.42 * sin(t * 7), 0.1);
    head(-0.02, 0, 0.05);
  },
  // Leaning back from something that came too close.
  startled(rig, t, p) {
    const k = rig.k, q = Math.exp(-t * 0.9), shake = 0.012 * sin(t * 15) * q, breath = sin(t * 4.2);
    hips(0.0, rig.rest[1] - (0.05 * q + 0.018) * k, -0.05 * q, -0.06 * q, 0, 0);
    trunk(-0.10 * q, 0, shake, -0.16 * q + 0.03 + breath * 0.014, 0, shake);
    shoulders(0.10 + 0.2 * q + breath * 0.02, 0.10 + 0.2 * q + breath * 0.02);
    stand(1, 0.11 * k, 0.05 * k, 0.2, 0.08); stand(-1, -0.1 * k, -0.13 * k, -0.35, 0.08, 0.1);
    const y = rig.y.chest + (0.09 + 0.06 * q) * k;
    if (p.odd > 0) {
      reach(1, 0.03 * k, y, 0.15 * k, 0.8, -0.8, 0, 0.8); reach(-1, -0.02 * k, y + 0.03 * k, 0.16 * k, -0.8, -0.8, 0, 0.8);
    } else {
      reach(1, 0.2 * k, y, (0.24 + 0.05 * q) * k, 0.9, -0.7, -0.2, 0.9, -0.5); reach(-1, -0.2 * k, y, (0.24 + 0.05 * q) * k, -0.9, -0.7, -0.2, 0.9, -0.5);
    }
    head(-0.02, 0, 0);
  },
  // Behind a wheel; height, reach and wheel size come from the vehicle.
  drive(rig, t, p) {
    const k = rig.k, d = p.cab, s = p.steer ?? 0;
    hips(0, 0.09 * k, 0, -0.28, 0, 0);
    trunk(-0.2, 0, 0, -0.14, 0.02 * s, 0.02 * s);
    for (const q of [1, -1]) leg(q, q * 0.11 * k, d.floor + rig.y.ankle + 0.02, d.pedals + (q < 0 ? 0.03 : 0), -0.35, q * 0.12, 0.12);
    const r = d.wheel, a = s * 1.6;
    reach(1, r * cos(a + 0.25), d.hub[0] + r * sin(a + 0.25) * d.rake, d.hub[1] - r * sin(a + 0.25) * 0.4, 0.7, -1, -0.2, 1.2);
    reach(-1, -r * cos(a - 0.25), d.hub[0] - r * sin(a - 0.25) * d.rake, d.hub[1] + r * sin(a - 0.25) * 0.4, -0.7, -1, -0.2, 1.2);
    head(0.05, 0.3 * s + 0.12 * settle(drift(t * 0.4, p.seed)), 0);
  },
  ride(rig, t, p) {
    const k = rig.k, a = p.crank ?? 0;
    hips(0.012 * sin(a), 0.83 + 0.085 * k, -0.27, 0.2, 0, 0.025 * sin(a));
    trunk(0.3, 0, 0, 0.34, 0, -0.015 * sin(a));
    for (const s of [1, -1]) { const q = a + (s > 0 ? 0 : Math.PI); leg(s, s * 0.1, 0.27 + 0.17 * cos(q) + rig.y.ankle + 0.02, 0.0 + 0.17 * sin(q) - 0.07, 0.22 + 0.2 * sin(q + 0.6), s * 0.04, 0.05); }
    for (const s of [1, -1]) reach(s, s * 0.25, 1.0, 0.27, s * 0.7, -0.8, -0.3, 1.2);
    head(0.02, 0.2 * settle(drift(t * 0.4, p.seed)), 0);
  },
  scoot(rig, t, p) {
    const k = rig.k, s = p.steer ?? 0;
    hips(0, 0.72 + 0.085 * k, -0.33, 0, 0, 0);
    trunk(0.03, 0, 0, 0.06, 0, 0);
    for (const q of [1, -1]) leg(q, q * 0.13, 0.3 + rig.y.ankle, 0.12, -0.1, q * 0.15, 0.12);
    for (const q of [1, -1]) reach(q, q * 0.27, 0.99, 0.2 - q * s * 0.2, q * 0.8, -0.8, -0.3, 1.2);
    head(0.02, 0.25 * s, 0);
  },
};

const hold = { top: [0, 0, 0], low: [0, 0, 0], tip: [0, 0, 0] };
// Grips and tip of the broom, shared with the prop that is drawn in the hands.
export function broom(rig, t, p) {
  const k = rig.k, s = sin(t * 2.5 + p.seed), c = cos(t * 2.5 + p.seed);
  hold.tip[0] = 0.12 + 0.34 * s; hold.tip[1] = 0.02 + 0.05 * Math.max(0, -c); hold.tip[2] = 0.62;
  hold.top[0] = -0.05 - 0.07 * s; hold.top[1] = rig.y.chest + 0.02 * k; hold.top[2] = 0.25 * k;
  for (let i = 0; i < 3; i++) hold.low[i] = hold.top[i] + (hold.tip[i] - hold.top[i]) * 0.36;
  return hold;
}

// Upper body over a walk: what the arms are doing instead of swinging.
export const LOADS = {
  crate(rig, phase, p, bent) {
    const k = rig.k, y = rig.y.hip + 0.13 * k + 0.008 * sin(phase * Math.PI * 4);
    if (!bent) trunk(-0.04, 0, 0, -0.07, 0, 0);
    reach(1, 0.265 * k, y, 0.3 * k, 0.8, -0.7, -0.7, 0.1); reach(-1, -0.265 * k, y, 0.3 * k, -0.8, -0.7, -0.7, 0.1);
  },
  cart(rig) {
    reach(1, 0.17, 0.83, 0.36, 0.7, -0.7, -0.6, 1.3); reach(-1, -0.17, 0.83, 0.36, -0.7, -0.7, -0.6, 1.3);
  },
  behind(rig) {
    const y = rig.y.hip + 0.1 * rig.k, z = -0.2 * rig.k;
    reach(1, -0.02, y, z, 0.8, -0.3, -0.6, 0.9); reach(-1, 0.03, y - 0.03, z - 0.02, -0.8, -0.3, -0.6, 0.9);
  },
  phone(rig, phase, p) {
    const k = rig.k, a = Math.cos(phase * Math.PI * 2 + Math.PI);
    reach(-1, -0.045 * k, rig.y.chest + 0.06 * k, 0.27 * k, -0.4, -1, -0.1, -0.55, 0.2);
    arm(1, 0.05 + 0.25 * a, 0.12, 0.3 + 0.1 * a, 0.25, 0.35);
    head(0.45, -0.06);
  },
  // Schoolchildren hold their straps, or put a hand up at the crossing.
  straps(rig) {
    const k = rig.k, y = rig.y.shoulder - 0.09 * k;
    reach(1, 0.1 * k, y, 0.17 * k, 0.7, -1, -0.3, 0.6); reach(-1, -0.1 * k, y, 0.17 * k, -0.7, -1, -0.3, 0.6);
  },
  raise(rig, phase, p) {
    const a = Math.cos(phase * Math.PI * 2 + Math.PI);
    arm(1, 0.05 + 0.22 * a, 0.12, 0.3, 0.25, 0.35);
    shoulders(0, 0.25);
    arm(-1, 2.95, 0.12, 0.12, 0, 0);
    arm(1, 0.05 + 0.22 * a, 0.12, 0.3, 0.25, 0.35);
    head(0, p.look ?? 0);
  },
};

export function walkPose(pose, rig, phase, speed, dx, dz, style, load, p) {
  begin(pose, rig);
  style.armsBusy = !!load;
  gait(phase, speed, dx, dz, style);
  if (load) LOADS[load](rig, phase, p, style.stoop > 0.1);
}

export function clipPose(pose, rig, name, t, p) {
  begin(pose, rig);
  CLIPS[name](rig, t, p);
}

// Turns head, neck and a little of the chest towards a direction, on top of a pose.
export function lookPose(pose, yaw, pitch, weight) {
  if (weight < 0.01) return;
  const mixIn = (bone, y, p, w) => {
    const o = 3 + bone * 4, cp = cos(p / 2), sp = sin(p / 2), cy = cos(y / 2), sy = sin(y / 2);
    const x1 = cy * sp, y1 = sy * cp, z1 = -sy * sp, w1 = cy * cp;
    const s = pose[o] * x1 + pose[o + 1] * y1 + pose[o + 2] * z1 + pose[o + 3] * w1 < 0 ? -w : w;
    const a = pose[o] * (1 - w) + x1 * s, b = pose[o + 1] * (1 - w) + y1 * s, c = pose[o + 2] * (1 - w) + z1 * s, d = pose[o + 3] * (1 - w) + w1 * s;
    const l = 1 / (Math.sqrt(a * a + b * b + c * c + d * d) || 1);
    pose[o] = a * l; pose[o + 1] = b * l; pose[o + 2] = c * l; pose[o + 3] = d * l;
  };
  const y = clamp(yaw, -1.35, 1.35);
  mixIn(B.NECK, y * 0.5, pitch * 0.5, weight);
  mixIn(B.HEAD, y, pitch, weight);
}
