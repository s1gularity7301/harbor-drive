// Lights out on the water and on the land across it, once it is dark: squid boats far out
// with their rows of white lamps, and villages along the foot of the hills. Nothing but
// points of light in the one draw call of fx/lamps.js.
import { rng } from '../../core/math.js';
import { now } from '../../core/daytime.js';
import { LAMP, addLamp } from '../../fx/lamps.js';

const BOATS = [[-1480, 1730], [-2050, 1290], [-1160, 2320], [-2700, 1500], [-820, 2700], [-340, 2480], [640, 2650], [-3050, 820]];
// Shores with houses on them: from, to [x, z], how many lamps.
const SHORES = [[[-3050, 2010], [-2420, 2260], 16], [[-2080, 2560], [-1560, 2830], 13], [[1750, 2700], [2620, 2440], 15], [[-3080, -420], [-2900, -900], 9]];

export function lightTheBay() {
  if (now.lamps < 0.4) return;
  const random = rng(905);
  for (const [x, z] of BOATS) addLamp({ x, y: 7, z, color: [0.80, 0.95, 1.0], power: 0, hood: 0, glow: 5, glare: 26, sea: true });
  for (const [[x0, z0], [x1, z1], n] of SHORES) for (let i = 0; i < n; i++) {
    const t = (i + random()) / n, up = random();
    addLamp({
      x: x0 + (x1 - x0) * t + random.range(-40, 40), y: 5 + 26 * up * up, z: z0 + (z1 - z0) * t + random.range(-40, 40),
      color: random() < 0.3 ? LAMP.sodium : LAMP.warm, power: 0, hood: 0, glow: 0.9, glare: random.range(3, 11), sea: up < 0.35 && i % 3 === 0,
    });
  }
}
