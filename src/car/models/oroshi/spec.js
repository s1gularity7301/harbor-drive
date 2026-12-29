// Kaze Oroshi (颪, the wind that falls off a mountain), an original design: a twin-turbo
// hybrid V8 in a body like a drop of water, drawn out into a long thin tail.
import { CABIN } from '../../cabin.js';

export const SPEC = {
  name: 'Kaze Oroshi',
  length: 4.87,
  width: 2.0,
  height: 1.19,
  wheelbase: 2.72,
  frontAxleZ: 1.36,
  rearAxleZ: -1.36,
  frontOverhang: 0.95,
  rearOverhang: 1.2,
  groundClearance: 0.1,
  trackFront: 1.69,
  trackRear: 1.64,
  mass: 1580,            // kg with driver
  frontWeight: 0.42,
  cgHeight: 0.4,
  tyre: {
    front: { radius: 0.343, width: 0.265, rim: 0.267 },
    rear: { radius: 0.362, width: 0.335, rim: 0.28 },
  },
  brakeDisc: { front: 0.197, rear: 0.19 },
  engine: { idle: 1000, redline: 8300, limiter: 8500 },
  gears: 7,
  ...CABIN,
};
