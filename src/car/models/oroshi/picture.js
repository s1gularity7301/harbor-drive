// What is drawn into the picture of the Oroshi (exterior/picture.js). Shut lines and openings
// are not typed again: they are read off the fields that cut the real panels (body.js).
import { clamp, lerp, smoothstep } from '../../../core/math.js';
import { createPicture, WINDOW } from '../../exterior/picture.js';
import { PICTURE, pt } from '../../exterior/shape.js';
import { wheelFace } from '../../wheels.js';
import { edgeY, F, hipZ, hollowAt, SPINE } from './body.js';
import { flapField } from './details.js';
import { LAST } from './structure.js';
import { beltAt, beltUv, NU, NV, shape } from './surface.js';
import { wheels } from './wheels.js';

const range = (a, b, n) => Array.from({ length: n + 1 }, (_, k) => a + ((b - a) * k) / n);

// Its own corners of the picture, side by side: the window over the engine, half of it, from
// above, and the ribs in the tail
const SPLIT = 96, WIDE = 0.120;
const corner = (x, w) => (a, b) => [(WINDOW.x + x + 4 + clamp(a, 0, 1) * (w - 8)) / PICTURE.w, (WINDOW.y + 4 + clamp(b, 0, 1) * (WINDOW.h - 8)) / PICTURE.h];
const FISH = corner(0, SPLIT), RIBS = corner(SPLIT, WINDOW.w - SPLIT);
export const fishUv = (p) => FISH(p.x / WIDE, (SPINE[0] - p.z) / (SPINE[0] - SPINE[1]));
export const ribUv = (along, up) => RIBS(1 - up, along); // both from 0 to 1

// The skin as a net of points with their places in the picture, on which fields are looked up
const net = (at, us, vs) => vs.map((v) => us.map((u) => { const p = at(u, v, pt()), [x, y] = beltUv(p); return Object.assign(p, { px: x * PICTURE.w, py: y * PICTURE.h }); }));
const between = (p, q, a, b) => [lerp(p.px, q.px, a / (a - b)), lerp(p.py, q.py, a / (a - b))];
function cells(g, nodes, field, visit) {
  const f = nodes.map((row) => row.map(field));
  g.beginPath();
  for (let j = 0; j < nodes.length - 1; j++) for (let i = 0; i < nodes[j].length - 1; i++) {
    const P = [nodes[j][i], nodes[j][i + 1], nodes[j + 1][i + 1], nodes[j + 1][i]], V = [f[j][i], f[j][i + 1], f[j + 1][i + 1], f[j + 1][i]];
    if (V.some((v) => v > 0)) visit(P, V);
  }
}
// All of the skin where a field is above zero. One path, so that the cells leave no seams.
function area(g, nodes, field, color) {
  cells(g, nodes, field, (P, V) => {
    const out = [];
    for (let k = 0; k < 4; k++) {
      const n = (k + 1) % 4;
      if (V[k] > 0) out.push([P[k].px, P[k].py]);
      if (V[k] > 0 !== V[n] > 0) out.push(between(P[k], P[n], V[k], V[n]));
    }
    out.forEach((p, k) => (k ? g.lineTo(...p) : g.moveTo(...p)));
    g.closePath();
  });
  g.fillStyle = color;
  g.fill();
}
// The line where it is zero, in strokes from wide and faint to thin and dark. Where a field
// leaps, it only ends there and has no line.
function line(g, nodes, field, strokes, where = () => true) {
  cells(g, nodes, field, (P, V) => {
    const ends = [];
    if (Math.max(...V) - Math.min(...V) > 0.3 || !P.every(where)) return;
    for (let k = 0; k < 4; k++) { const n = (k + 1) % 4; if (V[k] > 0 !== V[n] > 0) ends.push(between(P[k], P[n], V[k], V[n])); }
    for (let k = 0; k + 1 < ends.length; k += 2) { g.moveTo(...ends[k]); g.lineTo(...ends[k + 1]); }
  });
  for (const [width, color] of strokes) { g.lineWidth = width; g.strokeStyle = color; g.stroke(); }
}

export const picture = (kind) => createPicture(shape, kind, ({ g, small, full, face }) => {
  const us = range(0, NU - 1, 120), belt = net(beltAt, us, range(0, NV - 1, 320));
  // The real gaps of the full car only want a soft shade beside them; a dot is 3 mm wide
  const thin = full ? [[3, 'rgba(0,0,0,.10)'], [1.6, 'rgba(0,0,0,.22)']] : [[small ? 4.5 : 2.6, '#030303']];
  // The door's line runs over the edge of the hollow, whose floor has the same places in the picture
  const above = (p) => p.y > edgeY(p.z);
  line(g, belt, F.door, thin, above);
  line(g, net(hollowAt, us.filter((u) => u > 3.4), range(13, 27, 120)), F.door, thin, (p) => !above(p));
  line(g, belt, F.bonnet, thin, (p) => F.gap(p) > 0.004 && p.u < 7);
  line(g, belt, F.filler, thin);
  line(g, belt, flapField, thin, (p) => p.y > 0.775);
  if (full) return;

  line(g, belt, F.handle, thin);
  area(g, belt, F.lamp, '#0c1015');
  area(g, belt, (p) => Math.min(F.outlet(p), F.bonnet(p) + 0.002), '#050506');
  area(g, belt, F.curtain, '#050506'); // low cuts it out a little smaller, so that its points stay sharp
  // Bare carbon in the hollow as far as the hip, with the ribs that lead the air
  const deep = net(hollowAt, us.filter((u) => u > 4), range(20, 27, 90)), duct = (p) => Math.min(F.duct(p), p.z - hipZ(p.y), edgeY(p.z) - p.y + 0.02);
  area(g, deep, duct, '#1b1e23');
  for (let y = 0.300; y < 0.72; y += 0.058) for (const [d, color] of [[0, '#4b515a'], [-0.011, '#07080a']]) line(g, deep, (p) => p.y - y - d, [[small ? 4 : 3, color]], (p) => duct(p) > 0.03);
  // The light lies in a dark slot, which is open below round the tail
  area(g, belt, F.slot, '#070708');
  if (small) { // openings that the lite tier does not cut
    area(g, belt, F.mouth, '#070708');
    line(g, belt, (p) => (F.mouth(p) > 0.004 ? p.y - 0.293 : -1), [[7, '#3a3d42']]);
  }

  // Engine window from above, half of it: metal in the dark, over it backbone and ribs
  const patch = (x, w, draw) => {
    g.save();
    g.translate(WINDOW.x + x, WINDOW.y);
    g.beginPath(); g.rect(0, 0, w, WINDOW.h); g.clip();
    g.lineCap = 'butt';
    draw(w, WINDOW.h);
    g.restore();
  };
  const stroke = (color, w, ...pts) => { g.strokeStyle = color; g.lineWidth = w; g.beginPath(); for (const p of pts) g.lineTo(...p); g.stroke(); };
  patch(0, SPLIT, (w, h) => {
    const at = (x, z) => [4 + (x / WIDE) * (w - 8), 4 + ((SPINE[0] - z) / (SPINE[0] - SPINE[1])) * (h - 8)];
    g.fillStyle = '#23262a'; g.fillRect(0, 0, w, h);
    // The plenum over a bank, the rail beside it, the heat shield, the turbo
    for (const [x0, x1, z0, z1, color] of [[0.062, 0.13, -0.62, -1.12, '#6b5a36'], [0.024, 0.036, -0.66, -1.12, '#8e949a'], [0, 0.13, -1.33, -1.64, '#7f858b']]) { const [a, b] = at(x0, z0), [c, d] = at(x1, z1); g.fillStyle = color; g.fillRect(a, b, c - a, d - b); }
    for (const [r, color] of [[25, '#9aa0a6'], [15, '#15171a'], [5, '#8e949a']]) { g.fillStyle = color; g.beginPath(); g.arc(...at(0.072, -1.225), r, 0, 7); g.fill(); }
    for (let k = 0; k < 13; k++) { const z = -0.640 - k * 0.069; stroke('#030304', 5.5, at(0, z), at(0.065, z - 0.018), at(0.129, z - 0.052)); }
    stroke('#030304', 8, at(0, SPINE[0]), at(0, SPINE[1]));
  });
  // The ribbed wall in the tail, from its middle outwards: every other rib of the full car, or
  // they would be finer than a pixel. They lean as those do.
  patch(SPLIT, WINDOW.w - SPLIT, (w, h) => {
    g.fillStyle = '#050506'; g.fillRect(0, 0, w, h);
    const at = (s) => 4 + (s / LAST) * (h - 8);
    for (let s = 0.0075; s < LAST; s += 0.031) for (const [t, color] of [[4.2, '#1f2225'], [1.8, '#6a6e74']]) stroke(color, t, [0, at(s)], [w, at(s + 0.115 * smoothstep(0.05, 0.85, s))]);
  });

  face((ring) => wheelFace(g, ring, wheels));
});
