// A five-pointed star like those of the old racers. Each point is split along its middle
// into two blades that lean with the wind (what the numbers mean: car/wheels.js).
import { lerp, smoothstep } from '../../../core/math.js';

const TAU = Math.PI * 2, SPOKES = 5, LEAN = 0.13;
const each = (visit) => Array.from({ length: SPOKES }, (_, s) => visit((s / SPOKES) * TAU)).flat();
const lean = (t) => LEAN * t * t;

export const wheels = {
  handed: true, hub: 0.072, hubRear: 0.124,
  full(r0, q) {
    const n = q < 1 ? 8 : 14;
    return each((a) => [-1, 1].map((side) => ({
      forked: false,
      path: Array.from({ length: n + 1 }, (_, k) => {
        const t = k / n, r = lerp(0.046, r0 - 0.003, t), foot = smoothstep(0.80, 1, t);
        // Broad at the hub, slim outside; the slit between the two blades opens to the rim
        const w = lerp(0.050, 0.034, smoothstep(0, 0.70, t)) + 0.012 * foot, slit = lerp(0.0030, 0.0210, t ** 1.7);
        return [r, a + lean(t) + (side * (slit + w / 2)) / Math.max(r, 0.05), w, lerp(0.046, 0.026, t)];
      }),
    })));
  },
  simple(r) {
    return each((a) => [-1, 1].map((side) => [0, 0.5, 1].map((t) => {
      const q = lerp(0.046, r - 0.010, t), w = lerp(0.048, 0.044, t), slit = lerp(0.004, 0.021, t ** 1.7);
      return [q, a + lean(t) + (side * (slit + w / 2)) / Math.max(q, 0.05), w, 0.03];
    })));
  },
  shadow(strip) {
    each((a) => {
      for (const [t, u] of [[0, 0.5], [0.5, 1]]) strip(lerp(0, 0.71, t), a + lean(t), 0.13, lerp(0, 0.71, u), a + lean(u), 0.13);
      return [];
    });
  },
};
