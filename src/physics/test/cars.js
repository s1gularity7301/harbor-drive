// One car against the others: the straight, the steering keys and a lap by human hands.
//   node src/physics/test/cars.js nowaki [arcade|sport|sim]
import { lap, openTrack } from './lap.js';
import { print, response } from './feel.js';
import { openRig } from './rig.js';

const [id = 'gth', preset = 'arcade'] = process.argv.slice(2);
const rig = await openRig();
const { CAR, setCar } = await rig.load('src/core/carSpec.js');
setCar(id);

// Full throttle for a minute, then full brakes.
{
  const { vehicle, state, input, step } = rig.car({ preset });
  vehicle.place(0, 0, 0, 0, 1, 0);
  input.throttle = 1;
  const at = {}, shifts = [];
  let top = 0, gear = 1;
  for (let i = 0; i < 120 * 60; i++) {
    step();
    const v = state.speed * 3.6;
    for (const k of [100, 200, 300]) if (v >= k) at[k] ??= (i / 120).toFixed(2);
    if (state.gear !== gear) shifts.push(`${gear = state.gear}@${v.toFixed(0)}`);
    top = Math.max(top, v);
  }
  input.throttle = 0;
  input.brake = 1;
  while (state.speed > 100 / 3.6) step();
  const from = state.position.clone();
  while (state.speed > 0.5) step();
  console.log(`${CAR.name}, ${preset}: 0-100 ${at[100]} s, 0-200 ${at[200]} s, 0-300 ${at[300]} s, top ${top.toFixed(0)} km/h, 100-0 ${from.distanceTo(state.position).toFixed(1)} m; gears ${shifts.join(' ')}`);
}

print([80, 120, 180, 250].map((kmh) => response(rig, { preset, kmh })));

const on = await openTrack(rig);
for (const [k, [look, delay, effort]] of [[0.8, 0.25, 0.08], [1.1, 0.215, 0.12], [1.1, 0.18, 0.2], [1.5, 0.215, 0.2]].entries()) {
  const r = lap(rig, on, { preset, look, delay, effort, seed: k + 1 });
  console.log(`lap ${r.time.toFixed(1)} s, resets ${r.resets}, off the line ${r.off.toFixed(2)} m (most ${r.max.toFixed(1)}), wheels off ${r.over.toFixed(1)} s, presses per bend ${r.presses.toFixed(1)}, jerk ${r.jerk.toFixed(2)} g/s ${r.where}`);
}
