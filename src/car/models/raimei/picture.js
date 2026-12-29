// What is drawn into the picture of the Raimei (exterior/picture.js). Its skin has no belt, so
// it has places of its own: seen from above, from the side and from the front.
import { createPicture, WINDOW } from '../../exterior/picture.js';
import { PICTURE } from '../../exterior/shape.js';
import { wheelFace } from '../../wheels.js';
import { DUCT, F, LAMP, MOUTH, range, SLOT, VENT } from './body.js';
import { LOWER, UPPER } from './lamps.js';
import { foldAt, foldS, noseAt, shape, topY } from './surface.js';
import { wheels } from './wheels.js';

const view = (x, y, w, h, a0, a1, b0, b1) => (a, b) => [(x + ((a - a0) / (a1 - a0)) * w) / PICTURE.w, (y + ((b - b0) / (b1 - b0)) * h) / PICTURE.h];
const TOP = view(2, 2, 2044, 432, 2.36, -2.34, 0, 1), SIDE = view(2, 442, 1244, 208, 1.40, -2.32, 0.98, 0.18), FRONT = view(1256, 442, 788, 208, 0, 1, 0.66, 0.12);
export const fromAbove = (p) => TOP(p.z, p.x), fromSide = (p) => SIDE(p.z, p.y), fromFront = (p) => FRONT(p.x, p.y);
// The dark tail of the lite tier, across the picture from top to bottom
export const fromBehind = (p) => WINDOW(Math.min(1, Math.max(0, (0.93 - p.y) / 0.36)), Math.min(1, p.x / 0.92));

// Where a field changes its sign between lo and hi
const edge = (f, lo, hi) => {
  const s = Math.sign(f(lo));
  if (Math.sign(f(hi)) === s) return null;
  for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (Math.sign(f(m)) === s) lo = m; else hi = m; }
  return lo;
};

export const picture = (kind) => createPicture({ ...shape, beltUv: ({ u, v }) => [u, v] }, kind, ({ g, small, full, shape: closed, seam, fill, slats, face }) => {
  if (full) return; // there every gap is a real one
  const w = small ? 4.5 : 2.4, dark = '#050607';
  const top = (corners) => closed(corners).map(([x, z]) => TOP(z, x)), side = (corners) => closed(corners).map(([z, y]) => SIDE(z, y)), front = (corners) => closed(corners).map(([x, y]) => FRONT(x, y));

  // Shut lines, found where the fields of the full car change sign
  const lid = (x, z) => F.lid({ x, z }), onTop = (f) => (x, z) => f({ x, z, y: topY(x, z) });
  // Beside the bonnet the skin climbs steeply, and there a point of the picture is drawn out
  // into a tooth: its line stays on the flat side. Its front corner is at z 2.16
  const beside = (z) => edge((t) => lid(t, z), 0, 0.8) - (small ? 0.010 : 0.007);
  seam([...range(0, beside(2.16), 8).map((x) => TOP(edge((t) => lid(x, t), 1.2, 2.33), x)), ...range(2.15, 1.0, 40).map((z) => TOP(z, beside(z)))], w);
  const doors = [[F.doorF, 1.0, 0.4], [F.doorR, -0.2, -0.9]];
  for (const [f, z0, z1] of doors) {
    const above = onTop(f), foot = f === F.doorF ? 0.24 : 0.50;
    seam(range(0.74, 1.0, 16).map((x) => { const z = edge((t) => above(x, t), z0, z1); return z && x < foldAt(foldS(z))[0] + 0.01 ? TOP(z, x) : null; }), w);
    seam(range(0.98, foot, 20).map((y) => { const z = edge((t) => f({ z: t, y }), z0, z1); return z && SIDE(z, y); }), w);
  }
  const wing = (x, z) => F.wing({ x, z, v: 1 }), lidRear = (x, z) => F.deck({ x, z });
  seam(range(0, 0.8, 30).map((x) => { const z = edge((t) => wing(x, t), -2.0, -2.21 - 0.12 * x * x); return z && TOP(z, x); }), w);
  seam(range(-0.9, -2.11, 30).map((z) => { const x = edge((t) => lidRear(t, z), 0.1, 0.9); return x && TOP(z, x); }), w);
  // Fuel flap and door handle: their edge in every direction from the middle
  const round = (f, a, b) => range(0, Math.PI * 2, 72).map((t) => { const c = Math.cos(t), d = Math.sin(t), r = edge((k) => f(a + k * c, b + k * d), 0, 0.12); return [a + r * c, b + r * d]; });
  seam(round((x, z) => F.flap({ u: 3.5, x, z }), 0.893, -1.223).map(([x, z]) => TOP(z, x)), w * 0.8);
  seam(round((z, y) => F.handle({ u: 0.5, z, y }), -0.316, 0.722).map(([z, y]) => SIDE(z, y)), w * 0.8);
  // Lamp housing, outlet in the bonnet
  fill(top(LAMP), '#08090b');
  fill(top(VENT), dark);
  if (!small) slats([0.38, 0.72].map((f) => range(0, 0.33, 6).map((x) => TOP(1.505 - 0.457 * x - f * (0.113 - 0.246 * x), x))), '#24262a', 3);
  if (!small) return;

  // Openings that the lite tier does not cut
  fill(side(SLOT), dark);
  fill(front(MOUTH), dark);
  fill(front(DUCT), dark);
  const across = (z0, y0, z1, y1) => { const s0 = z0 ? foldS(z0) : 0, s1 = foldS(z1); return range(0, 1, 10).map((t) => { const y = y0 + (y1 - y0) * t; return FRONT(noseAt(0.5, s0 + (s1 - s0) * t)[0], y); }); };
  slats([across(0, 0.272, 2.13, 0.300), across(2.17, 0.297, 1.79, 0.328), across(2.19, 0.352, 1.83, 0.418)], '#565b61', 7);

  // The tail: ribs that repeat the step of the light lines, and the dark round the pipes
  const at = (x, y) => fromBehind({ x, y }), [U0, U1, L0, L1] = [UPPER[1], UPPER[2], LOWER[1], LOWER[2]], step = (U0[1] - L0[1]) / 2;
  g.fillStyle = '#0b0c0e'; g.fillRect(WINDOW.x, WINDOW.y, WINDOW.w, WINDOW.h);
  slats(range(-3, 7, 10).map((k) => {
    const f = k / 2, y = U0[1] - k * step, mix = (a, b) => a + (b - a) * f, x1 = mix(U1[0], L1[0]), y1 = mix(U1[1], L1[1]);
    return [at(0, y), at(mix(U0[0], L0[0]), y), at(x1, y1), at(0.92, y1 + 0.02)];
  }), '#33363b', 5);
  face((ring) => wheelFace(g, ring, wheels));
});
