import { windowVisibility } from './layout.js';

// Per-vertex light baked at load: how much daylight each point can see past the
// neighbouring trim and out of the windows, and how much of the ambient
// lighting reaches it. A coarse voxel grid stands in for ray casting.

const CELL = 0.02;
const MIN = [-1.3, -0.4, -1.3], NX = 130, NY = 105, NZ = 140;
const STEPS = [0.034, 0.055, 0.08, 0.11, 0.15, 0.2, 0.27, 0.36, 0.48], NS = STEPS.length;
const DIRS = 26;

export class Baker {
  constructor() {
    this.grid = new Uint8Array(NX * NY * NZ);
    this.dir = new Float32Array(DIRS * 3);
    this.off = new Int32Array(DIRS * NS);
    for (let i = 0; i < DIRS; i++) {
      const y = 1 - (2 * (i + 0.5)) / DIRS, r = Math.sqrt(1 - y * y), a = i * 2.399963, d = [r * Math.cos(a), y, r * Math.sin(a)];
      this.dir.set(d, i * 3);
      STEPS.forEach((s, k) => { this.off[i * NS + k] = Math.round((d[0] * s) / CELL) + Math.round((d[1] * s) / CELL) * NX + Math.round((d[2] * s) / CELL) * NX * NY; });
    }
  }

  index(x, y, z) {
    const i = Math.floor((x - MIN[0]) / CELL), j = Math.floor((y - MIN[1]) / CELL), k = Math.floor((z - MIN[2]) / CELL);
    return i < 0 || j < 0 || k < 0 || i >= NX || j >= NY || k >= NZ ? 0 : i + j * NX + k * NX * NY;
  }

  // Marks the cells a part passes through; m is its Matrix4 to car axes.
  occupy(part, m) {
    const { pos, idx } = part, g = this.grid, e = m.elements, p = new Float64Array(9);
    for (let t = 0; t < idx.length; t += 3) {
      for (let k = 0; k < 3; k++) {
        const v = idx[t + k] * 3, x = pos[v], y = pos[v + 1], z = pos[v + 2];
        p[k * 3] = e[0] * x + e[4] * y + e[8] * z + e[12];
        p[k * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
        p[k * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      }
      const l = Math.max(Math.abs(p[0] - p[3]) + Math.abs(p[1] - p[4]) + Math.abs(p[2] - p[5]), Math.abs(p[0] - p[6]) + Math.abs(p[1] - p[7]) + Math.abs(p[2] - p[8]));
      const n = Math.min(60, Math.ceil(l / 0.016));
      for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
        const a = n ? i / n : 0.33, b = n ? j / n : 0.33, c = 1 - a - b;
        g[this.index(p[0] * c + p[3] * a + p[6] * b, p[1] * c + p[4] * a + p[7] * b, p[2] * c + p[5] * a + p[8] * b)] = 1;
      }
    }
  }

  // Writes occlusion (255 = open sky all round) to tint[4i + 3] and the glow of
  // the ambient strips to bake[4i], of the screens to bake[4i + 1], from `first`.
  // lamps: flat [x, y, z, strength, channel] list.
  light(part, m, lamps, tint, bake, first) {
    const { pos, nrm, stride } = part, n = part.count, e = m.elements, g = this.grid, last = g.length, { dir, off } = this;
    const lead = stride > 1 ? 2 : 0;
    for (let i = 0; i < n; i += stride) {
      const o = (i + lead) * 3, a = pos[o], b = pos[o + 1], c = pos[o + 2], p = nrm[o], q = nrm[o + 1], r = nrm[o + 2];
      const x = e[0] * a + e[4] * b + e[8] * c + e[12], y = e[1] * a + e[5] * b + e[9] * c + e[13], z = e[2] * a + e[6] * b + e[10] * c + e[14];
      const u = e[0] * p + e[4] * q + e[8] * r, v = e[1] * p + e[5] * q + e[9] * r, w = e[2] * p + e[6] * q + e[10] * r;
      const base = this.index(x + u * 0.022, y + v * 0.022, z + w * 0.022);
      let sum = 0, tot = 0;
      for (let k = 0; k < DIRS; k++) {
        const dx = dir[k * 3], dy = dir[k * 3 + 1], dz = dir[k * 3 + 2], cos = dx * u + dy * v + dz * w;
        if (cos <= 0.05) continue;
        tot += cos;
        let hit = -1;
        for (let s = 0; s < NS; s++) {
          const at = base + off[k * NS + s];
          if (at > 0 && at < last && g[at] !== 0) { hit = s; break; }
        }
        // Blocked rays still return some light bounced off the trim.
        if (hit >= 0) sum += cos * (0.05 + 0.33 * STEPS[hit]);
        else sum += cos * (0.2 + 0.8 * windowVisibility(x, y, z, dx, dy, dz, 0.12));
      }
      let g0 = 0, g1 = 0;
      for (let k = 0; k < lamps.length; k += 5) {
        const dx = lamps[k] - x, dy = lamps[k + 1] - y, dz = lamps[k + 2] - z, r2 = dx * dx + dy * dy + dz * dz;
        if (r2 > 0.3) continue;
        const cos = (dx * u + dy * v + dz * w) / Math.sqrt(r2 + 1e-6) + 0.12;
        if (cos <= 0) continue;
        const f = (cos * lamps[k + 3] * (1 - r2 / 0.3)) / (r2 + 0.004);
        if (lamps[k + 4]) g1 += f; else g0 += f;
      }
      const ao = Math.round(255 * Math.sqrt(Math.min(1, sum / (tot || 1)))), l0 = 255 * Math.sqrt(Math.min(1, g0)), l1 = 255 * Math.sqrt(Math.min(1, g1));
      for (let j = 0; j < stride; j++) {
        const t = (first + i + j) * 4;
        tint[t + 3] = ao; bake[t] = l0; bake[t + 1] = l1;
      }
    }
  }
}
