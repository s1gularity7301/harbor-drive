// The body of a car as three uniform cubic B-spline surfaces (curvature continuous by
// construction), authored as a few control rows. Left half only; the mesher mirrors.
//   belt    wraps round the car: nose centre -> flank -> tail centre (v), top -> sill (u)
//   top     height field y = f(x, z): bonnet and rear deck
//   canopy  teardrop loft: roof centre -> side-glass base (u), cowl -> tail (v)
// A crease is three control rows run close together, so it has a natural fillet
// and fades where the rows part.
import { clamp } from '../../core/math.js';

const B = new Float64Array(4), D = new Float64Array(4), B2 = new Float64Array(4), D2 = new Float64Array(4);

function basis(t, b, d) {
  const s = 1 - t, t2 = t * t;
  b[0] = (s * s * s) / 6;
  b[1] = (3 * t2 * t - 6 * t2 + 4) / 6;
  b[2] = (-3 * t2 * t + 3 * t2 + 3 * t + 1) / 6;
  b[3] = (t2 * t) / 6;
  d[0] = -0.5 * s * s;
  d[1] = 0.5 * (3 * t2 - 4 * t);
  d[2] = 0.5 * (-3 * t2 + 2 * t + 1);
  d[3] = 0.5 * t2;
}

export class Net {
  // point(i, j) -> [x, y, z] for i in -1..m, j in -1..n (phantoms included).
  constructor(m, n, point) {
    this.m = m;
    this.n = n;
    this.w = n + 2;
    this.c = new Float64Array((m + 2) * (n + 2) * 3);
    for (let i = -1; i <= m; i++) {
      for (let j = -1; j <= n; j++) this.c.set(point(i, j), ((i + 1) * this.w + j + 1) * 3);
    }
  }

  // Writes position to out.x/y/z and the unit normal to out.nx/ny/nz.
  eval(u, v, out, flip = 1) {
    const { m, n, w, c } = this;
    const iu = clamp(Math.floor(u), 0, m - 2), iv = clamp(Math.floor(v), 0, n - 2);
    basis(u - iu, B, D);
    basis(v - iv, B2, D2);
    let x = 0, y = 0, z = 0, ux = 0, uy = 0, uz = 0, vx = 0, vy = 0, vz = 0;
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 4; j++) {
        const k = ((iu + i) * w + iv + j) * 3;
        const p = B[i] * B2[j], pu = D[i] * B2[j], pv = B[i] * D2[j];
        const cx = c[k], cy = c[k + 1], cz = c[k + 2];
        x += p * cx; y += p * cy; z += p * cz;
        ux += pu * cx; uy += pu * cy; uz += pu * cz;
        vx += pv * cx; vy += pv * cy; vz += pv * cz;
      }
    }
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = flip / (Math.hypot(nx, ny, nz) || 1);
    out.x = x; out.y = y; out.z = z;
    out.nx = nx * l; out.ny = ny * l; out.nz = nz * l;
    return out;
  }
}

export const pt = () => ({ x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, u: 0, v: 0 });

// Everything a car's own files need to know about its skin. What goes in:
//   top     { z0, dz, dx, rows }: rows[i][k] is the height at x = i * dx, z = z0 - k * dz
//   out     widest plan outline from the middle of the nose to the middle of the tail: [x, z]
//   inner   the line it is joined to over the car, station by station: [x, z]
//   rows    from top to underside: { frac } lies on the height field at that share of the way
//           to `inner`; { d, y } has the distance inboard of the outline and the height
//   crest   the row that bonnet and rear deck meet; fit: which of the top's columns follow
//           it, [first, last], and between which stations of the outline it is looked for
//   line    the row along which lengths round the car are measured
//   flank   [first, last] station of the side; nose, tail: the last and the first station of
//           the two ends
//   canopy  { z0, dz, top, railX, railY, baseX, baseY }, a value for every section; fall:
//           how much of the way down to the rail the roof has come at 42 and 80 % of it
//   pillar  half widths of the painted band along the roof rail, [inboard, outboard] by z
//   middle  height of the point inside the cabin from which the canopy is measured
export function createShape({ top: T, out: OUT, inner: IN, rows: ROWS, crest = 2, fit = [2, 13, 3, 18], line = 7, flank = [2.5, 18.5], nose = 5, tail = 16, canopy: CAN, pillar, middle = 0.55 }) {
  const NV = OUT.length, NU = ROWS.length, { z0: TOP_Z0, dz: TOP_DZ, dx: TOP_DX } = T, TOP = T.rows.map((r) => [...r]);
  const LAST = TOP.length - 1, COLS = TOP[0].length;

  // The height field is fitted to pass through the inner crest row, so bonnet and deck
  // meet the wings without a step at their shut lines.
  const crestAt = (z) => {
    const { d, y } = ROWS[crest], P = OUT.map((o, j) => {
      const dx = IN[j][0] - o[0], dz = IN[j][1] - o[1], l = Math.hypot(dx, dz);
      return [o[0] + (dx / l) * d[j], y[j], o[1] + (dz / l) * d[j]];
    });
    for (let j = fit[2]; j < fit[3]; j++) {
      if (P[j][2] >= z && P[j + 1][2] < z) {
        const t = (P[j][2] - z) / (P[j][2] - P[j + 1][2]);
        return [P[j][0] + (P[j + 1][0] - P[j][0]) * t, P[j][1] + (P[j + 1][1] - P[j][1]) * t];
      }
    }
    return null;
  };
  const makeTop = () => new Net(LAST + 1, COLS, (i, j) => {
    const row = TOP[clamp(Math.abs(i), 0, LAST)];
    return [i * TOP_DX, row[clamp(j, 0, COLS - 1)], TOP_Z0 - j * TOP_DZ];
  });
  let topNet = makeTop();
  for (let pass = 0; pass < 10; pass++) {
    const p = pt();
    for (let k = fit[0]; k <= fit[1]; k++) {
      const z = TOP_Z0 - k * TOP_DZ, c = crestAt(z);
      if (!c) continue;
      const err = c[1] - topNet.eval(c[0] / TOP_DX, k, p).y;
      TOP[LAST - 1][k] += err * 1.1;
      TOP[LAST][k] = TOP[LAST - 1][k] + (TOP[LAST - 1][k] - TOP[LAST - 2][k]) * 0.6;
    }
    topNet = makeTop();
  }
  // The net is uniform in x and z, so the parameters are linear in both.
  const topAt = (x, z, out) => topNet.eval(x / TOP_DX, (TOP_Z0 - z) / TOP_DZ, out);
  const tmpTop = pt();
  const topY = (x, z) => topAt(Math.abs(x), z, tmpTop).y;

  const beltRow = (i, j) => {
    const o = OUT[j], q = IN[j], row = ROWS[i];
    const dx = q[0] - o[0], dz = q[1] - o[1], len = Math.hypot(dx, dz);
    const d = row.frac ? row.frac * len : row.d[j];
    const x = o[0] + (dx / len) * d, z = o[1] + (dz / len) * d;
    return [x, row.y ? row.y[j] : topY(x, z), z];
  };
  const beltNet = new Net(NU, NV, (i, j) => {
    // Phantom columns mirror across the centreline: no ridge down the middle.
    const jj = j < 0 ? -j : j >= NV ? 2 * NV - 2 - j : j;
    const side = jj === j ? 1 : -1;
    const at = (k) => beltRow(k, jj);
    let p;
    if (i < 0) p = at(0).map((c, k) => 2 * c - at(1)[k]);
    else if (i >= NU) p = at(NU - 1).map((c, k) => 2 * c - at(NU - 2)[k]);
    else p = at(i);
    return [p[0] * side, p[1], p[2]];
  });
  const beltAt = (u, v, out) => {
    beltNet.eval(u, v, out);
    out.u = u;
    out.v = v;
    return out;
  };

  // Station v where the belt row u crosses a given z on the flank, or x on the ends.
  const tmpFind = pt();
  function beltV(u, { z, frontX, rearX }) {
    let lo, hi, f;
    if (z !== undefined) [lo, hi, f] = [...flank, (p) => z - p.z];
    else if (frontX !== undefined) [lo, hi, f] = [0, nose, (p) => p.x - frontX];
    else [lo, hi, f] = [tail, NV - 1, (p) => rearX - p.x];
    for (let k = 0; k < 40; k++) {
      const mid = (lo + hi) / 2;
      if (f(beltAt(u, mid, tmpFind)) < 0) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  }

  // ---------------------------------------------------------------- lengths round the car
  const probe = pt();
  // Arc length from the nose, along the crease row.
  const ARC_N = 420, arcs = new Float64Array(ARC_N + 1);
  {
    let px, pz;
    for (let k = 0; k <= ARC_N; k++) {
      beltAt(line, (k / ARC_N) * (NV - 1), probe);
      arcs[k] = k ? arcs[k - 1] + Math.hypot(probe.x - px, probe.z - pz) : 0;
      px = probe.x; pz = probe.z;
    }
  }
  const arcOf = (v) => {
    const f = clamp((v / (NV - 1)) * ARC_N, 0, ARC_N - 1e-6), k = Math.floor(f);
    return arcs[k] + (arcs[k + 1] - arcs[k]) * (f - k);
  };
  const arcEnd = arcs[ARC_N];
  const vOfArc = (s) => {
    let lo = 0, hi = ARC_N;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (arcs[m] <= s) lo = m; else hi = m; }
    return ((lo + (s - arcs[lo]) / (arcs[hi] - arcs[lo])) / ARC_N) * (NV - 1);
  };
  // Place in the picture of the shut lines and small openings: along the outline of the
  // car, and down the flank.
  const U1 = NU - 1;
  const beltUv = (p) => [arcOf(p.v) / arcEnd, ((p.u - PICTURE.u0) / (U1 - PICTURE.u0)) * (PICTURE.belt - 8) / PICTURE.h];
  // Signed chord down the section from a reference row: a local "height below the line".
  const refCache = pt();
  const below = (uref) => (p) => {
    const u = typeof uref === 'function' ? uref(p.v) : uref;
    beltAt(u, p.v, refCache);
    return Math.sign(p.u - u) * Math.hypot(p.x - refCache.x, p.y - refCache.y, p.z - refCache.z);
  };
  // Belt parameters (u, v) of a point given as arc length s and drop a below a row.
  function beltPoint(uref, s, a, depth, out = pt()) {
    const v = vOfArc(s), u0 = typeof uref === 'function' ? uref(v) : uref;
    const f = below(uref);
    let lo = u0 - 2.5, hi = u0 + 4;
    lo = Math.max(lo, 0); hi = Math.min(hi, NU - 1);
    for (let k = 0; k < 26; k++) {
      const m = (lo + hi) / 2;
      if (f(beltAt(m, v, probe)) < a) lo = m; else hi = m;
    }
    beltAt((lo + hi) / 2, v, out);
    out.x -= out.nx * depth; out.y -= out.ny * depth; out.z -= out.nz * depth;
    return out;
  }
  // Belt parameter u at a height, at station v. from, to: where to look.
  const uAtHeight = (v, y, from = 4.5, to = NU - 1.5) => {
    let lo = from, hi = to;
    for (let k = 0; k < 26; k++) { const m = (lo + hi) / 2; if (beltAt(m, v, probe).y > y) lo = m; else hi = m; }
    return (lo + hi) / 2;
  };

  // ---------------------------------------------------------------- canopy
  const CAN_Z0 = CAN.z0, CAN_DZ = CAN.dz, NC = CAN.top.length, [FALL1, FALL2] = CAN.fall ?? [0.10, 0.42];
  const canRow = (i, j) => {
    const t = CAN.top[j], rx = CAN.railX[j], ry = CAN.railY[j], bx = CAN.baseX[j], by = CAN.baseY[j];
    const z = CAN_Z0 - j * CAN_DZ;
    const mix = (k, bulge) => [rx + (bx - rx) * k + bulge, ry + (by - ry) * k + bulge * 0.3, z];
    switch (i) {
      case 0: return [0, t, z];
      case 1: return [rx * 0.42, t - (t - ry) * FALL1, z];
      case 2: return [rx * 0.80, t - (t - ry) * FALL2, z];
      case 3: return [rx * 1.02, ry + 0.004, z];
      case 4: return mix(0.30, 0.012);
      case 5: return mix(0.66, 0.013);
      case 6: return mix(1, 0);
      default: return [bx + 0.012, by - 0.10, z];
    }
  };
  const canNet = new Net(8, NC, (i, j) => {
    const jj = clamp(j, 0, NC - 1);
    const at = (k) => {
      const p = canRow(k, jj);
      if (jj !== j) { // straight extension past the ends
        const q = canRow(k, j < 0 ? 1 : NC - 2);
        return p.map((c, a) => 2 * c - q[a]);
      }
      return p;
    };
    if (i < 0) { const p = at(1); return [-p[0], p[1], p[2]]; }
    if (i > 7) return at(7).map((c, k) => 2 * c - at(6)[k]);
    return at(i);
  });
  const canopyAt = (u, z, out) => {
    canNet.eval(u, (CAN_Z0 - z) / CAN_DZ, out);
    out.u = u;
    out.v = z;
    return out;
  };

  // Signed radial distance to the canopy skin (+ outside), from a polar table of its
  // sections, so the body can be trimmed against the glass without intersecting meshes.
  const GW = 260, GA = 96, G_CY = middle, A0 = -0.35, A1 = Math.PI / 2;
  const gapTable = new Float32Array((GW + 1) * (GA + 1));
  {
    const p = pt();
    for (let j = 0; j <= GW; j++) {
      const z = CAN_Z0 - (j / GW) * CAN_DZ * (NC - 1);
      let k = GA, pa = A1, pr = canopyAt(0, z, p).y - G_CY;
      for (let s = 0; s <= 140; s++) {
        canopyAt((s / 140) * 7, z, p);
        const a = Math.atan2(p.y - G_CY, p.x), r = Math.hypot(p.y - G_CY, p.x);
        while (k >= 0 && A0 + (k / GA) * (A1 - A0) >= a) {
          const at = A0 + (k / GA) * (A1 - A0);
          gapTable[j * (GA + 1) + k] = pa === a ? r : pr + ((r - pr) * (pa - at)) / (pa - a);
          k--;
        }
        pa = a;
        pr = r;
      }
      for (; k >= 0; k--) gapTable[j * (GA + 1) + k] = pr;
    }
  }
  function canopyGap(x, y, z) {
    const fz = clamp(((CAN_Z0 - z) / (CAN_DZ * (NC - 1))) * GW, 0, GW - 1e-6);
    const fa = clamp(((Math.atan2(y - G_CY, Math.abs(x)) - A0) / (A1 - A0)) * GA, 0, GA - 1e-6);
    const j = Math.floor(fz), k = Math.floor(fa), a = fz - j, b = fa - k, o = j * (GA + 1) + k;
    const r0 = gapTable[o] * (1 - b) + gapTable[o + 1] * b;
    const r1 = gapTable[o + GA + 1] * (1 - b) + gapTable[o + GA + 2] * b;
    const past = z > CAN_Z0 ? 1 + z - CAN_Z0 : 0;
    return Math.hypot(y - G_CY, x) - (r0 * (1 - a) + r1 * a) + past;
  }

  return { NU, NV, topAt, topY, beltAt, beltV, arcOf, arcEnd, vOfArc, beltUv, below, beltPoint, uAtHeight, CAN_Z0, CAN_DZ, canopyAt, canopyGap, pillarBand: pillar, spine: { z0: CAN_Z0, z1: CAN_Z0 - CAN_DZ * (NC - 1) } };
}

// The picture of shut lines and small openings, 2048 x 1024 in every tier (half of it in
// lite): the belt fills the upper part from row u0 down. WHITE is a spot with nothing on it.
export const PICTURE = { w: 2048, h: 1024, belt: 640, u0: 0.9 };
export const WHITE = [2000 / PICTURE.w, 980 / PICTURE.h];
