// Which tree stands where, so that every part of the lap has a wood of its own:
//   village        gardens: persimmon, cherry, a ginkgo at the temple, bamboo behind
//   terraces       citrus, persimmon, bamboo at the upper edge, light broadleaf wood
//   hill           closed cedar and cypress plantations with straight edges, maples at the
//                  border, gaps towards the sun
//   coast          broadleaf domes shorn by the wind, leaning pines, no conifers at all
//   headlands      a low mat of shrubs
//   grove          tall old black pines
import { hash2, noise2, rng } from '../../core/math.js';
import { macroTexture } from '../roadTextures.js';

const LEFT = 1, RIGHT = -1;

// [side, s0, s1, from, to, kind, spacing, options]. Distances count from the road edge.
// open: nothing may rise above the road here, to keep a view.
const STANDS = [
  [LEFT, 0, 800, 47, 78, 'broad', 5.4],
  [LEFT, 800, 905, 19, 50, 'broad', 4.8],
  [LEFT, 905, 985, 19, 46, 'bamboo', 2.7],
  [LEFT, 985, 1115, 19, 50, 'broad', 4.8],
  [LEFT, 1120, 1185, 19, 50, 'broad', 4.8],
  [LEFT, 1190, 1290, 18, 50, 'broad', 4.8],
  [LEFT, 1290, 1404, 5, 50, 'broad', 4.5],
  [LEFT, 1404, 1790, 5, 50, 'broad', 5.2, { open: true }],
  [LEFT, 1800, 1936, 12, 34, 'bamboo', 2.8, { chance: 0.5 }],
  [LEFT, 1800, 1945, 5, 50, 'broad', 4.6],
  [LEFT, 1952, 2148, 3.5, 50, 'cedar', 3.1],
  [LEFT, 2156, 2328, 5, 50, 'cypress', 3.1],
  [LEFT, 2334, 2461, 7, 50, 'broad', 4.6],
  [LEFT, 2478, 2610, -9, 50, 'broad', 4.8],
  [LEFT, 2612, 2746, -9, 50, 'coast', 4.8],
  [LEFT, 2765, 3265, 8, 50, 'coast', 4.6],
  [LEFT, 2780, 3930, 6, 17, 'pine', 8.5, { chance: 0.5 }],
  [LEFT, 3265, 3390, 5, 50, 'coast', 4.4],
  [LEFT, 3395, 3930, 6, 50, 'coast', 4.6],
  [LEFT, 3935, 4080, 6, 60, 'pine', 8, { chance: 0.32 }],
  [LEFT, 4335, 4480, 7, 42, 'pine', 6.5, { chance: 0.5 }],
  [RIGHT, 800, 1196, 31, 50, 'pine', 7, { chance: 0.42 }],
  [RIGHT, 880, 1180, 29.4, 30.6, 'shrub', 1.7],
  [RIGHT, 1196, 1556, 5, 50, 'broad', 4.7],
  [RIGHT, 1556, 1778, 5, 50, 'broad', 5],
  [RIGHT, 1786, 1936, 5, 28, 'broad', 4.6],
  [RIGHT, 1936, 2126, 4, 50, 'broad', 5, { open: true }],
  [RIGHT, 2130, 2418, 3.6, 50, 'cedar', 3.1],
  [RIGHT, 2422, 2461, 7, 50, 'broad', 4.6],
  [RIGHT, 2478, 2610, -9, 50, 'broad', 4.8],
  [RIGHT, 2612, 2746, -9, 50, 'coast', 4.8],
  [RIGHT, 2770, 4083, 3.5, 60, 'coast', 5, { open: true, chance: 0.66 }],
  [RIGHT, 4335, 4430, 4, 30, 'pine', 6, { chance: 0.4 }],
  // Headlands: a cushion of shrubs down to the rocks.
  [RIGHT, 3925, 4084, 2.6, 60, 'scrub', 2.5, { open: true, chance: 0.86 }],
  [LEFT, 3925, 4084, 3, 60, 'scrub', 2.7, { chance: 0.62 }],
  [RIGHT, 4328, 4470, 2.8, 50, 'scrub', 2.5, { open: true, chance: 0.86 }],
  [LEFT, 4326, 4400, 3, 40, 'scrub', 2.8, { chance: 0.5 }],
  [RIGHT, 2800, 3925, 3, 40, 'scrub', 3, { open: true, chance: 0.5 }],
  [LEFT, 2900, 3925, 3, 22, 'scrub', 3.2, { chance: 0.3 }],
  // Shrubs at the feet of the woods.
  [LEFT, 800, 1290, 17.5, 32, 'shrub', 2.6, { chance: 0.4 }],
  [LEFT, 1290, 1404, 8.5, 20, 'shrub', 2.3, { chance: 0.45 }],
  [LEFT, 1404, 1790, 4, 24, 'shrub', 2.6, { chance: 0.4, open: true }],
  [LEFT, 1800, 2148, 3.4, 20, 'shrub', 2.3, { chance: 0.36 }],
  [LEFT, 2148, 2332, 9.5, 20, 'shrub', 2.3, { chance: 0.4 }],
  [LEFT, 2332, 2461, 3.4, 20, 'shrub', 2.3, { chance: 0.36 }],
  [LEFT, 2765, 3260, 4, 20, 'shrub', 2.3, { chance: 0.4 }],
  [LEFT, 3260, 3400, 9.5, 20, 'shrub', 2.3, { chance: 0.4 }],
  [LEFT, 3400, 4080, 4, 20, 'shrub', 2.3, { chance: 0.4 }],
  [RIGHT, 1196, 1556, 3.4, 22, 'shrub', 2.4, { chance: 0.42, open: true }],
  [RIGHT, 1556, 1936, 3.5, 20, 'shrub', 2.4, { chance: 0.4 }],
  [RIGHT, 1936, 2461, 3.4, 20, 'shrub', 2.4, { chance: 0.4 }],
  [RIGHT, 2770, 4083, 3, 24, 'shrub', 2.4, { chance: 0.42, open: true }],
];
// Bare hillsides in view of the road and what covers them, leaving no ground to be seen:
// [side, s0, s1, from, to, metres between plants, options]. shrubs: the ground itself is
// painted as a wood; silver: share of susuki; trees: share of young trees; ochre: more
// autumn leaves among them; leaves: more bushes than grass.
const SLOPES = [
  [RIGHT, 880, 1100, 31, 88, 2.7, { trees: 0.12 }],
  [LEFT, 1404, 1560, 4, 40, 2.6, { trees: 0.04 }],
  [LEFT, 1660, 1884, 4, 112, 2.3, { silver: 0.1, trees: 0.16, ochre: 0.16 }],
  [RIGHT, 1556, 1760, 4, 24, 2.6, { trees: 0.08 }],
  [LEFT, 2440, 2560, -9, 62, 2.3, { trees: 0.1, ochre: 0.3 }], [RIGHT, 2440, 2560, -9, 62, 2.3, { trees: 0.1, ochre: 0.3 }],
  [LEFT, 2764, 2905, 2.4, 40, 1.65, { silver: 0.16, trees: 0.12, ochre: 0.2, leaves: 0.13 }],
  [LEFT, 2905, 3260, 2.4, 26, 2.1, { silver: 0.1, trees: 0.06 }],
  [LEFT, 3390, 3925, 2.4, 26, 2.1, { silver: 0.16, trees: 0.05 }],
  [RIGHT, 2800, 3040, 4, 44, 2.6, { silver: 0.12 }], [RIGHT, 3040, 3160, 5, 46, 2.5, { silver: 0.2, trees: 0.1 }], [RIGHT, 3160, 3690, 4, 44, 2.6, { silver: 0.12 }],
  [RIGHT, 3690, 3790, 4, 38, 2.4, { silver: 0.2 }], [RIGHT, 3690, 3790, 38, 92, 2.6, { shrubs: true }],
  [RIGHT, 4318, 4412, 5, 64, 2.7, { trees: 0.08 }],
];
// Lone pines that frame the sea without closing it: [s, distance, which pine].
const HEADLANDS = [[2872, 9.5, 0], [2880, 12.5, 4], [2955, 9, 5], [2963, 13, 1], [2968, 9.5, 2], [3096, 10, 3], [3290, 9, 1], [3298, 12, 0], [3306, 9.5, 4], [3470, 10, 5], [3478, 13.5, 2], [3632, 9, 3], [3640, 12, 4], [3770, 9.5, 0], [3900, 9, 1], [3907, 12.5, 5], [3914, 9.5, 2], [4020, 10, 5]];
// The citrus fields, as laid out in terrainField.js.
// Where the hill lets the low sun through to the road, lanes are kept open in the wood
// along the sun's direction: [s0, s1]. Bars of light then lie across the asphalt.
const LIGHT = [1936, 2236], LANE = 15.5, OPEN = 2.6;
export const FIELDS = [[614, 836, 102, 185], [598, 828, 215, 316]];
const LEEWARD = 0.535; // yaw that turns a pine's lean downwind

// The bay with the boathouse village has to be seen from the road, s 3980 to 4100: no tree
// stands in SIGHT, and only low ones between the houses and the water. Corners in x, z.
const SIGHT = [[-683, 178], [-675, 175], [-643, 262], [-637.5, 290], [-640, 302], [-697, 264]];
const SHORE = [[-584, 416], [-588, 420], [-612, 437], [-634, 460], [-654, 469], [-668, 472], [-668, 416]];
const within = (corners, x, z) => {
  let inside = false;
  for (let i = 0, j = corners.length - 1; i < corners.length; j = i++) {
    const [ax, az] = corners[i], [bx, bz] = corners[j];
    if ((az > z) !== (bz > z) && x < ax + ((bx - ax) * (z - az)) / (bz - az)) inside = !inside;
  }
  return inside;
};
// The tallest plant allowed at a point.
export function heightLimit(x, z) {
  if (x > -560 || x < -700 || z < 170 || z > 475) return Infinity;
  if (within(SIGHT, x, z) || (x > -690 && x < -649 && z > 215 && z < 265) || (x > -694 && x < -646 && z >= 265 && z < 312)) return 0.7;
  return within(SHORE, x, z) ? 4 : Infinity;
}

// Steel nets hang over the left cliff here (NETS in roadCliffs.js; not on weak computers):
// nothing grows on the rock below them, up to where the slope begins.
export const underNet = (s, d, r = 0) => d + r > 1.8 && d - r < 7 && ((s > 3048 && s < 3152) || (s > 3448 && s < 3552));

// Creeping shrubs lie on that slope in patches, dry grass between them.
export const creeping = (x, z) => noise2(x / 8.5 + 51, z / 8.5 - 17);

// sparse: how much wider apart the trees stand on weak computers, each a little larger so
// that a wood stays closed; far: nothing is planted further than this from the road.
export function plantTrees(ctx, { variants, kinds }, { sparse = 1, far = 470 } = {}) {
  const swell = 1 + (sparse - 1) * 0.45;
  const { world, placement, sun } = ctx, { track } = world, random = rng(90210);
  const flat = Math.hypot(sun.direction.x, sun.direction.z), sunX = sun.direction.x / flat, sunZ = sun.direction.z / flat;
  const trees = []; // [x, y, z, size, yaw, stretch, tint + 2 * crowding, variant]
  const free = (x, z, r, margin) => (placement ? placement.isFree(x, z, r, margin) : !world.isRoad(x, z, margin + r));
  const o = {};

  // Stems already standing, in 4 m cells, for keeping distance.
  const taken = new Map();
  const crowded = (x, z, gap) => {
    const c = Math.floor(x / 4), r = Math.floor(z / 4), n = Math.ceil(gap / 4);
    for (let i = c - n; i <= c + n; i++) for (let j = r - n; j <= r + n; j++) {
      const list = taken.get(i * 4096 + j);
      if (list) for (let k = 0; k < list.length; k += 2) if ((list[k] - x) ** 2 + (list[k + 1] - z) ** 2 < gap * gap) return true;
    }
    return false;
  };
  const add = (variant, x, y, z, size, yaw, stretch, tint, crowd, never = false) => {
    const key = Math.floor(x / 4) * 4096 + Math.floor(z / 4);
    if (!taken.has(key)) taken.set(key, []);
    taken.get(key).push(x, z);
    if (never) return false;
    const high = variants[variant].height * size * stretch, limit = heightLimit(x, z);
    if (high > limit) {
      // Its place stays taken all the same, so that the trees around it do not change.
      if (variants[variant].kind !== 'scrub' || creeping(x, z) < 0.5) return false;
      // Shrubs give way to the wind and spread along the ground instead.
      const k = Math.sqrt((limit * (0.68 + 0.3 * hash2(Math.floor(x * 7), Math.floor(z * 7)))) / high);
      size *= k; stretch *= k;
    }
    trees.push([x, y, z, size, yaw, stretch, Math.min(0.999, Math.max(0, tint)) + 2 * Math.round(crowd * 7), variant]);
    return true;
  };
  const slopeAt = (x, z, h, e = 1.5) => Math.hypot(world.terrainHeight(x + e, z) - h, world.terrainHeight(x, z + e) - h) / e;
  // canopyAt is slow and the woods are wide: a coarse grid answers where all four
  // corners agree.
  const G = sparse > 1 ? 22 : 15, wide = 160, coarse = new Float32Array(wide * wide).fill(-1);
  const corner = (i, j) => { const k = i * wide + j; return coarse[k] < 0 ? (coarse[k] = world.canopyAt((i - 60) * G, (j - 60) * G)) : coarse[k]; };
  const canopy = (x, z) => {
    const i = Math.floor(x / G) + 60, j = Math.floor(z / G) + 60;
    if (i < 0 || j < 0 || i >= wide - 1 || j >= wide - 1) return world.canopyAt(x, z);
    const a = corner(i, j), b = corner(i + 1, j), c = corner(i, j + 1), d = corner(i + 1, j + 1);
    const lo = Math.min(a, b, c, d), hi = Math.max(a, b, c, d);
    return lo > 0.9 ? lo : hi < 0.05 ? 0 : world.canopyAt(x, z);
  };
  // How far a point stands above the land around it: crests carry only what the wind allows.
  const R = 20, side = 128, heights = new Float32Array(side * side).fill(NaN);
  const height = (i, j) => { const k = (i & 127) * side + (j & 127); return Number.isNaN(heights[k]) ? (heights[k] = world.terrainHeight((i - 45) * R, (j - 45) * R)) : heights[k]; };
  const crest = (x, z) => { const i = Math.round(x / R) + 45, j = Math.round(z / R) + 45; return height(i, j) - (height(i + 2, j) + height(i - 2, j) + height(i, j + 2) + height(i, j - 2)) / 4; };
  // Between two lanes of sunlight, or in one.
  const inLane = (x, z, reach) => {
    const q = (x * sunZ - z * sunX) / LANE, k = Math.floor(q), middle = 0.5 + 0.24 * (hash2(k, 5) - 0.5);
    return Math.abs(q - k - middle) * LANE < OPEN / 2 + reach * 0.5;
  };
  const inField = (x, z, pad = 0) => FIELDS.some(([a, b, c, d]) => x > a - pad && x < b + pad && z > c - pad && z < d + pad);
  // Patches of greener and drier wood.
  const toneAt = (x, z) => 0.5 + 1.1 * (noise2(x / 70 + 9, z / 70) - 0.5) + 0.45 * (random() - 0.5);

  // The places are chosen with the few trees the lap was laid out with, by their old measures;
  // what then stands there is one of several individuals of the same kind, picked by the
  // place itself. So new looks move no tree and no collider.
  const BENT = [0, 2, 2, 3, 4, 5], TALL = [0, 1, 1, 3, 4, 5], ANY = [0, 1, 2, 3, 4, 5];
  const pineOf = (x, z, list) => kinds.pine[list[Math.floor(hash2(Math.floor(x * 3), Math.floor(z * 3)) * list.length)]];
  function lookOf(planned, x, z, edge, list = ANY) {
    if (variants[planned].kind === 'pine') return pineOf(x, z, list);
    if (variants[planned].kind !== 'cedar') return planned;
    // Three in four stand as planted; the others are old and ragged, or came up in a gap.
    const odd = hash2(Math.floor(x * 5), Math.floor(z * 5));
    return odd < 0.16 ? kinds.cedar[3] : odd > (edge ? 0.84 : 0.92) ? kinds.cedar[4] : planned;
  }
  function pickVariant(kind, edge, x, z) {
    const list = kinds[kind];
    if (kind === 'cedar') return edge ? (random.chance(0.6) ? list[0] : list[2]) : random.chance(0.75) ? list[1] : list[0];
    if (kind === 'cypress') return edge ? list[0] : list[1];
    if (kind === 'coast') {
      const bald = crest(x, z);
      if (bald > 5) return random.chance(0.3) ? kinds.pine[random.int(0, 2)] : kinds.dome[random.chance(0.6) ? 1 : 0];
      if (edge || bald > 2.5) return random.chance(0.12) ? kinds.pine[2] : kinds.dome[random.chance(0.55) ? 0 : 1];
      return random.chance(0.45) ? kinds.dome[0] : random.chance(0.08) ? kinds.cherry[0] : kinds.broad[random.chance(0.75) ? random.int(0, 2) : 3];
    }
    if (kind === 'broad') {
      if (edge && random.chance(z > 100 && x > 350 ? 0.1 : 0.05)) return kinds.maple[0];
      if (edge && random.chance(0.45)) return list[4];
      // Now and then a mountain cherry or lacquer tree has turned already.
      if (random.chance(0.045)) return kinds.cherry[0];
      const oak = noise2(x / 45 - 30, z / 45 + 11) > 0.58;
      return oak && random.chance(0.75) ? list[3] : list[random.int(0, 2)];
    }
    return kind === 'pine' ? list[random.int(0, 2)] : random.pick(list);
  }

  // One tree at a point beside the road, or nothing if it does not fit there.
  function stand(kind, x, z, gap, { open = false, edge = false, grand = null, field = false, steep = kind === 'broad' || kind === 'pine' || kind === 'coast' ? 1.35 : kind === 'scrub' ? 2.2 : kind === 'shrub' ? 1.6 : 1.1, at = track.locate(x, z, -1) } = {}) {
    const low1 = kind === 'shrub' || kind === 'scrub';
    const side = at.l > 0 ? LEFT : RIGHT;
    const d = Math.abs(at.l) - at.hw, { s } = at, roadY = at.y + side * at.hw * at.tb;
    const overTunnel = s > world.tunnel.s0 && s < world.tunnel.s1;
    if ((!field && inField(x, z, 1)) || crowded(x, z, kind === 'shrub' ? 1.3 : kind === 'scrub' ? 1.5 : gap * 0.72)) return false;
    let y = world.terrainHeight(x, z);
    if (y < (kind === 'scrub' ? 2.6 : 1.6)) return false;
    const variant = grand !== null ? kinds.pine[random.int(0, 1)] : pickVariant(kind, edge, x, z), v = variants[variant];
    const [tall, wide, crown] = v.plan ?? [v.height, v.radius, v.crown], conifer = kind === 'cedar' || kind === 'cypress';
    const size = swell * (conifer ? random.range(0.86, 1.08) * (edge ? 0.88 : 1)
      : kind === 'broad' || kind === 'coast' ? random.range(0.72, 1.12) * (edge ? 0.85 : 1) * (v.kind === 'pine' ? 0.8 : 1) : kind === 'scrub' ? random.range(0.75, 1.3) * (1 + (sparse - 1) * 0.6) : grand !== null ? random.range(1, 1.15) : random.range(0.78, 1.12));
    const stretch = random.range(0.92, 1.1), reach = wide * size;
    const cover = d < 28 ? 0 : canopy(x, z);
    if (cover < 0.3 && slopeAt(x, z, y) > steep) return false;
    if (low1 && cover > 0.2) return false;
    if (!low1 && s > LIGHT[0] && s < LIGHT[1] && d < 75 && inLane(x, z, reach)) return false;
    // Inside the closed woodland the terrain is the canopy itself: the stem starts
    // far below it and only the crown shows.
    const ground = y, sunk = (h) => (cover >= 0.3 ? Math.min(h * 0.5, 7) * Math.min(1, cover * 1.2) : 0.12);
    y -= sunk(tall * size);
    if (!overTunnel) {
      // Clear of the road, or high enough above it.
      const low = y + Math.max(0, crown) * size * stretch - roadY;
      if (d < reach * 0.8 + 0.4 && !(d > 3 && low > 5.4)) return false;
      if (open && y + tall * size * stretch > roadY + 0.5 + 0.02 * d) return false;
    }
    if (!free(x, z, Math.min(reach * 0.45, 1.8), 1.2)) return false;
    // Everything the sea wind has shaped leans the same way.
    const yaw = kind === 'scrub' ? random.range(-1, 1) : v.kind === 'dome' ? LEEWARD + random.range(-0.4, 0.4) : v.kind === 'pine' ? LEEWARD + random.range(-0.55, 0.55) : random() * Math.PI * 2;
    // The individual that stands here, made smaller where it would reach over the road or
    // into a view that the planned one left free.
    const look = grand !== null ? kinds.pine[grand] : lookOf(variant, x, z, edge, kind === 'coast' ? BENT : ANY), n = variants[look];
    let big = conifer ? swell * (0.78 + (size / swell / (edge ? 0.88 : 1) - 0.86) * 1.72) * (edge ? 0.92 : 1) : size * (grand === 4 ? 1.25 : 1);
    if (n.plan || look !== variant) {
      const foot = ground - sunk(n.height * big);
      if (!overTunnel && d < n.radius * big * 0.8 + 0.4 && !(d > 3 && foot + Math.max(0, n.crown) * big * stretch - roadY > 5.4)) big = Math.min(big, Math.max(reach * 0.8, d - 0.4) / (n.radius * 0.8));
      if (!overTunnel && open) big = Math.min(big, (roadY + 0.5 + 0.02 * d - y) / (n.height * stretch));
      y = ground - sunk(n.height * big);
    }
    const stands = add(look, x, y, z, big, yaw, stretch, toneAt(x, z), low1 ? 0 : v.kind === 'pine' || v.kind === 'dome' ? 0.15 : edge ? 0.45 : 1, sparse === 1 && side === LEFT && underNet(s, d, low1 ? reach * 0.6 : 0));
    if (stands && !overTunnel && d < 26 && !low1) {
      placement?.claim({ x, z, hx: 0.45, hz: 0.45, yaw: 0, kind: 'tree' });
      if (d < 14 && Math.abs(y - roadY) < 4.5) {
        const r = Math.max(0.12, 0.016 * tall * size);
        world.colliders.add({ cx: x, cy: y + 2, cz: z, hx: r, hy: 2.5, hz: r, yaw: 0, kind: 'pole', dynamic: false });
      }
    }
    return true;
  }

  for (const [s, d, grand] of HEADLANDS) {
    track.sample(s, o);
    const q = -(o.width / 2 + d), k = 1 / Math.hypot(o.tangent.x, o.tangent.z);
    stand('pine', o.pos.x + o.tangent.z * k * q, o.pos.z - o.tangent.x * k * q, 3, { steep: 2.6, grand });
  }
  for (const [side, s0, s1, from, to, kind, closest, opts = {}] of STANDS) {
    const gap = closest * (kind === 'scrub' || kind === 'shrub' ? 1 + (sparse - 1) * 1.9 : sparse);
    if (from > far) continue;
    const { chance = 1, open } = opts, rigid = kind === 'cedar' || kind === 'cypress' ? 0.16 : 0.42;
    const rows = Math.floor((Math.min(to, far) - from) / gap), steps = Math.floor((s1 - s0) / gap);
    for (let i = 0; i <= steps; i++) {
      for (let r = 0; r <= rows; r++) {
        if (chance < 1 && !random.chance(chance)) continue;
        const s = s0 + (i + 0.5 * (r % 2) + random.range(-rigid, rigid)) * gap;
        track.sample(s, o);
        const d = from + (r + random.range(-rigid, rigid)) * gap, q = side * (o.width / 2 + d), k = 1 / Math.hypot(o.tangent.x, o.tangent.z);
        const x = o.pos.x + o.tangent.z * k * q, z = o.pos.z - o.tangent.x * k * q;
        // On the inside of a bend the rows run into each other.
        const back = track.locate(x, z, -1);
        if (Math.abs(Math.abs(back.l) - back.hw - d) > 2.5 && d > 3) continue;
        const border = r < 2 || i === 0 || i === steps;
        stand(kind, x, z, gap, { open, edge: border, at: back });
      }
    }
  }
  // A persimmon every forty metres or so among the citrus, and bamboo along the upper edge.
  for (const [x0, x1, z0, z1] of FIELDS) {
    for (let x = x0 + 12; x < x1; x += 27) for (let z = z0 + 8; z < z1; z += 30) stand('persimmon', x + random.range(-6, 6), z + random.range(-6, 6), 5, { steep: 0.5, field: true });
  }
  // Citrus in rows along the terraces.
  const plot = sparse > 1 ? 2.1 * sparse : 1.5;
  for (const [x0, x1, z0, z1] of FIELDS) {
    for (let z = z0; z < z1; z += plot) {
      for (let x = x0; x < x1; x += plot) {
        const px = x + random.range(-0.6, 0.6), pz = z + random.range(-0.6, 0.6);
        // One plot in five lies fallow.
        if (hash2(Math.floor(px / 34), Math.floor(pz / 21)) > 0.9 || crowded(px, pz, 3.1 * sparse)) continue;
        const at = track.locate(px, pz, -1), d = Math.abs(at.l) - at.hw;
        if (d < 5) continue;
        const h = world.terrainHeight(px, pz);
        if (slopeAt(px, pz, h, 1.1) > 0.34 || !free(px, pz, 1.2, 2)) continue;
        const v = random.pick(kinds.citrus), size = random.range(1.08, 1.42) * swell;
        add(v, px, h - 0.05, pz, size, random() * 6.28, random.range(0.9, 1.05), random.range(0.2, 0.75), 0);
        if (d < 14) world.colliders.add({ cx: px, cy: h + 0.8, cz: pz, hx: 0.12, hy: 1, hz: 0.12, yaw: 0, kind: 'pole', dynamic: false });
      }
    }
  }

  // Autumn colour by the houses.
  let garden = 0;
  for (let i = 0; i < 320 && garden < 24; i++) {
    const s = random.range(812, 1285), side = random.chance(0.72) ? LEFT : RIGHT, d = random.range(6.5, side === LEFT ? 21 : 14);
    track.sample(s, o);
    const q = side * (o.width / 2 + d), k = 1 / Math.hypot(o.tangent.x, o.tangent.z), x = o.pos.x + o.tangent.z * k * q, z = o.pos.z - o.tangent.x * k * q;
    if (crowded(x, z, 11) || !free(x, z, 2.2, 3)) continue;
    if (stand(random.chance(0.45) ? 'persimmon' : random.chance(0.5) ? 'cherry' : 'maple', x, z, 4, { steep: 0.6 })) garden++;
  }

  // One golden ginkgo at each of the temple and shrine courts, seen from far off.
  for (const kind of ['temple', 'shrine']) {
    const court = placement?.spots.find((p) => p.kind === kind);
    if (!court) continue;
    for (let i = 0; i < 60; i++) {
      const a = i * 2.4 + 1, r = 8 + i * 0.22;
      if (stand('ginkgo', court.x + Math.cos(a) * r, court.z + Math.sin(a) * r, 4, { steep: 0.7 })) break;
    }
  }

  // The great camphor beside the shrine. The temple offers a single spot of the same
  // kind; the shrine has two, at the gate and up at the hall.
  const offered = placement?.spots.filter((p) => p.kind === 'shrine') ?? [];
  const company = (p) => offered.filter((q) => Math.hypot(p.x - q.x, p.z - q.z) < 45).length;
  const shrine = offered.sort((a, b) => company(b) - company(a) || (b.y ?? 0) - (a.y ?? 0))[0];
  if (shrine) {
    let best = null;
    for (let i = 0; i < 130; i++) {
      const a = i * 2.4, r = 6 + i * 0.13, x = shrine.x + Math.cos(a) * r, z = shrine.z + Math.sin(a) * r;
      const h = world.terrainHeight(x, z);
      if (!free(x, z, 1.4, 9) || slopeAt(x, z, h) > 0.75) continue;
      let blocked = 0; // roofs under the crown
      for (let k = 0; k < 8; k++) if (!free(x + Math.cos(k * 0.785) * 6.5, z + Math.sin(k * 0.785) * 6.5, 0.5, 1)) blocked++;
      const score = Math.abs(h - (shrine.y ?? h)) * 0.6 + r * 0.2 + blocked * 1.2;
      if (!best || score < best.score) best = { x, z, h, score, blocked };
    }
    if (best) {
      add(kinds.camphor[0], best.x, best.h - 0.2, best.z, 1, 1.3, 1, 0.42, 0);
      placement.claim({ x: best.x, z: best.z, hx: 1.1, hz: 1.1, yaw: 0, kind: 'tree' });
      world.colliders.add({ cx: best.x, cy: best.h + 2.5, cz: best.z, hx: 0.9, hy: 3, hz: 0.9, yaw: 0.6, kind: 'pole', dynamic: false });
    }
  }

  // Crowns rising out of the closed woodland, cedar where the ground is painted cedar.
  const macro = sparse > 1 ? null : macroTexture().image.data, texel = (x, z, scale, channel, turn = 0) => {
    const u = ((x / scale + turn) % 1 + 1) % 1, w = ((z / scale + turn) % 1 + 1) % 1;
    return macro[(Math.floor(w * 256) * 256 + Math.floor(u * 256)) * 4 + channel] / 255;
  };
  // Open hillsides between the roads: groups of trees with clearings, away from houses.
  const loose = 6.2 * sparse;
  for (let gz = -420; gz < 640; gz += loose) {
    for (let gx = -760; gx < 1000; gx += loose) {
      const x = gx + random.range(-0.45, 0.45) * loose, z = gz + random.range(-0.45, 0.45) * loose;
      if (noise2(x / 34 + 3, z / 34 - 8) < 0.44) continue;
      if (canopy(x, z) > 0.45) continue;
      const at = track.locate(x, z, -1), d = Math.hypot(x - track.tables.X[at.i], z - track.tables.Z[at.i]);
      if (d < 48 || d > Math.min(260, far) || ((at.s < 800 || at.s > 4330) && d < 90) || crowded(x, z, 5 * sparse) || inField(x, z, 6)) continue;
      if (world.terrainHeight(x, z) < 3) continue;
      const right = at.l < 0, view = right ? at.s > 2745 || (at.s > 1936 && at.s < 2126) : at.s > 1404 && at.s < 1790;
      stand(at.s > 2450 || at.s < 800 ? 'coast' : at.s < 1936 && !view && noise2(x / 60 - 7, z / 60) > 0.66 ? 'bamboo' : 'broad', x, z, 5.5, { open: view, at });
    }
  }
  const near = trees.length, step = 7.6 * sparse;
  for (let gz = -640; gz < 660; gz += step) {
    for (let gx = -760; gx < 1330; gx += step) {
      const x = gx + random.range(-0.46, 0.46) * step, z = gz + random.range(-0.46, 0.46) * step;
      if (canopy(x, z) < 0.6) continue;
      const at = track.locate(x, z, -1), d = Math.hypot(x - track.tables.X[at.i], z - track.tables.Z[at.i]);
      if (d > far || (d < 56 && crowded(x, z, 4 * sparse))) continue;
      // Thinner with distance: only the outline and texture of the slope matter there.
      if (d > 230 && hash2(gx * 3, gz * 5) < (d - 230) / 420) continue;
      const plantation = at.s > 1900 && at.s < 2480 && d < 230, bald = crest(x, z), sea = at.s > 2480 || at.s < 800;
      const cedar = plantation && bald < 4 && (macro ? texel(x, z, 410, 2) + 0.12 * (texel(z, x, 73, 3, 0.37) - 0.5) : noise2(x / 90, z / 90 + 5) + 0.12) > 0.5;
      if (at.s > LIGHT[0] && at.s < LIGHT[1] && d < 80 && inLane(x, z, 2.5)) continue;
      const pine = !cedar && bald > 5 && (sea ? random.chance(0.2) : random.chance(0.05));
      const first = cedar ? random.pick([kinds.cedar[0], kinds.cedar[1], kinds.cypress[1]]) : pine ? kinds.pine[random.int(0, 1)]
        : bald > 3 || random.chance(sea ? 0.4 : 0.15) ? kinds.dome[0] : random.chance(0.72) ? kinds.broad[random.int(0, 2)] : random.chance(0.07) ? kinds.cherry[0] : kinds.broad[3];
      const v = cedar ? first : lookOf(first, x, z, false, TALL);
      const size = swell * (cedar ? random.range(0.8, 1.05) : pine ? random.range(0.75, 1) : random.range(0.8, 1.2)), H = variants[v].height * size;
      const y = world.terrainHeight(x, z) - H * (cedar ? 0.6 : pine ? 0.42 : 0.6) - 0.6;
      add(v, x, y, z, size, pine || variants[v].kind === 'dome' ? LEEWARD + random.range(-0.5, 0.5) : random() * 6.28, 1, toneAt(x, z), 0.55);
    }
  }
  // The slope and the knoll before the bay, where only
  // shrubs lying flat are allowed.
  const gap = 2.3 * (1 + (sparse - 1) * 0.9);
  for (let z = 172; z < 312; z += gap) for (let x = -697; x < -628; x += gap) {
    const px = x + random.range(-0.45, 0.45) * gap, pz = z + random.range(-0.45, 0.45) * gap;
    if (heightLimit(px, pz) > 0.7 || creeping(px, pz) < 0.5) continue;
    const at = track.locate(px, pz, -1);
    if (at.l - at.hw > 2.6 && at.s > 3968 && at.s < 4150) stand('scrub', px, pz, gap, { at });
  }
  // Open slopes between the woods: thicket and grass in patches that run into each other,
  // silver grass on their upper edges, young trees. Last of all, so that nothing else moves.
  for (const [side, s0, s1, from, to, closest, { shrubs = false, silver = 0, trees: wood = 0, ochre = 0.05, leaves = 0 }] of SLOPES) {
    const gap = closest * (1 + (sparse - 1) * 2.4);
    for (let s = s0; s < s1; s += gap) for (let d = from; d < Math.min(to, far); d += gap) {
      const e = s + random.range(-0.5, 0.5) * gap, b = d + random.range(-0.4, 0.5) * gap, pick = random(), spread = random(), turn = random();
      track.sample(e, o);
      const q = side * (o.width / 2 + b), k = 1 / Math.hypot(o.tangent.x, o.tangent.z), x = o.pos.x + o.tangent.z * k * q, z = o.pos.z - o.tangent.x * k * q;
      if (inField(x, z, 1) || crowded(x, z, Math.min(1.35, closest * 0.62))) continue;
      const at = track.locate(x, z, -1), over = at.s > world.tunnel.s0 && at.s < world.tunnel.s1, away = Math.abs(at.l) - at.hw;
      if ((!over && away < 2.4) || (sparse === 1 && at.l > 0 && underNet(at.s, away, 1)) || heightLimit(x, z) < 9 || (!shrubs && canopy(x, z) > 0.3)) continue;
      const y = world.terrainHeight(x, z), tilt = slopeAt(x, z, y);
      // On the hill over the tunnel the road below does not count: low plants only.
      const roof = at.s > world.tunnel.s0 + 2.5 && at.s < world.tunnel.s1 - 2.5 && Math.abs(at.l) < at.hw + 4 && y > at.y + 8;
      if (y < (s < 1200 ? 2.2 : 2.6) || tilt > 1.75 || !(roof || free(x, z, 0.7, 1.4))) continue;
      const patch = noise2(x / 7.5 + 70, z / 7.5 - 30), dry = noise2(x / 7 - 20, z / 7 + 60);
      const young = !roof && pick < wood && patch > 0.4 && tilt < 1.2 && !crowded(x, z, 2.6), plume = !young && dry > 0.52 && pick < wood + silver * 2.2;
      const leafy = shrubs || patch > 0.5 - leaves + 0.14 * (turn - 0.5);
      const v = young ? (spread < ochre ? kinds.maple[0] : spread < ochre * 2 ? kinds.cherry[0] : side * s < 0 && s > 2700 ? kinds.dome[spread < 0.6 ? 0 : 1] : kinds[spread < 0.6 ? 'broad' : 'dome'][spread < 0.6 ? 4 : 1])
        : plume ? kinds.susuki[0] : leafy ? (pick > 0.78 ? kinds.scrub[spread < 0.6 ? 0 : 1] : kinds.cover[0]) : pick > 0.8 ? kinds.tussock[0] : kinds.cover[1];
      // A wide clump would stand half in and half out of a steep bank: narrower ones there.
      const bank = young ? 1 : 1 - 0.36 * Math.min(1, Math.max(0, tilt - 0.35) / 0.8);
      const small = bank * (variants[v].kind === 'scrub' ? 1.2 + 0.7 * spread : young ? 0.3 + 0.4 * spread : 0.72 + 0.62 * spread), high = variants[v].height * small;
      // Not into the view over the rail.
      if (!over && b < 12 && (young || side < 0) && y + high > at.y + 1.1) continue;
      add(v, x, y - 0.06 - 0.12 * tilt, z, small * swell, turn * 6.28, young ? 1 : random.range(0.85, 1.15) / bank, toneAt(x, z) + (leafy ? 0.05 : 0.25), 0);
    }
  }
  return { trees, near, garden, camphor: !!shrine };
}
