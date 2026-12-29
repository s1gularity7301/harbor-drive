// Where everything in the harbour stands, and the shared tools for putting it there.
import { cellQuay, stripQuay } from './strip.js';
import { Kit, LAYER } from './kit.js';
import { MARK } from './materials.js';
import { parkedCars } from '../props/parked.js';

export const EDGE = 632, DECK = 2.92;
// Quay-side berths have a bollard every twelve metres.
export const BOLLARD_Z = 631.12;
export const BOLLARDS = Array.from({ length: 69 }, (_, i) => -494 + i * 12).filter((x) => x < 328);

// Outer breakwater from the western shore round to the mouth; inner arm from the
// slipway beach. Points are the harbour-side edge of the walkway.
export const OUTER = [[-513, 614], [-508, 690], [-466, 752], [-402, 781], [-60, 792], [152, 786]];
export const INNER = [[378, 628], [366, 690], [318, 738], [240, 756]];
// Water inside the breakwaters.
export const BASIN = { x0: -486, x1: 300, z0: 592, z1: 770, fade: 34 };

// The bay with the boathouses. walls: how high the shore and its houses stand, for the
// weak tiers, which draw a dark band on the water instead of a true reflection.
export const BAY = { x0: -668, x1: -560, z0: 350, z1: 486, fade: 40, walls: { z1: 10, x1: 9 } };

export const PONTOONS = [
  { x: -163, z0: 642, z1: 694, width: 2.4 },
  { x: 24, z0: 641, z1: 685, width: 2.4 },
  { x: 236, z0: 640, z1: 672, width: 2.2 },
];
export const SLIPWAY = { x: 343, half: 6, z0: 610, z1: 648 };

// How each quality tier draws the harbour. The quay is cut into plots along x. Everything
// on a plot is described once and built in two grades: `near` within `swap` metres (hanging
// nets one can see through within `nets`), `far` beyond that; in the weak tiers small things of the far grade end at `minor`. Tiers
// with a reflection probe have a third grade: only the large shapes, a few boxes each. The
// probe sees nothing else of the quay (layer 2, up to `mirror` metres; the rest is on layer
// 1), and from `last` metres on it stands in for the plot in the picture as well.
// `props` and `boats` are viewing distances, `wakes` rows of foam.
export const TIERS = {
  high: { near: 'high', far: 'far', swap: 32, nets: 46, last: 250, mirror: 240, plot: 13, props: 1, boats: [16, 30, 95, 240], wakes: 34 },
  medium: { near: 'medium', far: 'low', swap: 20, nets: 26, last: 170, mirror: 200, plot: 13, props: 0.62, boats: [8, 16, 44, 105], wakes: 20 },
  low: { near: 'low', far: 'lite', swap: 58, minor: 260, sight: 900, plot: 42, props: 0.45, boats: [0, 0, 45, 130], wakes: 12, cheap: true },
  lite: { near: null, far: 'lite', swap: 0, minor: 50, sight: 560, plot: 28, props: 0.2, boats: [0, 0, 0, 20], wakes: 0, cheap: true },
};

export function createYard(ctx) {
  const { world, placement } = ctx, tier = TIERS[ctx.quality?.tier] ?? TIERS.high, X0 = -500;
  const plots = Math.ceil(832 / tier.plot), plotOf = (x) => Math.max(0, Math.min(plots - 1, Math.floor((x - X0) / tier.plot)));
  const boards = tier.cheap ? new Kit(400, 'lite') : null, marks = new Kit(tier.cheap ? 1000 : 5000);
  const set = (grade, size) => Array.from({ length: plots }, () => { const k = new Kit(size, grade); return k; });
  const near = tier.near ? set(tier.near, tier.cheap ? 1500 : 12000) : null, far = set(tier.far, tier.cheap ? 500 : 1500), plain = tier.last ? set('lite', 200) : null;
  // Hanging nets: see-through from close by, part of the plot otherwise.
  const veils = near && !tier.cheap ? set(tier.near, 100) : near && set(tier.near, 60), drapes = set(tier.far, 60);
  // Boards are the same near and far, so only the first run writes them.
  // Weak tiers draw the quay as one strip (strip.js) and keep small things apart.
  const minor = tier.cheap ? set(tier.far, 500) : null;
  if (boards) { const spare = new Kit(400, 'lite'); for (const k of [...far, ...minor]) k.boards = near ? spare : boards; for (const k of near ?? []) k.boards = boards; }
  const scrap = plain && new Kit(3000, 'lite');
  const vehicles = parkedCars(ctx);
  let lift = 0;
  let kits = near ?? far, goods = near ?? minor ?? far, nets = near ? veils : drapes;
  const yard = {
    ctx, tier, live: true, extra: [],
    plain, big: (x) => kits[plotOf(x)],
    small: (x) => goods[plotOf(x)],
    net: (x) => nets[plotOf(x)],
    marks,

    // Builds on ground that lies `up` metres above the deck level, or below.
    raised(x, up, build) {
      const own = new Set([yard.big(x), yard.small(x), yard.net(x)]);
      for (const k of own) k.push().move(0, up, 0);
      lift = up; build(); lift = 0;
      for (const k of own) k.pop();
    },

    // Runs a description of the harbour once for every grade. Only the first run tells
    // the other departments about it.
    describe(build) {
      kits = near ?? far; goods = near ?? minor ?? far; nets = near ? veils : drapes;
      build();
      if (near) { yard.live = false; kits = far; goods = minor ?? far; nets = drapes; build(); yard.live = true; }
      // Small things and nets are left out of the plain grade.
      if (plain) { const none = plain.map(() => scrap); yard.live = false; kits = plain; goods = nets = none; build(); yard.live = true; }
    },

    // Footprint for the other departments; `solid` also stops a car, up to `height`.
    claim(x, z, hx, hz, yaw = 0, kind = 'harbour') { if (yard.live) placement?.claim({ x, z, hx, hz, yaw, kind }); },
    solid(x, z, hx, hz, height, { yaw = 0, kind = 'prop', y = DECK, claim = true } = {}) {
      if (!yard.live) return;
      world?.colliders?.add({ cx: x, cy: y + lift + height / 2, cz: z, hx, hy: height / 2, hz, yaw, kind, dynamic: false });
      if (claim) yard.claim(x, z, hx, hz, yaw, kind);
    },

    // A vehicle from the set shared with the town, which draws it: 'truck', 'van' or 'hatch'.
    park(type, x, z, yaw, colour) { if (yard.live) vehicles.place(type, x, DECK + lift, z, yaw, { colour: parseInt(colour.slice(1), 16) }); },

    // Flat mark on the deck: kind from MARK, half sizes, strength 0..1.
    mark(kind, x, z, hx, hz, { colour = '#0b0c0d', yaw = 0, y = DECK + 0.006, strength = 0.8, sky = 1, uv = [0, 0, 1, 1] } = {}) {
      if (!yard.live) return;
      const stain = tier.cheap ? yard.stain?.[kind] : null;
      if (tier.cheap && (!stain || strength < 0.35 || hx * hz < 0.3)) return;
      marks.push().move(x, y + lift, z).yaw(yaw);
      if (stain) marks.use(stain[0], stain[1] ?? colour, 0); else marks.use(kind, colour, strength);
      marks.open(sky).face([-hx, 0, hz], [hx, 0, hz], [hx, 0, -hz], [-hx, 0, -hz], uv);
      marks.open(1).pop();
    },
    // Streak or growth on an upright face through (x, z), facing yaw.
    wallMark(kind, x, z, yaw, half, y0, y1, { colour = '#6b2f12', strength = 0.8 } = {}) {
      if (!yard.live || (tier.cheap && !(kind === MARK.RUST && yard.stain?.[kind] && half > 0.9))) return;
      marks.push().move(x, 0, z).yaw(yaw).use(tier.cheap ? yard.stain[kind][0] : kind, colour, strength);
      marks.face([-half, y0, 0], [half, y0, 0], [half, y1, 0], [-half, y1, 0], [0, 0, 1, 1]).pop();
    },
    puddle(x, z, hx, hz = hx, yaw = 0, strength = 0.95) { yard.mark(MARK.PUDDLE, x, z, hx, hz, { colour: '#12171a', yaw, strength }); },

    finish(materials, group) {
      const cheap = !!tier.cheap, all = { near, veils, far, drapes, plain, minor };
      if (cheap) { minor.forEach((k, i) => k.join(drapes[i])); near?.forEach((k, i) => k.join(veils[i])); }
      const add = (k, name, material) => { if (!k || k.empty) return; const m = k.mesh(name, material, { cheap, shadow: false }); group.add(m); return m; };
      if (boards) add(boards, 'harbour-boards', materials.boards);
      const m = materials.marks && add(marks, 'harbour-marks', materials.marks);
      if (m) m.renderOrder = 905;
      const quay = cheap ? stripQuay({ near, big: far, small: minor, material: materials.kit, group, tier, x0: X0 }) : cellQuay({ near, veils, far, drapes, plain, materials, group, tier, x0: X0 });
      // The strips hold copies: let go of what the plots were built in.
      for (const list of Object.values(all)) if (list) list.length = 0;
      kits = goods = nets = null;
      return quay;
    },
  };
  return yard;
}

export { LAYER, MARK };
