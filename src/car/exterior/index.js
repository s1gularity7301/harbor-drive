// Kaze GT-H exterior.
//
// Cabin volume left clear for the interior department (car axes, metres):
//   z from -0.55 (rear bulkhead) to 0.95 (firewall); between the wheel wells the
//   pedal box may run on to z 1.30 where |x| < 0.48 and y < 0.60
//   floor y = 0.13
//   half width 0.80 at the sill (y 0.25); 0.74 at the belt line (y 0.78), closing
//   to 0.66 between z -0.35 and -0.55; 0.46 at the cant rail (y 1.05)
//   roof lining y = 1.14 on the centreline, 1.06 at x = 0.42, for z -0.45 to 0.10;
//   ahead of that the windscreen comes down (exact skin: canopyAt in surface.js)
import { createFullExterior } from './full.js';
import { createSimpleExterior } from './simple.js';

export const createExterior = (ctx) => (ctx.quality?.detail < 2 ? createSimpleExterior(ctx) : createFullExterior(ctx));
