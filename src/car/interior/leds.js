// Shift lights fill from both ends towards the centre, then flash.
import * as THREE from 'three';
import { CAR } from '../../core/carSpec.js';
import { clamp } from '../../core/math.js';
import { LED_COUNT } from './wheel.js';

const OFF = new THREE.Color(0.012, 0.013, 0.014), GREEN = new THREE.Color(0.1, 2.2, 0.5), AMBER = new THREE.Color(2.6, 1.1, 0.08);
const RED = new THREE.Color(3.2, 0.16, 0.08), BLUE = new THREE.Color(0.5, 0.9, 3.4);

export function createShiftLights(set) {
  let clock = 0, shown = -1;
  const update = (dt, rpm, limiter) => {
    clock += dt;
    const first = 0.65 * CAR.engine.redline, half = LED_COUNT / 2, lit = Math.round(clamp((rpm - first) / (CAR.engine.redline - 150 - first), 0, 1) * half);
    const flash = limiter || rpm > CAR.engine.redline - 60, on = !flash || (clock * 14) % 1 < 0.5, next = lit * 4 + (flash ? 2 : 0) + (on ? 1 : 0);
    if (next === shown) return false;
    shown = next;
    for (let i = 0; i < LED_COUNT; i++) {
      const d = Math.min(i, LED_COUNT - 1 - i);
      set(i, flash ? (on ? BLUE : OFF) : d < lit ? (d < 3 ? GREEN : d < 5 ? AMBER : RED) : OFF);
    }
    return true;
  };
  update(0, 0, false);
  return { update };
}
