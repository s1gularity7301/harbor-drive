// What the town switches on when it gets dark. In the afternoon every function here hands
// back what it was given and no lamp is registered.
import { now } from '../../core/daytime.js';
import { LAMP, addLamp } from '../../fx/lamps.js';

export { LAMP };

// Glow of a lit sign or lamp glass: `day` in the afternoon, `night` with all lamps on.
export const shine = (day, night = day * 2.2) => day + (night - day) * now.lamps;

// Light in a room, 0 to 2.5. Rooms lit by day stay lit; of the dark ones, more are lit the
// later it is. The room's own seed decides, so all versions of a house agree.
export function roomLight(light = 0, seed = 0.5, share = 0.55) {
  if (!now.lamps) return light;
  const luck = Math.abs(Math.sin(seed * 517.31 + 3.7) * 4375.85) % 1;
  if (light > 0) return light + (0.35 + 0.9 * luck) * now.lamps;
  return luck < share * now.lamps ? (0.8 + 1.3 * ((luck * 37.7) % 1)) * (0.45 + 0.55 * now.lamps) : 0;
}

// Registers a lamp at a place of the piece being built; see addLamp() in fx/lamps.js.
export function lampAt(m, x, y, z, options) {
  if (!now.lamps) return;
  const [wx, wy, wz] = m.world(x, y, z);
  addLamp({ x: wx, y: wy, z: wz, ...options });
}

// Street lamps that are dark or missing by day stand on every pole.
export const lampsOnAll = () => now.lamps > 0;
