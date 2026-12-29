// The driving line and its suggested speed, computed once per lap layout.
// Pure numbers, no rendering, so it can be tested in Node.
import { clamp, lerp, mod } from '../core/math.js';

const G = 9.81;
const STEP = 2; // m between stations
const RECENTRE = 80; // m over which the line drifts back to mid-road on a straight
const EDGE = 1.6; // m from the car's centre to the road edge at the closest
const MARGIN = { lateral: 0.66, brake: 0.68 }; // what a relaxed driver can repeat; limits() may say `relaxed`
const TOP = 94; // m/s

// Measured on the arcade preset; used until the vehicle module offers limits().
const fallback = (v) => ({ lateral: G * (1.49 + 8e-5 * v * v), brake: G * (1.28 + 6e-5 * v * v) });

export function createLine(track) {
  const count = Math.round(track.length / STEP / 16) * 16; // divisible, for coarse levels
  const ds = track.length / count;
  const cx = new Float64Array(count), cz = new Float64Array(count);
  const nx = new Float64Array(count), nz = new Float64Array(count); // unit vector to the left
  const room = new Float64Array(count), grade = new Float64Array(count), bank = new Float64Array(count);
  const height = new Float64Array(count);
  const offset = new Float64Array(count);
  const at = {};
  for (let i = 0; i < count; i++) {
    track.sample(i * ds, at);
    cx[i] = at.pos.x; cz[i] = at.pos.z; height[i] = at.pos.y;
    const inv = 1 / Math.hypot(at.tangent.x, at.tangent.z);
    nx[i] = at.tangent.z * inv; nz[i] = -at.tangent.x * inv;
    room[i] = Math.max(0, at.width / 2 - EDGE);
    grade[i] = at.tangent.y;
    bank[i] = Math.tan(at.bank);
  }

  // Least total bending inside the road edges: relax each point toward the place
  // where the second differences around it are smallest, from coarse to fine.
  for (let stride = 16; stride >= 1; stride /= 2) {
    const n = count / stride;
    const px = new Float64Array(n), pz = new Float64Array(n);
    const place = (k) => {
      const i = k * stride;
      px[k] = cx[i] + nx[i] * offset[i];
      pz[k] = cz[i] + nz[i] * offset[i];
    };
    for (let k = 0; k < n; k++) place(k);
    const bend = (k, i) => {
      const a = (k - 1 + n) % n, b = (k + n) % n, c = (k + 1) % n;
      return (px[a] - 2 * px[b] + px[c]) * nx[i] + (pz[a] - 2 * pz[b] + pz[c]) * nz[i];
    };
    const home = (stride * ds / RECENTRE) ** 4 / 6;
    const sweeps = stride === 16 ? 900 : 260;
    for (let sweep = 0; sweep < sweeps; sweep++) {
      for (let k = 0; k < n; k++) {
        const i = k * stride;
        const pull = (bend((k - 1 + n) % n, i) - 2 * bend(k, i) + bend((k + 1) % n, i)) / 6;
        offset[i] = clamp(offset[i] - (1.5 * (pull + home * offset[i])) / (1 + home), -room[i], room[i]);
        place(k);
      }
    }
    if (stride > 1) {
      for (let k = 0; k < n; k++) {
        const i = k * stride, j = ((k + 1) % n) * stride, mid = i + stride / 2;
        offset[mid] = clamp((offset[i] + offset[j]) / 2, -room[mid], room[mid]);
      }
    }
  }

  // Signed curvature of the line, + = left, lightly smoothed.
  const raw = new Float64Array(count), curvature = new Float64Array(count);
  const X = (i) => cx[i] + nx[i] * offset[i], Z = (i) => cz[i] + nz[i] * offset[i];
  for (let i = 0; i < count; i++) {
    const a = (i - 2 + count) % count, c = (i + 2) % count;
    const ux = X(i) - X(a), uz = Z(i) - Z(a), wx = X(c) - X(i), wz = Z(c) - Z(i);
    const cross = uz * wx - ux * wz;
    raw[i] = (2 * cross) / (Math.hypot(ux, uz) * Math.hypot(wx, wz) * Math.hypot(ux + wx, uz + wz));
  }
  for (let i = 0; i < count; i++) {
    let sum = 0, weight = 0;
    for (let d = -3; d <= 3; d++) {
      const w = 4 - Math.abs(d);
      sum += raw[(i + d + count) % count] * w;
      weight += w;
    }
    curvature[i] = sum / weight;
  }

  // Crest (+) or dip (-) curvature of the road, over a car's length or two.
  const crest = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const a = (i - 5 + count) % count, c = (i + 5) % count;
    crest[i] = -(height[a] - 2 * height[i] + height[c]) / (25 * ds * ds);
  }

  const speed = new Float32Array(count);
  const line = { count, ds, offset, curvature, speed, grade };

  // Highest speed at each station from which every later corner can still be made.
  line.solve = (limits = fallback) => {
    const corner = new Float64Array(count);
    for (let i = 0; i < count; i++) {
      const k = Math.abs(curvature[i]);
      const help = -Math.sign(curvature[i]) * bank[i] * G; // right edge up helps a left turn
      let v = TOP;
      for (let pass = 0; pass < 8 && k > 1e-5; pass++) {
        const light = clamp(1 - (v * v * crest[i]) / G, 0.5, 1.15);
        const can = limits(v);
        const grip = can.lateral * (can.relaxed ?? MARGIN.lateral) * light + help;
        v = lerp(v, Math.min(TOP, Math.sqrt(Math.max(grip, 1) / k)), 0.7);
      }
      corner[i] = v;
      speed[i] = v;
    }
    for (let i = 2 * count - 1; i >= 0; i--) {
      const here = i % count, next = (i + 1) % count;
      const v = speed[next], can = limits(v);
      const used = clamp((v * v * Math.abs(curvature[here])) / (can.lateral * (can.relaxed ?? MARGIN.lateral)), 0, 1);
      const slow = Math.max(1.5, can.brake * MARGIN.brake * Math.sqrt(1 - used * used * 0.9) + G * grade[here]);
      speed[here] = Math.min(speed[here], Math.sqrt(v * v + 2 * slow * ds));
    }
    return corner;
  };

  const lookup = (values, s) => {
    const u = mod(s, track.length) / ds, i = Math.floor(u) % count;
    return lerp(values[i], values[(i + 1) % count], u - Math.floor(u));
  };
  line.speedAt = (s) => lookup(speed, s);
  line.lateralAt = (s) => lookup(offset, s);
  line.solve();
  return line;
}
