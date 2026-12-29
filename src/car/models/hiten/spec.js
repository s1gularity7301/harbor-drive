// Kaze Hiten (飛天, one who flies), an original design: a V12 that turns to 11 000, hung
// between two tunnels of air. As near to a racing car as a number plate allows.
import { CABIN } from '../../cabin.js';

export const SPEC = {
  name: 'Kaze Hiten',
  length: 4.73,
  width: 2.01,
  height: 1.31,
  wheelbase: 2.78,
  frontAxleZ: 1.40,
  rearAxleZ: -1.38,
  frontOverhang: 0.965,
  rearOverhang: 0.985,
  groundClearance: 0.09,
  trackFront: 1.72,
  trackRear: 1.64,
  mass: 1390,            // kg with driver
  frontWeight: 0.43,
  cgHeight: 0.37,
  tyre: {
    front: { radius: 0.345, width: 0.265, rim: 0.267 },
    rear: { radius: 0.362, width: 0.335, rim: 0.280 },
  },
  brakeDisc: { front: 0.19, rear: 0.19 },
  engine: { idle: 1300, redline: 11000, limiter: 11200 },
  gears: 7,
  ...CABIN,
};
