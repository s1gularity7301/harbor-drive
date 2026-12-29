// What lies on the bed of a parked truck, nose towards +z, origin on the ground in the
// middle. The vehicles themselves live in parked.js.
import { L, S } from '../town/mesher.js';
import { crate } from './clutter.js';

export function fishLoad(m, lod, random = Math.random) {
  if (lod) { m.style(L.paint, 0x2c6db5); m.box(-0.62, 0.66, -1.5, 0.62, 1.2, -0.2, S.bottom); return; }
  for (let r = 0; r < 3; r++) for (const x of [-0.32, 0.32]) for (let k = 0; k < (r === 1 ? 2 : 1 + (x > 0 ? 1 : 0)); k++) crate(m, x, 0.66 + k * 0.27, -1.36 + r * 0.44, (r + k) % 3 ? 0x2c6db5 : 0xe3b62f);
  void random;
}
