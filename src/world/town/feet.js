// What gathers along the foot of a front: something every step or two, and weeds in the
// joint between wall and paving. Own random numbers, so nothing else in town moves.
import { rng } from '../../core/math.js';
import { L, S } from './mesher.js';
import { airCon, broomBucket, crateStack, fishingGear, foamBoxes, gasBottles, hoseReel, planter, pots, reedBlind, umbrellaStand, waterBottles, weeds, wheelieBin } from '../props/clutter.js';

// name: [width, depth of its middle, draw(m, lod, random, width)]
const THINGS = {
  pots: [1.5, 0, (m, lod, r, w) => pots(m, lod, -w / 2, w / 2, 0.26, 0, r)],
  planter: [1.7, 0.2, (m, lod, r, w) => planter(m, lod, -w / 2, w / 2, 0, 0, r)],
  gas: [1.0, 0, (m, lod) => gasBottles(m, lod, -0.2, 0, 0.05)],
  cooler: [0.95, 0, (m, lod, r) => airCon(m, lod, 0, 0.02, 0.1, { up: r.pick([0, 2.2, 2.4]) })],
  foam: [1.3, 0.24, (m, lod, r) => foamBoxes(m, lod, 0, 0, 0, r)],
  crates: [0.8, 0.28, (m, lod, r) => crateStack(m, lod, 0, 0, 0, r, r.int(2, 5))],
  broom: [0.8, 0, (m, lod, r) => broomBucket(m, lod, 0, 0.05, 0, r)],
  umbrella: [0.5, 0.2, (m, lod, r) => umbrellaStand(m, lod, 0, 0, 0, r)],
  water: [0.9, 0.12, (m, lod, r) => waterBottles(m, lod, 0, 0, 0, r)],
  hose: [0.9, 0.24, (m, lod, r) => hoseReel(m, lod, 0, 0, 0, r)],
  gear: [1.0, 0.26, (m, lod, r) => fishingGear(m, lod, 0, 0, 0, r)],
  bin: [0.7, 0.34, (m, lod, r) => wheelieBin(m, lod, 0, 0, 0, r.pick([0x4b6b58, 0x55606a, 0x3f5f86]))],
  blind: [1.2, 0, (m, lod) => reedBlind(m, lod, 0, 0, 1.0, 1.9)],
  bench: [1.4, 0.24, (m, lod, r) => { m.age = 0.7; m.style(L.wood, r.pick([0x8a6a48, 0x9b8a70])).shade(0.95, 0.7).box(-0.62, 0.36, -0.16, 0.62, 0.41, 0.16); for (const e of [-0.5, 0.5]) m.box(e - 0.04, 0, -0.13, e + 0.04, 0.36, 0.13, S.top | S.bottom); pots(m, lod, -0.55, 0.5, 0.02, 0.41, r); }],
  tiles: [0.8, 0.22, (m, lod) => { m.age = 0.8; m.style(L.kawaraNear, 0x5a6167).shade(0.9, 0.7); if (lod) { m.box(-0.3, 0, -0.14, 0.3, 0.3, 0.14, S.bottom); return; } for (let i = 0; i < 7; i++) m.box(-0.3 + (i % 2) * 0.03, i * 0.045, -0.14, 0.28 + (i % 2) * 0.03, i * 0.045 + 0.036, 0.14, S.bottom); }],
};
const HOME = ['pots', 'pots', 'pots', 'planter', 'planter', 'gas', 'cooler', 'cooler', 'foam', 'foam', 'broom', 'broom', 'umbrella', 'water', 'hose', 'hose', 'bench', 'blind', 'bin', 'gear'];
const PORT = [...HOME, 'gear', 'gear', 'crates', 'crates', 'foam', 'foam'];
const SHOP = ['pots', 'planter', 'crates', 'crates', 'foam', 'umbrella', 'broom', 'water'];
const YARD = ['crates', 'gear', 'foam', 'tiles', 'broom', 'gas', 'bin', 'crates'];

export function dressFoot(town, spec, f, room, harbour) {
  const r = rng(spec.seed * 17 + 3), half = spec.w / 2, taken = spec.taken.slice().sort((a, b) => a[0] - b[0]);
  const put = (x, z, draw) => { const [wx, wz] = town.local(f, x, z), seed = r.int(1, 1e6), y = town.h(wx, wz) + 0.03; for (const [m, lod] of town.cellAt(wx, wz).levels) { if (lod > 1) continue; m.push(wx, y, wz, f.yaw); draw(m, lod, rng(seed)); m.pop(); } };
  const closed = spec.shop === 'gone' || spec.shop === 'goneB', list = closed || spec.style === 'tin' || spec.style === 'kura' ? YARD : spec.shop ? SHOP : harbour ? PORT : HOME;
  let last = '', x = -half + 0.12;
  const clear = (a, b) => { for (const [p, q] of taken) if (b > p && a < q) return q; return null; };
  if (room > 0.45 && !['hamakaze', 'sengyo'].includes(spec.shop)) while (x < half - 0.4) {
    const name = r.pick(list), [wide, deep, draw] = THINGS[name];
    if (name === last || (spec.style === 'modern' && (name === 'gear' || name === 'foam'))) { last = ''; x += 0.05; continue; }
    const blocked = clear(x, x + wide);
    if (blocked !== null || x + wide > half - 0.1) { x = blocked !== null && blocked > x ? blocked + 0.08 : x + 0.5; continue; }
    put(x + wide / 2, deep + 0.03, (m, lod, q) => draw(m, lod, q, wide));
    last = name;
    x += wide + r.range(0.15, spec.shop ? 1.6 : 1.1);
  }
  // Weeds where nobody sweeps: more of them the older the house.
  const n = Math.round(spec.age * (closed ? 16 : 9));
  if (n > 1) put(0, 0, (m, lod, q) => { if (!lod) { weeds(m, -half, half, 0.05, 0, q, n); weeds(m, -half, half, Math.max(0.5, room - 0.15), 0, q, Math.round(n * 0.5)); } });
}
