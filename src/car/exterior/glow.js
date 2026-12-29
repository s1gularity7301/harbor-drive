// The colours that the lamps glow in, for every car and every tier.
import { lerp, smoothstep } from '../../core/math.js';

// Numbers under which the shaders look up a glow; 0 is dark. The outer ends of the tail
// bar double as indicators.
export const GLOW = { drl: 1, low: 2, tail: 3, brake: 4, reverse: 5, indicatorL: 6, indicatorR: 7, discF: 8, discR: 9, tailL: 10, tailR: 11 };
const set = (list, id, r, g, b, k) => list[id].setRGB(r * k, g * k, b * k);
export function glows(list, lamp, k = 1) {
  set(list, GLOW.drl, 0.92, 0.97, 1, 4.2 * k);
  set(list, GLOW.low, 1, 0.95, 0.86, (0.3 + 8 * lamp.low) * k);
  // Braking makes the bar three times as bright and lights a second pair of blades below
  const t = (1.0 + 0.5 * lamp.tail + 3.2 * lamp.brake) * k, hot = 0.012 + 0.012 * lamp.brake;
  set(list, GLOW.tail, 1, hot, hot * 0.6, t);
  for (const [id, on] of [[GLOW.tailL, lamp.indicatorL], [GLOW.tailR, lamp.indicatorR]]) list[id].setRGB(lerp(t, 3.4 * k, on), lerp(t * hot, 1.15 * k, on), lerp(t * hot * 0.6, 0.02 * k, on));
  set(list, GLOW.brake, 1, 0.03, 0.018, (0.03 + 5 * lamp.brake) * k);
  set(list, GLOW.reverse, 0.95, 0.97, 1, 5 * lamp.reverse * k);
  set(list, GLOW.indicatorL, 1, 0.33, 0.02, 3.2 * lamp.indicatorL * k);
  set(list, GLOW.indicatorR, 1, 0.33, 0.02, 3.2 * lamp.indicatorR * k);
  set(list, GLOW.discF, 1, 0.10, 0.01, 1.1 * smoothstep(0.18, 0.75, lamp.discF));
  set(list, GLOW.discR, 1, 0.10, 0.01, 0.75 * smoothstep(0.18, 0.75, lamp.discR));
}
