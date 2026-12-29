// Ten slim straight blades that run into hub and rim like water at the wall of a glass
// (what the numbers mean: car/wheels.js).
import { lerp } from '../../../core/math.js';
import { ontoLip } from '../../wheels.js';

const BLADES = 10, FOOT = 0.046, OVER = 0.003; // OVER: how far the blades run on across the lip
const each = (visit) => Array.from({ length: BLADES }, (_, k) => visit((k / BLADES) * Math.PI * 2 + 0.157));
// Half the width: slim, with a hollow curve towards both ends. from, to: distances to them
const broad = (from, to) => 0.0088 + 0.0085 * Math.exp(-from / 0.022) + 0.0180 * Math.exp(-to / 0.0095);
// Across the blade: [share of the half width, how far below the crown, light]
const SECTION = [[1, 0.0052, 0.95], [0.84, 0.0020, 1], [0.45, 0.0005, 1], [0, 0, 1], [-0.45, 0.0005, 1], [-0.84, 0.0020, 1], [-1, 0.0052, 0.95]];

const blade = (r0, hub, stops, section) => stops.map((t) => {
  const end = r0 + OVER, r = lerp(FOOT, end, t), h = broad(r - FOOT, end - r), dish = hub * (1 - ((r - FOOT) / (r0 - FOOT - 0.006)) ** 1.9);
  // On the lip the crown is all but flat, so that the blade fades into it
  const d = ontoLip(dish), wall = lerp(0.036, 0.022, t), crown = lerp(0.25, 1, Math.min(1, (end - r) / 0.022));
  const at = (deep, v, light) => [d + deep, t > 0.8 ? Math.sqrt(r * r - v * v) : r, v, light];
  return [at(wall, h * 0.9, 0.35), ...section.map(([s, below, light]) => at(below * crown, h * s, light)), at(wall, -h * 0.9, 0.35)];
});

export const wheels = {
  hub: 0.062, hubRear: 0.098, valve: 0.157 + Math.PI / 10,
  color: '#aeb4ba', barrel: '#2e3034', nut: '#3a3d41',
  full: (r0, q, hub) => each((angle) => ({ angle, smooth: 0.9, rows: q < 1 ? blade(r0, hub, [0, 0.3, 0.70, 0.93, 1], SECTION.filter((_, k) => k !== 2 && k !== 4)) : blade(r0, hub, [0, 0.13, 0.36, 0.64, 0.84, 0.92, 0.955, 0.98, 1], SECTION) })),
  simple: (r, hub) => each((angle) => ({ angle, smooth: 0.6, rows: blade(r, hub, [0, 0.55, 0.95], [SECTION[0], SECTION[6]]) })),
  shadow(strip) { each((a) => strip(0.13, a, 0.036, 0.75, a, 0.022)); },
};
