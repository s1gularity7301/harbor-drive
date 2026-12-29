// Every car must go backwards when the brake is held at a standstill, and forwards again.
//   node src/physics/test/reverse.js
import { openRig } from './rig.js';

const rig = await openRig();
const { setCar } = await rig.load('src/core/carSpec.js'), { CARS } = await rig.load('src/car/garage.js');
const slope = (grade) => ({ ground(x, z, y, out) { // climbing towards -z, so reversing goes uphill
  out.height = 60 - z * grade; out.normal.set(0, 1, grade).normalize(); out.surface = 'asphalt'; return out;
} });
let bad = 0;
for (const id of Object.keys(CARS)) for (const preset of ['arcade', 'sport', 'sim']) {
  setCar(id);
  const line = [];
  for (const grade of [0, 0.12]) {
    const { vehicle, state, input, step } = rig.car({ preset, world: slope(grade) });
    vehicle.place(0, 60, 0, 0, 1, 0);
    input.throttle = 1;
    for (let i = 0; i < 120 * 2; i++) step(); // from speed, as in a game: braking comes first
    input.throttle = 0; input.brake = 1;
    let n = 0; while (state.gear > 0 && n++ < 120 * 8) step();
    const from = state.position.z; let half = 0, rpm = 0;
    for (let i = 0; i < 120 * 4; i++) { step(); if (!half && state.speed < -10 / 3.6) half = i / 120; rpm = Math.max(rpm, state.rpm); }
    const back = from - state.position.z, v = -state.speed * 3.6;
    input.brake = 0; input.throttle = 1;
    for (let i = 0; i < 120 * 3; i++) step();
    const ok = back > 9 && v > 17 && v < 36 && state.gear > 0 && state.velocity.z > 8;
    if (!ok) bad++;
    line.push(`${(100 * grade).toFixed(0)} %: ${back.toFixed(1)} m in 4 s, ${v.toFixed(0)} km/h, 10 km/h after ${half.toFixed(2)} s, ${rpm.toFixed(0)} rpm, then forwards ${(state.velocity.z * 3.6).toFixed(0)} km/h${ok ? '' : '  WRONG'}`);
  }
  console.log(id.padEnd(7), preset.padEnd(7), line.join(' | '));
}
console.log(bad ? `${bad} wrong` : 'all cars reverse');
process.exitCode = bad ? 1 : 0;
