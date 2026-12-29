// Shops and public buildings on the street: closed shutters, lit shop fronts, an
// open grocer and fishmonger with their stock, the konbini, the police box, the
// school and the community hall.
import { L, S } from './mesher.js';
import { ALU, BRONZE, WHITE, awning, fascia, lantern, railing, sideSign, windowAt } from './parts.js';
import { planHouse } from './houses.js';
import { rects } from './signs.js';
import { LAMP, lampAt, shine } from './evening.js';
import { rng } from '../../core/math.js';
import { noren } from '../props/cloth.js';
import { airCon, crate, crateStack, pots } from '../props/clutter.js';
import { fishTray, fruitTray, price, rack } from '../props/goods.js';
import { bar, drum, loft, soft, strip } from '../props/shapes.js';

// key: [fascia, upright sign, ground, wall style, extras]
export const SHOPS = {
  hamakaze: { type: 'open', stock: 'fruit', awning: [0x2f6a58, 0xe4dcc8], back: 0xe9e2cf },
  sengyo: { type: 'open', stock: 'fish', awning: [0x2c5f96, 0xdfe3df], back: 0x1d6fa3 },
  tanabe: { type: 'glass', goods: 'tackle', side: 'uTsuri', awning: [0x17467f, 0xd9dcd6], back: 0x17467f, light: 0.9, posters: ['posterFes', null, 'posterSafe'], stand: null },
  shokudo: { type: 'eatery', side: 'uShokudo', noren: 'norenShokudo', lanterns: true, back: 0x5a2f1c, light: 1.3 },
  sakeya: { type: 'glass', goods: 'sake', side: 'uSake', back: 0xefe8d8, light: 0.7, posters: ['posterFes', null, null], beer: true },
  barber: { type: 'glass', goods: 'barber', room: true, side: 'uRiyo', pole: true, back: 0xf3f3ee, light: 1.2 },
  books: { type: 'glass', goods: 'books', back: 0x29483d, awning: [0x37584a, 0xcfc8b0], light: 0.8, posters: [null, 'posterFire', null] },
  pharmacy: { type: 'glass', goods: 'medicine', side: 'uKusuri', back: 0xf1f5ef, light: 1.5, posters: [null, 'posterSafe'] },
  denki: { type: 'shutter', side: 'uDenki', back: 0xd8432c },
  kanamono: { type: 'glass', goods: 'tools', back: 0xc9c3b2, light: 0.3, awning: [0x6b5a42, 0x9a8c70] },
  kissa: { type: 'glass', goods: 'cafe', room: true, side: 'uKissa', back: 0x3b2a20, frame: BRONZE, light: 1.1, awning: [0x6a2f24, 0x6a2f24], stand: 'standCafe', hue: 0.6 },
  cleaning: { type: 'glass', goods: 'laundry', room: true, back: 0xf4f1e8, light: 1.0 },
  wagashi: { type: 'eatery', noren: 'norenWagashi', back: 0xefe9da, light: 1.1 },
  jitensha: { type: 'shutter', back: 0xe6b325, open: 0.45 },
  salon: { type: 'glass', goods: 'barber', room: true, back: 0xe9d6d3, light: 0.9, awning: [0xb56a7a, 0xf0e0dc] },
  photo: { type: 'shutter', side: 'uShashin', back: 0x2a2a30 },
  zosen: { type: 'yard', back: 0x9aa5a6 }, kumiai: { type: 'yard', back: 0xe7e7e0 },
  // closed for good, sign faded or gone
  gone: { type: 'shutter', back: 0xb7ae9c }, goneB: { type: 'shutter', back: 0x8f9a98, side: 'uTabako' }, snack: { type: 'eatery', side: 'uSnack', noren: 'norenRed', back: 0x402a55, light: 0.4 },
};

const STOCK = { fruit: ['fruitOrange', 'fruitApple', 'vegGreen', 'vegRoot', 'fruitOrange', 'vegGreen'], fish: ['fishBox', 'fishBox', 'fishBox'] };

export function planShop(seed, key, o = {}) {
  const shop = SHOPS[key], rect = rects[key];
  const w = o.w ?? 6.4;
  const spec = planHouse(seed, {
    w, d: o.d ?? 8.5, floors: o.floors ?? 2, style: o.style ?? 'showa', roof: 'gable', axis: o.parapet ? 'z' : o.axis,
    front: (p, r, win) => ground(p, r, win, shop),
    upper: o.parapet || rect ? (p, r, win, y) => {
      const n = w > 6 ? 2 : 1, ww = Math.min(2.5, (w - 1.4) / n - 0.4);
      for (let i = 0; i < n; i++) p.front.push(win(((i + 0.5) / n - 0.5) * w * 0.94 - ww / 2, y + 0.75, ww, 1.25, { floor: y, hood: null, rail: r.chance(0.4) }));
      p.spots.push({ kind: 'window', x: 0, y, z: -0.5 });
    } : undefined,
  });
  const { s } = spec;
  spec.shop = key;
  // The way in, and where the pots, crates and boards of the shop stand.
  spec.taken.push([spec.entry - 1.0, spec.entry + 1.0]);
  if (shop.type === 'glass' || shop.type === 'eatery') spec.taken.push([-w / 2, -w / 2 + 1.7]);
  if (shop.beer) spec.taken.push([w / 2 - 1.2, w / 2]);
  if (shop.type === 'yard') spec.taken.push([-w / 2 + 0.4, -w / 2 + 0.8 + Math.min(5, w * 0.5)]);
  spec.loose = [];
  spec.parapet = o.parapet > 0;
  if (o.parapet) {
    spec.roof.verge = 0.04;
    const top = spec.H + Math.max(0.9, (w / 2) * spec.roof.pitch * o.parapet);
    spec.extras.push((m, lod) => {
      m.style(s.high.layer, s.high.tint).shade(1, 0.8);
      m.box(-w / 2 - 0.06, spec.H - 0.35, -0.22, w / 2 + 0.06, top, 0.05, S.bottom);
      m.style(L.paint, 0x9b9a92, 0.2);
      if (lod || m.plain) {
        m.box(-w / 2 - 0.1, top, -0.26, w / 2 + 0.1, top + 0.07, 0.1);
        if (m.paired) { m.style(s.high.layer, s.high.tint).shade(0.95, 0.55).box(-w / 2 - 0.08, spec.H - 0.43, 0.05, w / 2 + 0.08, spec.H - 0.32, 0.105, S.back); }
        return;
      }
      // Sheet-metal coping with drips, a moulded string course at the foot of the parapet.
      strip(m, [[-0.27, top - 0.06], [-0.255, top - 0.06], [-0.255, top], [0.085, top - 0.012], [0.085, top - 0.07], [0.1, top - 0.075], [0.1, top + 0.025], [-0.27, top + 0.05], [-0.27, top - 0.06]], -w / 2 - 0.1, w / 2 + 0.1, { r: 0.005, ends: 3 });
      m.style(s.high.layer, s.high.tint).shade(0.95, 0.55); strip(m, [[0.05, spec.H - 0.45], [0.075, spec.H - 0.45], [0.085, spec.H - 0.4], [0.115, spec.H - 0.375], [0.115, spec.H - 0.33], [0.05, spec.H - 0.3]], -w / 2 - 0.08, w / 2 + 0.08, { r: 0.006 });
    });
    spec.proxies.push((m) => m.box(-w / 2, spec.H - 0.3, -0.2, w / 2, top, 0, S.bottom));
  }
  const y1 = spec.h1, ground0 = 0.12;
  // Name board over the opening.
  spec.extras.push((m, lod) => {
    // The lettering keeps its proportions, so a wider shop gets a taller board.
    const span = w - 0.06, bw = Math.min(span, 7.4), h = rect ? bw / 7.63 : 0.7, y = y1 - 0.34;
    if (span - bw > 0.1) m.style(L.paint, shop.back, 0.1).shade(0.9).box(-span / 2, y, 0, span / 2, y + h, 0.12, S.back);
    if (rect) fascia(m, lod, { rect, x: -bw / 2, y, w: bw, h, out: 0.18, edge: shop.back, glow: ['barber', 'pharmacy', 'shokudo', 'tanabe'].includes(key) ? 0.35 : 0, lamps: ['sengyo', 'sakeya', 'hamakaze', 'kissa'].includes(key) });
    else if (key !== 'snack') fascia(m, lod, { rect: rects.white, x: -w / 2 + 0.05, y, w: w - 0.1, h, out: 0.18, tint: shop.back });
  });
  if (shop.awning) spec.extras.push((m, lod) => awning(m, lod, { x: -w / 2 + 0.15, w: w - 0.3, y: y1 - 0.34, out: shop.type === 'open' ? 1.7 : 1.15, drop: 0.36, tint: shop.awning[0], tint2: shop.awning[1] }));
  if (shop.side) spec.extras.push((m, lod) => sideSign(m, lod, { rect: rects[shop.side], x: w / 2 - 0.35, y: y1 + 0.55, glow: shop.type === 'shutter' ? 0 : 0.55 }));
  if (shop.noren) spec.extras.push((m, lod) => noren(m, lod, { rect: rects[shop.noren], x: spec.entry - 0.95, y: ground0 + 2.12, w: 1.9, h: 0.6, z: 0.14 }));
  if (shop.lanterns) spec.extras.push((m, lod) => { for (const x of [spec.entry - 1.45, spec.entry + 1.45]) lantern(m, lod, { x, y: 1.75, z: 0.42, r: 0.2, h: 0.55, glow: 0.9, arm: true }); });
  if (shop.pole) spec.extras.push((m, lod) => {
    const x = -w / 2 + 0.35;
    if (m.plain) { for (const yaw of [0, Math.PI / 2, -Math.PI / 2]) { m.push(x, 0, 0.2, yaw).picture(rects.barberPole, -0.1, 1.4, 0.1, 2.35, 0.1, 0.4); m.pop(); } return; }
    m.style(L.paint, 0xc9cccc, 0.6).cylinder(x, 1.35, 0.2, 0.12, 1.5, 0.12, 10); m.cylinder(x, 2.25, 0.2, 0.12, 2.42, 0.07, 10);
    const { uo, vo } = m, q = rects.barberPole, n = lod ? 6 : 12;
    m.uo = m.vo = 0; m.style(L.sign, 0xffffff, 0.3, 0.5);
    const a = m.count;
    for (let i = 0; i <= n; i++) { const t = (i / n) * Math.PI * 2, c = Math.cos(t), k = -Math.sin(t), u = q[0] + ((q[2] - q[0]) * i) / n; m.vertex(x + c * 0.1, 1.5, 0.2 + k * 0.1, c, 0, k, u, q[1]); m.vertex(x + c * 0.1, 2.25, 0.2 + k * 0.1, c, 0, k, u, q[3]); }
    for (let i = 0; i < n; i++) m.quad(a + i * 2, a + i * 2 + 2, a + i * 2 + 3, a + i * 2 + 1);
    m.uo = uo; m.vo = vo;
  });
  if (shop.beer) spec.extras.push((m, lod, r) => { if (lod < 2) for (let i = 0; i < 4; i++) for (let k = 0; k < r.int(1, 4); k++) { const x = w / 2 - 0.4 - (i % 2) * 0.48, z = 0.3 + (i >> 1) * 0.4; crate(m, x, k * 0.32, z, 0xd9a81c, 0.44, 0.36, 0.31, lod); } });
  if (shop.type === 'glass' || shop.type === 'eatery') spec.extras.push((m, lod, r) => { if (r.chance(0.7)) pots(m, lod, -w / 2 + 0.2, -w / 2 + r.range(0.9, 1.6), 0.3, 0, r); });
  if (shop.type === 'shutter' && !shop.open) spec.extras.push((m, lod) => {
    if (m.plain && lod > 1) return;
    // Papers taped to a shutter that has not gone up for years.
    const a = seed % 3, at = w * (a - 1) * 0.2 + 0.3;
    if (key === 'gone' || key === 'goneB') { m.age = 0.6; m.picture(rects.toLet, at - 0.28, 1.15, at + 0.28, 1.95, 0.02); m.picture(rects.closed, at + 0.42, 1.3, at + 0.72, 1.72, 0.02); }
    else m.picture(rects.closed, at, 1.35, at + 0.27, 1.73, 0.02);
  });
  if (shop.stand) spec.loose.push({ type: 'aboard', skin: shop.stand, x: spec.entry + 1.5, z: 1.5, yaw: 0.3 });
  if (shop.type === 'eatery') spec.loose.push({ type: 'aboard', skin: 'menu', x: spec.entry - 1.7, z: 1.1, yaw: -0.25 });
  if (shop.type === 'open') spec.loose.push({ type: 'crate', x: w / 2 - 0.5, z: 2.0, yaw: 0.2 }, { type: 'crate', x: w / 2 - 0.45, z: 2.05, y: 0.27, yaw: 0.1 });
  spec.spots.push({ kind: 'shop', x: (spec.entry ?? 0) + 0.9, y: 0, z: 1.1 });
  return spec;
}

function ground(p, r, win, shop) {
  const { w, h1 } = p, y = 0.12, h = h1 - 0.42 - y, light = shop.light ?? 0.6;
  p.base = 0.12;
  p.entry = 0;
  p.pent = null;
  if (shop.type === 'shutter') {
    const n = w > 5.5 ? 2 : 1, bay = (w - 0.5 - (n - 1) * 0.25) / n;
    for (let i = 0; i < n; i++) p.front.push({ t: 'shutter', x: -w / 2 + 0.25 + i * (bay + 0.25), y, w: bay, h, tint: r.pick([0x9a9fa2, 0x8c9a94, 0xa8a294, 0x7f8d98]), open: i === 0 ? shop.open ?? 0 : 0 });
  } else if (shop.type === 'glass') {
    p.front.push({ t: 'shop', x: -w / 2 + 0.4, y, w: w - 0.8, h, frame: shop.frame ?? ALU, light, seed: r(), posters: shop.posters, goods: shop.goods, kind: shop.room ? 0 : 8, riser: 0.5 });
  } else if (shop.type === 'eatery') {
    p.entry = r.pick([-1, 1]) * (w / 2 - 1.5);
    p.front.push({ t: 'slide', x: p.entry - 0.95, y, w: 1.9, h: 2.05, frame: 0x6b4c33, wood: true, light, seed: r(), lamp: false });
    const x0 = p.entry > 0 ? -w / 2 + 0.4 : p.entry + 1.35, ww = w / 2 + Math.abs(p.entry) - 1.75;
    p.front.push({ t: 'lattice', solid: true, x: x0, y: 0.6, w: ww, h: 1.6, tint: 0x5a4030, light, seed: r() });
  } else if (shop.type === 'open') {
    const ow = w - 0.7, x = -ow / 2;
    p.front.push({ t: 'hole', x, y, w: ow, h });
    p.extras.push((m, lod, q) => stocked(m, lod, q, shop.stock, x, y, ow, h));
    p.spots.push({ kind: 'market', x: 0.6, y: 0.12, z: -0.6 });
  } else { // working yard: one wide door, part open on darkness
    p.front.push({ t: 'shutter', x: -w / 2 + 0.6, y, w: Math.min(5, w * 0.5), h: h + 0.2, tint: 0x7d8f98, open: r.chance(0.5) ? 0.7 : 0 });
    p.front.push(win(w / 2 - 2.6, 1.1, 1.8, 1.1, { hood: null, kind: 0 }));
    p.entry = w / 2 - 1.5;
  }
}

// Open shop: floor, walls and strip lights inside, tilted stands spilling outside.
function stocked(m, lod, r, kind, x, y, w, h) {
  if (m.plain) {
    m.shade(0.9).decal(kind === 'fish' ? 'stallFish' : 'stallFruit', x, y, x + w, y + h, 0.02, { glow: shine(0.28, 0.8) });
    lampAt(m, x + w / 2, y + h - 0.3, 0.8, { color: LAMP.warm, power: 8, reach: 10, hood: 0, glow: 0 });
    const list = STOCK[kind], n = lod > 1 ? 2 : 6, half = w / 2 - 1.0;
    for (const e of [0, 1]) for (let i = 0; i < n; i++) {
      const a = x + 0.35 + e * (w / 2 + 0.3) + (i * half) / n, b = a + half / n - 0.04;
      m.style(L.wood, 0x8a6d4a).shade(0.75, 0.6).front(a, 0, b, 0.52, 0.9);
      m.style(L.sign).shade(1);
      const q = m.rect(rects[list[(i + e * 2) % list.length]]), { uo, vo } = m; m.uo = m.vo = 0;
      m.face([a, 0.52, 0.9], [b, 0.52, 0.9], [b, 0.86, 0.06], [a, 0.86, 0.06], q[0], q[1], q[2], q[3]);
      m.uo = uo; m.vo = vo;
    }
    for (const [f, s] of [[x + 0.35, -1], [x + w - 0.39 - 0.0, 1]]) { m.style(L.wood, 0x7a5f40).shade(0.7); const a = [f, 0, 0.9], b = [f, 0, 0.06], c = [f, 0.86, 0.06], d = [f, 0.52, 0.9]; if (s > 0) m.face(a, b, c, d); else m.face(b, a, d, c); }
    return;
  }
  lampAt(m, x + w / 2, y + h - 0.3, 0.8, { color: LAMP.warm, power: 8, reach: 10, hood: 0, glow: 0 });
  const deep = 3.2, x1 = x + w, y1 = y + h, tubes = 1.9, fishy = kind === 'fish', q = rng(Math.round(w * 977) + (fishy ? 1 : 2));
  m.style(L.slab, 0x8f8b82, 0, 0.12).shade(0.6).top(x, -deep, x1, 0, y);
  m.style(L.plaster, 0xc9c0aa, 0, 0.16).shade(0.5);
  m.right(-deep, y, 0, y1, x); m.left(-deep, y, 0, y1, x1); m.bottom(x, -deep, x1, 0, y1);
  m.style(fishy ? L.ceramic : L.plaster, fishy ? 0xd9dedc : 0xb9b09c, 0, 0.2).front(x, y, x1, y1, -deep);
  m.age = 0;
  if (lod) {
    m.picture(rects[fishy ? 'cooler' : 'goodsB'], x + 0.3, y + 0.1, x + w * 0.62, y + 1.95, -deep + 0.12, 0.42);
    m.picture(rects.goodsA, x + w * 0.66, y + 0.1, x1 - 0.3, y + 1.95, -deep + 0.12, 0.38);
  } else {
    m.push(0, 0, -deep);
    if (fishy) counter(m, x + 0.35, x + w * 0.6, y, q); else rack(m, x + 0.3, x + w * 0.62, y + 0.08, y + 1.9, q, { glow: 0.3 });
    rack(m, x + w * 0.66, x1 - 0.32, y + 0.08, y + 1.9, q, { glow: 0.28 }); m.pop();
    if (!m.thrift) for (const [e, yaw] of [[x, Math.PI / 2], [x1, -Math.PI / 2]]) { m.push(e, 0, -deep / 2 - 0.1, yaw); rack(m, -1.15, 1.15, y + 0.08, y + 1.65, q, { rows: 4, glow: 0.22, deep: 0.26 }); m.pop(); }
    // Edge of the opening: steel posts and a lintel, the shutter rolled up above.
    m.age = 0.35; m.style(L.paint, 0x9a9fa0, 0.35).shade(0.85, 0.7); for (const e of [x, x1 - 0.07]) bar(m, e, y, -0.2, e + 0.07, y1 - 0.26, -0.01, 0.006); soft(m, x, y1 - 0.26, -0.3, x1, y1, -0.015, 0.014, { skip: S.back | S.left | S.right });
    m.style(L.granite, 0xa19c90).shade(0.9, 0.7); strip(m, [[0, y - 0.1], [0.05, y - 0.1], [0.05, y + 0.004], [-0.1, y + 0.012]], x, x1, { r: 0.01 }); m.age = 0;
  }
  m.style(L.plaster, 0xfff2da, 0, tubes);
  for (const z of [-0.7, -2.0]) m.box(x + w * 0.2, y1 - 0.09, z - 0.04, x + w * 0.8, y1 - 0.04, z + 0.04, S.top);
  // Bare bulbs over the stands, the old way: a tin shade, the bulb hanging out of it.
  if (!lod) for (let i = 0; i < 3; i++) { const c = x + (w * (i + 0.5)) / 3; m.style(L.paint, 0x2a2826).tube([c, y1, -0.15], [c, y1 - 0.4, -0.15], 0.006, 5); m.style(L.paint, 0x3c5a50, 0.5).shade(1, 0.7).lathe(c, -0.15, [[0.13, y1 - 0.5], [0.12, y1 - 0.485], [0.05, y1 - 0.43], [0.022, y1 - 0.4], [0.02, y1 - 0.36]], 14); m.style(L.plaster, 0xffdf9e, 0, 3).ball(c, y1 - 0.5, -0.15, 0.036, 0.05, 0.036, 10, 6); }
  const list = STOCK[kind], n = Math.floor((w - 1.5) / 0.62);
  for (let row = 0; row < 2; row++) for (let i = 0; i < n; i++) {
    if (Math.abs(i - (n - 1) / 2) < 0.6 && w > 5) continue; // way in
    const cx = x + 0.75 + (i * (w - 1.5)) / (n - 1), z = 0.35 + row * 0.55, hy = 0.78 - row * 0.26;
    const stock = list[(i + row * 2) % list.length];
    if (lod) m.style(L.wood, 0x8a6d4a).shade(0.8, 0.6).box(cx - 0.3, 0, z - 0.27, cx + 0.3, hy - 0.13, z + 0.27, S.bottom); else stand(m, cx, z, hy - 0.13);
    m.push(cx, hy, z, 0).pitch(0.32);
    if (!lod) { if (fishy) fishTray(m, i + row * 2, q); else fruitTray(m, stock, q); if (q.chance(0.55)) price(m, stock === 'fruitOrange' ? 'priceB' : 'priceA'); } else {
      m.style(fishy ? L.plaster : L.wood, fishy ? 0xe9eeee : 0xa5835a).box(-0.29, -0.1, -0.25, 0.29, 0.05, 0.25, S.bottom);
      m.style(L.plaster, fishy ? 0x9fb0b8 : [0xea8c22, 0xb7261f, 0x4d8a34, 0xc9713a][i % 4]).top(-0.27, -0.23, 0.27, 0.23, 0.06);
    }
    m.pop();
  }
  crateStack(m, lod, x1 - 0.1, 0.35, 0, r, 5);
}

// Slatted trestle under a tray, dark between its boards.
function stand(m, x, z, top) {
  m.age = 0.6; m.style(L.wood, 0x2a2119).shade(0.35).box(x - 0.27, 0, z - 0.24, x + 0.27, top - 0.02, z + 0.235, S.bottom | S.top | S.back);
  m.style(L.wood, 0x8a6d4a, 0.05).shade(0.9, 0.65); for (const s of [x - 0.3, x + 0.25]) bar(m, s, 0, z + 0.2, s + 0.05, top + 0.03, z + 0.27, 0.005, 2);
  const n = Math.max(2, Math.round(top / 0.13)); for (let i = 0; i < n; i++) { const y = 0.03 + (i * (top - 0.02)) / n, h = (top / n) * 0.78; m.style(L.wood, i % 2 ? 0x94764f : 0x83663f, 0.05).shade(0.95, 0.7); bar(m, x - 0.25, y, z + 0.235, x + 0.25, y + h, z + 0.257, 0.004); for (const s of [-1, 1]) { m.push(x + s * 0.27, 0, z, (s * Math.PI) / 2); bar(m, -0.24, y, 0, 0.24, y + h, 0.02, 0.004, 3); m.pop(); } }
  m.style(L.wood, 0x8a6d4a).shade(0.8); bar(m, x - 0.29, top - 0.03, z - 0.25, x + 0.29, top + 0.0, z + 0.262, 0.005, 3); m.age = 0;
}

// Work counter of the fishmonger: steel top, cupboard doors, a scale and a chopping board.
function counter(m, x0, x1, y, r) {
  const n = Math.max(2, Math.round((x1 - x0) / 0.6)), w = (x1 - x0) / n, g = 0.18;
  m.style(L.paint, 0xb9c0c2, 0.6, g).shade(0.85, 0.5).box(x0, y + 0.1, 0.02, x1, y + 0.8, 0.56, S.back | S.bottom | S.top); for (let i = 0; i < n; i++) { m.style(L.paint, 0xc6ccce, 0.65, g).shade(0.9, 0.6); soft(m, x0 + i * w + 0.012, y + 0.13, 0.56, x0 + (i + 1) * w - 0.012, y + 0.78, 0.576, 0.005, { skip: S.back }); m.style(L.paint, 0x6d7375, 0.7, g).tube([x0 + i * w + w * 0.3, y + 0.7, 0.6], [x0 + i * w + w * 0.7, y + 0.7, 0.6], 0.008, 6); }
  m.style(L.paint, 0xd2d8da, 0.72, g).shade(1, 0.7); soft(m, x0 - 0.02, y + 0.8, 0.0, x1 + 0.02, y + 0.84, 0.61, 0.01, { skip: S.back }); soft(m, x0, y + 0.84, 0.0, x1, y + 1.0, 0.03, 0.006, { skip: S.back | S.bottom });
  m.style(L.wood, 0xd9b98a, 0.05, g).shade(0.95, 0.8); soft(m, x0 + 0.25, y + 0.84, 0.2, x0 + 0.85, y + 0.88, 0.52, 0.01, { skip: S.bottom, turn: true });
  const c = x1 - 0.45; m.style(L.paint, 0x2f6fa5, 0.55, g).shade(0.95, 0.7); loft(m, c, 0.3, [[y + 0.84, 0.13, 0.11, 0.03], [y + 0.94, 0.1, 0.08, 0.03], [y + 1.18, 0.09, 0.05, 0.03]]); m.style(L.paint, 0xf4f3ec, 0.4, g); drum(m, c, y + 1.07, [[0.085, 0.34], [0.085, 0.362], [0.078, 0.366]], 18); m.style(L.paint, 0xb3261e, 0.3, g).face([c - 0.003, y + 1.07, 0.368], [c + 0.003, y + 1.07, 0.368], [c + 0.032, y + 1.125, 0.368], [c + 0.028, y + 1.128, 0.368]);
  m.style(L.paint, 0xc9cfd0, 0.8, g).lathe(c, 0.3, [[0.02, y + 1.18], [0.02, y + 1.21], [0.17, y + 1.225], [0.18, y + 1.245]], 18);
  // Knives on a rail and the day's prices on strips of paper.
  m.style(L.wood, 0x6b4c33, 0.1, g); bar(m, x0 + 0.2, y + 1.42, 0, x0 + 1.0, y + 1.47, 0.03, 0.005, 3); for (let i = 0; i < 4; i++) { const k = x0 + 0.3 + i * 0.18; m.style(L.paint, 0xd2d8da, 0.85, g).face([k - 0.018, y + 1.22 - i * 0.02, 0.034], [k + 0.012, y + 1.17 - i * 0.02, 0.034], [k + 0.018, y + 1.44, 0.034], [k - 0.018, y + 1.44, 0.034]); m.style(L.wood, 0x3a2a1e, 0.2, g); soft(m, k - 0.013, y + 1.44, 0.028, k + 0.013, y + 1.56, 0.046, 0.005); }
  for (let i = 0, k = x0 + 1.25; k < x1 - 0.15; k += 0.2, i++) m.picture(rects.priceA, k - 0.075, y + 1.5 + r.range(-0.02, 0.02), k + 0.075, y + 1.62, 0.012, 0.3);
}

// ---- konbini ------------------------------------------------------------------
export const KONBINI = { w: 15, d: 10.5, h: 4.1 };

// Shoebox with a lit picture of the shop across its front.
function plainKonbini(m, lod) {
  const { w, d, h } = KONBINI, hw = w / 2, band = h - 0.95, up = h + 0.12;
  m.style(L.concrete, 0xb9b6ad).shade(0.7, 0.6).front(-hw, -0.7, hw, 0.12, 0.05);
  m.style(L.siding, 0xe3ded0).shade(0.9, 0.75); m.right(-d, -0.7, 0, h, hw); m.left(-d, -0.7, 0, h, -hw);
  m.style(L.ceramic, 0xd9d4c6).shade(0.85, 0.75).front(-hw, 0.12, hw, band, 0);
  m.shade(1).decal('konbini', -hw + 0.7, 0.12, hw - 0.7, band - 0.05, 0.02, { glow: shine(0.55, 1.3) });
  m.style(L.concrete, 0x9a9890).shade(0.95).top(-hw, -d, hw, 0, h - 0.05);
  m.style(L.paint, 0xdedbd0).shade(0.5).bottom(-hw - 0.25, 0, hw + 0.25, 0.75, band); m.shade(1).top(-hw - 0.25, -0.2, hw + 0.25, 0.75, up);
  m.picture(rects.shioFascia, -hw - 0.25, band, hw + 0.25, up, 0.75, shine(0.6, 1.5));
  for (const s of [-1, 1]) { m.push(s * (hw + 0.25), 0, 0, (s * Math.PI) / 2); m.picture(rects.shioStripe, -0.75, band, 0.2, up, 0, 0.5); m.picture(rects.shioStripe, -0.2, band, 0.75, up, 0.001, 0.5); m.pop(); }
  if (lod < 2) for (let i = 0; i < 4; i++) { const b = hw - 1.1 - i * 0.52; m.style(L.paint, [0x3b6fb0, 0x3b8f54, 0xb9bcbc, 0xc7702c][i]).box(b - 0.23, 0.02, 0.18, b + 0.23, 0.95, 0.62, S.bottom | S.back); }
}

export function buildKonbini(meshers, x, y, z, yaw) {
  const { w, d, h } = KONBINI, hw = w / 2, glassH = 2.95, floor = 0.12;
  for (const [m, lod] of meshers.levels) {
    m.push(x, y, z, yaw);
    for (const q of [-4.4, 0, 4.4]) lampAt(m, q, 2.7, 1.6, { color: LAMP.cold, power: 11, reach: 14, hood: 0, glow: 0 });
    m.age = 0.15;
    if (m.plain) { plainKonbini(m, lod); m.pop(); continue; }
    m.style(L.concrete, 0xb9b6ad).shade(0.8, 0.65).box(-hw, -0.7, -d, hw, floor, 0.05, S.bottom | S.top);
    // Walls: tile returns at both ends, siding round the rest.
    m.style(L.ceramic, 0xd9d4c6);
    m.shade(0.8).front(-hw, floor, -hw + 0.7, h - 0.95, 0); m.front(hw - 0.7, floor, hw, h - 0.95, 0);
    m.style(L.siding, 0xe3ded0).shade(0.75, 0.85);
    m.right(-d, 0, 0, h, hw); m.left(-d, 0, 0, h, -hw); m.back(-hw, 0, hw, h, -d);
    m.style(L.concrete, 0x9a9890).shade(0.95).top(-hw, -d, hw, 0, h - 0.12);
    // Fascia band round three sides, lit from within.
    const band = h - 0.95, up = h + 0.12;
    m.style(L.paint, 0xdedbd0).shade(0.6).bottom(-hw - 0.25, 0, hw + 0.25, 0.75, band);
    m.shade(1).top(-hw - 0.25, -0.2, hw + 0.25, 0.75, up);
    m.back(-hw - 0.25, h - 0.2, hw + 0.25, up, -0.2);
    m.picture(rects.shioFascia, -hw - 0.25, band, hw + 0.25, up, 0.75, shine(0.85, 1.6));
    for (const s of [-1, 1]) { m.push(s * (hw + 0.25), 0, 0, (s * Math.PI) / 2); m.picture(rects.shioStripe, -0.75, band, s > 0 ? 0.2 : 0.2, up, 0, 0.7); m.picture(rects.shioStripe, -0.2, band, 0.75, up, 0.001, 0.7); m.pop(); }
    // Interior shell.
    const x0 = -hw + 0.7, x1 = hw - 0.7, back = -6.2;
    m.age = 0;
    m.style(L.ceramic, 0xe9e6dc, 0.2, 0.42).shade(0.8).top(x0, back, x1, 0, floor);
    m.style(L.plaster, 0xf4f1e6, 0, 0.55).bottom(x0, back, x1, 0, band - 0.02);
    m.style(L.plaster, 0xeeeade, 0, 0.5).right(back, floor, 0, band, x0); m.left(back, floor, 0, band, x1);
    m.style(L.plaster, 0xeeeade, 0, 0.55).front(x0, floor, x1, band, back);
    m.style(L.plaster, 0xfffdf4, 0, 2.3);
    for (const q of [-1.3, -3.4, -5.3]) m.bottom(x0 + 0.5, q - 0.09, x1 - 0.5, q + 0.09, band - 0.04);
    const near = !lod, wares = rng(4181);
    for (let i = 0; i < 4; i++) {
      const a = x0 + 0.3 + i * 3.0;
      if (!near) { m.picture(rects.cooler, a, floor + 0.05, a + 2.9, floor + 2.1, back + 0.06, 0.95); continue; }
      m.push(0, 0, back + 0.02); rack(m, a, a + 2.9, floor + 0.12, floor + 2.0, wares, { glow: 0.75, deep: 0.36 }); // cold shelves behind glass doors
      m.style(L.paint, 0xd2d6d6, 0.5, 0.4).shade(0.95); for (let q = 0; q < 4; q++) leafFrame(m, a + q * 0.725 + 0.006, floor + 0.1, a + (q + 1) * 0.725 - 0.006, floor + 2.03, 0.43); m.pop();
    }
    for (let k = 0; k < 3; k++) {
      const gx = x0 + 2.6 + k * 2.6;
      m.style(L.paint, 0xe6e4da, 0, 0.35).box(gx - (near ? 0.18 : 0.45), floor, -5.0, gx + (near ? 0.18 : 0.45), floor + 1.42, -1.7, S.bottom | (near ? 0 : S.left | S.right));
      for (const s of [-1, 1]) { m.push(gx + s * (near ? 0.18 : 0.45), 0, -3.35, (s * Math.PI) / 2); if (near) rack(m, -1.6, 1.6, floor + 0.08, floor + 1.38, wares, { rows: 4, glow: 0.62, deep: 0.27 }); else m.picture(rects[k % 2 ? 'goodsA' : 'goodsB'], -1.65, floor + 0.05, 1.65, floor + 1.4, 0.01, 0.7); m.pop(); }
      if (near) { m.push(0, 0, -1.72); rack(m, gx - 0.42, gx + 0.42, floor + 0.08, floor + 1.38, wares, { rows: 4, glow: 0.68, deep: 0.27 }); m.pop(); } else m.picture(rects.goodsA, gx - 0.44, floor + 0.05, gx + 0.44, floor + 1.4, -1.68, 0.75);
    }
    if (near) magazineStand(m, x0 + 0.3, x0 + 5.6, floor, wares); else m.picture(rects.magazines, x0 + 0.3, floor + 0.1, x0 + 5.6, floor + 1.15, -0.95, 0.55);
    if (!near) m.style(L.paint, 0xd8d5ca, 0, 0.3).box(x0 + 0.3, floor, -0.94, x0 + 5.6, floor + 1.2, -0.5, S.bottom);
    m.style(L.wood, 0xc9a87a, 0.2, 0.4).box(x1 - 2.6, floor, -5.2, x1 - 1.9, floor + 1.0, -1.2, S.bottom);
    if (near) till(m, x1 - 2.25, floor + 1.0, -1.6); else m.picture(rects.goodsB, x1 - 2.55, floor + 1.0, x1 - 1.95, floor + 1.5, -1.6, 0.8);
    m.push(x1 - 0.02, 0, -3.2, -Math.PI / 2); if (near) rack(m, -2.0, 2.0, floor + 0.9, floor + 2.2, wares, { rows: 3, glow: 0.7, deep: 0.22 }); else m.picture(rects.goodsA, -2.0, floor + 0.9, 2.0, floor + 2.2, 0.02, 0.8); m.pop();
    // Glazing frame with a double door.
    m.style(L.paint, 0xc9cccb, 0.4).shade(0.85);
    const bays = 9, bay = (x1 - x0) / bays;
    for (let i = 0; i <= bays; i++) if (near) soft(m, x0 + i * bay - 0.035, floor, -0.1, x0 + i * bay + 0.035, glassH + floor, 0, 0.006, { skip: S.top | S.bottom }); else m.box(x0 + i * bay - 0.035, floor, -0.1, x0 + i * bay + 0.035, glassH + floor, 0, S.top | S.bottom | S.back);
    if (near) { soft(m, x0, floor, -0.1, x1, floor + 0.09, 0.005, 0.006, { skip: S.bottom }); soft(m, x0, floor + 2.25, -0.1, x1, floor + 2.32, 0.005, 0.006);
      for (const q of [4, 5]) { m.style(L.paint, 0xb9bdbd, 0.45).shade(0.9); leafFrame(m, x0 + q * bay + 0.04, floor + 0.09, x0 + (q + 1) * bay - 0.04, floor + 2.25, 0.02); m.style(L.paint, 0xd2d5d4, 0.8); const g = x0 + (q === 4 ? 5 * bay - 0.13 : 5 * bay + 0.13); m.tube([g, floor + 0.85, 0.06], [g, floor + 1.35, 0.06], 0.013, 8); for (const e of [0.9, 1.3]) m.tube([g, floor + e, 0.0], [g, floor + e, 0.06], 0.008, 6); }
      m.style(L.paint, 0xc9cccb, 0.4).shade(0.85); } else { m.box(x0, floor, -0.1, x1, floor + 0.09, 0.005, S.bottom); m.box(x0, floor + 2.25, -0.1, x1, floor + 2.32, 0.005); }
    m.box(x0, floor + glassH, -0.12, x1, band + 0.1, 0.0);
    if (!lod) {
      const g = meshers.glass;
      g.push(x, y, z, yaw); g.front(x0, floor + 0.09, x1, floor + glassH, -0.05); g.pop();
      ['posterOden', 'posterOnigiri', null, null, null, 'posterBento', 'posterFes', 'posterOnigiri', 'posterOden'].forEach((q, i) => { if (q) m.picture(rects[q], x0 + (i + 0.5) * bay - 0.3, floor + 0.55, x0 + (i + 0.5) * bay + 0.3, floor + 1.4, -0.03, 0.15); });
      m.style(L.fabric, 0x2f3b3a).top(x0 + 3.6 * bay, 0.15, x0 + 5.4 * bay, 1.1, 0.02);
      // Bins and bollards out front, plant at the side.
      for (let i = 0; i < 4; i++) { const b = x1 - 0.4 - i * 0.52; bin(m, b, [0x3b6fb0, 0x3b8f54, 0xb9bcbc, 0xc7702c][i], i); }
      for (let i = 0; i < 6; i++) { const b = -hw + 1.2 + i * 2.5; m.style(L.paint, 0xd9d6cb, 0.3); m.path([[b - 0.35, 0, 1.55], [b - 0.35, 0.72, 1.55], [b + 0.35, 0.72, 1.55], [b + 0.35, 0, 1.55]], 0.035, 7); }
      m.push(-hw, 0, -d + 2, -Math.PI / 2); for (let i = 0; i < 3; i++) airCon(m, lod, i * 1.0 - 1, 0, 0.15); m.pop();
    }
    m.pop();
  }
  const p = meshers.proxy;
  p.push(x, y, z, yaw);
  p.box(-hw + 0.1, 0, -d + 0.1, hw - 0.1, h, -6.3, S.bottom); p.box(-hw, h - 0.95, -6.3, hw, h, 0.7);
  p.pop();
}

// Rim of a glass door: stiles and rails with rounded edges, nothing between them.
function leafFrame(m, x0, y0, x1, y1, z) { bar(m, x0, y0, z - 0.03, x0 + 0.045, y1, z, 0.005); bar(m, x1 - 0.045, y0, z - 0.03, x1, y1, z, 0.005); bar(m, x0 + 0.045, y0, z - 0.03, x1 - 0.045, y0 + 0.07, z, 0.005); bar(m, x0 + 0.045, y1 - 0.045, z - 0.03, x1 - 0.045, y1, z, 0.005); }

// Two leaning rows of magazines facing the street through the glass.
function magazineStand(m, x0, x1, y, r) {
  const [u0, v0, u1, v1] = rects.magazines;
  m.style(L.paint, 0xd8d5ca, 0.2, 0.3).shade(0.8, 0.6).box(x0, y, -0.94, x1, y + 0.12, -0.5, S.bottom); m.box(x0, y + 0.12, -0.94, x1, y + 1.15, -0.88, S.bottom | S.back);
  for (const [k, h, z] of [[0, 0.62, -0.72], [1, 0.14, -0.56]]) {
    m.style(L.paint, 0xb9bcba, 0.5, 0.3).shade(0.85); strip(m, [[z - 0.12, y + h - 0.015], [z + 0.03, y + h - 0.015], [z + 0.035, y + h + 0.05], [z + 0.025, y + h + 0.05], [z + 0.02, y + h], [z - 0.12, y + h]], x0, x1, { r: 0.003 });
    const n = Math.floor((x1 - x0) / 0.235);
    for (let i = 0; i < n; i++) { const p = r.int(0, 16), q = r.int(0, 1), a = u0 + ((u1 - u0) * (4 + p * 30)) / 512, b = u0 + ((u1 - u0) * (31 + p * 30)) / 512, c = v1 - ((v1 - v0) * (66 + q * 72)) / 150, d = v1 - ((v1 - v0) * (6 + q * 72)) / 150; m.push(x0 + (i + 0.5) * ((x1 - x0) / n), y + h, z + 0.012, r.range(-0.04, 0.04)).pitch(-0.3); m.style(L.paint, 0xefebe0, 0.1, 0.4).box(-0.1, 0, -0.012, 0.1, 0.29, -0.0006, S.bottom | S.back | S.front); m.picture([a, c, b, d], -0.1, 0, 0.1, 0.29, 0, 0.5); m.pop(); }
  }
}

// Cash desk: register with its screen, a tray, a jar of sweets.
function till(m, x, y, z) {
  m.style(L.paint, 0x2b2e31, 0.4, 0.2).shade(0.95, 0.7); soft(m, x - 0.2, y, z - 0.2, x + 0.18, y + 0.12, z + 0.16, 0.012); m.push(x, y + 0.1, z - 0.02).pitch(-0.35); soft(m, -0.16, 0.05, -0.02, 0.16, 0.27, 0.01, 0.01); m.style(L.paint, 0x9fd3ea, 0.6, 0.9).front(-0.14, 0.07, 0.14, 0.25, 0.0112); m.pop();
  m.style(L.paint, 0x3a6a8a, 0.3, 0.3).shade(0.9); soft(m, x - 0.12, y, z + 0.24, x + 0.12, y + 0.02, z + 0.4, 0.006); m.style(L.paint, 0xc9713a, 0.6, 0.4).lathe(x + 0.02, z - 0.62, [[0.08, y], [0.09, y + 0.02], [0.09, y + 0.17], [0.06, y + 0.2]], 14); m.style(L.paint, 0xf2f1ea, 0.5, 0.4).lathe(x + 0.02, z - 0.62, [[0.07, y + 0.2], [0.07, y + 0.23]], 14);
}

// Bin with a rounded body, a flap in its lid and the label of what goes in.
function bin(m, x, tint, i) {
  m.style(L.paint, 0xd9dbd8, 0.4).shade(0.95, 0.7); loft(m, x, 0.4, [[0.02, 0.215, 0.205, 0.05], [0.74, 0.228, 0.218, 0.05]], { cap: false });
  m.style(L.paint, tint, 0.45).shade(1); loft(m, x, 0.4, [[0.735, 0.236, 0.226, 0.05], [0.9, 0.236, 0.226, 0.05], [0.95, 0.2, 0.19, 0.05]]);
  m.style(L.paint, 0x17181a).shade(0.4); if (i % 2) { m.plate(x, 0.82, 0.627, 0.062, 16); m.style(L.paint, 0x2a2d30, 0.4).ring(x, 0.82, 0.627, 0.066, 0.008, 18, 4); } else { m.front(x - 0.14, 0.775, x + 0.14, 0.865, 0.627); m.style(L.paint, 0x3a3e41, 0.4).shade(0.9).face([x - 0.135, 0.785, 0.642], [x + 0.135, 0.785, 0.642], [x + 0.135, 0.862, 0.6285], [x - 0.135, 0.862, 0.6285]); }
  m.style(L.paint, tint, 0.3).shade(1).front(x - 0.12, 0.5, x + 0.12, 0.62, 0.6155); m.style(L.paint, 0xf6f5ee, 0.3).front(x - 0.09, 0.545, x + 0.09, 0.575, 0.617);
}

// Pole sign with the name on two faces.
export function konbiniPole(meshers, x, y, z, yaw) {
  for (const [m] of meshers.levels) {
    m.push(x, y, z, yaw);
    m.style(L.paint, 0xd8d6cc, 0.3); m.cylinder(0, -0.3, 0, 0.1, 4.2, 0.1, 10);
    m.style(L.concrete, 0xa9a69c).box(-0.35, -0.3, -0.35, 0.35, 0.18, 0.35, S.bottom);
    m.box(-0.95, 4.1, -0.14, 0.95, 6.0, 0.14, S.front | S.back);
    m.picture(rects.shioPole, -0.95, 4.1, 0.95, 6.0, 0.14, shine(1.0, 1.8));
    m.push(0, 0, 0, Math.PI).picture(rects.shioPole, -0.95, 4.1, 0.95, 6.0, 0.14, shine(1.0, 1.8)); m.pop();
    m.pop();
  }
}

// The room behind the glass of the police box: desk, chair, map, notices, a strip light.
function kobanRoom(m, lod) {
  const x0 = -1.9, x1 = 0.9, y0 = 0.15, y1 = 2.35, back = -2.7;
  if (m.plain) { m.shade(0.9).decal('koban', x0, y0, x1, y1, 0.02, { glow: 0.2 }); return; }
  m.age = 0.2;
  m.style(L.slab, 0x9b9d98, 0, 0.1).shade(0.6).top(x0, back, x1, 0, y0);
  m.style(L.plaster, 0xe2e1d6, 0, 0.22).shade(0.6); m.front(x0, y0, x1, y1, back); m.right(back, y0, 0, y1, x0); m.left(back, y0, 0, y1, x1); m.bottom(x0, back, x1, 0, y1);
  m.style(L.plaster, 0xfbfaf0, 0, 2.2).box(-1.3, y1 - 0.07, -1.25, 0.3, y1 - 0.02, -1.12, S.top);
  m.style(L.paint, 0x8b9294, 0.25, 0.08).shade(0.8, 0.6).box(-1.55, y0 + 0.7, -1.75, 0.0, y0 + 0.74, -1.05); m.box(-1.5, y0, -1.7, -1.05, y0 + 0.7, -1.1, S.top); m.box(-0.08, y0, -1.7, -0.02, y0 + 0.7, -1.1, S.top); m.front(-1.05, y0 + 0.3, -0.08, y0 + 0.7, -1.12);
  m.picture(rects.notice, -1.6, 1.1, -0.35, 1.85, back + 0.02, 0.18);
  m.style(L.paint, 0x5b4a3a, 0.2, 0.05).front(0.1, y0, 0.8, 2.05, back + 0.02); m.style(L.paint, 0xb9bcb6, 0.4, 0.1).front(0.2, 1.2, 0.7, 1.85, back + 0.03);
  if (!lod) {
    m.style(L.paint, 0x2b3038, 0.2).box(-0.9, y0 + 0.42, -2.25, -0.5, y0 + 0.47, -1.85); m.box(-0.9, y0 + 0.47, -2.28, -0.5, y0 + 0.95, -2.23); m.tube([-0.7, y0, -2.05], [-0.7, y0 + 0.42, -2.05], 0.03, 6);
    m.style(L.paint, 0x1d2022, 0.4).box(-1.4, y0 + 0.74, -1.5, -1.18, y0 + 0.82, -1.3); m.style(L.paint, 0xe9e6da).box(-0.75, y0 + 0.74, -1.45, -0.45, y0 + 0.78, -1.22); m.style(L.paint, 0x35506e, 0.2).box(-0.3, y0 + 0.74, -1.6, -0.1, y0 + 1.02, -1.35);
    m.push(x1 - 0.02, 0, -1.4, -Math.PI / 2); m.picture(rects.posterSafe, -0.3, 1.05, 0.1, 1.7, 0.01, 0.15); m.pop(); m.push(x0 + 0.02, 0, -1.5, Math.PI / 2); m.picture(rects.posterFire, -0.4, 1.0, 0.05, 1.68, 0.01, 0.15); m.pop();
    if (m.glass) { m.glass.m = m.m; m.glass.front(x0, y0 + 0.08, x1, y1, -0.05); }
  }
  m.style(L.paint, 0x8f9698, 0.4).shade(0.9, 0.75);
  if (!lod) {
    for (const x of [x0, -0.98, -0.02, x1 - 0.05]) soft(m, x, y0, -0.09, x + 0.05, y1, 0.0, 0.006, { skip: S.top | S.bottom }); soft(m, x0, y1 - 0.06, -0.09, x1, y1, 0.012, 0.006, { skip: S.back }); soft(m, x0, y0, -0.09, x1, y0 + 0.06, 0.012, 0.006, { skip: S.back | S.bottom }); soft(m, x0, 1.98, -0.08, x1, 2.03, 0.004, 0.005, { skip: S.back });
    leafFrame(m, -0.93, y0 + 0.06, -0.485, 1.98, -0.02); leafFrame(m, -0.505, y0 + 0.06, -0.02, 1.98, 0.0);
    m.style(L.paint, 0xc9cccb, 0.7).shade(0.95); for (const x of [-0.56, -0.43]) { m.tube([x, 0.95, 0.05], [x, 1.35, 0.05], 0.013, 8); for (const y of [0.99, 1.31]) m.tube([x, y, -0.01], [x, y, 0.05], 0.008, 6); }
    return;
  }
  for (const x of [x0, -0.98, -0.02, x1 - 0.05]) m.box(x, y0, -0.09, x + 0.05, y1, 0.0, S.top | S.bottom);
  m.box(x0, y1 - 0.06, -0.09, x1, y1, 0.005); m.box(x0, y0, -0.09, x1, y0 + 0.08, 0.005, S.bottom); m.box(x0, 1.98, -0.08, x1, 2.03, 0.0);
}

// Canopy of cast concrete on two pillars: a drip under its edge, a tin coping, a round lamp.
function porch(m, half, out, y0, y1, at, z, tint, dark) {
  const edge = (a, b) => strip(m, [[-0.16, y0], [-0.05, y0], [-0.05, y0 + 0.012], [-0.03, y0 + 0.012], [-0.03, y0], [0, y0], [0, y1 - 0.04], [-0.01, y1]], a, b, { r: 0.008, ends: 0 });
  m.style(L.concrete, tint).shade(0.95, 0.6); m.push(0, 0, out); edge(-half, half); m.pop(); for (const s of [-1, 1]) { m.push(s * half, 0, out / 2, (s * Math.PI) / 2); edge(-out / 2, out / 2); m.pop(); }
  m.shade(0.55).bottom(-half + 0.1, 0, half - 0.1, out - 0.1, y0 + 0.002); m.shade(1).top(-half, 0, half, out, y1 - 0.002);
  m.style(L.paint, 0x8f9596, 0.4).shade(0.95, 0.7); const rim = (a, b) => strip(m, [[0.0, y1 - 0.05], [0.014, y1 - 0.055], [0.014, y1 + 0.02], [-0.09, y1 + 0.03], [-0.09, y1 - 0.01]], a, b, { r: 0.004 }); m.push(0, 0, out); rim(-half - 0.012, half + 0.012); m.pop(); for (const s of [-1, 1]) { m.push(s * half, 0, out / 2, (s * Math.PI) / 2); rim(-out / 2, out / 2); m.pop(); }
  m.style(L.concrete, dark).shade(0.95, 0.75); for (const s of [-1, 1]) { soft(m, s * at - 0.14, -0.3, z - 0.14, s * at + 0.14, y0, z + 0.14, 0.02, { skip: S.top | S.bottom }); soft(m, s * at - 0.17, -0.3, z - 0.17, s * at + 0.17, 0.42, z + 0.17, 0.016, { skip: S.bottom }); }
  m.style(L.paint, 0xb9bdbd, 0.5).shade(0.9).lathe(0, out * 0.5, [[0.17, y0 - 0.03], [0.175, y0 - 0.012], [0.17, y0 + 0.004]], 18, false); m.style(L.plaster, 0xf4f0e2, 0.4, 0.3).shade(0.95); m.push(0, y0 - 0.03, out * 0.5); m.ball(0, 0.0, 0, 0.16, 0.055, 0.16, 18, 6); m.pop();
}

// ---- police box, hall -----------------------------------------------------------
export function planKoban(seed) {
  const spec = planHouse(seed, {
    w: 5.4, d: 5.2, floors: 2, style: 'modern', roof: 'flat', look: { low: { layer: L.concrete, tint: 0xb9bcb8 }, high: { layer: L.plaster, tint: 0xdcdad0 }, split: 1, storey: 2.8, frame: WHITE, age: 0.2 },
    front: (p) => { p.base = 0.15; p.entry = -0.6; p.pent = null; p.front.push({ t: 'hole', x: -1.9, y: 0.15, w: 2.8, h: 2.2 }); p.extras.push(kobanRoom); p.front.push({ t: 'window', x: 1.3, y: 1.0, w: 1.0, h: 1.1, frame: ALU, kind: 6, light: 0.5 }); },
    upper: (p, r, win, y) => p.front.push(win(-0.85, y + 0.8, 1.7, 1.1, { floor: y, hood: null })),
  });
  spec.roof.pitch = 0;
  spec.pipe = 1; // the meter goes to the other corner, away from the poster
  spec.extras.push((m, lod) => {
    fascia(m, lod, { rect: rects.koban, x: -1.7, y: 2.62, w: 2.4, h: 0.62, out: 0.3, glow: 0.6 });
    m.style(L.paint, 0x8d9192).tube([1.05, 2.75, 0], [1.05, 2.75, 0.3], 0.02, 5);
    // Red glass globe in a steel collar, lit from inside by day as well.
    m.style(L.paint, 0x6f7476, 0.5).cylinder(1.05, 2.84, 0.36, 0.075, 2.9, 0.05, lod ? 6 : 12); m.tube([1.05, 2.75, 0.3], [1.05, 2.86, 0.36], 0.018, 5);
    m.style(L.plaster, 0xc01810, 0.9, 0.55).shade(0.9, 0.5).ball(1.05, 2.72, 0.36, 0.125, 0.135, 0.125, lod ? 6 : 14, lod ? 4 : 9);
    if (!lod) m.style(L.plaster, 0xff5a3c, 0.4, 1.5).ball(1.05, 2.71, 0.36, 0.05, 0.06, 0.05, 6, 4);
    m.picture(rects.posterFire, 2.38 - 0.28, 1.0, 2.66, 1.7, 0.025);
  });
  spec.spots.push({ kind: 'shop', x: -0.6, y: 0, z: 1.2 });
  return spec;
}

export function planHall(seed) {
  const spec = planHouse(seed, {
    w: 13, d: 9, floors: 2, style: 'showa', roof: 'flat', look: { low: { layer: L.ceramic, tint: 0x9a6f55 }, high: { layer: L.lysin, tint: 0xd5cdb8 }, split: 2.9, storey: 3.1, frame: ALU, age: 0.55 },
    front: (p, r, win) => { p.base = 0.3; p.entry = 0; p.pent = null; p.front.push({ t: 'shop', x: -2, y: 0.3, w: 4, h: 2.45, frame: BRONZE, light: 0.8, seed: 0.6, riser: 0.2 }); for (const x of [-5.7, 3.1]) p.front.push(win(x, 1.1, 2.6, 1.5, { hood: null, box: 0, grille: null })); },
    upper: (p, r, win, y) => { for (let i = 0; i < 4; i++) p.front.push(win(-5.7 + i * 3.0, y + 0.9, 2.4, 1.4, { floor: y, hood: null, rail: false, box: 0 })); },
  });
  spec.extras.push((m, lod) => {
    if (lod) {
      m.style(L.concrete, 0xb8b4a8).box(-2.9, 2.95, 0, 2.9, 3.2, 1.9, S.back);
      m.style(L.concrete, 0xa39f94); for (const x of [-2.6, 2.6]) m.box(x - 0.13, -0.3, 1.55, x + 0.13, 2.95, 1.81, S.top | S.bottom);
      m.picture(rects.hall, -2.1, 5.9, 2.1, 6.66, 0.06);
      m.style(L.slab, 0xa9a69a).box(-2.9, -0.4, 0, 2.9, 0.14, 2.0, S.back | S.bottom); m.box(-2.4, 0.14, 0, 2.4, 0.29, 1.2, S.back | S.bottom);
      return;
    }
    porch(m, 2.9, 1.9, 2.95, 3.2, 2.6, 1.68, 0xb8b4a8, 0xa39f94);
    m.style(L.wood, 0x5a4430, 0.12).shade(0.9, 0.75); soft(m, -2.16, 5.84, 0, 2.16, 6.72, 0.05, 0.012, { skip: S.back, turn: true }); m.picture(rects.hall, -2.1, 5.9, 2.1, 6.66, 0.0515); m.style(L.wood, 0x6d523a, 0.12).shade(0.95, 0.75); for (const y of [5.82, 6.69]) bar(m, -2.19, y, 0, 2.19, y + 0.05, 0.075, 0.006, 3); for (const x of [-2.19, 2.14]) bar(m, x, 5.86, 0, x + 0.05, 6.7, 0.07, 0.006);
    m.style(L.slab, 0xa9a69a).shade(1, 0.75); soft(m, -2.9, -0.4, -0.02, 2.9, 0.14, 2.0, 0.018, { skip: S.back | S.bottom }); soft(m, -2.4, 0.13, -0.02, 2.4, 0.29, 1.2, 0.018, { skip: S.back | S.bottom });
    m.style(L.fabric, 0x4a4f4a).shade(0.9); soft(m, -0.8, 0.285, 0.25, 0.8, 0.305, 0.95, 0.006, { skip: S.bottom }); // door mat
    railing(m, 2.5, 2.9, 0.14, 0.8, 1.9, 0xb9bdbf);
  });
  spec.proxies.push((m) => m.box(-2.9, 2.95, 0, 2.9, 3.2, 1.9));
  spec.spots.push({ kind: 'shop', x: 2.2, y: 0, z: 2.4 });
  return spec;
}

// ---- school ----------------------------------------------------------------------
export const SCHOOL = { w: 38, d: 9.5, h: 10.9 };

export function buildSchool(meshers, x, y, z, yaw) {
  const { w, d, h } = SCHOOL, hw = w / 2, storey = 3.45, bays = 9, bay = w / bays;
  for (const [m, lod] of meshers.levels) {
    m.push(x, y, z, yaw);
    m.age = 0.55;
    const faces = [[0, 0, 0, w], [hw, -d / 2, Math.PI / 2, d], [0, -d, Math.PI, w], [-hw, -d / 2, -Math.PI / 2, d]];
    faces.forEach(([fx, fz, turn, len], side) => {
      m.push(fx, 0, fz, turn);
      const holes = [];
      if (side % 2 === 0) for (let f = 0; f < 3; f++) for (let i = 0; i < bays; i++) {
        if (side === 0 && f === 0 && i === 4) { holes.push({ x: -1.8, y: 0.3, w: 3.6, h: 2.5, entry: true }); continue; }
        if (i === 4 && side === 0) { holes.push({ x: -1.0, y: 0.4 + f * storey + 1.0, w: 2, h: 1.5 }); continue; }
        holes.push({ x: -hw + i * bay + 0.45, y: 0.4 + f * storey + 0.95, w: bay - 0.9, h: 1.75, wide: true });
      } else for (let f = 0; f < 3; f++) holes.push({ x: -0.8, y: 0.4 + f * storey + 1.0, w: 1.6, h: 1.5 });
      m.style(L.concrete, 0x9f9b90).shade(0.8, 0.6).front(-len / 2, -1.2, len / 2, 0.4, 0.03);
      m.style(L.lysin, 0xddd3b8);
      // Plain wall, holes cut by hand here because nothing overhangs.
      cutWall(m, len, h, holes);
      if (!lod) { m.style(L.concrete, 0xcdc4ac).shade(0.9); if (side % 2 === 0) for (let i = 0; i <= bays; i++) { const q = -hw + i * bay; m.box(Math.max(-hw, q - 0.22), 0.4, 0, Math.min(hw, q + 0.22), h, 0.16, S.back | S.bottom); } }
      if (side % 2 === 0) { m.style(L.concrete, 0xc6bda6).shade(0.85); for (let f = 1; f < 3; f++) m.box(-len / 2, f * storey + 0.25, 0, len / 2, f * storey + 0.45, 0.2, S.back); }
      for (const q of holes) {
        if (lod > 1 && side) continue;
        if (q.entry) { if (lod) m.pane(q.x, q.y, q.x + q.w, q.y + q.h, 0, { kind: 0, light: 0.4 }); else windowAt(m, 0, { ...q, frame: ALU, kind: 0, light: 0.5, sashes: 4, floor: 0.3 }); } else windowAt(m, lod, { ...q, frame: ALU, kind: q.wide ? ((Math.round(q.x * 7 + q.y) & 3) === 0 ? 1 : 0) : 5, sashes: q.wide ? 4 : 2, floor: q.y - 0.95, seed: Math.abs((q.x * 0.137 + q.y * 0.31) % 1), light: (Math.round(q.x * 3 + q.y) & 7) === 0 ? 0.9 : 0 });
      }
      m.pop();
    });
    // Porch, clock, roof.
    if (lod) {
      m.style(L.concrete, 0xb9b19c).box(-3.4, 2.95, 0, 3.4, 3.2, 2.6, S.back);
      m.style(L.concrete, 0xa49c88); for (const q of [-3.1, 3.1]) m.box(q - 0.16, -1, 2.1, q + 0.16, 2.95, 2.42, S.top | S.bottom);
      m.style(L.slab, 0xa9a69a).box(-3.4, -1, 0, 3.4, 0.28, 2.2, S.back | S.bottom); m.box(-3.4, -1, 2.2, 3.4, 0.14, 2.6, S.back | S.bottom);
    } else {
      porch(m, 3.4, 2.6, 2.95, 3.2, 3.1, 2.26, 0xb9b19c, 0xa49c88);
      m.style(L.slab, 0xa9a69a).shade(1, 0.72); soft(m, -3.4, -1, -0.02, 3.4, 0.28, 2.0, 0.02, { skip: S.back | S.bottom }); soft(m, -3.4, -1, 1.96, 3.4, 0.14, 2.62, 0.02, { skip: S.back | S.bottom });
      m.style(L.fabric, 0x4a4f4a).shade(0.9); soft(m, -1.2, 0.275, 0.4, 1.2, 0.295, 1.2, 0.006, { skip: S.bottom }); m.style(L.paint, 0x8f9596, 0.45).shade(0.8); for (const q of [-1.8, 0, 1.76]) m.box(q, 0.28, 0.02, q + 0.04, 0.3, 0.06, S.bottom);
    }
    m.style(L.lysin, 0xddd3b8).box(-1.9, h - 0.3, -2.2, 1.9, h + 2.1, 0.18, S.bottom);
    m.style(L.paint, 0x8c8e8a).box(-2.0, h + 2.1, -2.3, 2.0, h + 2.18, 0.28);
    m.push(0, 0, 0.2); m.style(L.paint, 0x53565a).plate(0, h + 0.75, 0.0, 0.92, 24); m.style(L.sign).plate(0, h + 0.75, 0.03, 0.82, 24, rects.clock); m.pop();
    m.style(L.concrete, 0x8f8d86).top(-hw, -d, hw, 0, h);
    m.style(L.lysin, 0xcfc5ab); m.box(-hw, h, -0.18, hw, h + 0.6, 0, S.bottom); m.box(-hw, h, -d, hw, h + 0.6, -d + 0.18, S.bottom); m.box(-hw, h, -d + 0.18, -hw + 0.18, h + 0.6, -0.18, S.bottom); m.box(hw - 0.18, h, -d + 0.18, hw, h + 0.6, -0.18, S.bottom);
    if (!lod) { m.style(L.paint, 0xb9bdbf, 0.3); for (let i = 0; i < 2; i++) { const q = -8 + i * 16; m.cylinder(q, h, -5, 0.9, h + 1.7, 0.9, 14); } }
    m.pop();
  }
  const p = meshers.proxy;
  p.push(x, y, z, yaw);
  p.box(-hw + 0.1, -0.5, -d + 0.1, hw - 0.1, h + 0.5, -0.12, S.bottom); p.box(-3.4, 2.95, 0, 3.4, 3.2, 2.6); p.box(-1.8, h, -2.1, 1.8, h + 2.1, 0.1, S.bottom);
  p.pop();
}

function cutWall(m, len, h, holes) {
  if (m.plain) { const n = m.sheet.fine ? 6 : 4; for (let f = 0; f < 3; f++) for (let i = 0; i < n; i++) m.shade(0.95, 0.85).front(-len / 2 + (len * i) / n, f ? 0.4 + f * 3.5 : 0.4, -len / 2 + (len * (i + 1)) / n, 0.4 + (f + 1) * 3.5, 0); return; }
  const rows = [...new Set(holes.flatMap((q) => [q.y, q.y + q.h]))].filter((v) => v > 0.4 && v < h).sort((a, b) => a - b);
  let y = 0.4;
  for (const top of [...rows, h]) {
    const mid = (y + top) / 2, cut = holes.filter((q) => q.y < mid && q.y + q.h > mid).sort((a, b) => a.x - b.x);
    let x = -len / 2;
    m.shade(0.9, 0.85);
    for (const q of cut) { if (q.x > x + 0.01) m.front(x, y, q.x, top, 0); x = q.x + q.w; }
    if (x < len / 2) m.front(x, y, len / 2, top, 0);
    y = top;
  }
}
