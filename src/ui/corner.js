import { RED, YELLOW } from '../guide/index.js';

// The next corner that needs slowing for, from the driving line's speed profile.
// It is offered only shortly before braking has to start, and its colour is the one
// the line shows where the car is now (src/guide/index.js): green take it, yellow
// lift, red brake hard. The thresholds are the share of speed that has to go.
// Seconds before the braking point at which the number appears, and may stay.
const NOTICE = 3.5;
const LINGER = 4.5;
// The shader's linear colours, converted to sRGB.
const GREEN_RGB = [48, 221, 111];
const YELLOW_RGB = [255, 204, 39];
const RED_RGB = [255, 72, 55];

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function createCornerWatch() {
  const out = { speed: 0, distance: 0, over: 0 };
  return {
    // Returns the corner to slow for, or null while there is nothing to act on yet.
    find(guide, s, speed, wasShown) {
      if (speed < 12) return null;
      const need = speed * (1 - (wasShown ? 0.005 : YELLOW));
      const soon = Math.max(30, speed * (wasShown ? LINGER : NOTICE));
      // Where the profile first drops under the car's speed, braking begins.
      let d = 4;
      while (d <= soon && !(guide.speedAt(s + d) < need)) d += 4;
      if (d > soon) return null;
      let low = guide.speedAt(s + d), at = d;
      for (d += 4; d <= 700; d += 4) {
        const v = guide.speedAt(s + d);
        if (v < low) {
          low = v;
          at = d;
        } else if (v > low + 3) break;
      }
      // The line under the car, and as far as it travels while the driver reacts.
      let allowed = Infinity;
      for (let near = 0; near <= speed * 0.4; near += 4) allowed = Math.min(allowed, guide.speedAt(s + near));
      out.speed = low;
      out.distance = at;
      out.over = (speed - allowed) / Math.max(speed, 8);
      return out;
    },
    // 0 to 40: the step of the blend from green through yellow to red.
    shade(over) {
      const lift = smooth(YELLOW * 0.4, YELLOW, over), brake = smooth(RED * 0.65, RED, over);
      return Math.round((lift + brake) * 20);
    },
    colour(shade) {
      const [from, to, t] = shade <= 20 ? [GREEN_RGB, YELLOW_RGB, shade / 20] : [YELLOW_RGB, RED_RGB, (shade - 20) / 20];
      return `rgb(${from.map((c, i) => Math.round(c + (to[i] - c) * t)).join(',')})`;
    },
  };
}
