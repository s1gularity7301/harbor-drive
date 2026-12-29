// Kaze Raimei (雷鳴, thunder), an original design: a hybrid V12 in a wedge folded like paper,
// low sharp nose to high sharp tail, under one black canopy.
import { CABIN } from '../../cabin.js';

export const SPEC = {
  name: 'Kaze Raimei',
  length: 4.635,
  width: 2.0,
  height: 1.18,
  wheelbase: 2.72,
  frontAxleZ: 1.36,
  rearAxleZ: -1.36,
  frontOverhang: 0.975,
  rearOverhang: 0.94,
  groundClearance: 0.1,
  trackFront: 1.69,
  trackRear: 1.66,
  mass: 1640,            // kg with driver
  frontWeight: 0.42,
  cgHeight: 0.4,
  tyre: {
    front: { radius: 0.343, width: 0.265, rim: 0.267 },
    rear: { radius: 0.362, width: 0.335, rim: 0.28 },
  },
  brakeDisc: { front: 0.199, rear: 0.19 },
  engine: { idle: 1050, redline: 9100, limiter: 9300 },
  gears: 7,
  ...CABIN,
};
