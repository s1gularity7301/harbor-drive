// Drives the real vehicle on a flat, dry road and writes down what it reaches.
// The result is the LIMITS table in limits.js. After changing any tuning, run
//   node src/physics/measure.js nowaki
// from the project folder and paste its output there.
import { Vector3 } from 'three';
import { setCar } from '../core/carSpec.js';
import { createVehicle } from './vehicle.js';

const DT = 1 / 120;
const SPEEDS = [8, 14, 22, 30, 40, 50, 60, 70, 80, 90];

function rig(preset) {
  const world = {
    ground(x, z, y, out) {
      out.height = 0;
      out.normal.set(0, 1, 0);
      out.surface = 'asphalt';
      return out;
    },
  };
  const input = { throttle: 0, brake: 0, steer: 0, handbrake: 0, analog: false };
  const car = createVehicle({ bus: { on: () => () => {}, emit() {} }, input, world });
  car.setAssist(preset);
  return { car, input, state: car.state, flat: new Vector3() };
}

// Full key at a held speed: the mean centripetal acceleration once settled.
function lateral(preset, v) {
  const { car, input, state } = rig(preset);
  car.place(0, 0, 0, 0, 1, v);
  let sum = 0, n = 0;
  for (let t = 0; t < 3; t += DT) {
    input.steer = t > 0.3 ? 1 : 0;
    input.throttle = Math.max(0, Math.min(1, 0.25 + v / 140 + (v - state.speed) * 0.4));
    car.step(DT);
    if (t > 1.8) {
      sum += state.angularVelocity.y * Math.hypot(state.velocity.x, state.velocity.z);
      n++;
    }
  }
  return sum / n;
}

// Speed against time on full pedal, as the slope around each speed.
function slope(preset, from, pedal, seconds) {
  const { car, input, state } = rig(preset);
  car.place(0, 0, 0, 0, 1, from);
  const speeds = [];
  input[pedal] = 1;
  for (let t = 0; t < seconds; t += DT) {
    car.step(DT);
    speeds.push(state.speed);
    if (pedal === 'brake' && state.speed < 1) break;
  }
  return (v) => {
    const half = pedal === 'brake' ? 3 : 5;
    const near = (x) => speeds.findIndex((s) => (pedal === 'brake' ? s <= x : s >= x));
    const a = near(pedal === 'brake' ? v + half : v - half), b = near(pedal === 'brake' ? v - half : v + half);
    return a < 0 || b <= a ? 0 : Math.abs(speeds[b] - speeds[a]) / ((b - a) * DT);
  };
}

export function measure(preset, speeds = SPEEDS) {
  const slowing = slope(preset, 97, 'brake', 12), pulling = slope(preset, 1, 'throttle', 60);
  return speeds.map((v) => [v, lateral(preset, v), slowing(v), pulling(v)].map((x) => +x.toFixed(2)));
}

if (globalThis.process?.argv?.[1]?.endsWith('measure.js')) {
  setCar(process.argv[2] ?? 'gth');
  for (const preset of ['arcade', 'sport', 'sim']) {
    console.log(`    ${preset}: [\n${measure(preset).map((row) => `      [${row.join(', ')}],`).join('\n')}\n    ],`);
  }
}
