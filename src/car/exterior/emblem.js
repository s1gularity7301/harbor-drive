// The maker's mark of the Kaze: a gust, drawn as two lines that curl apart and a short
// one below them. Used on the steering wheel, the nose and the seats, so that all of
// them show the same sign. Each stroke is a list of [x, y] within -1 to 1.
const arc = (x, y, r, a0, a1, n) => Array.from({ length: n + 1 }, (_, k) => { const a = a0 + ((a1 - a0) * k) / n; return [x + r * Math.cos(a), y + r * Math.sin(a)]; });

export const gust = (n = 14) => [
  [[-0.78, 0.12], [-0.25, 0.12], ...arc(0.22, 0.42, 0.30, -Math.PI / 2, Math.PI * 0.98, n)],
  [[-0.40, -0.18], [0.10, -0.18], ...arc(0.50, -0.42, 0.24, Math.PI / 2, -Math.PI * 0.86, n)],
  [[-0.78, -0.48], [0.02, -0.48]],
];

// The strokes as outlines of width w, for plates; ends cut square.
export function gustOutlines(w, n) {
  return gust(n).map((pts) => {
    const L = [], R = [];
    pts.forEach((p, k) => {
      const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
      // The tail of a curl thins out
      const h = (w / 2) * (k > 2 ? 1 - 0.45 * ((k - 2) / (pts.length - 3)) : 1);
      L.push([p[0] - (dy / l) * h, p[1] + (dx / l) * h]);
      R.push([p[0] + (dy / l) * h, p[1] - (dx / l) * h]);
    });
    return [...R, ...L.reverse()];
  });
}

// On a canvas: middle x, y and half size r.
export function drawGust(g, x, y, r, width = 0.17) {
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.lineWidth = r * width;
  for (const pts of gust(24)) { g.beginPath(); pts.forEach(([a, b], k) => g[k ? 'lineTo' : 'moveTo'](x + a * r, y - b * r)); g.stroke(); }
}
