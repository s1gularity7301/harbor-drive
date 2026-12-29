// Fewer triangles for the light cockpit: whatever the driver can not see is left out,
// and what is finer than the picture is merged.

const AZ = 160, EL = 80, STEP = Math.PI / 80;

// How far one sees from `eye` in every direction, on a grid of two degrees.
export class Sight {
  constructor(eye) {
    this.eye = eye;
    this.far = new Float32Array(AZ * EL).fill(1e9);
  }

  cell(x, y, z) {
    const [a, b, c] = this.eye, u = x - a, v = y - b, w = z - c, d = Math.hypot(u, v, w) || 1e-6;
    this.d = d;
    this.i = Math.min(AZ - 1, Math.floor((Math.atan2(u, w) + Math.PI) / STEP));
    this.j = Math.min(EL - 1, Math.floor((Math.asin(v / d) + Math.PI / 2) / STEP));
    return this.i + this.j * AZ;
  }

  // Marks a triangle [x y z] * 3 as something that hides what lies behind it.
  hide(p) {
    const [a, b, c] = this.eye, near = Math.min(...[0, 3, 6].map((k) => Math.hypot(p[k] - a, p[k + 1] - b, p[k + 2] - c)));
    const l = Math.max(Math.hypot(p[0] - p[3], p[1] - p[4], p[2] - p[5]), Math.hypot(p[0] - p[6], p[1] - p[7], p[2] - p[8]), Math.hypot(p[3] - p[6], p[4] - p[7], p[5] - p[8]));
    const n = Math.min(80, Math.ceil(l / Math.max(0.004, near * STEP * 0.7)));
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
      const s = n ? i / n : 0.34, t = n ? j / n : 0.33, r = 1 - s - t;
      const k = this.cell(p[0] * r + p[3] * s + p[6] * t, p[1] * r + p[4] * s + p[7] * t, p[2] * r + p[5] * s + p[8] * t);
      if (this.d < this.far[k]) this.far[k] = this.d;
    }
  }

  // Whether a point may be seen; everything around it must lie nearer to say no.
  sees(x, y, z, slack = 0.02) {
    this.cell(x, y, z);
    const { d, i, j, far } = this;
    let open = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const f = far[((i + a + AZ) % AZ) + Math.min(EL - 1, Math.max(0, j + b)) * AZ];
      if (f > open) open = f;
    }
    return d < open + slack;
  }
}

// Merges the vertices of each grid cell and drops the triangles that collapse.
// `size(x, y, z)` is the cell's edge. Works on one part, so colours never mix.
export function merge(part, size) {
  const { pos, nrm, uv, col, idx } = part, n = pos.length / 3, map = new Map(), to = new Uint32Array(n);
  const P = [], N = [], T = [], C = [], count = [];
  for (let k = 0; k < n; k++) {
    const x = pos[k * 3], y = pos[k * 3 + 1], z = pos[k * 3 + 2], s = size(x, y, z);
    // Faces that look different ways stay apart, or edges would turn to mush
    const u = nrm[k * 3], v = nrm[k * 3 + 1], w = nrm[k * 3 + 2], a = Math.abs(u), b = Math.abs(v), c = Math.abs(w);
    const face = a > b && a > c ? (u > 0 ? 0 : 1) : b > c ? (v > 0 ? 2 : 3) : w > 0 ? 4 : 5;
    const key = (((Math.round(x / s) + 512) * 1024 + Math.round(y / s) + 512) * 1024 + Math.round(z / s) + 512) * 6 + face;
    let m = map.get(key);
    if (m === undefined) {
      map.set(key, m = count.length);
      P.push(0, 0, 0); N.push(0, 0, 0); T.push(uv[k * 2], uv[k * 2 + 1]);
      if (col) C.push(col[k * 3], col[k * 3 + 1], col[k * 3 + 2]);
      count.push(0);
    }
    to[k] = m;
    count[m]++;
    P[m * 3] += x; P[m * 3 + 1] += y; P[m * 3 + 2] += z;
    N[m * 3] += u; N[m * 3 + 1] += v; N[m * 3 + 2] += w;
  }
  for (let m = 0; m < count.length; m++) {
    const l = Math.hypot(N[m * 3], N[m * 3 + 1], N[m * 3 + 2]) || 1;
    for (let c = 0; c < 3; c++) { P[m * 3 + c] /= count[m]; N[m * 3 + c] /= l; }
  }
  const I = [], at = (m) => P[m * 3] + P[m * 3 + 1] * 7 + P[m * 3 + 2] * 49;
  for (let k = 0; k < idx.length; k += 3) {
    const a = to[idx[k]], b = to[idx[k + 1]], c = to[idx[k + 2]];
    if (a === b || b === c || a === c || at(a) === at(b) || at(b) === at(c)) continue;
    I.push(a, b, c);
  }
  part.pos = new Float32Array(P); part.nrm = new Float32Array(N); part.uv = new Float32Array(T); part.idx = new Uint32Array(I);
  if (col) part.col = new Float32Array(C);
  part.stride = 1;
  return part;
}
