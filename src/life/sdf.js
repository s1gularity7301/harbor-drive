// Smoothly blended primitives as one implicit field: negative inside. Bodies of
// people, animals and vehicles are described this way and then skinned with charts
// (mesh.js), so separate patches meet without a visible join.
const STRIDE = 18;
const CONE = 0, ELLIPSOID = 1, BOX = 2;

export const smin = (a, b, k) => {
  const h = k - Math.abs(a - b);
  return h > 0 ? Math.min(a, b) - (h * h) / (4 * k) : Math.min(a, b);
};
export const smax = (a, b, k) => -smin(-a, -b, k);

export class Field {
  constructor(k = 0.03) {
    this.k = k;
    this.data = [];
    this.count = 0;
  }

  push(type, op, k, values) {
    const at = this.count++ * STRIDE;
    this.data.length = at + STRIDE;
    this.data.fill(0, at);
    this.data[at] = type;
    this.data[at + 1] = op;
    this.data[at + 2] = k ?? this.k;
    for (let i = 0; i < values.length; i++) this.data[at + 3 + i] = values[i];
    return this;
  }

  // Tapered capsule from a to b. sx, sz squash its section along x and z.
  cone(a, b, ra, rb = ra, { k, sx = 1, sz = 1, sy = 1, cut = false } = {}) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    return this.push(CONE, cut ? 1 : 0, k, [...a, dx, dy, dz, 1 / Math.max(1e-9, dx * dx + dy * dy + dz * dz), ra, rb - ra, 1 / sx, 1 / sz, Math.min(sx, sz, sy), 1 / sy]);
  }

  // tilt turns the ellipsoid about x (+ = top goes forward), roll about z.
  ellipsoid(c, r, { k, tilt = 0, roll = 0, cut = false } = {}) {
    return this.push(ELLIPSOID, cut ? 1 : 0, k, [...c, 1 / r[0], 1 / r[1], 1 / r[2], Math.min(...r), Math.cos(tilt), Math.sin(tilt), Math.cos(roll), Math.sin(roll)]);
  }

  box(c, h, round = 0.01, { k, tilt = 0, cut = false } = {}) {
    return this.push(BOX, cut ? 1 : 0, k, [...c, h[0] - round, h[1] - round, h[2] - round, round, Math.cos(tilt), Math.sin(tilt)]);
  }

  seal() {
    this.data = Float64Array.from(this.data);
    return (x, y, z) => this.at(x, y, z);
  }

  at(x, y, z) {
    const { data, count } = this;
    let d = 1e3;
    for (let i = 0, o = 0; i < count; i++, o += STRIDE) {
      const type = data[o];
      const px = x - data[o + 3], py = y - data[o + 4], pz = z - data[o + 5];
      let e;
      if (type === CONE) {
        const dx = data[o + 6], dy = data[o + 7], dz = data[o + 8];
        let t = (px * dx + py * dy + pz * dz) * data[o + 9];
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const qx = (px - dx * t) * data[o + 12], qy = (py - dy * t) * data[o + 15], qz = (pz - dz * t) * data[o + 13];
        e = (Math.sqrt(qx * qx + qy * qy + qz * qz) - data[o + 10] - data[o + 11] * t) * data[o + 14];
      } else if (type === ELLIPSOID) {
        const ct = data[o + 10], st = data[o + 11], cr = data[o + 12], sr = data[o + 13];
        const ax = px * cr + py * sr, ay = py * cr - px * sr;
        const by = ay * ct + pz * st, bz = pz * ct - ay * st;
        const ix = data[o + 6], iy = data[o + 7], iz = data[o + 8];
        const kx = ax * ix, ky = by * iy, kz = bz * iz;
        const k0 = Math.sqrt(kx * kx + ky * ky + kz * kz);
        const gx = kx * ix, gy = ky * iy, gz = kz * iz;
        const k1 = Math.sqrt(gx * gx + gy * gy + gz * gz);
        e = k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -data[o + 9];
      } else {
        const ct = data[o + 10], st = data[o + 11];
        const by = py * ct + pz * st, bz = pz * ct - py * st;
        const qx = Math.abs(px) - data[o + 6], qy = Math.abs(by) - data[o + 7], qz = Math.abs(bz) - data[o + 8];
        const ox = qx > 0 ? qx : 0, oy = qy > 0 ? qy : 0, oz = qz > 0 ? qz : 0;
        e = Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(0, Math.max(qx, qy, qz)) - data[o + 9];
      }
      const k = data[o + 2];
      if (data[o + 1] === 0) {
        const h = k - Math.abs(d - e);
        d = (d < e ? d : e) - (h > 0 ? (h * h) / (4 * k) : 0);
      } else {
        const c = -e, h = k - Math.abs(d - c);
        d = (d > c ? d : c) + (h > 0 ? (h * h) / (4 * k) : 0);
      }
    }
    return d;
  }
}

// Distance along a ray from inside the field to its surface, at most `far`.
export function trace(f, ox, oy, oz, dx, dy, dz, far, least = 0.004) {
  let t = 0, d = f(ox, oy, oz);
  if (d >= 0) return 0;
  let before = 0;
  for (let i = 0; i < 400 && t < far; i++) {
    let low = d;
    before = t;
    t += Math.max(least, -d * 0.85);
    if (t >= far) t = far;
    d = f(ox + dx * t, oy + dy * t, oz + dz * t);
    if (d >= 0) {
      // The field is close to linear here: false position, with the end that stays
      // put halved so that it cannot stall, takes two or three looks.
      let lo = before, hi = t, high = d, m = t;
      for (let k = 0, side = 0; k < 7; k++) {
        m = lo + ((hi - lo) * low) / (low - high);
        const e = f(ox + dx * m, oy + dy * m, oz + dz * m);
        if (Math.abs(e) < 4e-5 || hi - lo < 4e-5) break;
        if (e < 0) { lo = m; low = e; if (side < 0) high *= 0.5; side = -1; } else { hi = m; high = e; if (side > 0) low *= 0.5; side = 1; }
      }
      return m;
    }
    if (t === far) break;
  }
  return far;
}
