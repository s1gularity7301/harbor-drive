// The ground right beside the road, as strips that follow the road instead of
// the terrain grid: berms, cut faces and embankments stay crisp and smooth.
// Numbers only, because a worker shapes them; roadVerge.js draws them.
import { leeward } from './roadSun.js';
import { Refinement } from './terrainRefine.js';
import { coverSlack, groundWeights, PORTAL_ROOF } from './terrainTiles.js';
import { LEFT, RIGHT, TUNNEL } from './trackProfile.js';

const ROWS = 18; // sixteen steps out to the terrain, and a skirt

// Distances beyond the road edge for each row of a cross-section.
// One pattern throughout, so rows never jump between neighbouring stations.
function rowsFor(crest, reach, width, shelf, wall, out) {
  const level = Math.min(shelf, reach - 3), foot = Math.min(level + wall / 9, reach - 2.5), flat = level - width;
  out.length = 0;
  out.push(width, width + 0.22 * flat, width + 0.5 * flat, width + 0.78 * flat, level, foot + 0.01);
  const top = Math.min(Math.max(crest, foot + 0.6), reach - 1.5);
  for (let i = 1; i <= 7; i++) out.push(foot + ((top - foot) * i) / 7);
  const left = ROWS - 1 - out.length;
  for (let i = 1; i <= left; i++) out.push(top + (reach - top) * Math.pow(i / left, 1.2));
  out.push(reach + 0.25); // skirt, dropped below the terrain tile it meets
  return out;
}

// Sorts the ground triangles into squares by where they lie, to find the one
// under a point: `list` holds places in `seen`, from start[square] on.
export function pigeonhole({ P, seen, ground }, size = 1.5) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const t of ground) for (let q = 0; q < 3; q++) {
    const k = seen[t + q] * 3;
    x0 = Math.min(x0, P[k]); x1 = Math.max(x1, P[k]); z0 = Math.min(z0, P[k + 2]); z1 = Math.max(z1, P[k + 2]);
  }
  const cols = Math.floor((x1 - x0) / size) + 1, rows = Math.floor((z1 - z0) / size) + 1;
  const start = new Uint32Array(cols * rows + 1);
  const each = (visit) => {
    for (const t of ground) {
      const a = seen[t] * 3, b = seen[t + 1] * 3, c = seen[t + 2] * 3;
      const r1 = ((Math.max(P[a + 2], P[b + 2], P[c + 2]) - z0) / size) | 0, c1 = ((Math.max(P[a], P[b], P[c]) - x0) / size) | 0;
      for (let r = ((Math.min(P[a + 2], P[b + 2], P[c + 2]) - z0) / size) | 0; r <= r1; r++) {
        for (let q = ((Math.min(P[a], P[b], P[c]) - x0) / size) | 0; q <= c1; q++) visit(r * cols + q, t);
      }
    }
  };
  each((square) => { start[square + 1]++; });
  for (let i = 0; i < cols * rows; i++) start[i + 1] += start[i];
  const list = new Uint32Array(start[cols * rows]), next = start.slice();
  each((square, t) => { list[next[square]++] = t; });
  return { size, x0, z0, cols, rows, start, list };
}

export function shapeVerges({ profile, field, stations, sun }) {
  const { info } = field, w4 = [0, 0, 0, 0], rows = [], done = [];

  // `ground` lists the triangles of `seen` that are ground rather than skirt.
  const open = (chunk) => ({ chunk, P: [], N: [], W: [], seen: [], shade: [], ground: [] });
  const close = (out) => {
    if (!out.seen.length) return;
    done.push({
      chunk: out.chunk, holes: pigeonhole(out),
      P: new Float32Array(out.P), N: new Float32Array(out.N), W: new Uint8Array(out.W),
      seen: new Uint32Array(out.seen), shade: new Uint32Array(out.shade),
    });
  };

  // A strip over `columns` (one ghost at each end) by `steps` + 1 rows, plus a skirt
  // row if there is one. evaluate() fills a column and says whether it is hidden.
  const strip = (out, columns, steps, skirt, evaluate, flip) => {
    const n = columns.length, R = steps + 1 + (skirt ? 1 : 0), C = n - 3;
    const P = new Float32Array(n * R * 3), G = new Uint8Array(n * R * 4), D = new Float32Array(n * R), hide = new Uint8Array(n);
    for (let c = 0; c < n; c++) hide[c] = evaluate(columns[c], c * R, P, G, D) ? 1 : 0;
    // The refined grid is indexed [row][column]; everything else [column][row].
    const V = C + 1, K = (k) => ((k % V) + 1) * R + ((k / V) | 0);
    const N = new Float32Array(n * R * 3);
    for (let c = 1; c < n - 1; c++) {
      for (let r = 0; r < R; r++) {
        const k = c * R + r, a = k - R, b = k + R, u = r > 0 ? k - 1 : k, v = r < steps ? k + 1 : k;
        const ax = P[b * 3] - P[a * 3], ay = P[b * 3 + 1] - P[a * 3 + 1], az = P[b * 3 + 2] - P[a * 3 + 2];
        const bx = P[v * 3] - P[u * 3], by = P[v * 3 + 1] - P[u * 3 + 1], bz = P[v * 3 + 2] - P[u * 3 + 2];
        const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
        const s = (ny < 0 ? -1 : 1) / (Math.hypot(nx, ny, nz) || 1);
        N[k * 3] = nx * s; N[k * 3 + 1] = ny * s; N[k * 3 + 2] = nz * s;
      }
    }
    const grid = new Refinement(C, steps, 16);
    grid.measure((q, qa, qb) => {
      const c = q % V, r = (q / V) | 0;
      if (c === 0 || c === C || !skirt) return Infinity;        // the next strip's edge
      if (r === 0) return columns[c + 1].own ? Infinity : 0; // the road's edge
      const h = hide[c] + hide[c + 2];
      if (hide[c + 1]) { if (h === 2) return 0; return Infinity; }
      if (h) return Infinity;
      const k = K(q), a = K(qa), b = K(qb), d = D[k];
      const mx = P[k * 3] - (P[a * 3] + P[b * 3]) / 2, my = P[k * 3 + 1] - (P[a * 3 + 1] + P[b * 3 + 1]) / 2, mz = P[k * 3 + 2] - (P[a * 3 + 2] + P[b * 3 + 2]) / 2;
      // Off the surface, and sideways within it: a chord must not cut across a bend.
      const off = mx * N[k * 3] + my * N[k * 3 + 1] + mz * N[k * 3 + 2];
      const ex = P[b * 3] - P[a * 3], ez = P[b * 3 + 2] - P[a * 3 + 2], len = Math.hypot(ex, ez) || 1;
      const aside = Math.abs(mx * ez - mz * ex) / len, gap = d - D[(c + 1) * R];
      let e = Math.max(Math.abs(off) / (0.012 + 0.008 * Math.max(0, d - 1.5)), aside / Math.min(0.2, 0.003 + 0.25 * gap));
      const loose = 1 / (255 * coverSlack(d));
      for (let i = 0; i < 4; i++) e = Math.max(e, Math.abs(G[k * 4 + i] - (G[a * 4 + i] + G[b * 4 + i]) / 2) * loose);
      return e;
    });
    // Long triangles can fold over themselves where rows crowd at the foot of a
    // wall: put the detail back there.
    for (let folded = true, pass = 0; folded && pass < 6; pass++) {
      folded = false;
      grid.triangles((qa, qb, qc) => {
        const a = K(qa) * 3, b = K(qb) * 3, c = K(qc) * 3;
        const up = (P[b + 2] - P[a + 2]) * (P[c] - P[a]) - (P[b] - P[a]) * (P[c + 2] - P[a + 2]);
        if (flip ? up < 0 : up > 0) return;
        folded = true;
        for (const q of [qa, qb, qc]) {
          const c0 = q % V, r0 = (q / V) | 0;
          for (let r = Math.max(1, r0 - 1); r <= Math.min(steps, r0 + 1); r++) {
            for (let i = Math.max(0, c0 - 1); i <= Math.min(C, c0 + 1); i++) grid.error[r * V + i] = Infinity;
          }
        }
      });
      if (folded) grid.settle();
    }

    const place = new Int32Array(n * R).fill(-1);
    const put = (k) => {
      if (place[k] < 0) {
        place[k] = out.P.length / 3;
        for (let i = 0; i < 3; i++) { out.P.push(P[k * 3 + i]); out.N.push(N[k * 3 + i]); }
        for (let i = 0; i < 4; i++) out.W.push(G[k * 4 + i]);
      }
      return place[k];
    };
    grid.triangles((qa, qb, qc) => {
      if (hide[(qa % V) + 1] && hide[(qb % V) + 1] && hide[(qc % V) + 1]) return;
      const a = K(qa), b = K(flip ? qc : qb), c = K(flip ? qb : qc);
      out.ground.push(out.seen.length);
      out.seen.push(put(a), put(b), put(c));
      if (leeward(P, a, b, c, sun)) out.shade.push(place[a], place[b], place[c]);
    });
    if (!skirt) return;
    let last = -1;
    for (let c = 1; c < n - 1; c++) {
      const k = c * R + steps;
      if (place[k] < 0) continue;
      if (last > 0 && !(hide[c] && hide[last])) {
        const a = put(last * R + steps), b = put(last * R + steps + 1), d = put(k), e = put(k + 1);
        if (flip) out.seen.push(a, d, b, b, d, e); else out.seen.push(a, b, d, b, e, d);
      }
      last = c;
    }
  };

  const store = (k, p, P, G, D, d, steep, drop = 0) => {
    D[k] = d;
    P[k * 3] = p[0]; P[k * 3 + 1] = p[1] - drop; P[k * 3 + 2] = p[2];
    groundWeights(profile, info, steep, p[0], p[2], p[1], w4);
    for (let q = 0; q < 4; q++) G[k * 4 + q] = Math.round(Math.min(1, Math.max(0, w4[q])) * 255);
  };

  for (const chunk of stations.chunks) {
    if (chunk.kind !== 'open') continue;
    const out = open(chunk.index);
    for (const side of [LEFT, RIGHT]) {
      strip(out, chunk.ghosts, ROWS - 2, true, (st, base, P, G, D) => {
        const v = (key) => profile.valueAt(key, side, st.s);
        const { width } = field.readStrip(side, st.at.i, st.at.f);
        rowsFor(stations.crest(st, side), v('reach'), width, Math.max(v('shelf'), width + 0.05), v('wall'), rows);
        let quay = 0, before = null;
        for (let r = 0; r < ROWS; r++) {
          const p = stations.beside(st, side, rows[r]);
          let ny = 1;
          if (before) {
            const run = Math.max(rows[r] - rows[r - 1], 0.02), rise = p[1] - before[1];
            ny = run / Math.hypot(run, rise);
          }
          if (info.quay) quay++;
          store(base + r, p, P, G, D, rows[r], ny, r === ROWS - 1 ? 1.4 : info.quay ? 1.6 : 0);
          before = p;
        }
        return quay >= ROWS - 2;
      }, side === LEFT);
    }
    close(out);
  }

  // Lids of ground over the first metres of the tunnel, square to each portal.
  const { tunnel } = profile, across = 40, half = 28.4;
  for (const [from, dir] of [[tunnel.s0, 1], [tunnel.s1, -1]]) {
    const columns = [], out = open(-1);
    // The first columns are a hem, tucked in under the coping of the portal.
    for (let i = -2; i <= 9; i++) columns.push({ ...stations.station(from + dir * Math.max(0.02, (i * PORTAL_ROOF) / 8)), hem: i < 0 ? 1 : 0 });
    strip(out, columns, across, false, (st, base, P, G, D) => {
      for (let r = 0; r <= across; r++) {
        const l = -half + (2 * half * r) / across;
        const x = st.x + st.lx * l, z = st.z + st.lz * l, hem = Math.abs(l) <= TUNNEL.faceHalf ? st.hem : 0, back = -0.3 * dir * hem;
        store(base + r, [x + st.hx * back, field.roadside({ ...st.at, l }, x, z) - hem, z + st.hz * back], P, G, D, 0, 0.9);
      }
      return false;
    }, dir > 0);
    close(out);
  }
  return done;
}
