// Houses. plan*() decides everything about one building from its own random
// sequence; build() draws that plan twice, close and distant, plus a plain volume
// for the shadow pass. Origin: middle of the front wall at ground level, front to +z.
import { rng } from '../../core/math.js';
import { L, S } from './mesher.js';
import { ALU, BRONZE, DARK, WHITE, WOOD, balcony, battens, door, lattice, shopFront, shutter, slidingDoor, wall, windowAt } from './parts.js';
import { beam, roof, roofProxy, slope } from './roofs.js';
import { plainRoof, plainWall } from './plain.js';
import { bar, drum, soft, strip } from '../props/shapes.js';
import { aerial, airCon, dish, downpipe, gasBottles, mailbox, meterBox } from '../props/clutter.js';

const KAWARA = [0x5f666c, 0x484d52, 0x6d7276, 0x3b3e42, 0x565d63, 0x747a7d];
const GLAZED = [0x7a4534, 0x46566b, 0x4c5f54, 0x5a6066, 0x6a3f33, 0x3e4a5c];
const HOUR = [0, 0, 0, 0.7, 1.1, 1.6]; // most rooms are still dark at half past three

export const STYLES = {
  minka: (r) => {
    const board = r.pick([0x4a3a2e, 0x3b3029, 0x6d5c4b, 0x8a7c6b, 0x54453a, 0x776a5c]);
    const plaster = r.pick([0xe2dac8, 0xd8cdb4, 0xe6e0d2, 0xcfc0a0]);
    const mode = r();
    return {
      low: { layer: r.chance(0.8) ? L.lap : L.vboard, tint: board }, high: mode < 0.55 ? { layer: L.plaster, tint: plaster } : { layer: L.lap, tint: board },
      split: mode < 0.3 ? 1.15 : mode < 0.55 ? 2.75 : 1.15, roof: 'kawara', roofTint: r.pick(KAWARA), frame: r.chance(0.55) ? BRONZE : ALU, wood: r.chance(0.35),
      trim: DARK, soffit: 0x5d4c3c, base: L.stone, baseTint: 0xa29c90, age: r.range(0.55, 0.95), hood: 0x4c4a46, gutter: 0x4a3f36, storey: r.range(2.55, 2.8),
    };
  },
  showa: (r) => {
    const tint = r.pick([0xcfc4a8, 0xc9b79a, 0xb9c0b0, 0xd6d0c2, 0xc8b8a8, 0xa9b3ae, 0xd4bfa0, 0xbfa88a, 0xdad6c6]);
    const wain = r.chance(0.4);
    return {
      low: wain ? { layer: r.chance(0.5) ? L.ceramic : L.lysin, tint: r.pick([0x8a7a66, 0x9a8f7e, 0x6d5a4a, 0x7c8580]) } : { layer: L.lysin, tint }, high: { layer: L.lysin, tint },
      split: wain ? r.pick([0.9, 1.1]) : 0.6, roof: 'kawara', roofTint: r.chance(0.55) ? r.pick(GLAZED) : r.pick(KAWARA), frame: r.chance(0.7) ? ALU : BRONZE, wood: false,
      trim: r.pick([0xb9b2a2, 0x6b5a48, 0x8b8f8c]), soffit: 0xa89f8c, base: L.concrete, baseTint: 0xa8a59a, age: r.range(0.35, 0.8), hood: r.pick([0x6f7d86, 0x7b4a3a, 0x5b6a60]), gutter: r.pick([0x7a6a5a, 0x9ba0a0, 0x5c4a3b]), storey: 2.75,
    };
  },
  modern: (r) => {
    const tint = r.pick([0xd9d3c6, 0xb7a995, 0x9aa0a0, 0xe4e0d6, 0x8c7b6c, 0xc3b9a8]);
    return {
      low: { layer: L.siding, tint }, high: { layer: r.chance(0.6) ? L.siding : L.lysin, tint: r.chance(0.5) ? tint : r.pick([0xe4e0d6, 0x75695e, 0xcfc8ba]) }, split: 2.9,
      roof: r.chance(0.5) ? 'seam' : 'kawara', roofTint: r.pick([0x3d4246, 0x51464a, 0x5d4a42, 0x474f57]), frame: r.pick([WHITE, BRONZE, 0x3a3c3e]), wood: false,
      trim: WHITE, soffit: 0xd8d4c8, base: L.concrete, baseTint: 0xb6b3aa, age: r.range(0.08, 0.35), hood: null, gutter: r.pick([0xdedcd4, 0x4a4643]), storey: 2.9,
    };
  },
  tin: (r) => {
    const tint = r.pick([0x8a9a98, 0x9a7a66, 0x7d8c95, 0xa39e90, 0x6e8478, 0xb0a48c]);
    return {
      low: { layer: L.corr, tint }, high: { layer: L.corr, tint }, split: 1.5, roof: r.chance(0.6) ? 'corr' : 'seam', roofTint: r.pick([0x7c4a3a, 0x5f6f78, 0x8a8f90, 0x6b4438, 0x4d6470]),
      frame: ALU, wood: r.chance(0.3), trim: 0x6f675c, soffit: 0x6f675c, base: L.concrete, baseTint: 0x9a978c, age: r.range(0.75, 1), hood: 0x6f7d86, gutter: 0x8a8d8c, storey: r.range(2.6, 3),
    };
  },
  // Two kinds of storehouse: tiled foot with white seams, or charred boards.
  kura: (r, seed) => ({
    low: seed % 2 ? { layer: L.namako, tint: 0x4a4d52 } : { layer: L.vboard, tint: 0x3a3530 }, high: { layer: L.plaster, tint: seed % 2 ? 0xe9e4d6 : 0xd9cba9 }, split: r.pick([1.5, 1.9]) + (seed % 2 ? 0 : 0.7), roof: 'kawara', roofTint: seed % 2 ? 0x3f4347 : 0x6a6f70, frame: DARK, wood: true,
    trim: 0xe3ddce, soffit: 0xddd6c6, base: L.stone, baseTint: 0x9b968b, age: r.range(0.4, 0.7), hood: null, gutter: null, storey: 2.7,
  }),
};

// Items laid left to right with uneven gaps between.
function spread(r, w, items, edge = 0.35) {
  const total = items.reduce((a, b) => a + b.w, 0), n = items.length + 1;
  let free = w - 2 * edge - total;
  while (free < 0.1 * n && items.length > 1) { items.pop(); return spread(r, w, items, edge); }
  const gaps = items.map(() => r.range(0.5, 1.5)).concat(r.range(0.5, 1.5)), sum = gaps.reduce((a, b) => a + b, 0);
  free = Math.max(0, free);
  let x = -w / 2 + edge;
  items.forEach((it, i) => { x += (free * gaps[i]) / sum; it.x = x; x += it.w; });
  return items;
}

const glass = (r, o = {}) => ({ kind: r.pick([1, 1, 2, 2, 2, 0, 6]), light: r.pick(HOUR), hue: r(), seed: r(), ...o });

// No two neighbours painted in the same year: a little lighter or darker, warmer or cooler.
function own(tint, seed) {
  const f = (k) => { const v = Math.sin(seed * k + 1.7) * 43758.5453; return v - Math.floor(v); }, light = 0.90 + 0.17 * f(12.9898), warm = (f(78.233) - 0.5) * 0.09;
  const c = (shift, k) => Math.max(0, Math.min(255, Math.round(((tint >> shift) & 255) * light * k)));
  return (c(16, 1 + warm) << 16) | (c(8, 1) << 8) | c(0, 1 - warm);
}

export function planHouse(seed, o = {}) {
  const r = rng(seed), style = o.style ?? r.pick(['minka', 'minka', 'showa', 'showa', 'showa', 'modern']);
  const s = { ...STYLES[style](r, seed), ...o.look };
  s.low = { ...s.low, tint: own(s.low.tint, seed) }; s.high = { ...s.high, tint: own(s.high.tint, seed) }; s.baseTint = own(s.baseTint, seed + 0.5);
  const w = o.w ?? r.range(6, 9.5), d = o.d ?? r.range(7, 10.5), floors = o.floors ?? (r.chance(0.82) ? 2 : 1);
  const base = o.base ?? r.range(0.28, 0.5), h1 = base + s.storey, H = floors === 1 ? h1 + 0.15 : h1 + (floors - 1) * (s.storey - 0.1);
  const spec = {
    seed, style, s, w, d, floors, base, h1, H, deep: 0.4, front: [], right: [], back: [], left: [], extras: [], proxies: [], lights: 0, uo: r.range(0, 40), age: o.age ?? s.age, spots: [], taken: [], pipe: 0,
  };
  // ---- roof
  const kind = o.roof ?? (style === 'kura' ? 'gable' : style === 'tin' ? (r.chance(0.6) ? 'gable' : 'shed') : r.pick(['gable', 'gable', 'gable', 'gable', 'hip', 'irimoya']));
  const along = o.axis ?? (kind === 'shed' ? 'x' : w > d * 1.25 ? 'x' : d > w * 1.45 ? 'z' : r.chance(0.66) ? 'x' : 'z');
  const hip = kind === 'hip' || kind === 'irimoya', axis = hip ? (w >= d ? 'x' : 'z') : along;
  spec.roof = {
    type: kind, axis, w: axis === 'x' ? w : d, d: axis === 'x' ? d : w, pitch: s.roof === 'kawara' ? r.range(0.40, 0.5) : r.range(0.22, 0.4), over: style === 'kura' ? 0.45 : style === 'modern' ? 0.45 : r.range(0.55, 0.8),
    verge: r.range(0.28, 0.5), style: s.roof, tint: s.roofTint, trim: s.trim, soffit: s.soffit, gutter: s.gutter, rafters: style !== 'modern' && style !== 'kura', gableTint: s.high.tint,
  };
  if (kind === 'shed') spec.roof.pitch = r.range(0.14, 0.24);

  // ---- openings
  const win = (x, y, ww, h, extra = {}) => ({ t: 'window', x, y, w: ww, h, frame: s.frame, wood: s.wood && r.chance(0.7), hood: s.hood !== null && r.chance(0.5) ? s.hood : null, boxTint: s.trim === WHITE ? undefined : s.frame === ALU ? 0x9fa3a0 : 0x6a5646, ...glass(r), ...extra });
  if (o.front) o.front(spec, r, win);
  else homeFront(spec, r, win, o);
  for (let f = 1; f < floors; f++) {
    const y = spec.h1 + (f - 1) * (s.storey - 0.1);
    if (!o.upper) upperFront(spec, r, win, y, f);
    else o.upper(spec, r, win, y, f);
  }
  for (const side of ['right', 'left', 'back']) {
    const len = side === 'back' ? w : d;
    for (let f = 0; f < floors; f++) {
      const y = f ? spec.h1 + (f - 1) * (s.storey - 0.1) : base, n = style === 'kura' ? (f ? 1 : 0) : r.int(1, len > 8 ? 3 : 2);
      const items = Array.from({ length: n }, () => { const small = r.chance(0.45); return { w: small ? r.range(0.6, 0.9) : 1.65, small }; });
      for (const it of spread(r, len, items, 0.7)) {
        const small = it.small;
        spec[side].push(win(it.x, y + (small ? 1.25 : 0.9), it.w, small ? r.range(0.45, 0.75) : 1.15, { grille: f === 0 && r.chance(0.55) ? 0xa6aaaa : null, kind: small ? 5 : r.pick([1, 1, 2, 0]), floor: y, box: !small && r.chance(0.3) && it.x > -len / 2 + 1.8 ? -1 : 0 }));
      }
    }
  }

  // ---- things on and around it
  if (o.bare) return spec;
  const x = spec.extras, beside = (m, lod, side, z) => lod || (z < -deep(m) || spec.shut?.includes(side > 0 ? 'right' : 'left') ? 1 : 0);
  if (s.gutter !== null) {
    const px = r.chance(0.5) ? 1 : -1;
    const eave = spec.roof.over;
    if (axis === 'x' && kind !== 'flat') spec.pipe = px;
    if (axis === 'x' && kind !== 'flat') x.push((m, lod) => { if (!lod || m.paired) { m.push(px * (w / 2 - 0.12), 0, 0); downpipe(m, lod, 0, spec.pent ? spec.h1 + 0.25 : 0.05, H - eave * spec.roof.pitch, s.gutter); m.pop(); } });
  }
  if (r.chance(0.7)) {
    const side = r.chance(0.5) ? 1 : -1, at = -r.range(1.5, d - 1.5), up = r.chance(0.6) ? r.range(2, 4.6) : 0, twin = r.chance(0.3);
    x.push((m, lod) => { const q = beside(m, lod, side, at); m.push((side * w) / 2, 0, at, (side * Math.PI) / 2); if (lod < 2) airCon(m, q, 0, 0.02, 0.1, { up }); if (twin && lod < 2) airCon(m, q, 0, 0.62, 0.1, { up: up ? up - 0.4 : 0 }); m.pop(); });
  }
  if (r.chance(0.65)) { const side = r.chance(0.5) ? 1 : -1, at = -d + r.range(0.6, 1.6); x.push((m, lod) => { m.push((side * w) / 2, 0, at, (side * Math.PI) / 2); if (lod < 2) gasBottles(m, spec.plain ? 2 : beside(m, lod, side, at), 0, 0.0, 0.05); if (!lod || m.paired) meterBox(m, -0.9, 1.5, lod); m.pop(); }); }
  if (kind !== 'shed' && style !== 'kura' && r.chance(0.6)) {
    const top = H + (spec.roof.d / 2) * spec.roof.pitch + 0.15, at = r.range(-0.3, 0.3) * spec.roof.w, turn = r.range(-0.5, 0.5), tall = r.range(1.5, 2.6);
    x.push((m, lod) => { if (!lod || m.paired) aerial(m, lod, axis === 'x' ? at : 0, top, -d / 2 + (axis === 'x' ? 0 : at), turn, tall); });
  }
  if (floors > 1 && style !== 'kura' && r.chance(0.15)) x.push((m, lod) => { if (!lod || m.paired) dish(m, lod, w / 2 - 0.4, spec.h1 + 1.9, 0.25); });
  return spec;
}

function homeFront(spec, r, win, o) {
  const { w, base, s, style } = spec, y = base;
  if (style === 'kura') {
    // Door to one side, three worn steps up to it.
    const at = (spec.seed >> 1) % 2 ? -w * 0.23 : w * 0.23, wide = 1.0, n = 3;
    spec.front.push({ t: 'door', x: at - 0.7, y: base, w: 1.4, h: 1.98, tint: spec.seed % 2 ? 0x3a3029 : 0x5b4a36, plain: true });
    spec.entry = at; spec.pent = null;
    spec.taken.push([at - wide - 0.1, at + wide + 0.1]);
    spec.extras.push((m, lod) => {
      if (lod > 1) { m.style(L.granite, 0xaaa598).shade(0.9, 0.7).box(at - wide, -0.3, 0, at + wide, base - 0.06, 0.6, S.back | S.bottom); return; }
      m.age = 0.8;
      for (let i = 0; i < n; i++) { // the foot has worn every edge round
        const a = [at - wide + i * 0.12, i ? (base * i) / n - 0.02 : -0.3, 0, at + wide - i * 0.12, (base * (i + 1)) / n - 0.03, 0.96 - i * 0.3];
        m.style(L.granite, [0x9c978b, 0xa8a397, 0xb2ada0][i]).shade(0.95, 0.65); if (lod) m.box(...a, S.back | S.bottom); else soft(m, ...a, 0.022, { skip: S.back | S.bottom });
      }
    });
    return;
  }
  const items = [];
  const entry = style === 'modern' ? { t: 'door', w: 0.9, h: 2.1, tint: r.pick([0x5b4030, 0x3a3230, 0x7a5a40, 0x4a5450]) } : { t: 'slide', w: r.pick([1.65, 1.75]), h: 1.98, frame: s.wood ? WOOD : s.frame, wood: s.wood };
  items.push(entry);
  if (style === 'minka' && w > 5.6 && r.chance(0.65)) items.push({ t: 'lattice', w: r.pick([1.8, 2.4, 2.7]), tint: r.pick([0x4a3527, 0x6b4c33, 0x332a24, 0x7c6a58]) });
  else items.push({ t: 'window', w: r.pick([1.65, 1.8, 2.5]), tall: r.chance(0.4) });
  if (w > 7.2) items.push({ t: 'window', w: r.pick([0.75, 1.2, 1.65]), small: r.chance(0.5) });
  if (r.chance(0.5)) items.reverse();
  for (const it of spread(r, w, items)) {
    if (it.t === 'slide') spec.front.push({ ...it, y, light: r.pick(HOUR), seed: r() });
    else if (it.t === 'door') spec.front.push({ ...it, y, light: 0.6 });
    else if (it.t === 'lattice') spec.front.push({ ...it, y: y + 0.42, h: 1.7, light: r.pick([0, 0.8, 1.2]), seed: r(), solid: true });
    else spec.front.push(win(it.x, y + (it.tall ? 0.12 : it.small ? 1.2 : 0.85), it.w, it.tall ? 1.85 : it.small ? 0.7 : 1.15, { floor: y, hood: null, grille: !it.tall && r.chance(0.35) ? 0x9da1a1 : null, box: it.w < 2 && !it.small && it.x + it.w * 1.6 < w / 2 && r.chance(0.35) ? 1 : 0 }));
  }
  const at = spec.front.find((q) => q.t === 'slide' || q.t === 'door');
  spec.entry = at ? at.x + at.w / 2 : 0;
  // Pent roof along the front, or just a porch over the door.
  if (style !== 'modern' && spec.floors > 1 && r.chance(style === 'minka' ? 0.9 : 0.6)) spec.pent = { x0: -w / 2 - 0.12, x1: w / 2 + 0.12, out: r.range(0.8, 1.15), style: s.roof === 'kawara' && r.chance(0.8) ? 'kawara' : 'seam' };
  else spec.pent = { x0: spec.entry - 1.25, x1: spec.entry + 1.25, out: 0.95, style: s.roof === 'kawara' ? 'kawara' : 'seam', porch: true };
  if (spec.floors === 1) spec.pent = null;
  const step = base, ex = spec.entry;
  spec.taken.push([ex - 1.08, ex + 1.08]);
  // Letter box on a clear stretch of wall beside the door.
  const box = [ex + 1.12, ex - 1.12, ex + 1.4, ex - 1.4].find((q) => Math.abs(q) < w / 2 - 0.25 && !spec.front.some((o) => q > o.x - 0.24 && q < o.x + o.w + 0.24 && o.y < 1.6));
  spec.extras.push((m, lod, q) => {
    if (lod > 1) return;
    const tiled = m.paired && spec.seed % 3 === 2;
    if (m.paired) stepSkin(m, spec); else m.style(L.concrete, 0xaaa69b).shade(0.8);
    if (lod || m.plain) m.box(ex - 0.95, -0.2, 0, ex + 0.95, step * 0.55, 0.85, S.back | S.bottom); else steps(m, spec, ex, step);
    if (lod && !m.paired) return;
    if (lod) m.box(ex - 0.8, step * 0.55, 0, ex + 0.8, step * 0.98, 0.32, S.back | S.bottom);
    if (tiled) { m.style(L.ceramic, 0x85634f, 0.2).shade(0.92); for (const [half, top, z] of [[0.95, step * 0.55, 0.85], [0.8, step * 0.98, 0.32]]) { m.top(ex - half, 0, ex + half, z, top + 0.004); m.front(ex - half, top - 0.045, ex + half, top + 0.004, z + 0.004); } }
    if (box !== undefined && q.chance(0.75)) mailbox(m, box, 1.15, q.pick([0x9b2f28, 0x4a4c4e, 0x6b7b6a]), lod);
  });
  void o;
}

function upperFront(spec, r, win, y, f) {
  const { w, s, style } = spec;
  if (style === 'kura') { spec.front.push(win(-0.45, y + 1.0, 0.9, 0.9, { kind: 7, frame: DARK, wood: true, hood: null })); return; }
  if (style !== 'minka' && w > 5 && r.chance(0.5)) {
    const bw = Math.min(w - 0.8, r.pick([2.8, 3.6, 4.4])), bx = r.range(-w / 2 + 0.3, w / 2 - 0.3 - bw), solid = r.chance(0.35);
    spec.front.push(win(bx + bw / 2 - 0.9, y + 0.12, 1.8, 1.95, { floor: y, hood: null, box: 0 }));
    if (w - bw > 3) { const left = bx + w / 2 > w / 2 - bx - bw; spec.front.push(win(left ? -w / 2 + 0.4 : w / 2 - 0.4 - 1.2, y + 0.9, 1.2, 1.1, { floor: y })); }
    const tint = solid ? r.pick([0xb8bdbb, 0x8fa3a8, 0xc9bfa8]) : s.frame, roofed = r.chance(0.25), washing = r.chance(0.7), out = spec.pent && !spec.pent.porch ? 0.8 : 0.95;
    spec.balcony = { x: bx, w: bw, y, out };
    spec.extras.push((m, lod, q) => balcony(m, lod, { x: bx, y, w: bw, out, solid, tint, r: q, roofed, washing }));
    spec.proxies.push((m) => m.box(bx, y - 0.1, 0, bx + bw, y + (solid ? 1.0 : 0.1), out));
    spec.spots.push({ kind: 'window', x: bx + bw / 2, y, z: 0.5 });
    return;
  }
  const n = w > 7.4 ? 2 : w > 5.2 && r.chance(0.5) ? 2 : 1, low = style === 'minka' && f === 1 && r.chance(0.35);
  for (const it of spread(r, w, Array.from({ length: n }, () => ({ w: r.pick(low ? [1.8, 2.7] : [1.65, 1.65, 1.8, 2.5]) })))) {
    const rail = r.chance(0.4);
    spec.front.push(win(it.x, y + (low ? 0.75 : 0.72), it.w, low ? 0.95 : 1.25, { floor: y, rail, box: it.w < 2 && it.x - it.w * 0.6 > -w / 2 && r.chance(0.4) ? -1 : 0 }));
    spec.spots.push({ kind: 'window', x: it.x + it.w / 2, y, z: -0.5 });
  }
}

// Doorstep of a house: two treads with worn noses, poured, cut from stone or laid with tiles.
const stepSkin = (m, { seed }) => m.style(seed % 3 === 1 ? L.granite : L.concrete, [0xaaa69b, 0xa39f94, 0x9d998e][seed % 3], 0.05).shade(0.92, 0.6);
function steps(m, spec, ex, step) {
  const kind = spec.seed % 3, body = () => stepSkin(m, spec);
  const [a, b] = [[ex - 0.95, -0.2, 0, ex + 0.95, step * 0.55, 0.85], [ex - 0.8, step * 0.55, 0, ex + 0.8, step * 0.98, 0.32]];
  if (kind < 2) { for (const q of [a, b]) { body(); soft(m, ...q, kind ? 0.02 : 0.014, { skip: S.back | S.bottom }); } return; }
  for (const [x0, y0, z0, x1, y1, z1] of [a, b]) { // tiles on top, their edge pieces a little proud of the riser
    body(); m.box(x0 + 0.012, y0, z0, x1 - 0.012, y1 - 0.02, z1 - 0.012, S.back | S.bottom | S.top);
    m.style(L.ceramic, 0x8d6a55, 0.1).shade(0.95).top(x0 + 0.05, z0, x1 - 0.05, z1 - 0.07, y1); const n = Math.round((x1 - x0) / 0.15);
    m.style(L.paint, 0x7d5a47, 0.4); for (let i = 0; i < n; i++) { const p = x0 + ((x1 - x0) * i) / n, q = x0 + ((x1 - x0) * (i + 1)) / n; m.shade(0.88 + 0.12 * ((i * 7) % 3) / 2, 0.75); soft(m, p + 0.002, y1 - 0.045, z1 - 0.07, q - 0.002, y1 + 0.001, z1, 0.007, { skip: S.back | S.bottom }); }
    for (const [q, w] of [[x0, 0.05], [x1 - 0.05, 0.05]]) soft(m, q, y1 - 0.045, z0, q + w, y1 + 0.001, z1 - 0.072, 0.007, { skip: S.back | S.bottom });
  }
}

const DRAW = { window: windowAt, slide: slidingDoor, door, lattice, shutter, shop: shopFront };

// Metres down the side of a house that are looked at closely.
const deep = (m) => (m.thrift ? 3.2 : 7);

// Side frames: [name, x, z, yaw, length] for a body w by d.
const sides = (w, d) => [['front', 0, 0, 0, w], ['right', w / 2, -d / 2, Math.PI / 2, d], ['back', 0, -d, Math.PI, w], ['left', -w / 2, -d / 2, -Math.PI / 2, d]];

// `spec.plain` marks houses nobody gets close to. `spec.shut` lists the sides that have a
// neighbour right beside them: like the back, they show their distant version up close too,
// all but the first step round the corner.
export function buildHouse(meshers, spec, x, y, z, yaw) {
  const { s, w, d, H, base, h1, roof: top } = spec, shut = (name) => name === 'back' || Boolean(spec.shut?.includes(name));
  for (const [m, lod] of meshers.levels) {
    m.push(x, y, z, yaw);
    if (m.plain) { plainHouse(m, lod, spec); m.pop(); m.uo = 0; continue; }
    m.uo = spec.uo;
    m.age = spec.age;
    // Footing, down into the ground.
    m.style(s.base, s.baseTint).shade(0.85, 0.65);
    if (lod) m.box(-w / 2 - 0.03, -spec.deep, -d - 0.03, w / 2 + 0.03, base, 0.03, S.bottom); else soft(m, -w / 2 - 0.03, -spec.deep, -d - 0.03, w / 2 + 0.03, base, 0.03, 0.012, { skip: S.bottom });
    for (const [name, px, pz, turn, len] of sides(w, d)) {
      // Nobody sees the back of the rows behind, nor from afar what is between two houses.
      const dull = lod || shut(name) ? 1 : 0, blank = (spec.plain && name === 'back') || (lod && spec.shut?.includes(name));
      const list = blank ? [] : spec[name], holes = list.filter((q) => q.t && !q.solid), close = dull ? 1.2 : deep(m); // boards stand out so far round the corner
      m.push(px, 0, pz, turn);
      const mid = name === 'front' && spec.pent && !spec.pent.porch ? h1 - 0.12 : H;
      const cut = Math.min(H, base + s.split);
      const band = (a, b, skin, lid) => {
        if (b - a < 0.01) return;
        m.style(skin.layer, skin.tint);
        const face = (x0, x1, boards) => { m.boards = boards; wall(m, x0, x1, a, b, holes, 0, lid, !spec.plain); };
        if (m.paired && name === 'front' && skin.layer === L.lap) { m.shade(0.8, 0.7); battens(m, -len / 2, len / 2, a, b, holes); }
        if (lod || name === 'front' || name === 'back' || skin.layer !== L.lap || close > len - 0.5) face(-len / 2, len / 2, !lod && name !== 'back');
        else if (name === 'right') { face(-len / 2, close - len / 2, true); face(close - len / 2, len / 2, false); }
        else { face(-len / 2, len / 2 - close, false); face(len / 2 - close, len / 2, true); }
      };
      if (mid < H) {
        band(base, Math.min(cut, mid), s.low, mid); band(Math.min(cut, mid), mid, s.high, mid);
        band(mid, Math.max(mid, Math.min(cut, H)), s.low, H); band(Math.max(mid, cut), H, s.high, H);
      } else { band(base, cut, s.low, H); band(cut, H, s.high, H); }
      if (!lod && name !== 'back') joints(m, spec, name, len, holes, cut, Math.min(cut, mid), mid);
      if (m.paired && name !== 'back' && ledge(s)) { ledge(s, m); for (const [a, b] of gapsAlong(len, holes, base + 0.01)) { m.front(a, base - 0.022, b, base + 0.004, 0.045); } m.age = spec.age; }
      if (m.paired && name !== 'back' && cut < H - 0.2 && (s.low.layer !== s.high.layer || s.low.tint !== s.high.tint) && (s.low.layer === L.lap || s.high.layer === L.lap || s.low.layer === L.vboard || s.high.layer === L.vboard)) { // the rail between two skins
        m.style(L.wood, s.trim === WHITE ? 0xcfcabc : s.trim).shade(0.95, 0.5); for (const [a, b] of gapsAlong(len, holes, cut)) { m.front(a, cut - 0.05, b, cut + 0.045, 0.034); }
      }
      for (const q of list) {
        m.age = spec.age;
        // Far down the side of a house the simple windows do as well, flat ones where nobody
        // comes near.
        if (DRAW[q.t]) DRAW[q.t](m, dull ? (name === 'front' && m.paired ? 1 : 2) : Math.abs(q.x + q.w / 2 - (name === 'right' ? -len / 2 : name === 'left' ? len / 2 : q.x)) > deep(m) ? 1 : 0, q.t === 'slide' || q.t === 'door' ? { ...q, free: clearLeft(q, list, len) } : q);
      }
      m.age = spec.age;
      // Gable wall above the eaves.
      const across = (top.axis === 'x') === (name === 'left' || name === 'right');
      if (across && top.type === 'gable') {
        m.style(s.high.layer, s.high.tint).shade(0.62);
        const rise = (len / 2) * top.pitch;
        m.triangle([-len / 2, H, 0], [len / 2, H, 0], [0, H + rise, 0], [-len / 2, H, len / 2, H, 0, H + rise]);
        if (!dull) gableVent(m, H + rise * 0.42, s.trim);
      }
      if (top.type === 'shed' && name !== 'front') {
        // Walls follow the single slope up to the back.
        m.style(s.high.layer, s.high.tint).shade(0.65);
        const rise = d * top.pitch;
        if (name === 'back') m.front(-len / 2, H, len / 2, H + rise, 0);
        else if (name === 'right') m.triangle([-len / 2, H, 0], [len / 2, H, 0], [len / 2, H + rise, 0], [-len / 2, H, len / 2, H, len / 2, H + rise]);
        else m.triangle([-len / 2, H, 0], [len / 2, H, 0], [-len / 2, H + rise, 0], [-len / 2, H, len / 2, H, -len / 2, H + rise]);
      }
      m.pop();
    }
    m.age = spec.age;
    if (top.type === 'flat') flatRoof(m, lod, spec);
    else {
      m.push(0, H, -d / 2, top.axis === 'x' ? 0 : Math.PI / 2);
      const faces = top.axis === 'x' ? ['front', 'back', 'right', 'left'] : ['right', 'left', 'back', 'front'];
      roof(m, lod, { ...top, high: H > 3.7, dull: faces.map((name) => shut(name) || (m.thrift && name !== 'front')) });
      m.pop();
    }
    if (spec.pent) {
      const p = spec.pent, pitch = 0.32;
      m.push(0, h1 - 0.12 - pitch * p.out + 0.06, p.out);
      slope(m, lod, { x0: p.x0, x1: p.x1, run: p.out, pitch, style: p.style, tint: p.tint ?? s.roofTint, over: p.out, soffit: s.soffit, rafters: !lod, gutter: s.gutter, thick: 0.08 });
      if (lod) { // the boards that close its ends, up the slope
        const up = pitch * p.out; m.style(p.style === 'kawara' ? L.kawara : L.paint, p.tint ?? s.roofTint).shade(1, 0.8).face([p.x0, up - 0.03, 0.18 - p.out], [p.x1, up - 0.03, 0.18 - p.out], [p.x1, up + 0.14, 0.01 - p.out], [p.x0, up + 0.14, 0.01 - p.out]);
        m.style(L.wood, s.trim === WHITE ? 0xcfcabc : s.trim).shade(0.85);
        for (const [e, a, b] of [[p.x1, 0.01, -p.out], [p.x0, -p.out, 0.01]]) { const lift = (z) => (z < 0 ? up : 0); m.face([e, lift(a) - 0.16, a], [e, lift(b) - 0.16, b], [e, lift(b), b], [e, lift(a), a]); }
        m.style(p.style === 'kawara' ? L.kawaraNear : L.paint, p.tint ?? s.roofTint).shade(0.95); for (const e of [p.x0 + 0.04, p.x1 - 0.04]) beam(m, [e, 0.03, 0.02], [e, up + 0.03, -p.out], 0.12, 0.075);
        if (p.porch) { m.style(L.wood, s.trim === WHITE ? 0xcfcabc : s.trim).shade(0.7); for (const x of [p.x0 + 0.14, p.x1 - 0.14]) { m.tube([x, up - 0.74, -p.out + 0.04], [x, -0.14, -0.16], 0.04, 3); m.tube([x, up - 0.2, -p.out + 0.02], [x, -0.1, -0.1], 0.036, 3); } }
      } else pentEnds(m, spec, p, pitch);
      m.pop();
    }
    spec.extras.forEach((draw, i) => { m.age = spec.age; draw(m, lod, rng(spec.seed * 31 + i * 7 + 5)); });
    m.pop();
    m.uo = 0;
  }
  const p = meshers.proxy;
  p.push(x, y, z, yaw);
  p.box(-w / 2 + 0.13, -0.3, -d + 0.13, w / 2 - 0.13, H, -0.13, S.bottom);
  p.push(0, H, -d / 2, top.axis === 'x' ? 0 : Math.PI / 2);
  roofProxy(p, top);
  p.pop();
  if (spec.pent) { const q = spec.pent, a = h1 - 0.12, b = a - 0.32 * q.out; p.face([q.x0, b, q.out], [q.x1, b, q.out], [q.x1, a, 0], [q.x0, a, 0]); }
  for (const draw of spec.proxies) draw(p);
  p.pop();
}

// Closes a pent roof: barge boards and edge tiles down its ends, a flashing or a course of
// flat tiles against the wall, timber brackets under a porch that stands on nothing else.
function pentEnds(m, { s }, p, pitch) {
  const tiled = p.style === 'kawara', tint = p.tint ?? s.roofTint, up = pitch * p.out, wood = s.trim === WHITE ? 0xcfcabc : s.trim;
  for (const [e, k] of [[p.x0, -1], [p.x1, 1]]) {
    m.style(L.wood, wood).shade(0.85); beam(m, [e - k * 0.02, -0.085, 0.01], [e - k * 0.02, up - 0.085, -p.out], 0.036, 0.15);
    m.style(tiled ? L.kawaraNear : L.paint, tint, tiled ? 0 : 0.2).shade(1); beam(m, [e - k * 0.045, tiled ? 0.04 : 0.02, 0.02], [e - k * 0.045, up + (tiled ? 0.04 : 0.02), -p.out], tiled ? 0.16 : 0.09, tiled ? 0.075 : 0.045);
  }
  m.style(tiled ? L.kawaraNear : L.paint, tint, tiled ? 0 : 0.2).shade(1, 0.8);
  if (tiled) strip(m, [[-p.out + 0.17, up - 0.04], [-p.out + 0.17, up + 0.03], [-p.out + 0.12, up + 0.045], [-p.out + 0.12, up + 0.085], [-p.out + 0.07, up + 0.1], [-p.out + 0.07, up + 0.135], [-p.out, up + 0.16]], p.x0, p.x1, { r: 0.008 });
  else strip(m, [[-p.out + 0.13, up - 0.045], [-p.out + 0.13, up - 0.03], [-p.out + 0.006, up + 0.04], [-p.out + 0.006, up + 0.11], [-p.out, up + 0.11]], p.x0, p.x1, { r: 0.004 });
  if (!p.porch) return;
  m.style(L.wood, wood).shade(0.7);
  for (const x of [p.x0 + 0.14, p.x1 - 0.14]) { bar(m, x - 0.04, up - 0.86, -p.out, x + 0.04, up - 0.14, -p.out + 0.05, 0.006, 3); beam(m, [x, up - 0.74, -p.out + 0.04], [x, -0.14, -0.16], 0.06, 0.07); beam(m, [x, up - 0.2, -p.out + 0.02], [x, -0.12 + pitch * 0.1, -0.1], 0.06, 0.06); }
}

// The weathered drip edge over the footing, on houses that have one; with `m` it sets its
// style, a matt one: a sheen would flare up in the sunset all along the wall.
function ledge(s, m = null) {
  if (m) { m.age = Math.min(m.age, 0.4); m.style(L.concrete, s.low.layer === L.corr ? 0x8a8d8c : s.trim === WHITE ? 0x9b9d9b : 0x5b554c).shade(0.85, 0.5); }
  return s.base !== L.stone || s.low.layer !== L.plaster;
}

// Where one material ends and the next begins: a drip edge over the footing, a channel or
// board between two skins, and what closes the corners.
function joints(m, spec, name, len, holes, cut, low, mid) {
  const { s, base, H } = spec, { age } = m, half = len / 2, side = name === 'left' || name === 'right', reach = spec.shut?.includes(name) ? 1.2 : deep(m);
  const metal = (tint) => { m.age = Math.min(age, 0.4); m.style(L.paint, tint, 0.35).shade(0.85, 0.5); };
  if (ledge(s)) {
    ledge(s, m);
    for (const [a, b] of gapsAlong(len, holes, base + 0.01)) strip(m, [[0, base - 0.006], [0.044, base - 0.022], [0.047, base - 0.006], [0.006, base + 0.02]], a - (side ? 0 : 0.045), b + (side ? 0 : 0.045), { r: 0.003, lean: true });
  }
  m.age = age;
  const change = s.low.layer !== s.high.layer || s.low.tint !== s.high.tint, wood = (q) => q === L.lap || q === L.vboard;
  if (change && cut < H - 0.2) for (const [a, b] of gapsAlong(len, holes, cut)) {
    const p = a === -half && !side ? a - 0.036 : a, q = b === half && !side ? b + 0.036 : b;
    if (wood(s.low.layer) || wood(s.high.layer)) { // rail with a sloped top that sheds the rain
      m.style(L.wood, s.trim === WHITE ? 0xcfcabc : s.trim).shade(0.95, 0.5); strip(m, [[0, cut - 0.05], [0.03, cut - 0.05], [0.036, cut + 0.026], [0, cut + 0.052]], p, q, { r: 0.004, lean: true });
    } else { metal(0x8f8a7e); strip(m, [[0, cut - 0.012], [0.016, cut - 0.014], [0.018, cut + 0.004], [0, cut + 0.016]], p, q, { r: 0.003, lean: true }); m.age = age; }
  }
  // Corners. Boards overlap: those of the front and back reach past the ones at the sides.
  for (const [a, b, skin] of [[base, low, s.low], [low, mid, s.high], ...(mid < H ? [[mid, H, cut > mid ? s.low : s.high]] : [])]) {
    if (b - a < 0.15) continue;
    for (const e of [-1, 1]) {
      const at = (wide, proud) => { const u = e * (half - wide), v = e * (half + (side ? 0 : proud)); return [Math.min(u, v), Math.max(u, v)]; };
      if (wood(skin.layer)) { const [p, q] = at(0.105, 0.028); m.style(L.wood, skin.tint).shade(0.9, 0.8); bar(m, p, a, 0, q, b, 0.028, 0.005); }
      else if (skin.layer === L.corr) { // folded sheet, screwed on
        const [p, q] = at(0.085, 0.012); metal(skin.tint); m.shade(0.9, 0.8); bar(m, p, a - 0.02, 0, q, b, 0.012, 0.004); m.style(L.paint, 0x6f6a62, 0.4); for (let y = a + 0.25; y < b; y += 0.6) drum(m, e * (half - 0.05), y, [[0.011, 0.012], [0.007, 0.018]], 6); m.age = age;
      } else if (skin.layer === L.plaster || skin.layer === L.lysin) { const [p, q] = at(0.055, 0.006); m.style(skin.layer, skin.tint).shade(0.95, 0.8); bar(m, p, a, 0, q, b, 0.006, 0.005); }
      else if (skin.layer === L.siding) { const [p, q] = at(0.05, 0.014); m.style(L.paint, skin.tint, 0.15).shade(0.95, 0.8); bar(m, p, a, 0, q, b, 0.014, 0.004); }
    }
  }
  // Corrugated sheet ends in waves over the footing.
  if (s.low.layer === L.corr) { const { uo } = m; m.style(L.corr, s.low.tint).shade(0.85, 0.7); for (const [a, b] of gapsAlong(len, holes, base + 0.01)) hem(m, Math.max(a, name === 'left' ? half - reach : a), Math.min(b, name === 'right' ? reach - half : b), base, uo); m.uo = uo; }
}

// The lower edge of a corrugated wall from x0 to x1: 26 waves to 1.98 m, as in its picture.
function hem(m, x0, x1, y, uo) {
  const wave = 1.98 / 26, step = wave / (m.thrift ? 2 : 4), first = Math.floor((x0 + uo) / step), last = Math.ceil((x1 + uo) / step); let before = -1;
  if (x1 > x0) for (let i = first; i <= last; i++) {
    const x = Math.min(x1, Math.max(x0, i * step - uo)), a = ((x + uo) / wave) * Math.PI * 2, z = 0.009 + 0.007 * Math.cos(a), t = Math.sin(a) * 0.6;
    const at = m.vertex(x, y - 0.05, z, t, 0, 1, x, y - 0.05, m.low); m.vertex(x, y + 0.4, 0.001, t, 0.05, 1, x, y + 0.4); m.vertex(x, y - 0.05, z, 0, -1, 0, x, 0, 90); m.vertex(x, y - 0.05, 0, 0, -1, 0, x, 0.02, 90);
    if (before >= 0) { m.quad(before, at, at + 1, before + 1); m.quad(before + 3, at + 3, at + 2, before + 2); }
    before = at;
  }
}

// Louvred vent under the ridge: a mitred frame round slanting slats.
function gableVent(m, y, trim) {
  m.style(L.wood, trim === WHITE ? 0xcfcabc : trim).shade(0.7);
  bar(m, -0.24, y - 0.02, 0, 0.24, y + 0.03, 0.05, 0.005, 3); bar(m, -0.23, y + 0.31, 0, 0.23, y + 0.355, 0.045, 0.005, 3); for (const e of [-0.22, 0.175]) bar(m, e, y + 0.03, 0, e + 0.045, y + 0.31, 0.04, 0.005);
  m.style(L.paint, 0x14110f).shade(0.3).front(-0.18, y + 0.03, 0.18, y + 0.31, 0.003);
  m.style(L.wood, trim === WHITE ? 0xb9b4a6 : trim).shade(0.75, 0.4); for (let i = 0; i < 6; i++) strip(m, [[0.004, y + 0.03 + i * 0.047], [0.034, y + 0.028 + i * 0.047], [0.034, y + 0.036 + i * 0.047], [0.004, y + 0.068 + i * 0.047]], -0.18, 0.18, { r: 0, ends: 0 });
}

// Boxes with a roof and pictures. `spec.bare` lists the sides nobody ever sees.
function plainHouse(m, lod, spec) {
  const { s, w, d, H, base, h1, roof: top } = spec, behind = spec.plain, cut = Math.min(H, base + s.split);
  const skin = (q) => m.style(q.layer, q.tint), one = s.low.layer === s.high.layer && s.low.tint === s.high.tint, seen = (name) => !spec.unseen?.includes(name);
  m.uo = spec.uo; m.age = spec.age;
  if (!behind || lod < 2) m.style(s.base, s.baseTint).shade(0.75, 0.6).front(-w / 2 - 0.02, -spec.deep, w / 2 + 0.02, base, 0.03);
  const foot = -spec.deep;
  for (const [name, px, pz, turn, len] of sides(w, d)) {
    if (!seen(name)) continue;
    m.push(px, 0, pz, turn);
    const front = name === 'front', painted = !front && (behind || lod > 1), from = front && !behind ? base - 0.12 : foot;
    m.columns = front && !behind && m.sheet.fine ? 2.6 : 0;
    if (painted) {
      // The whole side at once, windows and all.
      m.patch = `${(cut > H * 0.6 ? s.low : s.high).layer}house`;
      if (!m.sheet.surface(m.patch)) m.patch = null;
      skin(cut > H * 0.6 ? s.low : s.high).shade(0.9, 0.7).front(-len / 2, from, len / 2, H, 0);
      m.patch = null;
    } else if (one || cut >= H - 0.05) { skin(s.low); plainWall(m, -len / 2, len / 2, from, H); }
    else { skin(s.low); plainWall(m, -len / 2, len / 2, from, cut); skin(s.high); plainWall(m, -len / 2, len / 2, cut, H); }
    m.columns = 0;
    if (!painted) for (const q of spec[name]) if (DRAW[q.t]) { m.age = spec.age; DRAW[q.t](m, lod, q); }
    const across = (top.axis === 'x') === (name === 'left' || name === 'right');
    skin(s.high).shade(0.7);
    if (across && top.type === 'gable') m.triangle([-len / 2, H, 0], [len / 2, H, 0], [0, H + (len / 2) * top.pitch, 0]);
    if (top.type === 'shed' && !front) {
      const rise = d * top.pitch;
      if (name === 'back') m.front(-len / 2, H, len / 2, H + rise, 0);
      else m.triangle([-len / 2, H, 0], [len / 2, H, 0], [name === 'right' ? len / 2 : -len / 2, H + rise, 0]);
    }
    m.pop();
  }
  if (top.type === 'flat') {
    m.style(L.concrete, 0x8d8b84).shade(0.9).top(-w / 2, -d, w / 2, 0, H + 0.12);
    m.style(s.high.layer, s.high.tint).shade(0.95); m.front(-w / 2, H, w / 2, H + 0.55, 0.01); m.right(-d, H, 0, H + 0.55, w / 2 + 0.01); m.left(-d, H, 0, H + 0.55, -w / 2 - 0.01);
  } else { m.push(0, H, -d / 2, top.axis === 'x' ? 0 : Math.PI / 2); plainRoof(m, lod, top, { back: top.axis !== 'x' || (lod < 2 && seen('back')) }); m.pop(); }
  if (spec.pent) {
    const p = spec.pent, up = h1 - 0.06, low = up - 0.32 * p.out;
    m.style(p.style === 'kawara' ? L.kawara : L.seam, p.tint ?? s.roofTint).shade(1).face([p.x0, low, p.out], [p.x1, low, p.out], [p.x1, up, 0.02], [p.x0, up, 0.02]);
    m.style(L.wood, s.soffit).shade(0.36).face([p.x1, low - 0.1, p.out], [p.x0, low - 0.1, p.out], [p.x0, up - 0.1, 0.02], [p.x1, up - 0.1, 0.02]);
    m.style(L.wood, s.trim).shade(0.7).front(p.x0, low - 0.1, p.x1, low, p.out);
    if (lod < 2) for (const e of [1, -1]) { m.style(L.paint, s.trim).shade(0.75); const q = e > 0 ? p.x1 : p.x0, a = [q, low - 0.1, p.out], b = [q, up - 0.1, 0], c = [q, up, 0], f = [q, low, p.out]; if (e > 0) m.face(a, b, c, f); else m.face(b, a, f, c); }
  }
  if (!behind || lod < 2) spec.extras.forEach((draw, i) => { m.age = spec.age; draw(m, lod, rng(spec.seed * 31 + i * 7 + 5)); });
}

// Bare wall to the left of an opening, for the name plate.
const clearLeft = (q, list, len) => q.x - list.reduce((x, o) => (o.w && o !== q && o.x < q.x ? Math.max(x, o.x + o.w) : x), -len / 2 + 0.12);

// Stretches of a wall line at height y left free by the holes.
function gapsAlong(len, holes, y) {
  const out = [];
  let x = -len / 2;
  for (const h of holes.filter((q) => q.y < y && q.y + q.h > y).sort((a, b) => a.x - b.x)) { if (h.x > x) out.push([x, h.x]); x = Math.max(x, h.x + h.w); }
  if (x < len / 2) out.push([x, len / 2]);
  return out;
}

function flatRoof(m, lod, { w, d, H, s }) {
  const up = 0.55, t = 0.15;
  m.style(L.concrete, 0x8d8b84).shade(0.9).top(-w / 2 + t, -d + t, w / 2 - t, -t, H + 0.12);
  m.style(s.high.layer, s.high.tint);
  m.box(-w / 2, H, -t, w / 2, H + up, 0, S.bottom); m.box(-w / 2, H, -d, w / 2, H + up, -d + t, S.bottom);
  m.box(-w / 2, H, -d + t, -w / 2 + t, H + up, -t, S.bottom); m.box(w / 2 - t, H, -d + t, w / 2, H + up, -t, S.bottom);
  m.style(L.paint, 0x9a9c98, 0.1);
  m.box(-w / 2 - 0.03, H + up, -t - 0.02, w / 2 + 0.03, H + up + 0.05, 0.03); m.box(-w / 2 - 0.03, H + up, -d - 0.03, w / 2 + 0.03, H + up + 0.05, -d + t + 0.02);
  m.box(-w / 2 - 0.03, H + up, -d + t, -w / 2 + t + 0.02, H + up + 0.05, -t); m.box(w / 2 - t - 0.02, H + up, -d + t, w / 2 + 0.03, H + up + 0.05, -t);
  void lod;
}
