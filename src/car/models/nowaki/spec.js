// Kaze Nowaki (野分, the autumn storm), an original design: a naturally aspirated V12 in the
// spirit of the sports prototypes of the sixties. No motors, no hybrid parts.
import { CABIN } from '../../cabin.js';

export const SPEC = {
  name: 'Kaze Nowaki',
  length: 4.69,
  width: 2.06,
  height: 1.2,
  wheelbase: 2.66,
  frontAxleZ: 1.33,
  rearAxleZ: -1.33,
  frontOverhang: 1.12,
  rearOverhang: 0.905,
  groundClearance: 0.11,
  trackFront: 1.7,
  trackRear: 1.68,
  mass: 1660,            // kg with driver
  frontWeight: 0.44,
  cgHeight: 0.41,
  tyre: {
    front: { radius: 0.337, width: 0.265, rim: 0.254 },
    rear: { radius: 0.36, width: 0.335, rim: 0.2667 },
  },
  brakeDisc: { front: 0.199, rear: 0.19 },
  engine: { idle: 1050, redline: 9200, limiter: 9400 },
  gears: 7,
  ...CABIN,
};
