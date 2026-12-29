// What the hands do while a steering key is down.
//
// A key says only "left" or "right", so how far is a matter of how long. The first part of
// the grip comes quickly and the rest takes its time: a tap is a small correction, half a
// second is a bend, a long hold asks for everything. Letting go starts gently, so a short
// lift trims a bend instead of throwing it away, and then unwinds faster than it wound up.
import { approach, lerp, saturate, smoothstep } from '../core/math.js';

// The player's choice: how fast the hands are, against the settings in config.js.
export const KEY_FEELS = { soft: 0.7, normal: 1, quick: 1.6 };

const TOWN = 8, FAST = 60; // m/s
const at = (pair, fast) => lerp(pair[0], pair[1], fast);

// u: share of the grip asked for, -1..1, + = left. patience: seconds beyond the knee.
export const createHands = () => ({ u: 0, patience: 0, ease: 0 });

export function turnHands(hands, key, set, speed, catching, dt) {
  const fast = saturate((speed - TOWN) / (FAST - TOWN));
  const { u } = hands;
  if (catching) {
    // Into a slide there is no time to be gentle.
    hands.u = approach(u, key, set.catch * dt);
    hands.ease = 1;
    return hands.u;
  }
  if (key === 0 || key * u < 0) {
    hands.patience = 0;
    hands.ease = Math.min(1, hands.ease + dt / (key === 0 ? set.shoulder : set.shoulder * 0.4));
    const rate = at(set.back, fast) * hands.ease;
    hands.u = approach(u * Math.exp(-rate * dt), 0, (key === 0 ? 0.15 : set.swap) * hands.ease * dt);
    return hands.u;
  }
  const size = Math.abs(u);
  hands.ease = Math.max(0, hands.ease - dt / 0.05);
  const knee = at(set.knee, fast);
  const beyond = smoothstep(knee - 0.12, knee + 0.08, size);
  hands.patience = beyond > 0.5 ? hands.patience + dt : 0;
  const rest = at(set.rest, fast) * (1 + set.insist * hands.patience);
  hands.u = approach(u, key, lerp(at(set.first, fast), rest, beyond) * dt);
  return hands.u;
}
