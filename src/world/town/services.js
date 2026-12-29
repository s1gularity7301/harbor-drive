// Power and telephone poles with their wires, street lights, the signals at the
// crossing, road signs and mirrors.
import * as street from '../props/street.js';

import { serviceHead } from '../props/clutter.js';
import { L } from './mesher.js';
import { lampsOnAll } from './evening.js';

export function layServices(town, { world, placement, wires, loose }) {
  const { beside, local, add, post, lanes, eaves, random: r } = town;
  const poles = { L: [], R: [], back: [] };

  const blocked = (side, s, gap = 0.6) => lanes.some((q) => q.side === side && Math.abs(q.s - s) < q.width / 2 + gap) || town.keep.some((q) => q.side === side && Math.abs(q.s - s) < q.width / 2);
  function plant(list, s, side, d, opts) {
    let at = s;
    for (const shift of [0, 1.6, -1.6, 3, -3, 4.5, -4.5]) if (!blocked(side, s + shift)) { at = s + shift; break; }
    const f = beside(at, side, d), y = town.h(f.x, f.z), cell = town.cellAt(f.x, f.z);
    let points;
    for (const [m, lod] of cell.levels) { m.push(f.x, y, f.z, f.yaw); points = street.pole(m, lod, opts); m.pop(); }
    const tall = opts.h ?? 11.5;
    cell.proxy.push(f.x, y, f.z, f.yaw); cell.proxy.box(-0.14, 0, -0.14, 0.14, tall, 0.14, 8); if (opts.transformer) cell.proxy.box(-0.7, tall - 3.8, -0.25, 0.7, tall - 2.8, 0.25); cell.proxy.pop();
    post(f.x, f.z, 0.17, 6);
    loose.clear(f.x, f.z, 0.3);
    placement.claim({ x: f.x, z: f.z, hx: 0.3, hz: 0.3, yaw: 0, kind: 'pole' });
    const pole = { ...points, s: at, x: f.x, z: f.z, y, side, d, tall, right: [Math.cos(f.yaw), -Math.sin(f.yaw)] };
    list.push(pole);
    placement.spots.push({ kind: 'perch', x: f.x, y: y + tall - 0.28, z: f.z, yaw: f.yaw });
    return pole;
  }

  // The wires of two neighbouring poles, matched by height.
  function link(a, b, { high = true, low = true, com = true, slack = 1 } = {}) {
    const len = Math.hypot(a.x - b.x, a.z - b.z), sag = (len / 30) ** 2 * slack;
    if (high) a.high.forEach((p, i) => wires.span(p, b.high[i], 0.42 * sag, 0.011));
    if (low) a.low.forEach((p, i) => wires.span(p, b.low[i], 0.55 * sag + i * 0.03, 0.013));
    if (com) { wires.bundle(a.com[0], b.com[0], 0.62 * sag); wires.span(a.com[1], b.com[1], 0.78 * sag, 0.012); }
  }

  const ADS = [null, 'poleAdA', null, 'poleAdB', null];
  let n = 0;
  const line = (list, side, from, to, gap, d) => {
    for (let s = from; s <= to; s += gap + r.range(-2, 2)) {
      plant(list, s, side, typeof d === 'function' ? d(s) : d, { h: r.range(11, 12.2), transformer: n % 4 === 1 ? (n % 8 === 1 ? 2 : 1) : 0, lamp: n % 2 === 0 || lampsOnAll(), ad: ADS[n % ADS.length], random: r });
      n++;
    }
  };
  line(poles.L, 'L', -92, 786, 30.5, 0.95);
  line(poles.L, 'L', 812, 1318, 27.5, (s) => (s < 880 ? 1.5 : 0.72));
  for (let i = 1; i < poles.L.length; i++) link(poles.L[i - 1], poles.L[i]);

  // Shorter poles across the street carry wires over the road.
  for (const s of [826, 893, 938, 1003, 1052, 1104, 1158]) plant(poles.R, s, 'R', s < 960 && s > 880 ? 1.7 : 0.72, { h: r.range(9.2, 10), lamp: s % 2 === 0 || lampsOnAll(), ad: s === 938 ? 'poleAdA' : null, random: r });
  for (const p of poles.R) {
    const q = poles.L.reduce((a, b) => (Math.hypot(a.x - p.x, a.z - p.z) < Math.hypot(b.x - p.x, b.z - p.z) ? a : b));
    link(p, q, { high: true, slack: 1.5 });
  }
  for (let i = 1; i < poles.R.length; i++) if (poles.R[i].s - poles.R[i - 1].s < 55) link(poles.R[i - 1], poles.R[i], { high: false });

  // Harbour side streets: poles along the back lane, tied to the front line.
  for (let s = -70; s < 716; s += r.range(38, 52)) {
    const f = beside(s, 'L', 17.9);
    if (blocked('L', s, 0.8) || !placement.isFree(f.x, f.z, 0.1)) { s -= 34; if ((s += 3) > 716) break; continue; }
    plant(poles.back, s, 'L', 17.9, { h: r.range(8.6, 9.6), lamp: r.chance(0.5), random: r });
  }
  for (let i = 1; i < poles.back.length; i++) if (poles.back[i].s - poles.back[i - 1].s < 75) link(poles.back[i - 1], poles.back[i], { high: false });
  poles.back.forEach((p, i) => { if (i % 2 === 0) { const q = poles.L.reduce((a, b) => (Math.abs(a.s - p.s) < Math.abs(b.s - p.s) ? a : b)); link(p, q, { high: false, com: true }); } });

  // Service drops: each house to its nearest pole.
  const all = [...poles.L, ...poles.R, ...poles.back];
  for (const e of eaves) {
    let best = null, reach = 24;
    for (const p of all) { const d = Math.hypot(p.x - e.x, p.z - e.z); if (d < reach && (p.drops ?? 0) < 6) { reach = d; best = p; } }
    if (!best) continue;
    best.drops = (best.drops ?? 0) + 1;
    wires.span(best.low[best.drops % 3], [e.x, e.y + 0.02, e.z], 0.02 * reach, 0.010);
    if (best.drops % 2) wires.span(best.com[0], [e.x, e.y - 0.05, e.z], 0.026 * reach, 0.008);
    const near = e.plain ? null : e.cell.near;
    if (!near) continue;
    const { far } = e.cell; far.push(...e.frame).move(e.lx, 0, 0); serviceHead(far, 1, e.ly, e.foot, !!e.eave); far.pop();
    near.push(...e.frame).move(e.lx, 0, 0);
    if (e.eave) { // along the soffit to the wall first
      near.style(L.ceramic, 0xf0ede2, 0.7).cylinder(0, e.ly - 0.05, e.lz, 0.03, e.ly + 0.05, 0.03, 7);
      near.style(L.paint, 0x1d1f21, 0.2).path([[0, e.ly, e.lz], [0, e.ly - 0.17, e.lz + 0.03], [0, e.ly - 0.14, e.lz - 0.12], [0, e.ly + 0.02, 0.1], [0.03, e.ly - 0.1, 0.03]], 0.010, 5);
      serviceHead(near, 0, e.ly - 0.12, e.foot, true);
    } else serviceHead(near, 0, e.ly, e.foot);
    near.pop();
  }

  // Signals at the village crossing, one mast each side.
  for (const [s, side] of [[896.2, 'L'], [907.8, 'R']]) {
    const f = beside(s, side, 0.85), y = town.h(f.x, f.z), cell = town.cellAt(f.x, f.z);
    for (const [m, lod] of cell.levels) { m.push(f.x, y, f.z, f.yaw); street.trafficLight(m, lod, { reach: 3.4 }); m.pop(); }
    cell.proxy.push(f.x, y, f.z, f.yaw); cell.proxy.box(-0.1, 0, -0.1, 0.1, 5.7, 0.1); cell.proxy.box(-0.12, 5.3, 2.8, 0.12, 5.75, 4.1); cell.proxy.pop();
    post(f.x, f.z, 0.15, 5);
  }

  // Signs face the traffic: on the left for drivers going round, turned about for the others.
  const sign = (s, side, opts, d = 0.7) => { const f = beside(s, side, d), out = { ...f, yaw: f.tangentYaw + (side === 'L' ? Math.PI : 0) }; if (blocked(side, s)) return; add(out, 0, 0, (m, lod) => street.roadSign(m, lod, opts)); post(f.x, f.z, 0.06, 2.6); };
  sign(22, 'L', { skin: 'rs40' }); sign(188, 'L', { skin: 'rsCross', size: 0.66 }); sign(486, 'L', { skin: 'rsCross', size: 0.66 }); sign(330, 'L', { skin: 'rsNoPark' });
  sign(742, 'L', { skin: 'rsGuide', shape: 'plate', h: 2.7, size: 1.15 }, 1.0); sign(792, 'L', { skin: 'rs40' });
  sign(866, 'L', { skin: 'rsSchool', size: 0.68 }); sign(884, 'L', { skin: 'rsCross', size: 0.66 }); sign(1088, 'L', { skin: 'rsCross', size: 0.66 }); sign(1236, 'L', { skin: 'rs40' });
  sign(1000, 'R', { skin: 'rsSchool', size: 0.68 }); sign(925, 'R', { skin: 'rsCross', size: 0.66 }); sign(1130, 'R', { skin: 'rsCross', size: 0.66 }); sign(1188, 'R', { skin: 'rsTown', shape: 'plate', h: 2.2, size: 0.5 });
  // Mirrors where lanes meet a bend.
  for (const [s, side, yaw] of [[846, 'R', 0], [958, 'L', 0], [1020, 'R', 0], [1206, 'L', 0], [560, 'L', 0]]) {
    const f = beside(s, side, 0.8);
    if (blocked(side, s)) continue;
    add(f, 0, 0, (m, lod) => street.curveMirror(m, lod, { h: 2.6, twin: true }), { yaw });
    post(f.x, f.z, 0.08, 3);
  }
  for (const [s, side, d] of [[846, 'L', 2.4], [430, 'L', 2.8]]) { const f = beside(s, side, d); add(f, 0, 0, (m, lod) => street.postbox(m, lod)); post(f.x, f.z, 0.28, 1.4); }
  void local; void world;
  return { poles: all.length };
}
