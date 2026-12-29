// Adaptive triangles over a regular grid (right-triangle bisection). A vertex is
// kept only where the surface needs it, and both triangles on an edge read the
// same decision, so there are never cracks.
//
// error[k] is how badly vertex k would be missed, in units of what is allowed
// there: a triangle splits while the vertex halfway along its long side is above
// 1. Infinity pins a vertex, 0 leaves it free to go.
export class Refinement {
  // Cells across and along, and the side of the largest square (a power of two).
  constructor(cols, rows, block) {
    Object.assign(this, { cols, rows, block, w: cols + 1 });
    this.error = new Float32Array((cols + 1) * (rows + 1));
    this.roots = [];
    const place = (c, r, n) => {
      if (c >= cols || r >= rows) return;
      if (c + n <= cols && r + n <= rows) { this.roots.push(c, r, n); return; }
      const h = n / 2;
      place(c, r, h); place(c + h, r, h); place(c, r + h, h); place(c + h, r + h, h);
    };
    for (let r = 0; r < rows; r += block) for (let c = 0; c < cols; c += block) place(c, r, block);
  }

  // Ask miss(k, a, b) for each vertex k that would vanish between a and b.
  measure(miss) {
    const { cols, rows, block, w, error } = this;
    for (let t = 1; 2 * t <= block; t *= 2) {
      const d = 2 * t;
      for (let r = 0; r <= rows; r += t) {
        const across = (r / t) % 2 === 0;
        for (let c = across ? t : 0; c <= cols; c += d) {
          const k = r * w + c, step = across ? t : t * w;
          if (across ? c + t > cols : r + t > rows) continue;
          error[k] = miss(k, k - step, k + step);
          // Smaller squares next door already have a corner here.
          if (across ? r < rows && r + d > rows : c < cols && c + d > cols) error[k] = Infinity;
        }
      }
      for (let r = t; r + t <= rows; r += d) {
        for (let c = t; c + t <= cols; c += d) {
          const k = r * w + c, step = ((c + r - d) / d) % 2 === 0 ? t * w + t : t * w - t;
          error[k] = miss(k, k - step, k + step);
        }
      }
    }
    this.settle();
  }

  // A vertex is needed wherever a finer one hangs from it.
  settle() {
    const { cols, rows, block, w, error } = this;
    for (let t = 1; 2 * t <= block; t *= 2) {
      const d = 2 * t, h = t / 2;
      if (h >= 1) {
        for (let r = 0; r <= rows; r += t) {
          for (let c = (r / t) % 2 === 0 ? t : 0; c <= cols; c += d) {
            const k = r * w + c;
            let e = error[k];
            if (r >= h && c >= h) e = Math.max(e, error[k - h * w - h]);
            if (r >= h && c + h <= cols) e = Math.max(e, error[k - h * w + h]);
            if (r + h <= rows && c >= h) e = Math.max(e, error[k + h * w - h]);
            if (r + h <= rows && c + h <= cols) e = Math.max(e, error[k + h * w + h]);
            error[k] = e;
          }
        }
      }
      for (let r = t; r + t <= rows; r += d) {
        for (let c = t; c + t <= cols; c += d) {
          const k = r * w + c;
          error[k] = Math.max(error[k], error[k - t], error[k + t], error[k - t * w], error[k + t * w]);
        }
      }
    }
  }

  // Calls face(a, b, c), wound like the cell (0,0) (0,1) (1,1).
  triangles(face) {
    const { w, error, roots } = this;
    const split = (pc, pr, qc, qr, oc, or) => {
      if ((pc + qc) % 2 === 0 && (pr + qr) % 2 === 0) {
        const mc = (pc + qc) / 2, mr = (pr + qr) / 2;
        if (error[mr * w + mc] > 1) {
          split(oc, or, pc, pr, mc, mr);
          split(qc, qr, oc, or, mc, mr);
          return;
        }
      }
      face(pr * w + pc, qr * w + qc, or * w + oc);
    };
    for (let i = 0; i < roots.length; i += 3) {
      const c = roots[i], r = roots[i + 1], n = roots[i + 2];
      if (((c + r) / n) % 2 === 0) { split(c + n, r + n, c, r, c, r + n); split(c, r, c + n, r + n, c + n, r); }
      else { split(c, r + n, c + n, r, c, r); split(c + n, r, c, r + n, c + n, r + n); }
    }
  }

  // Height of the drawn triangles, for grids that are a single square. With
  // `drawn`, -Infinity where all three corners are in this.mask and nothing is drawn.
  // Which triangle lies over which half of a cell is worked out at the first question.
  heightAt(h, u, v, drawn = false) {
    const n = this.block, { planes, over } = this.sheet ??= this.unroll(h);
    const c = u < 0 ? 0 : u >= n ? n - 1 : u | 0, r = v < 0 ? 0 : v >= n ? n - 1 : v | 0, a = u - c, b = v - r;
    const t = over[2 * (r * n + c) + (((c + r) & 1 ? a + b > 1 : a > b) ? 1 : 0)] * 4;
    if (drawn && planes[t + 3]) return -Infinity;
    return planes[t] + planes[t + 1] * u + planes[t + 2] * v;
  }

  unroll(h) {
    const { w, block, mask } = this, over = new Uint16Array(2 * block * block), planes = [];
    this.triangles((p, q, o) => {
      const t = planes.length / 4, pc = p % w, pr = (p / w) | 0, qc = q % w, qr = (q / w) | 0, oc = o % w, or = (o / w) | 0;
      const ax = pc - oc, ay = pr - or, bx = qc - oc, by = qr - or, det = ax * by - ay * bx, dp = h[p] - h[o], dq = h[q] - h[o];
      const gu = (dp * by - dq * ay) / det, gv = (dq * ax - dp * bx) / det;
      planes.push(h[o] - gu * oc - gv * or, gu, gv, mask && mask[p] && mask[q] && mask[o] ? 1 : 0);
      const c1 = Math.max(pc, qc, oc), r1 = Math.max(pr, qr, or);
      for (let r = Math.min(pr, qr, or); r < r1; r++) for (let c = Math.min(pc, qc, oc); c < c1; c++) for (let half = 0; half < 2; half++) {
        // Middle of this half of the cell, whose diagonal leans one way or the other.
        const x = c + (half ? 2 : 1) / 3 - oc, z = r + ((c + r) & 1 ? (half ? 2 : 1) / 3 : (half ? 1 : 2) / 3) - or;
        const k = (x * by - z * bx) / det, m = (z * ax - x * ay) / det;
        if (k > 0 && m > 0 && k + m < 1) over[2 * (r * block + c) + half] = t;
      }
    });
    return { over, planes: Float64Array.from(planes) };
  }
}
