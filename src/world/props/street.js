// Street furniture. Origin on the ground, facing +z unless noted. Poles return the
// points where wires fix, in world coordinates.
import { L, S } from '../town/mesher.js';
import { rects, signItems } from '../town/signs.js';
import { beam, roof } from '../town/roofs.js';
import { drape } from './cloth.js';
import { bar, drum, half, loft, soft, strip } from './shapes.js';
import { LAMP, lampAt, lampsOnAll, shine } from '../town/evening.js';

const CONCRETE = 0xb3b0a6, STEEL = 0x9aa0a1;

// Concrete power pole. x runs along the street, +z towards the road.
export function pole(m, lod, { h = 11.5, transformer = 0, lamp = false, ad = null, low = true, random } = {}) {
  const r0 = 0.175, r1 = 0.105, at = (y) => r0 + (r1 - r0) * (y / h);
  if (lamp) lampAt(m, 0, 5.42, 1.68, { color: LAMP.white, power: 75, reach: 21, glow: 0.42, glare: 7 });
  if (m.plain) return plainPole(m, lod, { h, transformer, lamp, ad, low });
  m.age = 0.55;
  m.style(L.concrete, CONCRETE).shade(0.95, 0.7);
  m.lathe(0, 0, [[r0, -0.6], [at(h * 0.4), h * 0.4], [r1, h]], lod ? 8 : 12);
  const top = h - 0.35, mid = h - 2.0, com = h - 4.3, points = { high: [], low: [], com: [] };
  // High-voltage arm along z, low-voltage rack, both square to the line of wires.
  m.style(L.paint, STEEL, 0.25).shade(0.9);
  m.box(-0.05, top - 0.05, -0.95, 0.05, top + 0.05, 0.95);
  if (!lod) { beam(m, [0.06, top - 0.75, 0.02], [0.06, top - 0.05, 0.62], 0.03, 0.05); beam(m, [0.06, top - 0.75, -0.02], [0.06, top - 0.05, -0.62], 0.03, 0.05); } else if (m.paired) for (const z of [-1, 1]) m.tube([0.06, top - 0.75, z * 0.02], [0.06, top - 0.05, z * 0.62], 0.024, 3);
  for (const z of [-0.85, 0.12, 0.85]) {
    points.high.push(m.world(0, top + 0.24, z));
    m.style(L.ceramic, 0xf0ede2, 0.7);
    if (lod) m.box(-0.04, top + 0.05, z - 0.04, 0.04, top + 0.24, z + 0.04, S.bottom); else m.lathe(0, z, [[0.03, top + 0.05], [0.07, top + 0.09], [0.04, top + 0.13], [0.065, top + 0.17], [0.03, top + 0.25]], 7);
  }
  if (low) {
    m.style(L.paint, STEEL, 0.25);
    m.box(0.12, mid - 0.45, -0.03, 0.17, mid + 0.35, 0.03);
    for (let i = 0; i < 3; i++) { const y = mid - 0.3 + i * 0.28; points.low.push(m.world(0.2, y, 0)); if (!lod) { m.style(L.ceramic, 0xe9e5d8, 0.6).cylinder(0.2, y - 0.045, 0, 0.045, y + 0.045, 0.045, 7); } }
  }
  points.com.push(m.world(0.0, com, 0.17), m.world(0.0, com - 0.42, 0.17));
  if (!lod) {
    // Clamps, step bolts, conduit up the side.
    m.style(L.paint, 0x787d7e, 0.2);
    for (const y of [com, com - 0.42]) m.box(-0.06, y - 0.05, 0.1, 0.06, y + 0.05, 0.2);
    for (let i = 0; i < 12; i++) { const y = 2.4 + i * 0.42, s = i % 2 ? 1 : -1; if (y < h - 2.6) m.tube([s * at(y), y, 0], [s * (at(y) + 0.17), y, 0], 0.009, m.thrift ? 3 : 4); }
    m.style(L.paint, 0x8f9088).tube([-0.12, 0, -0.16], [-0.1, h - 4.6, -0.13], 0.03, 6);
    // Junction box on the cable.
    m.style(L.paint, 0x2b2d2f, 0.1).box(0.5, com - 0.13, 0.11, 0.95, com + 0.02, 0.23);
  }
  // Warning wrap and a small advertisement strapped on.
  m.age = 0.3;
  const wrap = (rect, y0, y1, a0, a1) => {
    const n = lod ? 8 : 10, { uo, vo } = m, q = m.count, r = at(y0) + (lod ? 0.014 : 0.008); // clear of the corners of the pole
    m.uo = m.vo = 0; m.style(L.sign).shade(0.9);
    for (let i = 0; i <= n; i++) { const t = a0 + ((a1 - a0) * i) / n, s = Math.sin(t), c = Math.cos(t), u = rect[0] + ((rect[2] - rect[0]) * i) / n; m.vertex(s * r, y0, c * r, s, 0, c, u, rect[1]); m.vertex(s * r, y1, c * r, s, 0, c, u, rect[3]); }
    for (let i = 0; i < n; i++) m.quad(q + i * 2, q + i * 2 + 2, q + i * 2 + 3, q + i * 2 + 1);
    m.uo = uo; m.vo = vo;
  };
  wrap(rects.poleWrap, 0.35, 1.75, -Math.PI, Math.PI);
  if (ad) { wrap(rects[ad], 2.0, 3.35, -1.5, 1.5); if (!lod || m.paired) { m.push(-0.16, 3.9, 0, -Math.PI / 2 + Math.PI / 2); m.board(rects[ad], -0.62, -0.1, 0, 1.15, 0.03, 0.05); m.pop(); } }
  m.age = 0.5;
  if (transformer) {
    const y = h - 3.35;
    for (let i = 0; i < transformer; i++) {
      const x = transformer === 1 ? 0.42 : -0.46 + i * 0.92;
      m.style(L.paint, 0xb4b7b2, 0.25).shade(0.9, 0.7);
      if (lod) { if (m.paired) { m.lathe(x, 0, [[0.27, y - 0.47], [0.27, y + 0.44], [0.2, y + 0.51]], 9); m.disc(x, y - 0.47, 0, 0.27, 9, -1); } else m.box(x - 0.26, y - 0.45, -0.26, x + 0.26, y + 0.5, 0.26); continue; }
      m.lathe(x, 0, [[0.2, y - 0.5], [0.27, y - 0.44], [0.27, y + 0.42], [0.2, y + 0.5]], 14);
      m.disc(x, y - 0.5, 0, 0.2, 12, -1);
      for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2 + 0.2; m.push(x, y, 0, a).box(-0.012, -0.36, 0.26, 0.012, 0.34, 0.31, S.back); m.pop(); }
      m.style(L.ceramic, 0xe8e3d4, 0.6); for (const z of [-0.09, 0.09]) m.lathe(x, z, [[0.03, y + 0.48], [0.045, y + 0.55], [0.025, y + 0.62]], 6);
      m.style(L.paint, 0x26282a).tube([x, y + 0.62, 0.09], [0, top, 0.12], 0.01, 4);
    }
    m.style(L.paint, STEEL, 0.2).box(-0.75, y - 0.58, -0.06, 0.75, y - 0.5, 0.06); if (!lod) m.box(-0.75, y - 0.58, 0.1, 0.75, y - 0.52, 0.16);
  }
  if (lamp) streetArm(m, lod, 5.4, at(5.4));
  void random;
  return points;
}

// Picture bent round a tapering post from angle a0 to a1 in n flat pieces (plain mesher).
function sleeve(m, rect, y0, y1, a0, a1, n, at) {
  const q = m.rect(rect), first = m.count, { uo, vo } = m;
  m.uo = m.vo = 0; m.loose = true; m.style(L.sign);
  for (let i = 0; i <= n; i++) {
    const t = a0 + ((a1 - a0) * i) / n, s = Math.sin(t), c = Math.cos(t), u = q[0] + ((q[2] - q[0]) * i) / n;
    for (const [y, v] of [[y0, q[1]], [y1, q[3]]]) m.vertex(s * (at(y) + 0.018), y, c * (at(y) + 0.018), s, 0, c, u, v);
  }
  for (let i = 0; i < n; i++) m.quad(first + i * 2, first + i * 2 + 2, first + i * 2 + 3, first + i * 2 + 1);
  m.uo = uo; m.vo = vo; m.loose = false;
}

// The same pole as a few flat sides: post, arms, transformer, lamp.
function plainPole(m, lod, { h, transformer, lamp, ad, low }) {
  const top = h - 0.35, mid = h - 2.0, com = h - 4.3, points = { high: [], low: [], com: [] }, far = lod > 1;
  const n = far ? 4 : 6, at = (y) => 0.175 - 0.07 * (y / h);
  m.style(L.paint, CONCRETE).shade(0.95, 0.75).lathe(0, 0, [[0.185, -0.6], [0.105, h]], n, false);
  m.style(L.paint, STEEL).shade(0.9).box(-0.05, top - 0.05, -0.95, 0.05, top + 0.05, 0.95, S.front | S.back);
  for (const z of [-0.85, 0.12, 0.85]) { points.high.push(m.world(0, top + 0.24, z)); if (!far) m.style(L.paint, 0xf0ede2).box(-0.05, top + 0.05, z - 0.05, 0.05, top + 0.24, z + 0.05, S.bottom | S.top); }
  if (low) for (let i = 0; i < 3; i++) points.low.push(m.world(0.2, mid - 0.3 + i * 0.28, 0));
  if (low && !far) m.style(L.paint, STEEL).box(0.12, mid - 0.45, -0.03, 0.17, mid + 0.35, 0.03, S.top | S.bottom);
  points.com.push(m.world(0, com, 0.17), m.world(0, com - 0.42, 0.17));
  // Wrap and advertisement follow the corners of the post.
  m.shade(0.9); sleeve(m, rects.poleWrap, 0.35, 1.75, -Math.PI / 2, 1.5 * Math.PI, n, at);
  if (ad) sleeve(m, rects[ad], 2.0, 3.35, -Math.PI / 2, Math.PI / 2, n / 2, at);
  for (let i = 0; i < transformer; i++) { const x = transformer === 1 ? 0.42 : -0.46 + i * 0.92, y = h - 3.35; m.style(L.paint, 0xb4b7b2).shade(0.95, 0.7).box(x - 0.25, y - 0.48, -0.25, x + 0.25, y + 0.48, 0.25, far ? S.top | S.back : S.top); }
  if (lamp) {
    m.style(L.paint, 0xa9adad).tube([0, 5.2, 0.1], [0, 5.55, 1.6], 0.03, 3);
    m.style(L.paint, 0xc9cbc7).shade(1).box(-0.13, 5.53, 1.35, 0.13, 5.64, 2.0, S.bottom | S.back);
    m.style(L.plaster, 0xfff0d0, 0.3, shine(2.4, 4)).bottom(-0.12, 1.36, 0.12, 1.98, 5.53);
  }
  return points;
}

// Lamp on a bracket reaching over the road (+z).
function streetArm(m, lod, y, r) {
  m.style(L.paint, 0xa9adad, 0.3);
  m.tube([0, y - 0.35, r], [0, y + 0.1, 0.9], 0.026, lod ? 3 : 6); m.tube([0, y + 0.1, 0.85], [0, y + 0.18, 1.6], 0.026, lod ? 3 : 6);
  m.style(L.paint, 0xc9cbc7, 0.3).box(-0.13, y + 0.13, 1.35, 0.13, y + 0.24, 2.0, S.bottom);
  m.style(L.plaster, 0xfff0d0, 0.3, shine(2.4, 4)).bottom(-0.11, 1.4, 0.11, 1.95, y + 0.13);
  if (!lod) { m.style(L.plaster, 0xfff0d0, 0.5, 1.4).box(-0.1, y + 0.07, 1.42, 0.1, y + 0.13, 1.93, S.top | S.bottom); m.style(L.plaster, 0xfff0d0, 0.5, 2.6).bottom(-0.1, 1.42, 0.1, 1.93, y + 0.07); }
}

// Free-standing steel lamp along the harbour footway.
export function streetLamp(m, lod, { h = 7.6, reach = 1.9 } = {}) {
  lampAt(m, 0, h, reach + 0.22, { color: LAMP.white, power: 95, reach: 24, glow: 0.5, glare: 7 });
  m.age = 0.4;
  m.style(L.paint, 0x8c9696, 0.35).shade(0.95, 0.8);
  m.lathe(0, 0, [[0.11, 0], [0.11, 1.1], [0.075, 1.2], [0.045, h - 0.7]], lod ? 5 : 10, false);
  m.path([[0, h - 0.7, 0], [0, h - 0.25, 0.25], [0, h, 0.8], [0, h + 0.06, reach]], 0.038, lod ? 3 : 6);
  if (!lod) { m.box(-0.17, 0, -0.17, 0.17, 0.03, 0.17); m.style(L.paint, 0x6d7575).box(-0.05, 0.45, 0.095, 0.05, 0.85, 0.118); }
  m.style(L.paint, 0xb9bfbd, 0.4).box(-0.15, h + 0.02, reach - 0.1, 0.15, h + 0.12, reach + 0.55, S.bottom);
  m.style(L.plaster, 0xffefd2, 0.3, shine(2.6, 4)).bottom(-0.13, reach - 0.06, 0.13, reach + 0.5, h + 0.015);
}

const DRINKS = [0xb92f26, 0x255f9f, 0xd6a424, 0x2f7a47, 0xdedcd4, 0x553020, 0xcf6a30, 0x743f84, 0x1b2540, 0x6aa4c2];
// Shelves of bottles behind the front of a machine whose middle is at x.
function shelves(m, x, skin, glow) {
  const tobacco = skin === 'vendTobacco', rows = tobacco ? 4 : 3, step = tobacco ? 0.202 : 0.2835, n = tobacco ? 9 : 10, w = 0.86 / n;
  for (let r = 0; r < rows; r++) {
    const y = 1.655 - (r + 1) * step + (tobacco ? 0.02 : 0.075);
    m.style(L.paint, 0xe8eef0, 0.3, glow * 0.45).shade(0.9).box(x - 0.444, y - 0.012, -0.085, x + 0.444, y, -0.008, S.back | S.left | S.right);
    for (let c = 0; c < n; c++) {
      const at = x - 0.43 + (c + 0.5) * w, tint = DRINKS[(c * 3 + r * 7 + skin.length) % 10], can = (c + r) % 3 === 0;
      if (tobacco) { m.style(L.paint, tint, 0.4, glow * 0.4).box(at - 0.03, y, -0.05, at + 0.03, y + 0.098, -0.026, S.back | S.bottom); m.style(L.paint, 0xf0eee4, 0.3, glow * 0.4).front(at - 0.022, y + 0.05, at + 0.022, y + 0.085, -0.0255); continue; }
      m.style(L.paint, tint, 0.75, glow * 0.4).shade(1, 0.8);
      if (can) half(m, at, -0.047, [[0.026, y], [0.0305, y + 0.008], [0.0305, y + 0.112], [0.026, y + 0.124], [0.001, y + 0.124]]);
      else { half(m, at, -0.047, [[0.0285, y], [0.029, y + 0.115], [0.0125, y + 0.155], [0.0125, y + 0.162]]); m.style(L.paint, c % 2 ? 0xf0f0ec : tint, 0.4, glow * 0.4); half(m, at, -0.047, [[0.0155, y + 0.16], [0.0155, y + 0.18], [0.001, y + 0.181]]); }
      m.style(L.paint, 0xf2f1ea, 0.4, glow * 0.4); half(m, at, -0.047, [[can ? 0.0312 : 0.0298, y + 0.045], [can ? 0.0312 : 0.0298, y + 0.082]]);
      m.style(L.paint, r === 2 && c > 4 ? 0xd8402e : 0x2f7fc4, 0.5, glow * 0.8).shade(1).box(at - 0.027, y - 0.052, 0, at + 0.027, y - 0.03, 0.022, S.back); m.style(L.paint, 0xf4f3ec, 0.2, glow * 0.4).front(at - 0.02, y - 0.076, at + 0.02, y - 0.058, 0.0165);
    }
    if (!tobacco) { m.style(L.paint, 0xdbe3e6, 0.3, glow * 0.4).box(x - 0.444, y - 0.082, -0.01, x + 0.444, y - 0.022, 0.0155, S.back | S.left | S.right); }
  }
}

export function vending(m, lod, { skins = ['vendWhite'], back = 0.72 } = {}) {
  skins.forEach((skin, i) => {
    const x = (i - (skins.length - 1) / 2) * 1.06, tint = { vendWhite: 0xe9ebe8, vendRed: 0xb5221c, vendBlue: 0x1f5f9f, vendTobacco: 0xd9d4c4 }[skin], near = !lod && !m.plain;
    m.age = 0.25;
    if (lod < 2) m.style(L.concrete, 0x9f9b91).box(x - 0.53, -0.1, -back, x + 0.53, 0.06, 0.02, S.bottom);
    if (!near) {
      m.style(L.paint, tint, 0.4).shade(0.9, 0.7).box(x - 0.51, 0.06, -back, x + 0.51, 1.86, 0, S.bottom | (lod > 1 ? S.back | S.front : 0));
      m.picture(rects[skin], x - 0.5, 0.07, x + 0.5, 1.85, 0.012, shine(0.75, 1.7), m.plain ? 0xffffff : 0xadadad); // the window of the close one lies deeper
    } else {
      // Cabinet, then a door of its own with the window cut into it.
      const [u0, v0, u1, v1] = rects[skin], glow = shine(0.75, 1.7), F = 0.03;
      const part = (px0, py0, px1, py1, z, g = 0) => m.picture([u0 + ((u1 - u0) * px0) / 250, v1 - ((v1 - v0) * py1) / 440, u0 + ((u1 - u0) * px1) / 250, v1 - ((v1 - v0) * py0) / 440], x - 0.5 + px0 * 0.004, 1.85 - py1 * 0.004045, x - 0.5 + px1 * 0.004, 1.85 - py0 * 0.004045, z, g);
      m.style(L.paint, tint, 0.45).shade(0.95, 0.75); soft(m, x - 0.505, 0.07, -back, x + 0.505, 1.86, -0.09, 0.014, { skip: S.front | S.bottom });
      m.style(L.paint, 0x17191a, 0.2).shade(0.5).box(x - 0.495, 0.08, -0.1, x + 0.495, 1.85, -0.084, S.front | S.back); // rubber seal
      const top = 1.655, foot = 0.79, W = 0.444;
      m.style(L.paint, tint, 0.45).shade(1, 0.85);
      soft(m, x - 0.51, 0.07, -0.085, x - W, 1.862, F, 0.012, { skip: S.back }); soft(m, x + W, 0.07, -0.085, x + 0.51, 1.862, F, 0.012, { skip: S.back });
      soft(m, x - W, top, -0.085, x + W, 1.862, F, 0.012, { skip: S.back | S.left | S.right }); soft(m, x - W, 0.07, -0.085, x + W, foot, F, 0.012, { skip: S.back | S.left | S.right });
      m.style(L.plaster, 0xeef6fa, 0, glow).shade(0.95).front(x - W, foot, x + W, top, -0.084);
      m.style(L.paint, 0xf6f8f6, 0.2, glow * 1.6).box(x - W, top - 0.02, -0.03, x + W, top - 0.004, -0.012, S.back | S.left | S.right); // tube light
      shelves(m, x, skin, glow);
      part(16, 6, 234, 44, F + 0.0012, glow * 0.8); // name over the window
      if (skin !== 'vendTobacco') {
        part(20, 296, 166, 340, F + 0.0125, glow * 0.8); m.style(L.paint, 0x2a2e31, 0.4).box(x - 0.424, 0.471, F, x + 0.168, 0.656, F + 0.012, S.back);
        m.style(L.paint, 0xb9bec0, 0.6).shade(1, 0.9); soft(m, x + 0.222, 0.355, F, x + 0.45, 0.738, F + 0.018, 0.008, { skip: S.back }); part(184, 278, 234, 366, F + 0.019, glow * 0.3);
        m.style(L.paint, 0x8f9497, 0.8); drum(m, x + 0.40, 0.44, [[0.017, F + 0.018], [0.017, F + 0.03], [0.012, F + 0.034]], 10); m.style(L.paint, 0x16181a, 0.2).box(x + 0.262, 0.42, F + 0.015, x + 0.268, 0.462, F + 0.021, S.back);
      } else { m.style(L.paint, 0x40454a, 0.4); soft(m, x - 0.42, 0.44, F, x + 0.42, 0.68, F + 0.014, 0.006, { skip: S.back }); m.style(L.paint, 0xe6e4d8, 0.3, glow * 0.5).front(x - 0.36, 0.56, x + 0.1, 0.65, F + 0.0145); }
      // Delivery flap in its dark mouth, and the coin return.
      m.style(L.paint, 0x3a3f43, 0.5).shade(1, 0.8); soft(m, x - 0.43, 0.13, F, x + 0.22, 0.335, F + 0.022, 0.009, { skip: S.back });
      m.style(L.paint, 0x0f1112).shade(0.4).front(x - 0.4, 0.155, x + 0.19, 0.312, F + 0.0225);
      m.style(L.paint, 0x22272a, 0.85).shade(0.9, 0.6).face([x - 0.395, 0.16, F + 0.03], [x + 0.185, 0.16, F + 0.03], [x + 0.185, 0.306, F + 0.0235], [x - 0.395, 0.306, F + 0.0235]);
      m.style(L.paint, 0x3a3f43, 0.5); soft(m, x + 0.28, 0.2, F, x + 0.41, 0.3, F + 0.02, 0.007, { skip: S.back }); m.style(L.paint, 0x0f1112).shade(0.4).front(x + 0.295, 0.212, x + 0.395, 0.27, F + 0.0205);
      m.style(L.paint, 0x5f6466, 0.3).shade(0.7); for (const q of [-0.42, 0.42]) m.box(x + q - 0.05, 0.05, -0.12, x + q + 0.05, 0.075, -0.02); // feet
    }
    lampAt(m, x, 1.25, 0.7, { color: LAMP.cold, power: 2.6, reach: 7, hood: 0, glow: 0 });
  });
  if (lod && !m.paired) return;
  // Bin for the empties, two round mouths in its lid.
  const x = (skins.length / 2) * 1.06 + 0.3;
  if (m.plain) { m.style(L.paint, 0x8f9a9a, 0.2).box(x - 0.2, 0, -0.55, x + 0.2, 0.92, -0.12, S.bottom); return; }
  if (lod) { m.style(L.paint, 0x5f8f8a, 0.35).shade(0.95, 0.75).box(x - 0.195, 0.02, -0.545, x + 0.195, 0.7, -0.125, S.top | S.bottom); m.style(L.paint, 0xd9dcd8, 0.35).shade(1).box(x - 0.208, 0.7, -0.557, x + 0.208, 0.925, -0.113, S.bottom); return; }
  m.style(L.paint, 0x5f8f8a, 0.35).shade(0.95, 0.75); loft(m, x, -0.335, [[0.02, 0.185, 0.2, 0.05], [0.7, 0.198, 0.212, 0.05]], { cap: false });
  m.style(L.paint, 0xd9dcd8, 0.35).shade(1); loft(m, x, -0.335, [[0.698, 0.208, 0.222, 0.05], [0.9, 0.208, 0.222, 0.05], [0.93, 0.19, 0.2, 0.05]]);
  for (const q of [-0.085, 0.085]) { m.style(L.paint, 0x2f3436, 0.4).ring(x + q, 0.8, -0.112, 0.058, 0.009, 14, 4); m.style(L.paint, 0x08090a).shade(0.3).plate(x + q, 0.8, -0.1115, 0.055, 14); }
  m.style(L.paint, 0xe9ece6, 0.2).shade(1).front(x - 0.12, 0.44, x + 0.12, 0.56, -0.122); m.style(L.paint, 0x2f7f5a, 0.2).front(x - 0.1, 0.475, x + 0.1, 0.525, -0.1212);
}

export function postbox(m, lod) {
  m.age = 0.35;
  m.style(L.concrete, 0xa5a196).box(-0.3, -0.05, -0.25, 0.3, 0.1, 0.25, S.bottom);
  m.style(L.paint, 0xc4171e, 0.5).shade(0.95, 0.8);
  if (m.plain || (lod && !m.paired)) { // two stand in the whole town: the close one serves at the swap too
    m.box(-0.12, 0.1, -0.1, 0.12, 0.62, 0.1, S.bottom);
    m.box(-0.27, 0.62, -0.22, 0.27, 1.32, 0.22, S.front);
    m.picture(rects.postbox, -0.27, 0.62, 0.27, 1.32, 0.22);
    m.style(L.paint, 0xc4171e, 0.5).box(-0.29, 1.32, -0.24, 0.29, 1.37, 0.27); return;
  }
  const red = () => m.style(L.paint, 0xc4171e, 0.62).shade(1, 0.9);
  // Post on a bolted foot, rounded body, lid that sheds the rain.
  red(); soft(m, -0.17, 0.1, -0.15, 0.17, 0.125, 0.15, 0.006, { skip: S.bottom }); loft(m, 0, 0, [[0.12, 0.1, 0.085, 0.02], [0.62, 0.1, 0.085, 0.02]], { cap: false });
  m.style(L.paint, 0x8f9496, 0.7); for (const a of [-0.14, 0.14]) for (const b of [-0.12, 0.12]) m.cylinder(a, 0.125, b, 0.013, 0.14, 0.012, 6);
  red(); loft(m, 0, 0, [[0.62, 0.225, 0.175, 0.04], [0.645, 0.262, 0.212, 0.05], [1.29, 0.262, 0.212, 0.05]], { cap: false }); m.shade(0.4).bottom(-0.23, -0.18, 0.23, 0.18, 0.622);
  red(); loft(m, 0, 0.012, [[1.285, 0.278, 0.24, 0.055], [1.315, 0.28, 0.242, 0.055], [1.345, 0.262, 0.222, 0.055], [1.362, 0.17, 0.14, 0.05]]);
  // Two mouths under a hood, the door with its mark, frame and lock.
  m.style(L.paint, 0xb3b8ba, 0.75).shade(1); soft(m, -0.215, 1.135, 0.208, 0.215, 1.235, 0.226, 0.007, { skip: S.back });
  for (const a of [-0.103, 0.103]) { m.style(L.paint, 0x0c0d0e).shade(0.35).front(a - 0.088, 1.165, a + 0.088, 1.203, 0.2265); m.style(L.paint, 0x8c9193, 0.7).shade(0.8, 0.5).face([a - 0.086, 1.172, 0.2272], [a + 0.086, 1.172, 0.2272], [a + 0.086, 1.202, 0.236], [a - 0.086, 1.202, 0.236]); }
  red(); m.face([-0.235, 1.236, 0.25], [0.235, 1.236, 0.25], [0.235, 1.27, 0.212], [-0.235, 1.27, 0.212]); m.shade(0.45).face([0.235, 1.235, 0.25], [-0.235, 1.235, 0.25], [-0.235, 1.235, 0.21], [0.235, 1.235, 0.21]);
  red(); soft(m, -0.215, 0.7, 0.208, 0.215, 1.095, 0.222, 0.006, { skip: S.back });
  const [u0, v0, u1, v1] = rects.postbox; m.picture([u0 + (u1 - u0) * 0.27, v0 + (v1 - v0) * 0.23, u0 + (u1 - u0) * 0.73, v0 + (v1 - v0) * 0.57], -0.115, 0.83, 0.115, 1.03, 0.2228);
  m.style(L.paint, 0x9ca1a3, 0.8); drum(m, 0.18, 0.9, [[0.014, 0.222], [0.014, 0.23], [0.009, 0.233]], 10); m.style(L.paint, 0x8e1116, 0.5); for (const h of [0.76, 1.03]) m.box(-0.228, h, 0.205, -0.21, h + 0.05, 0.226, S.back);
}

// Convex mirror on a post, orange as they all are.
export function curveMirror(m, lod, { h = 2.7, twin = false } = {}) {
  m.age = 0.45;
  m.style(L.paint, 0xd9641c, 0.4).cylinder(0, -0.4, 0, 0.045, h + 0.5, 0.045, lod ? 5 : 9);
  if (twin) m.box(-0.45, h - 0.03, -0.03, 0.45, h + 0.03, 0.03);
  for (const yaw of twin ? [-0.6, 0.6] : [0]) {
    m.push(Math.sign(yaw) * 0.42, h, 0, yaw).pitch(-0.12);
    m.style(L.paint, 0xd9641c, 0.4);
    const n = lod > 1 ? 10 : 16;
    if (lod) { m.plate(0, 0, 0.11, 0.42, n); if (m.paired) { m.box(-0.42, 0.36, 0.06, 0.42, 0.40, 0.26); m.push(0, 0, 0.09, Math.PI).ball(0, 0, 0, 0.42, 0.42, 0.06, 10, 3); m.pop(); } } else { m.ring(0, 0, 0.1, 0.4, 0.028, 24, 6); m.push(0, 0, 0.07, Math.PI).ball(0, 0, 0, 0.4, 0.4, 0.05, 16, 6); m.pop(); m.box(-0.42, 0.36, 0.06, 0.42, 0.40, 0.26); m.box(-0.03, -0.1, 0, 0.03, 0.1, 0.08); }
    m.style(L.paint, 0xe9eef0, 0.99);
    if (m.paired) m.ball(0, 0, 0.09, 0.385, 0.385, 0.07, 14, 6); else if (lod) m.plate(0, 0, 0.12, 0.37, n);
    else m.ball(0, 0, 0.09, 0.375, 0.375, 0.07, 20, 8);
    m.pop();
  }
}

// What a sign shows from behind: galvanised sheet with a rolled rim, held to the post by
// two rails with clamps. Drawn facing +z, the sheet 0.04 behind the post's middle.
function signBack(m, lod, shape, h, size, half, tint) {
  const z = -0.04, mid = h + size / 2, r = size / 2, dark = 0x4c5254, W = size * 0.62, top = h + size * 0.95;
  const sheet = (k, z) => {
    if (shape === 'disc') m.plate(0, mid, z, r * k, lod ? 10 : 22);
    else if (shape === 'stop') { const c = h + size * 0.63, f = (x, y) => [x * k, c + (y - c) * k, z]; m.triangle(f(W, top), f(-W, top), f(0, h)); }
    else m.front(-half * k, mid - r * k, half * k, mid + r * k, z);
  };
  if (lod < 2) { m.style(L.paint, dark, 0.3).shade(0.8); sheet(1, z); }
  m.style(L.paint, tint, 0.42).shade(0.95, 0.8); sheet(lod < 2 ? 0.93 : 1, z + (lod ? 0.006 : 0.003));
  if (!lod) {
    m.style(L.paint, 0x9aa0a1, 0.5);
    if (shape === 'disc') m.ring(0, mid, z, r, 0.009, 22, 4);
    else { const c = shape === 'stop' ? [[-W, top, z], [0, h, z], [W, top, z]] : [[-half, mid - r, z], [half, mid - r, z], [half, mid + r, z], [-half, mid + r, z]]; c.forEach((q, i) => m.tube(q, c[(i + 1) % c.length], 0.008, 4)); }
  }
  for (const t of shape === 'stop' ? [0.62, 0.86] : [0.26, 0.74]) {
    const y = h + size * t, wide = 0.86 * (shape === 'disc' ? Math.sqrt(Math.max(0, r * r - (y - mid) ** 2)) : shape === 'stop' ? (W * (y - h)) / (top - h) : half);
    m.style(L.paint, 0x6a7072, 0.4).shade(0.9, 0.7);
    if (lod > 1) { m.front(-wide, y - 0.02, wide, y + 0.02, z + 0.015); continue; }
    m.box(-wide, y - 0.018, z, wide, y + 0.018, z + 0.014, S.back);
    // Clamp round the post, with its two bolts.
    if (!lod) { m.style(L.paint, 0xa9afb0, 0.5).box(-0.052, y - 0.022, z + 0.012, 0.052, y + 0.022, 0.038, S.back); m.style(L.paint, 0x5a5f60, 0.4); for (const x of [-0.043, 0.043]) m.box(x - 0.007, y - 0.007, 0.036, x + 0.007, y + 0.007, 0.05, S.back); }
  }
  m.shade(0.95);
}

// Traffic sign on a steel post: disc, triangle or plate from the atlas.
const signWidth = (skin, size) => { const q = signItems.find((it) => it.name === skin); return (size * q.w) / q.h / 2; };
export function roadSign(m, lod, { skin, shape = 'disc', h = 2.3, size = 0.6, under = null, back = 0x747b7f, two = false } = {}) {
  m.age = 0.3;
  if (lampsOnAll()) m.beads = 1;
  m.style(L.paint, 0xc4c7c5, 0.4).cylinder(0, -0.4, 0, 0.032, h + size, 0.032, lod ? 5 : 8);
  const r = m.plain ? m.rect(rects[skin]) : rects[skin], draw = (z) => {
    m.style(L.sign, 0xffffff, m.beads ?? 0).shade(1);
    if (shape === 'disc') m.plate(0, h + size / 2, z, size / 2, lod ? 10 : 22, rects[skin]);
    else if (shape === 'stop') {
      const { uo, vo } = m; m.uo = m.vo = 0; m.style(L.sign, 0xffffff, m.beads ?? 0);
      const w = size * 0.62, i = m.vertex(-w, h + size * 0.95, z, 0, 0, 1, r[0], r[3]); m.vertex(0, h, z, 0, 0, 1, (r[0] + r[2]) / 2, r[1]); m.vertex(w, h + size * 0.95, z, 0, 0, 1, r[2], r[3]); m.tri(i, i + 1, i + 2); m.uo = uo; m.vo = vo;
    } else { const w = signWidth(skin, size); m.picture(rects[skin], -w, h, w, h + size, z); }
  };
  draw(0.045);
  m.push(0, 0, 0, Math.PI);
  if (two) draw(0.045);
  else signBack(m, lod, shape, h, size, shape === 'plate' ? signWidth(skin, size) : 0, back);
  m.pop();
  if (under) { const q = rects[under]; m.picture(q, -0.3, h - 0.32, 0.3, h - 0.06, 0.045); }
  m.beads = 0;
}

// Signal head on a mast arm reaching over the road along +z; faces both ways along x.
const UNLIT = [0x14352c, 0x40300f, 0x431512];
export function trafficLight(m, lod, { h = 5.4, reach = 4.2, state = 0 } = {}) {
  m.age = 0.35;
  m.style(L.paint, 0xb6bab8, 0.35).shade(0.95, 0.8);
  m.lathe(0, 0, [[0.12, -0.3], [0.085, h + 0.4]], lod ? 6 : 12);
  m.tube([0, h + 0.1, 0], [0, h + 0.22, reach + 0.7], 0.045, lod ? 4 : 8);
  if (!lod) { m.tube([0, h - 0.5, 0.06], [0, h + 0.12, 1.1], 0.025, 5); m.box(-0.18, 1.0, 0.1, 0.18, 1.5, 0.32); }
  const lamps = [[0x1fd09a, 0], [0xf2b01e, 1], [0xe8281c, 2]];
  for (const face of [1, -1]) {
    m.push(face * 0.1, h + 0.12, reach, (face * Math.PI) / 2);
    m.style(L.paint, 0x8f9796, 0.3).box(-0.62, -0.2, -0.05, 0.62, 0.2, 0.12, S.back);
    for (const [tint, i] of lamps) {
      const x = -0.4 + i * 0.4, on = i === state;
      m.style(L.plaster, on ? tint : UNLIT[i], 0.6, on ? 3.6 : 0).shade(on ? 1 : 0.6).plate(x, 0, 0.125, 0.145, lod ? 8 : 16);
      if (!lod) { m.style(L.paint, 0x3a3f3e).shade(0.6); const n = 8; for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI, b = ((k + 1) / n) * Math.PI, q = 0.165; const A = [x + Math.cos(a) * q, Math.sin(a) * q, 0.12], B = [x + Math.cos(b) * q, Math.sin(b) * q, 0.12]; m.face(A, B, [B[0], B[1], 0.34], [A[0], A[1], 0.34]); m.face(B, A, [A[0], A[1], 0.34], [B[0], B[1], 0.34]); } }
    }
    m.pop();
  }
  // Pedestrian heads lower down.
  if (!lod) for (const yaw of [0, Math.PI]) { m.push(0.16, 2.6, 0, yaw); m.style(L.paint, 0x8f9796, 0.3).box(-0.17, -0.02, 0.05, 0.17, 0.62, 0.25); m.style(L.plaster, state === 0 ? 0xe8281c : UNLIT[2], 0.5, state === 0 ? 2.2 : 0).front(-0.11, 0.33, 0.11, 0.55, 0.255); m.style(L.plaster, state === 0 ? UNLIT[0] : 0x1fd09a, 0.5, state === 0 ? 0 : 2.2).front(-0.11, 0.05, 0.11, 0.27, 0.255); m.pop(); }
}

export function busStop(m, lod) {
  m.age = 0.4;
  m.style(L.concrete, 0xa7a398).cylinder(0, 0, 0, 0.26, 0.14, 0.22, lod ? 6 : 12);
  m.style(L.paint, 0xd8d5ca, 0.3).cylinder(0, 0.14, 0, 0.028, 1.35, 0.028, 7);
  m.board(rects.busStop, -0.24, 1.1, 0.24, 1.95, 0.02, 0.03);
}

// Timber shelter with a bench and sheet-metal roof, open to the road.
export function busShelter(m, lod) {
  m.age = 0.75;
  if (!lod) { shelterNear(m); return; }
  m.style(L.concrete, 0xaaa69a).box(-1.9, -0.3, -1.7, 1.9, 0.12, 0.15, S.bottom);
  m.style(L.lap, 0x7a6c5c).shade(0.75, 0.7);
  m.front(-1.75, 0.12, 1.75, 2.25, -1.5); m.back(-1.75, 0.12, 1.75, 2.35, -1.56);
  for (const s of [-1, 1]) { m.right(-1.56, 0.12, -0.3, 2.3, s * 1.75 + 0.03); m.left(-1.56, 0.12, -0.3, 2.3, s * 1.75 - 0.03); }
  m.style(L.wood, 0x5d4a3a).shade(0.85);
  for (const x of [-1.78, 1.70]) for (const z of [-1.58, -0.32]) m.box(x, 0.12, z, x + 0.09, 2.36, z + 0.09);
  m.box(-1.9, 2.3, -0.34, 1.9, 2.42, -0.22);
  m.style(L.corr, 0x7a5a4a).shade(1);
  m.face([-2.05, 2.36, 0.25], [2.05, 2.36, 0.25], [2.05, 2.66, -1.85], [-2.05, 2.66, -1.85]);
  m.style(L.vboard, 0x6d5c4b).shade(0.4).face([2.05, 2.32, 0.25], [-2.05, 2.32, 0.25], [-2.05, 2.62, -1.85], [2.05, 2.62, -1.85]);
  m.style(L.wood, 0x5d4a3a).box(-2.05, 2.28, 0.2, 2.05, 2.38, 0.26);
  m.style(L.wood, 0x9b7a55).box(-1.6, 0.52, -1.46, 1.6, 0.57, -1.06);
}

function shelterNear(m) {
  const wood = (ao = 0.9, low = ao * 0.8) => m.style(L.wood, 0x6d5846, 0.05).shade(ao, low), { uo } = m;
  m.style(L.concrete, 0xaaa69a).shade(0.95, 0.75); soft(m, -1.9, -0.3, -1.7, 1.9, 0.12, 0.15, 0.018, { skip: S.bottom });
  // Boards lapping downwards, on both faces of the back and the two sides.
  const boards = (a, b, y0, y1, seed) => { const n = Math.round((y1 - y0) / 0.19); for (let i = 0; i < n; i++) { const y = y0 + ((y1 - y0) * i) / n, h = (y1 - y0) / n; m.uo = (i * 0.83 + seed) % 5; m.style(L.wood, [0x7a6550, 0x87705a, 0x6f5b49, 0x806a53][(i * 3 + seed) & 3], 0.04).shade(0.88, 0.62); strip(m, [[0, y - 0.004], [0.024, y - 0.004], [0.024, y + 0.012], [0.006, y + h + 0.004]], a, b, { r: 0.003, ends: 0 }); } m.uo = uo; };
  m.push(0, 0, -1.5); boards(-1.7, 1.7, 0.16, 2.28, 0); m.pop(); m.push(0, 0, -1.56, Math.PI); boards(-1.7, 1.7, 0.16, 2.34, 1); m.pop();
  for (const s of [-1, 1]) for (const f of [-1, 1]) { m.push(s * 1.745 + f * 0.012, 0, -0.9, (f * Math.PI) / 2); boards(-0.56, 0.56, 0.16, 2.24, 2 + s + f); m.pop(); }
  wood(); for (const x of [-1.79, 1.69]) for (const z of [-1.59, -0.36]) { soft(m, x, 0.15, z, x + 0.1, 2.34, z + 0.1, 0.008, { skip: S.top | S.bottom }); m.style(L.concrete, 0x9b978c).shade(0.8); soft(m, x - 0.03, 0.12, z - 0.03, x + 0.13, 0.17, z + 0.13, 0.01, { skip: S.bottom }); wood(); }
  soft(m, -1.95, 2.24, -0.36, 1.95, 2.36, -0.26, 0.008, { turn: true }); soft(m, -1.95, 2.4, -1.59, 1.95, 2.5, -1.49, 0.008, { turn: true }); for (const s of [-1, 1]) { soft(m, s * 1.74 - 0.045, 2.24, -1.7, s * 1.74 + 0.045, 2.33, -0.1, 0.007, { turn: true }); beam(m, [s * 1.3, 2.28, -0.31], [s * 1.7, 1.86, -0.31], 0.06, 0.07); }
  bar(m, -1.7, 1.2, -1.5, 1.7, 1.27, -1.455, 0.005);
  m.push(0, 2.29, -0.82); roof(m, 0, { w: 3.7, d: 1.5, pitch: 0.143, over: 0.32, verge: 0.2, type: 'shed', style: 'corr', tint: 0x7a5a4a, trim: 0x5d4a3a, soffit: 0x6d5c4b, gutter: 0x6a625a, rafters: true }); m.pop();
  // Bench of three planks on trestles.
  for (const z of [-1.47, -1.32, -1.17]) { m.uo = z * 3; m.style(L.wood, 0xa5835d, 0.12).shade(0.97, 0.7); soft(m, -1.6, 0.52, z, 1.6, 0.56, z + 0.135, 0.008, { turn: true }); } m.uo = uo;
  wood(0.75); for (const x of [-1.3, 0, 1.3]) { soft(m, x - 0.035, 0.44, -1.46, x + 0.035, 0.52, -1.06, 0.006, { turn: true }); for (const z of [-1.42, -1.16]) soft(m, x - 0.035, 0.12, z, x + 0.035, 0.45, z + 0.07, 0.006, { skip: S.top | S.bottom }); soft(m, x - 0.02, 0.2, -1.4, x + 0.02, 0.26, -1.1, 0.004, { turn: true }); }
  // Notices under a strip of wood, the times on enamelled tin, a can for ends.
  for (const [rect, a, b, c, d] of [[rects.posterFes, -1.2, 1.32, -0.76, 1.95], [rects.posterSafe, 0.5, 1.32, 0.94, 1.95]]) { m.style(L.wood, 0xa98b62, 0.1).shade(0.9); soft(m, a - 0.04, b - 0.04, -1.475, c + 0.04, d + 0.04, -1.45, 0.005, { skip: S.back }); m.picture(rect, a, b, c, d, -1.4485); }
  m.style(L.paint, 0xa33a2c, 0.45).shade(0.95, 0.7).lathe(1.35, -0.55, [[0.1, 0.12], [0.115, 0.15], [0.115, 0.5], [0.12, 0.505], [0.12, 0.52], [0.108, 0.522], [0.1, 0.46]], 16, false); m.style(L.dirt, 0x8f8778).shade(0.5).disc(1.35, 0.46, -0.55, 0.102, 14);
}

export function noticeBoard(m, lod) {
  m.age = 0.6;
  if (lod) {
    m.style(L.wood, 0x6d5138).shade(0.9);
    for (const x of [-0.95, 0.88]) m.box(x, -0.3, -0.05, x + 0.07, 2.0, 0.05);
    m.box(-0.95, 0.85, -0.045, 0.95, 1.95, 0.03, S.front); m.picture(rects.notice, -0.88, 0.9, 0.88, 1.9, 0.035);
    m.style(L.seam, 0x5a6a62); m.face([-1.1, 2.0, 0.3], [1.1, 2.0, 0.3], [1.1, 2.14, 0], [-1.1, 2.14, 0]); m.face([1.1, 2.0, -0.3], [-1.1, 2.0, -0.3], [-1.1, 2.14, 0], [1.1, 2.14, 0]); m.style(L.wood, 0x57412e).shade(0.45).bottom(-1.1, -0.3, 1.1, 0.3, 1.99);
    return;
  }
  const wood = (ao = 0.92) => m.style(L.wood, 0x745840, 0.08).shade(ao, ao * 0.8);
  for (const x of [-0.955, 0.875]) { m.style(L.concrete, 0x9b978c).shade(0.85, 0.6); soft(m, x - 0.05, -0.3, -0.09, x + 0.13, 0.06, 0.09, 0.012, { skip: S.bottom }); wood(); soft(m, x, 0.05, -0.045, x + 0.08, 2.02, 0.045, 0.008, { skip: S.bottom | S.top }); }
  wood(0.7); m.back(-0.88, 0.88, 0.88, 1.95, -0.03); wood(); for (const [a, b] of [[0.82, 0.9], [1.9, 1.97]]) soft(m, -0.875, a, -0.04, 0.875, b, 0.055, 0.007, { turn: true, skip: S.left | S.right }); for (const x of [-0.876, 0.836]) bar(m, x, 0.9, -0.02, x + 0.04, 1.9, 0.05, 0.005);
  m.picture(rects.notice, -0.84, 0.9, 0.84, 1.9, 0.006); wood(); bar(m, -0.92, 0.77, 0.0, 0.92, 0.8, 0.1, 0.005, 3); m.box(-0.92, 0.77, 0.0, 0.92, 0.8, 0.0, S.front);
  m.push(0, 2.02, 0); roof(m, 0, { w: 1.9, d: 0.2, pitch: 0.46, over: 0.24, verge: 0.16, type: 'gable', style: 'seam', tint: 0x5a6a62, trim: 0x57412e, soffit: 0x57412e, gutter: null, rafters: false }); m.pop();
}

// Banner on a pole, one side attached.
export function nobori(m, lod, { skin = 'noboriSashimi', lean = 0.12 } = {}) {
  if (m.plain) { m.style(L.paint, 0xe9e9e4).tube([0, 0, 0], [0, 2.75, 0], 0.02, 3); m.shade(1).picture(rects[skin], 0.02, 0.72, 0.62, 2.67, 0.02); m.push(0, 0, 0, Math.PI).picture(rects[skin], -0.62, 0.72, -0.02, 2.67, -0.015); m.pop(); return; }
  m.style(L.concrete, 0x9b978c); if (lod) m.box(-0.17, 0, -0.17, 0.17, 0.12, 0.17, S.bottom); else soft(m, -0.17, 0, -0.17, 0.17, 0.12, 0.17, 0.016, { skip: S.bottom });
  m.style(L.paint, 0xe9e9e4, 0.3); m.tube([0, 0.1, 0], [0, 2.75, 0], 0.013, lod ? 5 : 9); m.tube([0, 2.7, 0], [0.62, 2.7, 0], 0.009, lod ? 4 : 7);
  if (!lod) { m.lathe(0, 0, [[0.024, 0.11], [0.024, 0.2], [0.016, 0.205]], 10, false); m.ball(0, 2.755, 0, 0.017, 0.017, 0.017, 8, 5); m.ball(0.62, 2.7, 0, 0.012, 0.012, 0.012, 7, 4); m.style(L.fabric, 0xeeeae0).shade(0.9); for (let i = 0; i < 5; i++) { const y = 0.8 + i * 0.44; m.lathe(0, 0, [[0.017, y], [0.018, y + 0.004], [0.018, y + 0.046], [0.017, y + 0.05]], 8, false); m.box(0.012, y, -0.002, 0.036, y + 0.05, 0.002); } for (let i = 0; i < 3; i++) m.box(0.12 + i * 0.19, 2.665, -0.011, 0.16 + i * 0.19, 2.712, 0.011); }
  // The wind lifts the loose edge, more towards the foot.
  m.style(L.sign); const loose = (u, v) => { const y = 0.72 + 1.95 * v; return [0.02 + 0.6 * u - 0.02 * u * (1 - v), y, u * (lean * Math.sin(y * 2.4) * 0.5 + 0.03 * Math.sin(u * 5 + y * 3.3) + 0.03 * (1 - v))]; };
  drape(m, lod ? 2 : 6, lod ? 5 : 14, loose, 1, 1, { rect: rects[skin], inner: 0.7 });
}

// Garden or yard wall along x from x0 to x1, its face at z = 0, body behind.
export function blockWall(m, lod, x0, x1, { h = 1.5, base = -0.4, kind = 'block', tint = 0xb3b0a6, thick = 0.12, y0 = 0 } = {}) {
  m.age = 0.75;
  const layer = { block: L.block, plaster: L.plaster, stone: L.stone, concrete: L.concrete }[kind];
  m.style(layer, tint).shade(0.95, 0.72);
  m.box(x0, y0 + base, -thick, x1, y0 + h, 0, S.bottom);
  if (kind === 'block' && !lod) { capped(m, x0, x1, y0 + h, thick); return; }
  if (kind === 'block' && lod < 2) {
    m.style(L.concrete, 0xb7b3a8).box(x0 - 0.02, y0 + h, -thick - 0.02, x1 + 0.02, y0 + h + 0.06, 0.02, S.bottom);
  }
}

// Top of a block wall close up: weathered cap stones with open joints and a drip, now and
// then a pierced block with the light coming through.
function capped(m, x0, x1, y, thick) {
  const n = Math.max(1, Math.round((x1 - x0 + 0.04) / 0.4)), w = (x1 - x0 + 0.04) / n, { uo } = m;
  for (let i = 0; i < n; i++) { const a = x0 - 0.02 + i * w; m.uo = i * 0.43; m.style(L.concrete, i % 3 ? 0xb7b3a8 : 0xaba79c).shade(1, 0.5); strip(m, [[-thick - 0.02, y + 0.045], [-thick - 0.025, y], [-thick, y - 0.004], [0, y - 0.004], [0.025, y], [0.02, y + 0.045], [-thick / 2, y + 0.07], [-thick - 0.02, y + 0.045]], a + 0.003, a + w - 0.003, { r: 0.007 }); }
  m.uo = uo;
  for (let x = x0 + 1.0; x < x1 - 0.3; x += 2.4) for (const f of [0, 1]) {
    m.push(x + 0.2, y - 0.295, f ? -thick : 0, f * Math.PI);
    m.style(L.concrete, 0xb0aca1).shade(0.95, 0.75); for (const [a, b] of [[-0.095, -0.075], [0.075, 0.095]]) bar(m, -0.195, a, 0, 0.195, b, 0.008, 0.003, 3); for (const q of [-0.195, -0.01, 0.175]) bar(m, q, -0.075, 0, q + 0.02, 0.075, 0.008, 0.003);
    for (const c of [-0.0925, 0.0925]) { m.style(L.paint, 0x2b2a26).shade(0.35).front(c - 0.083, -0.076, c + 0.083, 0.076, 0.0015); m.style(L.concrete, 0xb0aca1).shade(0.8); for (const turn of [0.75, -0.75]) { m.push(c, 0, 0).roll(turn); bar(m, -0.105, -0.011, 0, 0.105, 0.011, 0.006, 0.003); m.pop(); } drum(m, c, 0, [[0.036, 0.001], [0.036, 0.006], [0.03, 0.009]], 12); }
    m.pop();
  }
}

// Wall of white plaster under its own little tiled roof, for temples and old houses.
export function tiledWall(m, lod, x0, x1, { h = 1.9, base = -0.5 } = {}) {
  m.age = 0.6;
  if (!lod) {
    const n = Math.max(1, Math.round((x1 - x0) / 1.9));
    m.style(L.stone, 0x9a958a).shade(0.85, 0.7).box(x0, base, -0.32, x1, 0.33, 0.04, S.bottom | S.top); m.style(L.granite, 0xa9a598).shade(0.95, 0.7); for (const [z, yaw] of [[0.055, 0], [-0.335, Math.PI]]) { m.push((x0 + x1) / 2, 0, z, yaw); strip(m, [[-0.06, 0.29], [0, 0.29], [0, 0.345], [-0.09, 0.37]], (x0 - x1) / 2, (x1 - x0) / 2, { r: 0.012 }); m.pop(); }
    m.style(L.plaster, 0xe6decb).shade(0.8, 0.9).box(x0, 0.35, -0.26, x1, h, -0.02, S.bottom | S.top);
    m.style(L.wood, 0x54412f, 0.05).shade(0.9, 0.75); for (let i = 0; i <= n; i++) { const x = x0 + 0.06 + ((x1 - x0 - 0.12) * i) / n; soft(m, x - 0.06, 0.33, -0.285, x + 0.06, h, 0.005, 0.008, { skip: S.top | S.bottom }); }
    for (const [a, b] of [[0.36, 0.44], [h - 0.11, h]]) soft(m, x0 + 0.02, a, -0.272, x1 - 0.02, b, -0.008, 0.006, { turn: true });
    m.push((x0 + x1) / 2, h + 0.03, -0.14); roof(m, 0, { w: x1 - x0, d: 0.28, pitch: 0.6, over: 0.3, verge: 0.12, type: 'gable', style: 'kawara', tint: 0x565c62, trim: 0x5a4836, soffit: 0x5a4836, gutter: null, rafters: true, big: 0.7, thick: 0.13 }); m.pop();
    return;
  }
  m.style(L.plaster, 0xe6decb).shade(0.8, 0.9).box(x0, 0.35, -0.26, x1, h, -0.02, S.bottom | S.top);
  for (let x = x0; x <= x1 + 0.01; x += Math.max(1.8, (x1 - x0) / Math.max(1, Math.round((x1 - x0) / 1.9)))) { m.style(L.wood, 0x4a3a2d).box(x - 0.05, 0.35, -0.28, x + 0.05, h, 0.0, S.bottom | S.top); }
  m.style(L.kawara, 0x5b6167).shade(1);
  m.face([x0 - 0.1, h - 0.03, 0.3], [x1 + 0.1, h - 0.03, 0.3], [x1 + 0.1, h + 0.24, -0.14], [x0 - 0.1, h + 0.24, -0.14]);
  m.face([x1 + 0.1, h - 0.03, -0.58], [x0 - 0.1, h - 0.03, -0.58], [x0 - 0.1, h + 0.24, -0.14], [x1 + 0.1, h + 0.24, -0.14]);
  m.box(x0 - 0.1, h + 0.2, -0.22, x1 + 0.1, h + 0.36, -0.06, S.bottom);
  m.style(L.wood, 0x5a4836).shade(0.5).bottom(x0 - 0.1, -0.58, x1 + 0.1, 0.3, h - 0.05);
  m.style(L.kawaraNear, 0x565c62).shade(0.7).front(x0 - 0.1, h - 0.09, x1 + 0.1, h - 0.02, 0.3);
}

export function bollard(m, lod, tint = 0xd8d4c8) { if (!lod) { m.style(L.paint, tint, 0.35).shade(0.95, 0.75).lathe(0, 0, [[0.06, -0.1], [0.06, 0.76], [0.055, 0.785], [0.035, 0.803], [0.002, 0.81]], 18, false); m.style(L.paint, 0xc1391f, 0.6).shade(0.95).lathe(0, 0, [[0.0605, 0.61], [0.063, 0.614], [0.063, 0.7], [0.0605, 0.704]], 18, false); m.style(L.concrete, 0x9b978c).shade(0.8).lathe(0, 0, [[0.1, -0.05], [0.095, 0.012], [0.062, 0.022]], 14, false); return; } m.style(L.paint, tint, 0.3).cylinder(0, -0.1, 0, 0.06, 0.8, 0.06, 5); m.style(L.paint, 0xc1391f, 0.5).cylinder(0, 0.62, 0, 0.063, 0.7, 0.063, 5, false); }

// Fire hydrant sign, hose cabinet: small red marks along the lanes.
export function hoseBox(m, lod = 0) {
  m.age = 0.5;
  if (lod > 1) { m.style(L.paint, 0xb3231b).box(-0.37, 0.35, -0.25, 0.37, 1.37, 0.02, S.back | S.bottom); return; }
  m.style(L.paint, 0xb3231b, 0.45); if (lod || m.plain) m.box(-0.35, 0.35, -0.25, 0.35, 1.35, 0.0); else { soft(m, -0.35, 0.35, -0.25, 0.35, 1.35, -0.012, 0.01); for (const [a, b] of [[-0.342, -0.003], [0.003, 0.342]]) soft(m, a, 0.365, -0.014, b, 1.335, 0.0, 0.006, { skip: S.back }); m.style(L.paint, 0xa9aeb0, 0.75); for (const a of [-0.03, 0.03]) { soft(m, a - 0.009, 0.76, 0, a + 0.009, 0.9, 0.02, 0.005, { skip: S.back }); } for (const a of [-0.35, 0.35]) for (const b of [0.5, 1.15]) m.cylinder(a, b, -0.004, 0.008, b + 0.08, 0.008, 6); }
  m.style(L.paint, 0x7f8484); for (const x of [-0.3, 0.25]) for (const z of [-0.22, -0.05]) m.box(x, 0, z, x + 0.05, 0.35, z + 0.05, S.top | S.bottom);
  m.style(L.paint, 0xf1efe6).front(-0.2, 0.95, 0.2, 1.05, 0.004); m.style(L.paint, 0xb3231b, 0.45); if (lod || m.plain) m.box(-0.39, 1.35, -0.28, 0.39, 1.39, 0.03); else soft(m, -0.39, 1.35, -0.28, 0.39, 1.39, 0.03, 0.012);
}
