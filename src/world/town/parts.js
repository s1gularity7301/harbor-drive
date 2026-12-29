// Pieces of a front: walls with holes, windows, doors, shutters, lattices, awnings,
// balconies. Everything is drawn in a wall frame: x along the wall, y up, z out,
// with the wall face at z = 0. `lod` 0 is the close version, 1 the distant one, which must
// look the same where they change over; 2 is for walls nobody comes near.
import { now } from '../../core/daytime.js';
import { L, S } from './mesher.js';
import { beam } from './roofs.js';
import { rects } from './signs.js';
import { bar, drum, loft, soft, strip } from '../props/shapes.js';
import { laundry, quilt } from '../props/cloth.js';
import { dress } from '../props/goods.js';
import { plainDoor, plainLattice, plainShop, plainShutter, plainWindow, spill } from './plain.js';
import { LAMP, lampAt, roomLight, shine } from './evening.js';

// Added to the kind of a pane: a fly screen hangs before it, or it stands inside a shop and
// mirrors nothing, or it stands for a whole shop front, the room beginning behind its window bed.
export const BARE = 64;
const NET = 32, SET = 128;
export const ALU = 0xb4b8ba, BRONZE = 0x5c4a3b, WHITE = 0xdedcd4, WOOD = 0x5a4232, DARK = 0x2f2721;

// Wall face between x0..x1 and y0..y1 with rectangular holes cut out of it.
// Light falls off towards `top`, where the eaves are. `washed` marks where rain runs down:
// below every sill and a little below the eaves. The town shader draws the streaks there.
export const WASHED = 253; // gloss byte that says "the glow byte is rain, not light"
export function wall(m, x0, x1, y0, y1, holes = [], z = 0, top = y1, washed = false, aoTop = 0.55, aoFoot = 0.78) {
  const { gloss } = m, drip = (y) => 105 * Math.max(0, 1 - (top - y) / 1.1);
  if (washed) m.gloss = WASHED;
  const relief = !m.plain && m.boards && m.layer === L.lap;
  const piece = (xa, a, xb, b, under = 0) => {
    const lo = Math.max(drip(a), under && a === y0 ? under * Math.max(0, 1 - (b - a) / 1.2) : 0), hi = Math.max(drip(b), under);
    if (relief) { lapped(m, xa, a, xb, b, z, washed ? [lo, hi] : null); return; }
    m.front(xa, a, xb, b, z);
    if (!washed) return;
    const e = m.E, q = m.count * 4;
    e[q - 15] = e[q - 11] = lo; e[q - 7] = e[q - 3] = hi;
  };
  const ao = (y) => Math.min(1, aoFoot + (1 - aoFoot) * Math.min(1, y / 1.2)) * (1 - (1 - aoTop) * Math.max(0, 1 - (top - y) / 1.1));
  const near = holes.filter((h) => h.y < y1 && h.y + h.h > y0 && h.x < x1 && h.x + h.w > x0);
  const cuts = [y0, y1];
  for (const h of near) { if (h.y > y0) cuts.push(h.y); if (h.y + h.h < y1) cuts.push(h.y + h.h); }
  if (top - 1.1 > y0 && top - 1.1 < y1) cuts.push(top - 1.1);
  cuts.sort((a, b) => a - b);
  for (let i = 1; i < cuts.length; i++) {
    const a = cuts[i - 1], b = cuts[i];
    if (b - a < 0.004) continue;
    const mid = (a + b) / 2, spans = near.filter((h) => h.y < mid && h.y + h.h > mid).sort((p, q) => p.x - q.x);
    m.shade(ao(b), ao(a));
    const sills = washed ? near.filter((h) => Math.abs(h.y - b) < 0.004 && b - a > 0.15).sort((p, q) => p.x - q.x) : [];
    const run = (from, to) => {
      for (const h of sills) {
        const s0 = Math.max(from, h.x - 0.05), s1 = Math.min(to, h.x + h.w + 0.05);
        if (s1 < s0 + 0.004) continue;
        if (s0 > from + 0.004) piece(from, a, s0, b);
        piece(s0, a, s1, b, 255); from = s1;
      }
      if (to > from + 0.004) piece(from, a, to, b);
    };
    let x = x0;
    for (const h of spans) { if (h.x > x + 0.004) run(x, h.x); x = Math.max(x, h.x + h.w); }
    if (x < x1 - 0.004) run(x, x1);
  }
  m.shade(1); m.gloss = gloss;
}

// Lapped boards as they are: each leans out at its foot over the one below, and thin upright
// battens hold them. The rows are those of the picture, so its shadows fall in the laps.
const BOARD = 1.82 / 8, BATTEN = 1.82 / 4;
function lapped(m, x0, a, x1, b, z, rain) {
  const { ao, low } = m, mix = (p, q, y) => p + ((q - p) * (y - a)) / (b - a), wet = (y) => { if (rain) for (let i = 1; i < 5; i++) m.E[(m.count - i) * 4 + 1] = mix(rain[0], rain[1], y); };
  for (let k = Math.floor(a / BOARD + 1e-4); k * BOARD < b - 1e-4; k++) {
    const p = Math.max(a, k * BOARD), q = Math.min(b, (k + 1) * BOARD), out = (y) => z + 0.017 * (1 - (y - k * BOARD) / BOARD);
    m.low = mix(low, ao, p); m.ao = mix(low, ao, q); const s = m.count; m.front(x0, p, x1, q, 0);
    for (const [i, y] of [[0, p], [1, p], [2, q], [3, q]]) { m.P.set(m.world(i === 0 || i === 3 ? x0 : x1, y, out(y)), (s + i) * 3); if (rain) m.E[(s + i) * 4 + 1] = mix(rain[0], rain[1], y); }
    if (p === k * BOARD) { m.low = 60; m.bottom(x0, z, x1, z + 0.017, p); wet(p); }
  }
  for (let i = Math.ceil((x0 + m.uo) / BATTEN - 0.06); i * BATTEN - m.uo < x1 - 0.02; i++) { // battens at the places the picture gives them
    const x = i * BATTEN - m.uo; if (x < x0 - 0.004) continue;
    m.ao = ao; m.low = low; const s = m.count; bar(m, x, a, z, Math.min(x1, x + 0.034), b, z + 0.03, 0.004);
    if (rain) for (let q = s; q < m.count; q++) m.E[q * 4 + 1] = (q - s) % 2 ? rain[1] : rain[0];
  }
  m.ao = ao; m.low = low;
}

// From a distance only the battens' edges stand out, their faces are in the picture.
export function battens(m, x0, x1, a, b, holes) {
  for (let i = Math.ceil((x0 + m.uo) / BATTEN); i * BATTEN - m.uo < x1 - 0.04; i++) {
    const x = i * BATTEN - m.uo + 0.017;
    let y = a;
    for (const h of holes.filter((q) => q.x < x + 0.017 && q.x + q.w > x - 0.017 && q.y < b && q.y + q.h > a).sort((p, q) => p.y - q.y)) { if (h.y > y + 0.05) edges(m, x, 0.017, y, h.y, 0, 0.03); y = Math.max(y, h.y + h.h); }
    if (y < b - 0.05) edges(m, x, 0.017, y, b, 0, 0.03);
  }
}

// The four sides of an opening cut `deep` into the wall.
function reveal(m, x0, y0, x1, y1, deep, tint = 0x9a958a) {
  m.style(L.plaster, tint).shade(0.45, 0.45);
  m.right(-deep, y0, 0, y1, x0);
  m.left(-deep, y0, 0, y1, x1);
  m.bottom(x0, -deep, x1, 0, y1);
  m.shade(0.8, 0.8).top(x0, -deep, x1, 0, y0);
}

// A choice that belongs to one window or door and never disturbs the layout's own draws.
const luck = (seed, k) => { const v = Math.sin(seed * 127.1 + k * 311.7 + 0.3) * 43758.5453; return v - Math.floor(v); };

// Sash or door leaf: stiles and rails round an opening, whose corners it returns.
function leaf(m, x0, y0, x1, y1, z, { stile = 0.036, head = 0.036, foot = 0.055, thick = 0.026, r = 0.004 } = {}) {
  bar(m, x0, y0, z - thick, x0 + stile, y1, z, r); bar(m, x1 - stile, y0, z - thick, x1, y1, z, r);
  bar(m, x0 + stile, y0, z - thick, x1 - stile, y0 + foot, z - 0.002, r); bar(m, x0 + stile, y1 - head, z - thick, x1 - stile, y1, z - 0.002, r);
  return [x0 + stile, y0 + foot, x1 - stile, y1 - head];
}
// Pane bedded in dark rubber.
function glaze(m, [a, b, c, d], z, view) {
  m.style(L.paint, 0x15171a).shade(0.35).front(a, b, c, d, z - 0.018);
  m.shade(0.8).pane(a + 0.006, b + 0.006, c - 0.006, d - 0.006, z - 0.0135, view);
}

// Sill of a window: slopes to a lip that throws the rain clear of the wall, a track on top.
const SILL = [[0, -0.026], [0.05, -0.032], [0.052, -0.01], [0.012, 0.006], [-0.008, 0.006], [-0.008, 0.02], [-0.016, 0.02], [-0.1, 0.02]];

// Pane and frame from a distance. Along the street a front is seen at a flat angle, where
// depth counts for more than width: the pane stays sunk, the stiles keep their sides.
function casing(m, x, y, x1, y1, view, own, { deep = 0.1, stiles = [x, (x + x1) / 2 - 0.03, x1 - 0.045], out = 0.02 } = {}) {
  reveal(m, x, y, x1, y1, deep);
  m.shade(0.8).pane(x, y, x1, y1, 0.02 - deep / 2, view);
  own(); for (const q of stiles) m.box(q, y, 0.02 - deep / 2, q + 0.045, y1, out, S.back | S.top | S.bottom);
  m.front(x - 0.02, y - 0.03, x1 + 0.02, y + 0.045, out + 0.03); m.front(x - 0.02, y1 - 0.045, x1 + 0.02, y1 + 0.02, out + 0.01);
}
// Flat ones do down a lane and on the rows behind.
function flatCasing(m, x, y, x1, y1, view, own) {
  const c = (x + x1) / 2;
  m.shade(0.8).pane(x, y, x1, y1, 0, view); own(0.62);
  m.front(x - 0.03, y - 0.03, x1 + 0.03, y + 0.04, 0.03); m.front(x - 0.03, y1 - 0.04, x1 + 0.03, y1 + 0.03, 0.03);
  for (const [a, b] of [[x - 0.03, x + 0.04], [c - 0.03, c + 0.03], [x1 - 0.04, x1 + 0.03]]) m.front(a, y + 0.04, b, y1 - 0.04, 0.03);
}

// Sliding aluminium or timber window: frame, sashes one behind the other, sill, extras.
export function windowAt(m, lod, o) {
  if (m.plain) { plainWindow(m, lod, o); return; }
  const { x, y, w, h, frame = ALU, kind = 1, light = 0, hue = 0.5, seed = 0.5, floor = y - 0.85, grille = null, box = 0, hood = null, rail = false, deep = 0.1, sashes = 2, wood = false } = o;
  const x1 = x + w, y1 = y + h, view = { kind, light, hue, seed, floor, cx: x + w / 2, half: w / 2 };
  if (lod) {
    const own = (ao = 0.85) => m.style(wood ? L.wood : L.paint, frame, wood ? 0.1 : 0.4).shade(ao, ao * 0.92), in_ = lod > 1 ? 0.004 : -0.03;
    if (lod > 1) flatCasing(m, x, y, x1, y1, view, own); else casing(m, x, y, x1, y1, view, own, { deep });
    if (wood && (lod < 2 || m.paired)) for (const t of [1, 2, 3, 4]) if (t < 3) m.front(x, y + (h * t) / 3 - 0.009, x1, y + (h * t) / 3 + 0.009, in_ + 0.002); else { const q = x + (w * (t - 3 ? 3 : 1)) / 4; m.box(q - 0.009, y, in_, q + 0.009, y1, in_ + 0.018, S.back | S.top | S.bottom); }
    if (grille !== null) {
      m.style(L.paint, grille, 0.35).shade(0.95, 0.88); const n = lod > 1 ? 7 : Math.round(w / 0.11);
      for (let i = 0; i <= n; i++) { const q = x + (w * i) / n; if (lod > 1) m.front(q - 0.012, y, q + 0.012, y1, 0.08); else edges(m, q, 0.0085, y + 0.02, y1 - 0.02, 0.074, 0.092); }
    }
    if (hood !== null) {
      const a = x - 0.16, b = x1 + 0.16, low = y1 + 0.045, lip = y1 + 0.082, top = y1 + 0.2;
      m.style(L.paint, hood, 0.25).shade(0.95).face([a, lip, 0.42], [b, lip, 0.42], [b, top, 0], [a, top, 0]); m.front(a, low, b, lip, 0.42);
      m.shade(0.45).face([b, low + 0.02, 0.41], [a, low + 0.02, 0.41], [a, top - 0.03, 0], [b, top - 0.03, 0]);
    }
    if (box) { m.style(L.corr, o.boxTint ?? frame).shade(0.8); m.box(box > 0 ? x1 + 0.03 : x - w / 2 - 0.13, y - 0.04, 0, box > 0 ? x1 + w / 2 + 0.13 : x - 0.03, y1 + 0.04, 0.12, S.back); }
    if (rail) farRailing(m, x - 0.08, x1 + 0.08, y - 0.02, 0.62, 0.24, frame);
    return;
  }
  // Anodised metal neither chips nor rusts, however old the house.
  const { age } = m, f = 0.04, own = (ao = 0.9) => m.style(wood ? L.wood : L.paint, frame, wood ? 0.1 : 0.4).shade(ao, ao * 0.92);
  reveal(m, x, y, x1, y1, deep);
  m.age = wood ? age : Math.min(age, 0.28);
  own();
  strip(m, SILL.map(([z, q]) => [z, y + q]), x - 0.02, x1 + 0.02, { r: 0.0025 });
  bar(m, x - 0.02, y1 - f, -0.1, x1 + 0.02, y1 + 0.02, 0.03, 0.005, 3);
  bar(m, x - 0.02, y + 0.004, -0.1, x + f, y1 - f, 0.022, 0.005); bar(m, x1 - f, y + 0.004, -0.1, x1 + 0.02, y1 - f, 0.022, 0.005);
  const pitch = (w - 2 * f) / sashes, a = x + f, foot = y + 0.021, top = y1 - f, net = !wood && sashes === 2 && w > 1 && grille === null && kind < 7 && luck(seed, 1) > 0.4;
  for (let i = 0; i < sashes; i++) {
    const back = i % 2, z = back ? -0.058 : -0.024, s0 = a + i * pitch - (back ? 0.02 : 0), s1 = a + (i + 1) * pitch + (back || i === sashes - 1 ? 0 : 0.02);
    own(back ? 0.72 : 0.85);
    const hole = leaf(m, s0, foot, s1, top, z, wood ? { stile: 0.044, head: 0.044, foot: 0.075 } : {});
    if (wood) {
      const [p, q, u, v] = hole;
      for (const t of [1, 2]) bar(m, p, q + ((v - q) * t) / 3 - 0.009, z - 0.024, u, q + ((v - q) * t) / 3 + 0.009, z - 0.006, 0.003);
      bar(m, (p + u) / 2 - 0.009, q, z - 0.024, (p + u) / 2 + 0.009, v, z - 0.004, 0.003);
    } else { const p = back ? s1 - 0.024 : s0 + 0.012; m.style(L.paint, 0x1c1e20).shade(0.4).front(p, (foot + top) / 2 - 0.06, p + 0.012, (foot + top) / 2 + 0.06, z + 0.0015); } // finger pull
    glaze(m, hole, z, net && back ? { ...view, kind: kind + NET } : view);
  }
  if (net) { // fly screen in the outer track
    own(0.95); const s = (x + x1) / 2 - 0.03, e = x1 - f, q = 0.022;
    bar(m, s, foot, -0.018, s + q, top, -0.004, 0.003); bar(m, e - q, foot, -0.018, e, top, -0.004, 0.003);
    bar(m, s + q, foot, -0.018, e - q, foot + 0.03, -0.004, 0.003); bar(m, s + q, top - q, -0.018, e - q, top, -0.004, 0.003);
  }
  if (grille !== null) {
    m.style(L.paint, grille, 0.35).shade(0.95, 0.88);
    for (const q of [y + 0.055, y1 - 0.09]) { bar(m, x - 0.03, q, 0.062, x1 + 0.03, q + 0.034, 0.076, 0.003, 3); for (const e of [x - 0.012, x1 - 0.012]) m.box(e, q + 0.005, 0.02, e + 0.024, q + 0.029, 0.062, S.back | S.front); }
    const n = Math.round(w / 0.11);
    for (let i = 0; i <= n; i++) { const q = x + (w * i) / n; bar(m, q - 0.0085, y + 0.02, 0.076, q + 0.0085, y1 - 0.02, 0.092, 0.003, 3); }
  }
  if (box) {
    // Housing for the rain shutters, slid away beside the window: a panel in a frame, capped.
    const b0 = box > 0 ? x1 + 0.03 : x - w / 2 - 0.13, b1 = b0 + w / 2 + 0.1, t = o.boxTint ?? frame, y0 = y - 0.04, top1 = y1 + 0.03;
    m.age = age; m.style(L.corr, t).shade(0.8, 0.72).front(b0 + 0.03, y0 + 0.03, b1 - 0.03, top1 - 0.03, 0.112);
    m.age = Math.min(age, 0.5); m.style(L.paint, t, 0.25).shade(0.95, 0.85);
    bar(m, b0, y0, 0, b0 + 0.034, top1, 0.13, 0.006); bar(m, b1 - 0.034, y0, 0, b1, top1, 0.13, 0.006);
    bar(m, b0 + 0.034, y0, 0, b1 - 0.034, y0 + 0.034, 0.128, 0.006); bar(m, b0 + 0.034, top1 - 0.034, 0, b1 - 0.034, top1, 0.128, 0.006);
    strip(m, [[0, top1], [0.152, top1 - 0.012], [0.155, top1 + 0.012], [0, top1 + 0.04]], b0 - 0.014, b1 + 0.014, { r: 0.003 });
    for (const q of [b0 + 0.06, b1 - 0.1]) m.box(q, y0 - 0.03, 0, q + 0.04, y0, 0.1, S.back | S.top);
  }
  if (hood !== null) { // sheet-metal hood with a turned-down lip, on two stays
    m.age = Math.min(age, 0.6); m.style(L.paint, hood, 0.25).shade(0.95, 0.45);
    strip(m, [[0, y1 + 0.17], [0.405, y1 + 0.068], [0.407, y1 + 0.045], [0.42, y1 + 0.045], [0.422, y1 + 0.082], [0, y1 + 0.2]], x - 0.16, x1 + 0.16, { r: 0.004 });
    m.shade(0.55); for (const q of [x - 0.1, x1 + 0.1]) m.tube([q, y1 + 0.03, 0], [q, y1 + 0.08, 0.35], 0.009, 5);
  }
  if (rail) railing(m, x - 0.08, x1 + 0.08, y - 0.02, 0.62, 0.24, frame);
  m.age = age;
}

// Both edges of a thin upright bar, all one sees of it along the street.
function edges(m, x, half, y0, y1, z0, z1) { m.right(z0, y0, z1, y1, x + half); m.left(z0, y0, z1, y1, x - half); }

// The railing below, from a distance.
function farRailing(m, x0, x1, y, h, z, tint) {
  m.style(L.paint, tint, 0.35).shade(1, 0.85);
  m.box(x0, y + h - 0.034, z - 0.03, x1, y + h, z + 0.02, S.back); m.front(x0, y + 0.02, x1, y + 0.048, z + 0.01);
  const n = Math.max(2, Math.round((x1 - x0) / (m.paired ? 0.13 : 0.26)));
  for (let i = 0; i <= n; i++) { const q = x0 + ((x1 - x0) * i) / n; if (m.paired) edges(m, q, 0.008, y + 0.048, y + h - 0.03, z - 0.014, z + 0.006); else m.front(q - 0.01, y + 0.048, q + 0.01, y + h - 0.03, z); }
}

// Light railing standing off the wall: a rounded handrail, square balusters, feet bolted on.
function railing(m, x0, x1, y, h, z, tint, pitch = 0.13) {
  const { age } = m;
  m.age = Math.min(age, 0.4); m.style(L.paint, tint, 0.35).shade(1, 0.85);
  strip(m, [[z - 0.032, y + h - 0.02], [z - 0.02, y + h - 0.034], [z + 0.008, y + h - 0.034], [z + 0.02, y + h - 0.02], [z + 0.012, y + h - 0.003], [z - 0.024, y + h - 0.003], [z - 0.032, y + h - 0.02]], x0, x1, { round: true });
  m.box(x0, y + 0.02, z - 0.02, x1, y + 0.048, z + 0.01);
  const n = Math.max(2, Math.round((x1 - x0) / pitch));
  for (let i = 0; i <= n; i++) { const q = x0 + ((x1 - x0) * i) / n; m.box(q - 0.008, y + 0.048, z - 0.014, q + 0.008, y + h - 0.03, z + 0.004, S.top | S.bottom); }
  for (const q of [x0 + 0.02, x1 - 0.02]) { m.box(q - 0.015, y + 0.02, 0, q + 0.015, y + 0.05, z, S.back); if (z > 0.1) m.box(q - 0.035, y - 0.005, 0, q + 0.035, y + 0.075, 0.008, S.back); }
  m.age = age;
}
export { railing };

// Name plate of the family, with the door phone under it.
function doorPlate(m, x, y, seed) {
  const i = Math.floor(luck(seed, 7) * 8), [u0, v0, u1, v1] = rects.names, step = (u1 - u0) / 8, { age } = m;
  m.age = 0.3; m.style(luck(seed, 8) > 0.5 ? L.granite : L.wood, luck(seed, 8) > 0.5 ? 0xd8d4c8 : 0xb89468, 0.2).shade(0.95, 0.85); soft(m, x - 0.045, y, 0, x + 0.045, y + 0.21, 0.02, 0.004, { skip: S.back });
  m.picture([u0 + step * (i + 0.12), v0, u0 + step * (i + 0.88), v1], x - 0.033, y + 0.012, x + 0.033, y + 0.198, 0.0206, 0, 0xf4efe2);
  m.style(L.paint, 0xd9d7cf, 0.4).shade(0.95, 0.85); soft(m, x - 0.042, y - 0.2, 0, x + 0.042, y - 0.07, 0.024, 0.006, { skip: S.back });
  m.style(L.paint, 0x17191b, 0.7).front(x - 0.028, y - 0.108, x + 0.028, y - 0.082, 0.0246);
  m.style(L.paint, 0x54585a, 0.2).shade(0.5); for (let q = 0; q < 3; q++) m.front(x - 0.024, y - 0.13 - q * 0.009, x + 0.024, y - 0.126 - q * 0.009, 0.0246);
  m.style(L.paint, 0xb9bdbf, 0.7).shade(1); drum(m, x, y - 0.172, [[0.013, 0.024], [0.013, 0.028], [0.009, 0.03]], 8);
  m.age = age;
}

// Threshold of an entrance: a stone sill with a rounded nose, metal tracks let into it.
function threshold(m, x0, x1, y, deep) {
  m.style(L.granite, 0xa9a59a, 0.1).shade(0.95, 0.7); strip(m, [[0, y - 0.06], [0.075, y - 0.06], [0.075, y - 0.004], [0, y + 0.004], [-deep, y + 0.004]], x0 - 0.05, x1 + 0.05, { r: 0.012 });
  m.style(L.paint, 0x9da1a2, 0.5).shade(0.8); for (const z of [-0.045, -0.085]) bar(m, x0, y, z - 0.01, x1, y + 0.018, z, 0.002);
}

// Entrance with two sliding panels, glazed and slatted.
export function slidingDoor(m, lod, o) {
  if (m.plain) { plainDoor(m, lod, o, 'slide'); return; }
  const { x, w = 1.7, h = 1.98, y = 0, frame = BRONZE, light = 0, seed = 0.4, wood = false, lamp = true, clear = false } = o;
  const x1 = x + w, y1 = y + h, view = { kind: clear ? 0 : 5, light: light * 0.6, seed, floor: y, cx: x + w / 2, half: w / 2 };
  if (lod) {
    const c = (x + x1) / 2, z = lod > 1 ? 0.02 : -0.055, bars = wood ? 9 : 5, own = (ao = 0.84) => m.style(wood ? L.wood : L.paint, frame, wood ? 0.1 : 0.38).shade(ao, ao * 0.86);
    if (lod > 1) flatCasing(m, x, y, x1, y1, view, own); else casing(m, x, y, x1, y1, view, own, { deep: 0.16, stiles: [x - 0.01, x + 0.04, c - 0.045, c, x1 - 0.085, x1 - 0.035], out: -0.045 });
    m.front(x, y, x1, y + 0.45, z); m.front(x, y + 1.05, x1, y + 1.075, z);
    for (let i = 1; i < bars * 2; i++) if (i !== bars) { const q = x + 0.05 + ((w - 0.1) * i) / (bars * 2); m.front(q - 0.0085, y + 0.45, q + 0.0085, y1 - 0.06, z); if (lod < 2) edges(m, q, 0.0085, y + 0.45, y1 - 0.06, z - 0.014, z); }
    if (lamp) porchLamp(m, x1 + 0.22, y + 1.92, true);
    return;
  }
  const { age } = m, own = (ao = 0.88) => m.style(wood ? L.wood : L.paint, frame, wood ? 0.1 : 0.38).shade(ao, ao * 0.85);
  reveal(m, x, y, x1, y1, 0.16, 0x7d776c);
  threshold(m, x, x1, y, 0.16);
  m.age = wood ? age : Math.min(age, 0.3);
  own();
  bar(m, x - 0.05, y, -0.14, x + 0.035, y1 - 0.03, 0.03, 0.007); bar(m, x1 - 0.035, y, -0.14, x1 + 0.05, y1 - 0.03, 0.03, 0.007);
  bar(m, x - 0.06, y1 - 0.03, -0.14, x1 + 0.06, y1 + 0.06, 0.036, 0.007, 3);
  for (let i = 0; i < 2; i++) {
    const s0 = x + 0.035 + (i ? (w - 0.07) / 2 - 0.028 : 0), s1 = i ? x1 - 0.035 : s0 + (w - 0.07) / 2 + 0.028, z = i ? -0.086 : -0.046, b = y + 0.02;
    own(i ? 0.74 : 0.84);
    const [p, q, u, v] = leaf(m, s0, b, s1, y1 - 0.03, z, { stile: 0.056, head: 0.06, foot: 0.085, thick: 0.034, r: 0.006 });
    // Kick board between two rails, its field raised.
    bar(m, p, y + 0.4, z - 0.03, u, y + 0.455, z - 0.002, 0.005);
    m.front(p, q, u, y + 0.4, z - 0.022); soft(m, p + 0.045, q + 0.04, z - 0.022, u - 0.045, y + 0.365, z - 0.012, 0.005, { skip: S.back, turn: true });
    const bars = wood ? 9 : 5;
    for (let k = 1; k < bars; k++) { const c = p + ((u - p) * k) / bars; bar(m, c - 0.0085, y + 0.455, z - 0.013, c + 0.0085, v, z - 0.0015, 0.003); }
    bar(m, p, y + 1.05, z - 0.013, u, y + 1.075, z - 0.003, 0.003);
    glaze(m, [p, y + 0.455, u, v], z - 0.004, view);
    // Sunk pull in the outer stile; the lock sits where the two leaves meet.
    const c = i ? s1 - 0.028 : s0 + 0.028;
    m.style(L.paint, wood ? 0x4a3c30 : 0x8f9395, 0.55).shade(0.95); soft(m, c - 0.014, y + 0.86, z, c + 0.014, y + 1.04, z + 0.003, 0.0014, { skip: S.back }); m.style(L.paint, 0x141516).shade(0.3).front(c - 0.008, y + 0.875, c + 0.008, y + 1.025, z + 0.0045);
    if (!i) { m.style(L.paint, 0xc2c4c2, 0.75).shade(1); drum(m, s1 - 0.028, y + 0.95, [[0.0135, z], [0.0135, z + 0.007], [0.0105, z + 0.009]], 12); m.style(L.paint, 0x141516).front(s1 - 0.0295, y + 0.944, s1 - 0.0265, y + 0.956, z + 0.0105); }
  }
  m.age = age;
  if (o.free > 0.34) doorPlate(m, x - 0.05 - Math.min(o.free / 2, 0.2), y + 1.42, seed);
  if (lamp) porchLamp(m, x1 + 0.22, y + 1.92);
}

// Porch light: a jar of frosted glass, or a rounded box, hanging from a dark cap on the wall.
function porchLamp(m, x, y, simple = false) {
  const glow = shine(1.6, 3.6);
  lampAt(m, x, y + 0.03, 0.3, { color: LAMP.warm, power: 0.9, reach: 4.5, hood: 0, glow: 0.16, glare: 2.4 });
  if (m.plain) { m.style(L.plaster, 0xffdfb0, 0.4, glow).box(x - 0.06, y - 0.06, 0.05, x + 0.06, y + 0.12, 0.17, S.back); return; }
  if (simple) { m.style(L.plaster, 0xffe0b4, 0.4, glow * 0.8).box(x - 0.047, y - 0.062, 0.053, x + 0.047, y + 0.092, 0.147, S.back | S.top); m.style(L.paint, 0x2e2d2b, 0.45).shade(0.95, 0.8).box(x - 0.054, y + 0.092, 0, x + 0.054, y + 0.13, 0.154, S.back); return; }
  const { age } = m, round = luck(x, 3) > 0.45, z = 0.1, lit = (from, rings) => { // brightest where the bulb is
    const n = (m.count - from) / rings.length;
    rings.forEach((k, i) => { for (let q = 0; q < n; q++) m.E[(from + i * n + q) * 4 + 1] = Math.min(255, glow * 64 * k); });
  };
  m.age = 0.2; m.style(L.paint, 0x2e2d2b, 0.45).shade(0.95, 0.8);
  soft(m, x - 0.045, y - 0.05, 0, x + 0.045, y + 0.15, 0.014, 0.005, { skip: S.back }); m.box(x - 0.016, y + 0.115, 0.014, x + 0.016, y + 0.14, z, S.back | S.front);
  if (round) {
    m.lathe(x, z, [[0.03, y + 0.088], [0.054, y + 0.092], [0.055, y + 0.112], [0.036, y + 0.132], [0.006, y + 0.142]], 12);
    const at = m.count; m.style(L.plaster, 0xffe0b4, 0.5, glow); m.lathe(x, z, [[0.012, y - 0.066], [0.036, y - 0.058], [0.047, y - 0.03], [0.048, y + 0.02], [0.042, y + 0.09]], 12, false); lit(at, [0.42, 0.55, 0.9, 1, 0.5]);
  } else {
    soft(m, x - 0.054, y + 0.092, z - 0.054, x + 0.054, y + 0.106, z + 0.054, 0.005); soft(m, x - 0.034, y + 0.106, z - 0.034, x + 0.034, y + 0.122, z + 0.034, 0.007, { skip: S.bottom });
    const at = m.count; m.style(L.plaster, 0xffe0b4, 0.4, glow); loft(m, x, z, [[y - 0.062, 0.03, 0.03, 0.012], [y - 0.05, 0.043, 0.043, 0.014], [y + 0.02, 0.046, 0.046, 0.014], [y + 0.094, 0.043, 0.043, 0.014]], { cap: false }); lit(at, [0.45, 0.7, 1, 0.5]);
    m.style(L.paint, 0x2e2d2b, 0.45).shade(0.9); for (const [p, q] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) m.box(x + p * 0.045 - 0.004, y - 0.052, z + q * 0.045 - 0.004, x + p * 0.045 + 0.004, y + 0.094, z + q * 0.045 + 0.004, S.top | S.bottom);
    soft(m, x - 0.05, y - 0.068, z - 0.05, x + 0.05, y - 0.052, z + 0.05, 0.004);
  }
  m.age = age;
}

// Hinged front door of a newer house, or the heavy one of a storehouse.
export function door(m, lod, o) {
  if (m.plain) { plainDoor(m, lod, o); return; }
  const { x, w = 0.86, h = 2.08, y = 0, tint = 0x5b4030, light = 0, plain = false } = o;
  if (lod) {
    if (lod > 1) { m.style(L.wood, tint).shade(0.7).front(x, y, x + w, y + h, 0); if (!plain) porchLamp(m, x + w + 0.2, y + 1.85, true); return; }
    const x1 = x + w, y1 = y + h, side = plain ? 0.09 : 0.045;
    reveal(m, x, y, x1, y1, 0.12, 0x8d877b);
    m.style(L.wood, tint, plain ? 0 : 0.35).shade(0.82, 0.7).front(x, y, x1, y1, -0.043);
    if (!plain) { m.shade(0.8).pane(x + w * 0.62, y + 0.35, x + w * 0.78, y1 - 0.3, -0.04, { kind: 5, light, floor: y }); m.style(L.paint, 0x8d8a84, 0.35).shade(0.9, 0.8); }
    for (const q of [x, x1 - side]) m.box(q, y, -0.043, q + side, y1, 0.02, S.back | S.top | S.bottom); m.front(x, y1 - side, x1, y1, 0.021);
    if (plain) { m.style(L.paint, 0x2a2826, 0.35).shade(0.9, 0.8); for (const q of [y + 0.28, y1 - 0.5]) m.front(x + side, q, x1 - side, q + 0.075, -0.035); } else porchLamp(m, x1 + 0.2, y + 1.85, true);
    return;
  }
  const { age } = m, x1 = x + w, y1 = y + h;
  reveal(m, x, y, x1, y1, 0.12, 0x8d877b);
  if (plain) { storeDoor(m, x, y, x1, y1, tint); return; }
  threshold(m, x, x1, y, 0.12);
  m.age = Math.min(age, 0.25); m.style(L.paint, 0x8d8a84, 0.35).shade(0.9, 0.8);
  bar(m, x - 0.012, y, -0.1, x + 0.045, y1 - 0.045, 0.018, 0.005); bar(m, x1 - 0.045, y, -0.1, x1 + 0.012, y1 - 0.045, 0.018, 0.005); bar(m, x - 0.012, y1 - 0.045, -0.1, x1 + 0.012, y1 + 0.012, 0.018, 0.005, 3);
  // Leaf round a tall slit of glass, two grooves down the wide side.
  const a = x + 0.05, b = x1 - 0.05, g0 = x + w * 0.62, g1 = x + w * 0.78, top = y1 - 0.05, foot = y + 0.022, z = -0.042;
  m.style(L.wood, tint, 0.35).shade(0.85, 0.75);
  bar(m, a, foot, -0.09, g0, top, z, 0.006); bar(m, g1, foot, -0.09, b, top, z, 0.006);
  m.front(g0, foot, g1, y + 0.35, z - 0.003); m.front(g0, y1 - 0.3, g1, top, z - 0.003);
  m.style(L.paint, 0x18120e).shade(0.4); for (const q of [0.34, 0.68]) { const c = a + (g0 - a) * q; m.front(c - 0.003, foot + 0.05, c + 0.003, top - 0.05, z + 0.0015); }
  glaze(m, [g0, y + 0.35, g1, y1 - 0.3], z, { kind: 5, light, floor: y });
  m.style(L.paint, 0xb4b8b9, 0.7).shade(1, 0.9);
  soft(m, a + 0.035, y + 0.8, z, a + 0.075, y + 1.3, z + 0.006, 0.002, { skip: S.back }); for (const q of [0.88, 1.18]) m.tube([a + 0.055, y + q, z], [a + 0.055, y + q, z + 0.05], 0.008, 6); m.tube([a + 0.055, y + 0.85, z + 0.05], [a + 0.055, y + 1.21, z + 0.05], 0.011, 8);
  for (const q of [0.82, 1.26]) drum(m, a + 0.055, y + q, [[0.013, z + 0.006], [0.013, z + 0.012], [0.009, z + 0.014]], 10);
  soft(m, a + 0.13, y + 0.62, z, a + 0.4, y + 0.675, z + 0.007, 0.002, { skip: S.back }); m.style(L.paint, 0x1b1c1d, 0.3).front(a + 0.145, y + 0.633, a + 0.385, y + 0.662, z + 0.0085); // letter slot
  m.style(L.paint, 0x9da0a0, 0.6); for (const q of [0.2, 1.0, 1.8]) m.cylinder(b + 0.004, y + q, z + 0.008, 0.009, y + q + 0.1, 0.009, 8);
  m.age = age;
  if (o.free > 0.34) doorPlate(m, x - 0.05 - Math.min(o.free / 2, 0.2), y + 1.42, x + y);
  porchLamp(m, x1 + 0.2, y + 1.85);
}

// Storehouse door: thick boards behind studded iron straps, a big old lock on its hasp.
function storeDoor(m, x, y, x1, y1, tint) {
  const a = x + 0.09, b = x1 - 0.09, z = -0.045, n = 5, { age } = m;
  m.style(L.wood, tint).shade(0.85, 0.7);
  bar(m, x - 0.04, y, -0.12, a, y1 - 0.09, 0.03, 0.01); bar(m, b, y, -0.12, x1 + 0.04, y1 - 0.09, 0.03, 0.01); bar(m, x - 0.07, y1 - 0.09, -0.12, x1 + 0.07, y1 + 0.05, 0.045, 0.01, 3);
  for (let i = 0; i < n; i++) { const p = a + ((b - a) * i) / n; m.style(L.wood, tint).shade(0.62 + 0.13 * luck(i, 5), 0.6); bar(m, p + 0.002, y, -0.09, a + ((b - a) * (i + 1)) / n - 0.002, y1 - 0.09, z, 0.005); }
  m.age = 0.7;
  const iron = () => m.style(L.paint, 0x2a2826, 0.35).shade(0.9, 0.8);
  for (const q of [y + 0.28, y1 - 0.5]) {
    iron(); bar(m, a, q, z, b, q + 0.075, z + 0.008, 0.002);
    for (let i = 0; i < 7; i++) drum(m, a + 0.06 + ((b - a - 0.12) * i) / 6, q + 0.0375, [[0.019, z + 0.008], [0.015, z + 0.018], [0.006, z + 0.023]], 8);
  }
  const c = (a + b) / 2, k = y + 1.02;
  iron(); bar(m, c - 0.2, k + 0.05, z, c + 0.2, k + 0.1, z + 0.01, 0.002, 3);
  m.path([[c - 0.035, k + 0.03, z + 0.03], [c - 0.035, k + 0.1, z + 0.03], [c, k + 0.125, z + 0.03], [c + 0.035, k + 0.1, z + 0.03], [c + 0.035, k + 0.03, z + 0.03]], 0.008, 6);
  soft(m, c - 0.075, k - 0.07, z + 0.01, c + 0.075, k + 0.035, z + 0.055, 0.01, { skip: S.back });
  m.style(L.paint, 0x8a7a4c, 0.5); drum(m, c, k - 0.015, [[0.02, z + 0.055], [0.02, z + 0.058]], 10); m.style(L.paint, 0x0d0d0d).front(c - 0.0035, k - 0.03, c + 0.0035, k - 0.004, z + 0.0595);
  iron(); m.ring(a + 0.17, k, z + 0.014, 0.045, 0.006, 14, 5); drum(m, a + 0.17, k + 0.045, [[0.016, z], [0.012, z + 0.02]], 8);
  m.age = age;
}

// Projecting lattice in front of a street window.
export function lattice(m, lod, o) {
  if (m.plain) { plainLattice(m, lod, o); return; }
  const { x, y = 0.45, w, h = 1.75, tint = WOOD, out = 0.22, light = 0, seed = 0.3 } = o, x1 = x + w, y1 = y + h;
  if (lod) {
    const n = Math.round((w - 0.15) / 0.088);
    m.style(L.wood, tint, 0.08).shade(0.4).box(x, y, 0, x1, y1, out - 0.05, S.back); m.shade(0.95, 0.75);
    m.box(x - 0.05, y - 0.02, out - 0.06, x1 + 0.05, y + 0.06, out + 0.02, S.back); m.box(x - 0.05, y1 - 0.075, out - 0.06, x1 + 0.05, y1, out + 0.015, S.back);
    for (let i = 0; i <= n; i++) { const q = x + 0.03 + ((w - 0.06) * i) / n; m.front(q - 0.0165, y + 0.06, q + 0.0165, y1 - 0.075, out - 0.012); edges(m, q, 0.0165, y + 0.06, y1 - 0.075, out - 0.05, out - 0.012); }
    return;
  }
  m.shade(0.6).pane(x + 0.04, y + 0.06, x1 - 0.04, y1 - 0.06, 0.02, { kind: 3, light, seed, floor: y - 0.4 });
  // Sill and head with horns past the posts, the bars let into them, one rail behind.
  m.style(L.wood, tint, 0.08).shade(0.95, 0.75);
  strip(m, [[0, y - 0.02], [out + 0.02, y - 0.02], [out + 0.025, y + 0.05], [out - 0.05, y + 0.07], [0, y + 0.07]], x - 0.05, x1 + 0.05, { r: 0.007 });
  bar(m, x - 0.05, y1 - 0.075, 0, x1 + 0.05, y1, out + 0.015, 0.007, 3);
  for (const q of [x, x1 - 0.075]) bar(m, q, y + 0.06, 0, q + 0.075, y1 - 0.075, out, 0.007);
  const n = Math.round((w - 0.15) / 0.088);
  for (let i = 1; i < n; i++) { const q = x + 0.075 + ((w - 0.15) * i) / n; bar(m, q - 0.0165, y + 0.06, out - 0.055, q + 0.0165, y1 - 0.075, out - 0.012, 0.004); }
  m.shade(0.6); for (const q of [0.34, 0.68]) bar(m, x + 0.075, y + h * q, out - 0.085, x1 - 0.075, y + h * q + 0.035, out - 0.055, 0.003);
}

// Roll shutter: box for the roll, guide rails with lips, a heavy bottom bar with its locks.
export function shutter(m, lod, o) {
  if (m.plain) { plainShutter(m, lod, o); return; }
  const { x, y = 0, w, h = 2.45, tint = 0x9a9fa2, open = 0 } = o, x1 = x + w, y1 = y + h, foot = y + h * open;
  if (lod) {
    if (lod === 1) reveal(m, x, y, x1, y1, 0.1, 0x7a766e);
    m.style(L.shutter, tint).shade(0.55, 0.85).front(x, foot, x1, y1 - 0.3, -0.09);
    m.style(L.paint, tint, 0.3).shade(0.9, 0.8).front(x, y1 - 0.3, x1, y1, -0.02); m.bottom(x, -0.09, x1, -0.02, y1 - 0.3); m.front(x, foot, x1, foot + 0.1, -0.075); // roll box, bottom bar
    for (const q of [x, x1 - 0.062]) m.front(q, foot, q + 0.062, y1 - 0.3, -0.05);
    if (open) { m.style(L.plaster, 0x1c1a18); m.front(x, y, x1, foot, -0.09); }
    return;
  }
  const { age } = m, z = -0.1, roll = y1 - 0.3;
  reveal(m, x, y, x1, y1, 0.2, 0x7a766e);
  m.style(L.shutter, tint).shade(0.55, 0.85); if (foot < roll) m.front(x + 0.05, foot + 0.08, x1 - 0.05, roll, z);
  m.age = Math.min(age, 0.55); const metal = () => m.style(L.paint, tint, 0.3).shade(0.9, 0.8);
  metal(); soft(m, x + 0.004, roll, -0.2, x1 - 0.004, y1 - 0.004, -0.02, 0.012, { skip: S.back | S.left | S.right });
  m.style(L.paint, 0x1b1c1c).shade(0.4).front(x + 0.01, roll + 0.07, x1 - 0.01, roll + 0.075, -0.0185);
  m.style(L.paint, 0x6d7072, 0.5).shade(0.9); for (let i = 0, n = Math.max(3, Math.round(w / 0.7)); i <= n; i++) drum(m, x + 0.06 + ((w - 0.12) * i) / n, roll + 0.035, [[0.009, -0.02], [0.006, -0.015]], 6);
  // Rails: a lip either side of the slot the curtain runs in.
  const rail = (a, b) => { metal(); bar(m, a, y, -0.18, b, roll, -0.045, 0.004); m.style(L.paint, 0x17181a).shade(0.35).front(a + 0.014, y, b - 0.014, roll, -0.0435); };
  rail(x, x + 0.062); rail(x1 - 0.062, x1);
  if (w > 4.2) rail((x + x1) / 2 - 0.04, (x + x1) / 2 + 0.04);
  metal(); bar(m, x + 0.062, foot + 0.012, z - 0.04, x1 - 0.062, foot + 0.1, z + 0.022, 0.006); m.style(L.paint, 0x141414).shade(0.4); bar(m, x + 0.062, foot, z - 0.03, x1 - 0.062, foot + 0.014, z + 0.012, 0.003);
  for (const t of w > 4.2 ? [0.25, 0.75] : [0.5]) {
    const c = x + w * t;
    m.style(L.paint, 0xb4b7b6, 0.6).shade(1); soft(m, c - 0.07, foot + 0.3, z, c + 0.07, foot + 0.38, z + 0.012, 0.004, { skip: S.back }); drum(m, c, foot + 0.34, [[0.016, z + 0.012], [0.016, z + 0.018], [0.012, z + 0.02]], 10);
    m.style(L.paint, 0x17181a).shade(0.4); m.front(c - 0.002, foot + 0.333, c + 0.002, foot + 0.347, z + 0.0215); for (const s of [-0.16, 0.16]) m.front(c + s - 0.055, foot + 0.045, c + s + 0.055, foot + 0.07, z + 0.0235); // hand holes
  }
  m.age = age;
  if (open) { m.style(L.plaster, 0x24211e).shade(0.4); m.front(x, y, x1, foot, -0.19); }
}

// Glazed shop front: aluminium posts, a panelled stall riser, sliding doors in the middle and
// real depth behind clear glass: a window bed with goods on it, the shop itself at its back.
export function shopFront(m, lod, o) {
  if (m.plain) { plainShop(m, lod, o); return; }
  if (now.lamps) spill(m, { ...o, light: roomLight(o.light ?? 0.5, o.seed) });
  const { x, y = 0, w, h = 2.4, frame = ALU, light = 0.5, seed = 0.5, riser = 0.42, posters = null, kind = 0 } = o, x1 = x + w, y1 = y + h;
  const bays = Math.max(2, Math.round(w / 0.95)), pitch = w / bays, view = { kind, light, seed, floor: y, cx: x + w / 2, half: w / 2 };
  if (lod) {
    const door = x + (Math.floor(bays / 2) - 1) * pitch;
    reveal(m, x, y, x1, y1, 0.12, 0x86827a);
    m.shade(0.8).pane(x, y + 0.2, x1, y1, -0.07, { ...view, kind: kind + SET });
    m.style(L.paint, frame, 0.4).shade(0.92, 0.78);
    m.front(x, y, x1, y + 0.21, -0.056); if (door > x + 0.1) m.front(x, y + 0.2, door, y + riser, -0.055); if (door + 2 * pitch < x1 - 0.1) m.front(door + 2 * pitch, y + 0.2, x1, y + riser, -0.055);
    for (let i = 0; i <= bays; i++) { const q = Math.min(x1 - 0.026, Math.max(x + 0.026, x + i * pitch)), half = Math.abs(q - door - pitch) < 1.1 * pitch ? 0.05 : 0.026; m.box(q - half, y, -0.07, q + half, y1, -0.034, S.back | S.top | S.bottom); } // thicker where the doors are
    m.front(x, y + 1.98, x1, y + 2.04, -0.052); m.front(x, y1 - 0.075, x1, y1, -0.03);
    if (posters) for (let i = 0; i < bays; i++) if (posters[i % posters.length] && Math.abs(x + (i + 0.5) * pitch - door - pitch) > pitch) { const c = x + (i + 0.5) * pitch; m.picture(rects[posters[i % posters.length]], c - 0.21, y + 1.1, c + 0.21, y + 1.7, -0.066, roomLight(light, seed) * 0.1); }
    return;
  }
  const { age } = m, door0 = Math.floor(bays / 2) - 1, deep = 0.95, lit = roomLight(light, seed), own = (ao = 0.92) => m.style(L.paint, frame, 0.4).shade(ao, ao * 0.85);
  reveal(m, x, y, x1, y1, 0.16, 0x86827a);
  // Inside: floor, side walls and ceiling as far as the pane with the shop behind it.
  m.age = 0.2; const wall1 = (ao) => m.style(L.plaster, kind ? 0xd8d2c2 : 0xcdbfa6, 0, 0.05 + lit * 0.22).shade(ao, ao * 0.8);
  wall1(0.45); m.right(-deep, y, -0.14, y1, x); m.left(-deep, y, -0.14, y1, x1); wall1(0.4).bottom(x, -deep, x1, -0.14, y1);
  m.style(L.slab, 0x8f8a80, 0.1, lit * 0.08).shade(0.5).top(x, -deep, x1, -0.12, y + 0.012);
  m.shade(0.8).pane(x, y, x1, y1, -deep, { ...view, kind: kind + BARE });
  const beds = [[x, x + door0 * pitch], [x + (door0 + 2) * pitch, x1]].filter(([a, b]) => b - a > 0.4);
  beds.forEach(([a, b], i) => {
    const top = y + riser - 0.03;
    m.style(L.wood, kind ? 0xb79a72 : 0x7a5a40, 0.25, lit * 0.12).shade(0.75, 0.5); strip(m, [[-0.13, top - 0.03], [-0.13, top], [-deep + 0.16, top]], a, b, { r: 0, ends: 0 });
    m.style(L.wood, 0x6b543c, 0.1, lit * 0.06).shade(0.5); m.back(a, y, b, top, -deep + 0.16); if (i) m.left(-deep + 0.16, y, -0.13, top, a); else m.right(-deep + 0.16, y, -0.13, top, b);
    dress(m, o.goods, a + 0.06, b - 0.06, top, -deep + 0.2, -0.2, y1 - top, seed + i * 0.37, lit);
  });
  m.age = Math.min(age, 0.35);
  for (let i = 0; i < bays; i++) {
    const a = x + i * pitch, b = a + pitch, isDoor = i === door0 || i === door0 + 1, z = isDoor ? (i === door0 ? -0.05 : -0.09) : -0.05, top = y1 - 0.075;
    own();
    if (isDoor) {
      const near = i === door0, [p, q, u, v] = leaf(m, a + (near ? 0.024 : -0.02), y + 0.02, b + (near ? 0.02 : -0.024), y + 2.02, z, { stile: 0.05, head: 0.05, foot: 0.2, thick: 0.034, r: 0.006 });
      pane(m, p, q, u, v, z - 0.017);
      own(); bar(m, a + 0.024, y + 2.02, -0.13, b - 0.024, y + 2.07, -0.03, 0.005); if (top - y > 2.2) pane(m, a + 0.024, y + 2.07, b - 0.024, top, -0.067);
      const g = near ? p - 0.025 : u + 0.025; m.style(L.paint, 0xc9cccb, 0.75).shade(1); for (const s of [0.85, 1.2]) m.tube([g, y + s, z], [g, y + s, z + 0.045], 0.007, 6); m.tube([g, y + 0.8, z + 0.045], [g, y + 1.25, z + 0.045], 0.011, 8);
    } else {
      // Riser: a pressed panel in the frame.
      bar(m, a + 0.024, y, z - 0.05, b - 0.024, y + riser, z - 0.004, 0.005); soft(m, a + 0.075, y + 0.07, z - 0.004, b - 0.075, y + riser - 0.06, z + 0.006, 0.006, { skip: S.back });
      bar(m, a + 0.024, y + 1.98, z - 0.05, b - 0.024, y + 2.03, z, 0.005);
      pane(m, a + 0.024, y + riser, b - 0.024, y + 1.98, z - 0.017); pane(m, a + 0.024, y + 2.03, b - 0.024, top, z - 0.017);
      if (posters && posters[i % posters.length]) { const c = (a + b) / 2, r = rects[posters[i % posters.length]]; m.picture(r, c - 0.21, y + 1.1, c + 0.21, y + 1.7, z - 0.022, lit * 0.1); }
    }
  }
  own(); for (let i = 0; i <= bays; i++) if (i !== door0 + 1) { const c = Math.min(x1 - 0.026, Math.max(x + 0.026, x + i * pitch)); bar(m, c - 0.026, y, -0.13, c + 0.026, y1 - 0.075, -0.034, 0.005); }
  bar(m, x, y1 - 0.075, -0.15, x1, y1, -0.02, 0.006); bar(m, x, y, -0.15, x1, y + 0.022, -0.03, 0.005);
  m.age = age;
}
// Clear glass of the cell, in the frame of the piece being built.
function pane(m, x0, y0, x1, y1, z) { if (m.glass) { m.glass.m = m.m; m.glass.front(x0, y0, x1, y1, z); } }

// Striped cloth canopy on a folding frame.
export function awning(m, lod, o) {
  const { x, w, y, out = 1.1, drop = 0.42, tint = 0x2f6a58, tint2 = 0xe4dcc8, valance = 0.2 } = o, x1 = x + w, n = Math.max(3, Math.round(w / 0.42));
  if (m.plain) { // broad stripes, one dark underside
    const k = lod > 1 ? 5 : 9;
    for (let i = 0; i < k; i++) {
      const a = x + (w * i) / k, b = x + (w * (i + 1)) / k;
      m.style(L.paint, i % 2 ? tint2 : tint).shade(1).face([a, y - drop, out], [b, y - drop, out], [b, y, 0.02], [a, y, 0.02]);
      if (lod < 2) m.shade(0.9).front(a, y - drop - valance, b, y - drop, out);
    }
    if (lod > 1) m.style(L.paint, tint).shade(0.9).front(x, y - drop - valance, x1, y - drop, out);
    m.style(L.paint, tint).shade(0.35).face([x1, y - drop - 0.02, out], [x, y - drop - 0.02, out], [x, y - 0.02, 0.02], [x1, y - 0.02, 0.02]);
    return;
  }
  if (lod) {
    for (let i = 0; i < n; i++) {
      const a = x + (w * i) / n, b = x + (w * (i + 1)) / n;
      m.style(L.fabric, i % 2 ? tint2 : tint).shade(1).face([a, y - drop, out], [b, y - drop, out], [b, y, 0.02], [a, y, 0.02], a, 0, b, out);
      m.shade(0.9).front(a, y - drop - valance, b, y - drop, out);
    }
    return;
  }
  // The cloth sags between roller and front bar and a little between the arms; its valance is
  // cut in scallops that hang free.
  const rows = 4, bays = Math.max(1, Math.round(w / 2.2)), at = (q, t) => { const b = ((q - x) / w) * bays, s = Math.sin(Math.PI * t) * (0.022 + 0.022 * Math.sin(Math.PI * (b - Math.floor(b)))); return [q, y - drop * t - s, 0.06 + (out - 0.06) * t]; };
  for (let i = 0; i < n; i++) {
    const a = x + (w * i) / n, b = x + (w * (i + 1)) / n, c = (a + b) / 2, low = y - drop - valance, wave = 0.018 * Math.sin(i * 1.9);
    m.style(L.fabric, i % 2 ? tint2 : tint);
    for (const [side, ao] of [[1, 1], [-1, 0.42]]) {
      m.shade(ao); const lift = side > 0 ? 0 : -0.006, first = m.count;
      for (let k = 0; k <= rows; k++) for (const q of [a, c, b]) { const p = at(q, k / rows), e = at(q, Math.min(1, k / rows + 0.02)), g = at(q, Math.max(0, k / rows - 0.02)); m.vertex(p[0], p[1] + lift, p[2], 0, side * (e[2] - g[2]), side * (g[1] - e[1]), q, p[2]); }
      for (let k = 0; k < rows; k++) for (let q = 0; q < 2; q++) { const s = first + k * 3 + q; if (side > 0) m.quad(s, s + 3, s + 4, s + 1); else m.quad(s, s + 1, s + 4, s + 3); }
      const v = m.count, z = out + (side > 0 ? 0.004 : -0.002), hem = [[a, low + 0.045, 0], [a + (c - a) * 0.4, low + 0.012, wave], [c, low, wave * 1.4], [b - (b - c) * 0.4, low + 0.012, wave], [b, low + 0.045, 0]];
      m.shade(ao * 0.95); for (const [q, e, d] of hem) { m.vertex(q, y - drop, z, 0, 0, side, q, 0); m.vertex(q, e, z + d, 0.0, 0.1, side, q, y - e); }
      for (let q = 0; q < hem.length - 1; q++) { const s = v + q * 2; if (side > 0) m.quad(s, s + 1, s + 3, s + 2); else m.quad(s, s + 2, s + 3, s + 1); }
    }
  }
  m.style(L.paint, 0x8f9394, 0.35).shade(0.9, 0.7);
  soft(m, x - 0.03, y - 0.055, 0, x1 + 0.03, y + 0.06, 0.09, 0.02, { skip: S.back }); // case of the roller
  for (let i = 0; i <= bays; i++) {
    const q = Math.min(x1 - 0.07, Math.max(x + 0.07, x + (w * i) / bays)), elbow = [q + (i === bays ? -0.28 : 0.28), y - drop * 0.55 - 0.1, out * 0.5];
    m.tube([q, y - 0.1, 0.03], elbow, 0.014, 6); m.tube(elbow, [q, y - drop - 0.012, out - 0.03], 0.012, 6); drum(m, elbow[0], elbow[1], [[0.024, elbow[2] - 0.02], [0.024, elbow[2] + 0.02]], 8);
    m.box(q - 0.03, y - 0.16, 0, q + 0.03, y - 0.055, 0.02, S.back);
  }
  m.tube([x, y - drop - 0.012, out - 0.022], [x1, y - drop - 0.012, out - 0.022], 0.019, 8);
}

// Sign board fixed flat to the wall: a shallow case with a frame round the lettering, and
// little lamps on arms.
export function fascia(m, lod, o) {
  const { rect, x, y, w, h = 0.6, out = 0.16, glow = 0, lamps = false, edge = 0xb9b6ac, tint = 0xffffff } = o, lit = shine(glow, glow ? 1.1 : lamps ? 0.62 : 0.10), x1 = x + w, y1 = y + h;
  m.style(L.paint, edge).shade(0.9).box(x, y, 0, x1, y1, out, S.back | S.front | (lod > 1 ? S.top | S.bottom : 0));
  m.age = 0.45;
  m.picture(rect, x, y, x1, y1, out, lit, tint);
  if (lamps || glow) lampAt(m, x + w / 2, y - 0.2, 1.0, { color: LAMP.warm, power: 3.2, reach: 7, hood: 0, glow: 0 });
  const k = Math.max(2, Math.round(w / 1.6));
  if (lod === 1 && lamps && !m.plain) for (let i = 0; i < k; i++) { // the lamps on their arms
    const c = x + (w * (i + 0.5)) / k; m.style(L.paint, 0x34363a, 0.4).shade(0.95); m.tube([c, y1 + 0.05, 0], [c, y1 + 0.21, 0.3], 0.01, 3); m.tube([c, y1 + 0.21, 0.3], [c, y1 + 0.17, 0.46], 0.01, 3);
    m.push(c, y1 + 0.15, 0.46).pitch(-0.5); m.style(L.paint, 0x3a5a50, 0.5).shade(1, 0.8).lathe(0, 0, [[0.118, -0.1], [0.025, 0.02]], 7); m.style(L.plaster, 0xe9e4d6, 0.2, shine(0.5, 1.4)).shade(0.7).disc(0, -0.095, 0, 0.114, 7, -1); m.pop();
  }
  if (lod || m.plain) return;
  const t = 0.028, z0 = out - 0.03, z1 = out + 0.014;
  m.style(L.paint, dark(edge) ? 0x8d9091 : 0x6e6a62, 0.45).shade(1, 0.8);
  bar(m, x - 0.008, y - 0.008, z0, x1 + 0.008, y - 0.008 + t, z1, 0.005, 3); bar(m, x - 0.008, y1 + 0.008 - t, z0, x1 + 0.008, y1 + 0.008, z1, 0.005, 3);
  bar(m, x - 0.008, y - 0.008 + t, z0, x - 0.008 + t, y1 + 0.008 - t, z1, 0.005); bar(m, x1 + 0.008 - t, y - 0.008 + t, z0, x1 + 0.008, y1 + 0.008 - t, z1, 0.005);
  // Seams of the panels and the screws that hold them.
  const n = Math.max(2, Math.round(w / 1.8));
  m.style(L.paint, 0x2a2826).shade(0.5); for (let i = 1; i < n; i++) m.front(x + (w * i) / n - 0.0015, y + t, x + (w * i) / n + 0.0015, y1 - t, out + 0.0015);
  m.style(L.paint, 0xb1b4b3, 0.6).shade(1); for (let i = 0; i <= n; i++) for (const q of [y + t + 0.02, y1 - t - 0.02]) drum(m, Math.min(x1 - 0.05, Math.max(x + 0.05, x + (w * i) / n + 0.03)), q, [[0.007, out], [0.005, out + 0.004]], 6);
  if (!lamps) return;
  for (let i = 0; i < k; i++) {
    const c = x + (w * (i + 0.5)) / k;
    m.style(L.paint, 0x34363a, 0.4).shade(0.95); drum(m, c, y1 + 0.05, [[0.03, 0], [0.03, 0.012], [0.02, 0.018]], 10);
    m.path([[c, y1 + 0.05, 0.01], [c, y1 + 0.13, 0.08], [c, y1 + 0.2, 0.22], [c, y1 + 0.21, 0.36], [c, y1 + 0.17, 0.44]], 0.009, 6);
    m.push(c, y1 + 0.15, 0.46).pitch(-0.5);
    m.style(L.paint, 0x3a5a50, 0.5).shade(1, 0.8).lathe(0, 0, [[0.118, -0.1], [0.112, -0.088], [0.07, -0.03], [0.03, -0.005], [0.022, 0.03], [0.004, 0.036]], 14);
    m.style(L.plaster, 0xe9e4d6, 0.2, shine(0.5, 1.4)).shade(0.7); const s = m.count; for (let q = 0; q <= 14; q++) { const g = (q / 14) * Math.PI * 2, cc = Math.cos(g), ss = -Math.sin(g); m.vertex(cc * 0.114, -0.099, ss * 0.114, -cc, -0.8, -ss, q, 0); m.vertex(cc * 0.03, -0.02, ss * 0.03, -cc, -0.8, -ss, q, 1); } for (let q = 0; q < 14; q++) m.quad(s + q * 2, s + q * 2 + 1, s + q * 2 + 3, s + q * 2 + 2);
    m.style(L.plaster, 0xffe6b8, 0, shine(2.6, 4)).ball(0, -0.066, 0, 0.032, 0.04, 0.032, 8, 5);
    m.pop();
  }
}
const dark = (tint) => ((tint >> 16) & 255) + ((tint >> 8) & 255) + (tint & 255) < 380;

// Upright sign standing square to the wall, readable from both ways along the street.
export function sideSign(m, lod, o) {
  const { rect, x, y, w = 0.5, h = 1.7 } = o, glow = shine(o.glow ?? 0, o.glow ? 1.5 : 0);
  if (glow) lampAt(m, x, y + h / 2, 0.5, { color: LAMP.cold, power: 1.3, reach: 5, hood: 0, glow: 0 });
  m.push(x, y, 0.12, -Math.PI / 2);
  if (lod > 1) { m.shade(0.95).picture(rect, 0, 0, w, h, 0.04, glow); m.push(0, 0, 0, Math.PI).picture(rect, -w, 0, 0, h, 0.04, glow); m.pop(); m.pop(); return; }
  if (lod) { m.style(L.paint, 0xc9c6bc).box(0, 0, -0.08, w, h, 0.08, S.front | S.back); m.picture(rect, 0, 0, w, h, 0.08, glow); m.push(0, 0, 0, Math.PI); m.picture(rect, -w, 0, 0, h, 0.08, glow); m.pop(); m.pop(); return; }
  // Wall plates, twin arms, and a case whose rounded rim stands proud of both faces.
  m.style(L.paint, 0x55585a, 0.35);
  for (const q of [h * 0.2, h * 0.8]) { m.box(-0.12, q - 0.07, -0.05, -0.108, q + 0.07, 0.05); for (const z of [-0.035, 0.035]) m.tube([-0.115, q, z], [0.02, q, z], 0.012, 6); }
  m.style(L.paint, 0x1c1d1e, 0.2).path([[-0.115, h * 0.5, 0], [-0.07, h * 0.47, 0.02], [0, h * 0.5, 0]], 0.006, 5);
  m.style(L.paint, 0xc9c6bc, 0.4).shade(1, 0.85);
  for (const face of [0, Math.PI]) {
    m.push(face ? w : 0, 0, 0, face); const e = 0.026, z = 0.088;
    bar(m, 0, 0, 0, e, h, z, 0.008); bar(m, w - e, 0, 0, w, h, z, 0.008); bar(m, e, 0, 0, w - e, e, z, 0.008); bar(m, e, h - e, 0, w - e, h, z, 0.008);
    m.picture(rect, 0.004, 0.004, w - 0.004, h - 0.004, 0.076, glow); m.style(L.paint, 0xc9c6bc, 0.4).shade(1, 0.85); m.pop();
  }
  m.pop();
}

export function lantern(m, lod, o) {
  const { x, y, z = 0.35, r = 0.16, h = 0.42, rect = rects.lanternRed } = o, glow = shine(o.glow ?? 1.1, 2.6);
  lampAt(m, x, y + h / 2, z, { color: LAMP.paper, power: 1.0, reach: 5, hood: 0, glow: 0.3, glare: 1.6 });
  if (m.plain) { for (const yaw of lod > 1 ? [0, Math.PI / 2, -Math.PI / 2] : [0, Math.PI / 2, Math.PI, -Math.PI / 2]) { m.push(x, y, z, yaw).picture(rect, -r * 0.85, 0, r * 0.85, h, r * 0.85, glow); m.pop(); } return; }
  const { uo, vo } = m;
  m.uo = m.vo = 0;
  m.style(L.sign, 0xffffff, 0, glow);
  const sides = lod ? 6 : 18, rows = lod ? 2 : 22;
  let before = -1;
  for (let j = 0; j <= rows; j++) {
    // Paper over hoops of split bamboo: it dips between every two of them.
    const v = j / rows, rib = !lod && j % 2 ? 0.975 : 1, q = r * rib * (0.62 + 0.38 * Math.sin(Math.PI * (0.08 + 0.84 * v)) ** 0.6), start = m.count;
    m.shade(rib < 1 ? 0.86 : 1);
    for (let i = 0; i <= sides; i++) {
      const t = (i / sides) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
      m.vertex(x + c * q, y + v * h, z - s * q, c, (v - 0.5) * 0.9, -s, rect[0] + (rect[2] - rect[0]) * (((i / sides) * 2 + 0.25) % 1.0001), rect[1] + (rect[3] - rect[1]) * v);
    }
    if (before >= 0) for (let i = 0; i < sides; i++) m.quad(before + i, before + i + 1, start + i + 1, start + i);
    before = start;
  }
  m.uo = uo; m.vo = vo;
  if (lod) return;
  const e = r * 0.68;
  m.style(L.paint, 0x1b1a19, 0.35).shade(0.95, 0.7).lathe(x, z, [[e * 0.8, y - 0.035], [e, y - 0.032], [e * 1.03, y - 0.01], [e * 1.03, y + 0.02], [e * 0.94, y + 0.026]], 18, false);
  m.style(L.plaster, 0xffd9a0, 0, glow).disc(x, y - 0.012, z, e * 0.85, 14, -1);
  m.style(L.paint, 0x1b1a19, 0.35).shade(0.95, 0.7).lathe(x, z, [[e * 0.94, y + h - 0.026], [e * 1.03, y + h - 0.02], [e * 1.03, y + h + 0.012], [e, y + h + 0.03], [e * 0.4, y + h + 0.034]], 18);
  m.path([[x - e * 0.8, y + h + 0.02, z], [x - e * 0.5, y + h + 0.1, z], [x, y + h + 0.13, z], [x + e * 0.5, y + h + 0.1, z], [x + e * 0.8, y + h + 0.02, z]], 0.005, 5);
  if (o.arm) { m.path([[x, y + h + 0.11, z], [x, y + h + 0.15, z + 0.02], [x, y + h + 0.17, z], [x, y + h + 0.17, 0]], 0.008, 6); m.push(x, y + h + 0.17, 0); drum(m, 0, 0, [[0.035, 0], [0.035, 0.006], [0.015, 0.012]], 10); m.pop(); }
  else m.tube([x, y + h + 0.13, z], [x, y + h + 0.3, z], 0.005, 4);
}

// Balcony on brackets with a parapet or bars, washing, sometimes a quilt airing.
export function balcony(m, lod, o) {
  const { x, y, w, out = 0.95, solid = false, tint = ALU, r, roofed = false, washing = true } = o, x1 = x + w;
  if (lod > 1) {
    m.style(L.concrete, 0xb4b0a6).shade(0.75).front(x, y - 0.14, x1, y, out); m.shade(0.45).bottom(x, 0, x1, out, y - 0.14);
    if (washing) { m.style(L.fabric, r.pick([0xbcc4c6, 0x9db7cf, 0xd9b9b0])).shade(0.9); m.front(x + 0.4, y + 1.0, x + w * 0.45, y + 1.8, out - 0.3); m.style(L.fabric, 0xe8e6df).front(x + w * 0.5, y + 0.9, x1 - 0.5, y + 1.8, out - 0.3); }
    if (solid) { m.style(L.corr, tint).shade(1, 0.85); m.front(x, y, x1, y + 1.05, out); m.right(0, y, out, y + 1.05, x1); m.left(0, y, out, y + 1.05, x); return; }
    m.style(L.paint, tint).shade(0.85); m.front(x, y + 0.98, x1, y + 1.07, out); m.front(x, y + 0.04, x1, y + 0.1, out);
    for (let i = 0; i <= 4; i++) { const q = x + ((w - 0.05) * i) / 4; m.front(q, y, q + 0.05, y + 1.0, out - 0.01); }
    return;
  }
  if (lod) {
    m.style(L.concrete, 0xb4b0a6).shade(0.7);
    if (m.paired) { m.top(x, 0, x1, out, y); m.shade(0.42).bottom(x, 0, x1, out, y - 0.14); m.style(L.paint, 0x8f8a7e, 0.15).shade(0.95, 0.6).box(x, y - 0.14, 0, x1, y, out, S.back | S.top | S.bottom); } else m.box(x, y - 0.14, 0, x1, y, out, S.back);
    if (m.paired) { m.style(L.paint, 0x7f7a6f, 0.15).shade(0.65); for (const q of [x + 0.15, x1 - 0.15]) m.tube([q, y - 0.52, 0.02], [q, y - 0.15, out - 0.15], 0.032, 3); }
    if (solid) {
      m.style(L.corr, tint).shade(1, 0.9).box(x, y, out - 0.05, x1, y + 1.05, out);
      m.box(x, y, 0, x + 0.05, y + 1.05, out - 0.05, S.front | S.back); m.box(x1 - 0.05, y, 0, x1, y + 1.05, out - 0.05, S.front | S.back);
      m.style(L.paint, WHITE, 0.3).box(x - 0.02, y + 1.05, out - 0.07, x1 + 0.02, y + 1.1, out + 0.02);
      m.shade(0.9, 0.7); for (let i = 0, n = Math.max(1, Math.round(w / 0.95)); i <= n; i++) { const q = x + 0.0225 + ((w - 0.045) * i) / n; m.front(q - 0.0225, y, q + 0.0225, y + 1.05, out + 0.026); edges(m, q, 0.0225, y, y + 1.05, out, out + 0.026); }
    } else {
      farRailing(m, x, x1, y, 1.08, out - 0.02, tint);
      if (m.paired) for (const q of [x + 0.03, x1 - 0.03]) for (const yaw of [-Math.PI / 2, Math.PI / 2]) { // the ends, from both sides
        m.push(q, 0, out / 2, yaw); m.front(-out / 2, y + 1.046, out / 2, y + 1.08, 0.004); m.front(-out / 2, y + 0.02, out / 2, y + 0.048, 0.004);
        for (let i = 0; i < 7; i++) m.front(-out / 2 + 0.06 + i * 0.125, y + 0.04, -out / 2 + 0.076 + i * 0.125, y + 1.05, 0.004); m.pop();
      }
    }
    if (m.paired) { if (washing) laundry(m, x + 0.1, x1 - 0.1, y + 1.9, out - 0.25, r, lod); if (r.chance(0.3)) quilt(m, x + 0.3, y + 1.08, out, r, lod); } else if (washing) for (let i = 0, q = x + 0.3; q < x1 - 0.7; i++, q += 0.42) {
      const low = y + (i % 3 ? 1.0 : 0.85);
      m.style(L.fabric, [0xbcc4c6, 0x5f7f9f, 0xc9b98a, 0xb98f86, 0x3f4650][(i * 2 + Math.round(w * 10)) % 5]).shade(0.95, 0.8); m.front(q, low, q + 0.36, y + 1.7, out - 0.3); m.back(q, low, q + 0.36, y + 1.7, out - 0.31);
    }
  } else {
    // Deck between steel channels, joists showing from below.
    m.style(L.concrete, 0xb4b0a6).shade(0.75).top(x + 0.02, 0, x1 - 0.02, out - 0.02, y); m.shade(0.42).bottom(x + 0.02, 0, x1 - 0.02, out - 0.02, y - 0.04);
    m.style(L.paint, 0x8f8a7e, 0.15).shade(0.95, 0.6);
    const rim = (a, b) => strip(m, [[-0.045, y - 0.15], [0, y - 0.15], [0, y - 0.138], [-0.028, y - 0.13], [-0.028, y - 0.03], [0, y - 0.022], [0, y + 0.012], [-0.045, y + 0.012]], a, b, { r: 0.004 });
    m.push(0, 0, out); rim(x, x1); m.pop(); for (const [q, yaw] of [[x, -Math.PI / 2], [x1, Math.PI / 2]]) { m.push(q, 0, out / 2, yaw); rim(-out / 2 + 0.028, out / 2 - 0.028); m.pop(); }
    m.shade(0.5); for (let q = x + 0.55; q < x1 - 0.3; q += 0.6) m.box(q, y - 0.11, 0, q + 0.04, y - 0.04, out - 0.045, S.top | S.back | S.front);
    if (solid) {
      // Sheets in a frame: posts, rails, a round-topped handrail.
      const wall = (a, b) => {
        m.style(L.corr, tint).shade(1, 0.85).front(a, y + 0.09, b, y + 1.03, -0.03); m.shade(0.7).back(a, y + 0.09, b, y + 1.03, -0.036);
        m.style(L.paint, WHITE, 0.35).shade(0.9, 0.7); bar(m, a, y + 0.05, -0.05, b, y + 0.1, 0, 0.005); strip(m, [[-0.055, y + 1.02], [-0.01, y + 1.02], [-0.01, y + 1.05], [0.012, y + 1.052], [0.018, y + 1.075], [0.006, y + 1.097], [-0.033, y + 1.104], [-0.072, y + 1.097], [-0.084, y + 1.075], [-0.078, y + 1.052], [-0.055, y + 1.05]], a - 0.015, b + 0.015, { round: true });
        const n = Math.max(1, Math.round((b - a) / 0.95)); for (let i = 0; i <= n; i++) { const q = a + ((b - a - 0.045) * i) / n; bar(m, q, y, -0.045, q + 0.045, y + 1.03, -0.004, 0.005); m.push(0, 0, -0.05, Math.PI); bar(m, -q - 0.045, y, -0.01, -q, y + 1.03, 0.004, 0.004); m.pop(); }
      };
      m.push(0, 0, out); wall(x, x1); m.pop(); for (const [q, yaw] of [[x, -Math.PI / 2], [x1, Math.PI / 2]]) { m.push(q, 0, out / 2, yaw); wall(-out / 2, out / 2 - 0.05); m.pop(); }
    } else {
      railing(m, x, x1, y, 1.08, out - 0.02, tint);
      for (const [yaw, at] of [[-Math.PI / 2, x + 0.03], [Math.PI / 2, x1 - 0.03]]) { m.push(at, 0, out / 2, yaw); railing(m, -out / 2 + 0.05, out / 2, y, 1.08, 0, tint); m.pop(); }
    }
    // Arms for the pole, with a hook at the tip.
    for (const q of [x + 0.18, x1 - 0.18]) { m.style(L.paint, 0x9aa0a0, 0.45).shade(0.9, 0.7); m.push(q, y + 1.895, 0, -Math.PI / 2); strip(m, [[-0.011, 0], [0.011, 0], [0.011, 0.026], [-0.011, 0.026], [-0.011, 0]], 0, out - 0.14, { r: 0.003, ends: 2 }); m.pop(); m.push(q, y + 1.86, 0.0); bar(m, -0.025, -0.05, 0, 0.025, 0.12, 0.008, 0.003, 3); m.pop(); m.path([[q, y + 1.905, out - 0.3], [q, y + 1.88, out - 0.26], [q, y + 1.88, out - 0.23], [q, y + 1.915, out - 0.2]], 0.008, 5); }
    if (washing) laundry(m, x + 0.1, x1 - 0.1, y + 1.9, out - 0.25, r);
    if (r.chance(0.3)) quilt(m, x + 0.3, y + 1.08, out, r);
    m.style(L.paint, 0x7f7a6f, 0.15).shade(0.65); // brackets: a strut, a wall plate
    for (const q of [x + 0.15, x1 - 0.15]) { beam(m, [q, y - 0.52, 0.03], [q, y - 0.15, out - 0.15], 0.05, 0.05); bar(m, q - 0.04, y - 0.6, 0, q + 0.04, y - 0.12, 0.014, 0.003, 3); m.box(q - 0.025, y - 0.16, 0, q + 0.025, y - 0.11, out - 0.05, S.back | S.top); }
    m.style(L.paint, 0x8d9294, 0.2).shade(0.8).tube([x1 - 0.3, y - 0.03, out - 0.1], [x1 - 0.3, y - 0.22, out - 0.1], 0.018, 8, 0.018); // drain spout
  }
  if (roofed) {
    const slope = (a, b, h) => { m.face([a, y + 2.2 + h, out + 0.15], [b, y + 2.2 + h, out + 0.15], [b, y + 2.42 + h, 0], [a, y + 2.42 + h, 0]); };
    m.style(lod ? L.paint : L.corr, 0x9fb0b0, 0.4).shade(0.9); slope(x - 0.05, x1 + 0.05, 0);
    m.shade(0.8).face([x1 + 0.05, y + 2.19, out + 0.15], [x - 0.05, y + 2.19, out + 0.15], [x - 0.05, y + 2.41, 0], [x1 + 0.05, y + 2.41, 0]);
    m.style(L.paint, tint, 0.2).shade(0.85);
    if (lod) {
      for (const q of [x, x1 - 0.05]) m.box(q, y, out - 0.05, q + 0.05, y + 2.24, out, S.top | S.bottom);
      m.front(x - 0.06, y + 2.13, x1 + 0.06, y + 2.21, out + 0.16); // the frame under the sheet
      for (let i = 0, n = Math.max(2, Math.round(w / 0.75)); i <= n; i++) { const q = x + (w * i) / n; m.face([q + 0.02, y + 2.15, out + 0.12], [q - 0.02, y + 2.15, out + 0.12], [q - 0.02, y + 2.37, 0], [q + 0.02, y + 2.37, 0]); }
      return;
    }
    for (const q of [x, x1 - 0.05]) soft(m, q, y, out - 0.05, q + 0.05, y + 2.2, out, 0.006, { skip: S.top | S.bottom });
    bar(m, x - 0.06, y + 2.13, out + 0.1, x1 + 0.06, y + 2.2, out + 0.16, 0.006, 3); bar(m, x - 0.02, y + 2.12, out - 0.055, x1 + 0.02, y + 2.18, out + 0.005, 0.005, 3); bar(m, x - 0.06, y + 2.36, 0, x1 + 0.06, y + 2.43, 0.04, 0.005, 3);
    const n = Math.max(2, Math.round(w / 0.75)); for (let i = 0; i <= n; i++) { const q = x + ((x1 - x) * i) / n; beam(m, [q, y + 2.17, out + 0.12], [q, y + 2.39, 0], 0.035, 0.04); }
  }
}

// Small tiled or metal roof along a front, over the ground floor.
export { slope } from './roofs.js';
