// Kaze GT-H, an original design. Performance-class values come from
// docs/research/vehicle.md; many of those are estimates, tagged there.
import { CABIN } from '../../cabin.js';

export const SPEC = {
  name: 'Kaze GT-H',
  length: 4.72,
  width: 1.99,
  height: 1.17,
  wheelbase: 2.66,
  frontAxleZ: 1.33,
  rearAxleZ: -1.33,
  frontOverhang: 1.13,
  rearOverhang: 0.93,
  groundClearance: 0.11,
  trackFront: 1.68,
  trackRear: 1.65,
  mass: 1750,            // kg with driver
  frontWeight: 0.45,
  cgHeight: 0.42,
  tyre: {
    front: { radius: 0.343, width: 0.255, rim: 0.254 },
    rear: { radius: 0.349, width: 0.315, rim: 0.254 },
  },
  brakeDisc: { front: 0.199, rear: 0.18 },
  engine: { idle: 1000, redline: 8000, limiter: 8200 },
  gears: 8,
  ...CABIN,
};
