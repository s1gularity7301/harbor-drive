// The town behind the fronts: back lanes, second and third rows, and houses on
// stone terraces up the lower hill, placed wherever the ground is free.
import { L } from './mesher.js';
import { planHouse } from './houses.js';
import { gasBottles, shrub, wheelieBin } from '../props/clutter.js';
import { blockWall, hoseBox, roadSign, curveMirror } from '../props/street.js';
import { rects } from './signs.js';

export function layInfill(town, { world, placement }) {
  const { g, h, beside, local, put, add, free, random: r, lanes, spot } = town;
  let count = 0;

  // Lane parallel to the road at distance d, wherever nothing stands in its way.
  function backLane(side, s0, s1, d, width) {
    let run = [];
    const close = () => {
      if (run.length > 2) {
        const line = g.lane(town.cellAt, run, width, { layer: L.asphalt, tint: 0x62615f });
        placement.walkways.push({ points: line, width, kind: 'lane' });
        for (let i = 1; i < line.length; i++) { const a = line[i - 1], b = line[i]; placement.claim({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, hx: width / 2 + 0.2, hz: Math.hypot(b.x - a.x, b.z - a.z) / 2, yaw: Math.atan2(b.x - a.x, b.z - a.z), kind: 'lane' }); }
      }
      run = [];
    };
    for (let s = s0; s <= s1; s += 4) {
      const f = beside(s, side, d);
      // Lanes cross each other freely; only houses and yards block the way.
      if (lanes.some((q) => q.side === side && Math.abs(q.s - s) < q.width / 2 + 2.5) || free(f, -2.1, -width / 2 - 0.2, 2.1, width / 2 + 0.2)) run.push([f.x, f.z]);
      else close();
    }
    close();
  }

  function row(side, s0, s1, d, { w = [6, 9], deep = [7, 9.5], most = 1.2, jitter = 0.8, turn = 0, chance = 1, yard = 0, styles = null, plain = true } = {}) {
    let s = s0;
    while (s < s1) {
      const width = r.range(...w), depth = r.range(...deep), f = beside(s + width / 2, side, d + r.range(0, jitter));
      f.yaw += turn + r.range(-0.03, 0.03);
      if (turn) { const [x, z] = local(f, 0, depth / 2); f.x = x; f.z = z; }
      if (!r.chance(chance) || !free(f, -width / 2 - 0.35, -depth - 0.35, width / 2 + 0.35, Math.max(0.5, yard + 0.5), 2)) { s += 1.7; continue; }
      const spec = planHouse(town.nextSeed(), { w: width, d: depth, style: styles ? r.pick(styles) : undefined, floors: r.chance(0.72) ? 2 : 1 });
      spec.plain = plain;
      if (put(spec, f, { most, yard, near: false })) { count++; s += width + r.range(0.7, 1.6); } else s += 1.7;
    }
  }

  // Harbour: two lanes behind the front row, then the foot of the hill.
  backLane('L', -92, 716, 16.6, 2.4);
  row('L', -92, 716, 18.6, {});
  backLane('L', -92, 716, 29.6, 2.0);
  row('L', -92, 716, 31.4, { deep: [7, 9] });
  row('L', -92, 700, 48, { most: 3.4, yard: 1.6, jitter: 5, chance: 0.6 });
  row('L', -60, 690, 65, { most: 3.4, yard: 1.6, jitter: 7, chance: 0.3 });
  // Village, uphill: rows looking out over the roofs below.
  row('L', 800, 880, 22, { most: 3, yard: 1.2, jitter: 1.5, chance: 0.8, styles: ['minka', 'showa', 'tin'] });
  row('L', 884, 1290, 25.5, { most: 3.6, yard: 1.3, jitter: 1.5, chance: 0.8, styles: ['minka', 'showa', 'showa', 'tin', 'modern'] });
  row('L', 800, 1300, 40, { most: 3.4, yard: 1.3, jitter: 4, chance: 0.5 });
  row('L', 1040, 1250, 56, { most: 3.2, yard: 1.3, jitter: 5, chance: 0.35 });
  // Village, seaward: a lower row whose roofs sit under the eye.
  row('R', 800, 1190, 20.5, { most: 1.8, jitter: 1.5, chance: 0.75, styles: ['minka', 'showa', 'tin'] });
  row('R', 800, 960, 34, { most: 2.2, jitter: 4, chance: 0.6 });

  // Lanes get walls, bins, gas bottles, hose boxes, signs at their mouths.
  for (const q of lanes) {
    const f = beside(q.s, q.side, 0), half = q.width / 2;
    if (q.width > 2.9) continue;
    const harbour = q.side === 'L' && q.s < 780, out = harbour ? 3.35 : 0.9;
    if (r.chance(0.45)) { add(f, half + 0.12, -out, (m, lod) => roadSign(m, lod, { skin: 'rsStop', shape: 'stop', h: 2.05, size: 0.72 }), { yaw: Math.PI }); town.post(...local(f, half + 0.12, -out), 0.06, 2.8); }
    if (harbour && r.chance(0.2)) add(f, -half - 0.1, -out - 0.2, (m, lod) => curveMirror(m, lod, { h: 2.5 }), { yaw: 0.5 });
    if (r.chance(0.3)) add(f, half + 0.05, -11.5, (m, lod) => hoseBox(m, lod), { yaw: -Math.PI / 2 });
    for (let k = 0; k < 2; k++) if (r.chance(0.6)) { const e = r.chance(0.5) ? 1 : -1, d = r.range(4.5, 11), pick = r(); add(f, e * (half - 0.28), -d, (m, lod, rr) => { if (pick < 0.4) wheelieBin(m, lod, 0, 0, 0, 0x4b6b58); else if (pick < 0.7) gasBottles(m, lod, -0.2, 0, -0.2); else shrub(m, 0, 0, 0, 0.3, 0.9, 0x4f7236, lod, rr); }, { yaw: e > 0 ? -Math.PI / 2 : Math.PI / 2 }); }
    // Covers set into the paving.
    for (const d of harbour ? [5.2, 21, 35] : [5.5]) if (d < q.length - 1) add(f, 0, -d, (m) => { m.push(0, 0.012, 0).pitch(-Math.PI / 2); m.style(24).plate(0, 0, 0, 0.31, 14, rects.manhole); m.pop(); });
    if (r.chance(0.5)) spot('cat', f, half - 0.4, null, -r.range(5, 11));
    // Walls between the houses along the back part.
    if (harbour) for (const e of [-1, 1]) if (r.chance(0.6)) { const d = 26.8, w = local(f, e * (half + 0.2), -d); if (placement.isFree(w[0], w[1], 0.2)) add(f, e * (half + 0.1), -d, (m, lod) => blockWall(m, lod, -1.4, 1.4, { h: 1.5 }), { yaw: e > 0 ? -Math.PI / 2 : Math.PI / 2 }); }
  }
  void h; void world;
  return count;
}
