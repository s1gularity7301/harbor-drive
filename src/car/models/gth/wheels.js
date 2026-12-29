// Seven forked spokes that grow out of the hub (what the numbers mean: car/wheels.js).
import { lerp, smoothstep } from '../../../core/math.js';

const TAU = Math.PI * 2, SPOKES = 7;
const each = (visit) => Array.from({ length: SPOKES }, (_, s) => visit((s / SPOKES) * TAU)).flat();

export const wheels = {
  hub: 0.066, hubRear: 0.104,
  full(r0, q) {
    const fork = (TAU / SPOKES) * 0.262, n = q < 1 ? 6 : 9, steps = (m, at) => Array.from({ length: m + 1 }, (_, k) => at(k / m));
    return each((a) => [
      { forked: true, path: steps(5, (t) => [lerp(0.048, 0.138, t), a, lerp(0.040, 0.030, t), lerp(0.036, 0.030, t)]) },
      ...[-1, 1].map((side) => ({
        path: steps(n, (t) => [lerp(0.112, r0 - 0.014, t), a + side * fork * smoothstep(-0.12, 0.92, t) * (0.98), lerp(0.0165, 0.0135, t) * (1 + 0.9 * smoothstep(0.86, 1, t)), lerp(0.030, 0.020, t)]),
      })),
    ]);
  },
  simple(r) {
    const fork = (TAU / SPOKES) * 0.262;
    return each((a) => [
      [[0.045, a, 0.042, 0.03], [0.130, a, 0.031, 0.03]],
      ...[-1, 1].map((side) => [0, 0.33, 0.66, 1].map((t) => [lerp(0.112, r - 0.012, t), a + side * fork * smoothstep(-0.12, 0.92, t), t === 1 ? 0.024 : 0.0165, 0.026])),
    ]);
  },
  shadow(strip) {
    const fork = (TAU / SPOKES) * 0.257;
    each((a) => {
      strip(0, a, 0.10, 0.38, a, 0.048);
      for (const side of [-1, 1]) {
        const at = (t) => a + side * fork * smoothstep(-0.12, 0.92, t);
        strip(0.33, at(0), 0.022, 0.52, at(0.48), 0.021);
        strip(0.52, at(0.48), 0.021, 0.71, at(1), 0.026);
      }
      return [];
    });
  },
};
