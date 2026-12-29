// Parked vehicles on the quay. How they look is shared with the town (props/parked.js);
// here is what belongs to the harbour: the solid body, the damp patch
// underneath and what a truck carries.
import { rng } from '../../core/math.js';
import { crate, floatLine, netPile } from './fittings.js';
import { LAYER } from './kit.js';
import { DECK, MARK } from './layout.js';

const { PLAIN, NET, CRATE, FOAM } = LAYER;

// Half width, half length and height of the solid body, then of the damp patch below.
const BODIES = {
  van: { solid: [0.7375, 1.7, 1.88], damp: [0.72, 1.66] },
  hatch: { solid: [0.845, 1.99, 1.49], damp: [0.76, 1.79] },
};

export function parkedCar(yard, x, z, yaw, { body = 'van', colour = '#e2e4e0' } = {}) {
  const { solid: [w, l, h], damp: [hw, hl] } = BODIES[body];
  yard.park(body, x, z, yaw, colour);
  yard.solid(x, z, w, l, h, { yaw, kind: 'vehicle' });
  yard.mark(MARK.DAMP, x, z, hw * 1.05, hl, { yaw, y: DECK + 0.007, strength: 0.75, colour: '#090a0b' });
}

// Kei truck with something on its bed, whose floor lies at 0.665 behind the cab.
export function keiTruck(yard, x, z, yaw, { colour = '#e4e5df', load = 'crates', seed = 1 } = {}) {
  const k = yard.small(x), random = rng(seed), f = 0.67;
  yard.park('truck', x, z, yaw, colour);
  k.at(x, DECK, z, yaw, () => {
    if (k.least) {
      if (load === 'nets') k.use(NET, '#3f5a50', 0.3).box(0, 1.0, -0.7, 0.58, 0.28, 0.72, 'y'); else if (load !== 'none') k.use(load === 'foam' ? FOAM : CRATE, load === 'foam' ? '#ffffff' : '#2c6db5', 0.3).box(0, 1.1, -0.72, 0.62, 0.38, 0.78, 'y');
    } else if (load === 'crates') {
      for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { const n = random.int(1, 3); for (let q = 0; q < n; q++) crate(k, -0.33 + j * 0.66, f + 0.01 + q * 0.27, -1.4 + i * 0.44, random.pick(['#2c6db5', '#2c6db5', '#e3b62f']), q === n - 1 && random.chance(0.4), random.range(-0.03, 0.03)); }
    } else if (load === 'nets') {
      netPile(k, 0, f, -0.7, 0.6, 0.78, 0.6, '#3f5a50', seed, 0); floatLine(k, [[-0.5, 1.15, -1.2], [0, 1.35, -0.8], [0.45, 1.1, -0.2]], '#e8692b');
    } else if (load === 'foam') {
      k.fit = true; for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) for (let q = 0; q < 3 - (i > 2); q++) k.use(FOAM, '#ffffff', 0.2).box(-0.33 + j * 0.65, f + 0.17 + q * 0.33, -1.41 + i * 0.43, 0.31, 0.16, 0.2, 'y'); k.fit = false;
    }
    if (load !== 'none') k.proxy(() => k.use(PLAIN).box(0, 1.02, -0.72, 0.6, 0.33, 0.8));
  });
  yard.solid(x, z, 0.74, 1.7, 1.75, { yaw, kind: 'vehicle' });
  yard.mark(MARK.OIL, x, z, 0.7, 1.3, { yaw, strength: 0.6 });
}
