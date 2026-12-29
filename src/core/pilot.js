// Test driver behind ?pilot: follows the driving line with real physics.
//   __pilot.to(s)              fast-forward until the car reaches lap position s
//   __pilot.to(s, {flatFrom})  the same, flat out from flatFrom on
//   await __pilot.show(frames) draw that many frames with the car frozen
//   __pilot.run()              drive in real time
// Set __pilot.keys = true to steer with on/off keys instead of a stick.
export function installPilot(game) {
  const { ctx, modules, state, loop } = game;
  const { vehicle, guide } = modules;
  const { input, track } = ctx;
  const at = {};
  const pilot = { keys: false, pace: 1, flat: false };
  input.update = () => {};

  function steer() {
    const speed = Math.max(1, state.speed), s = state.trackS ?? 0, look = 6 + speed * 0.42;
    track.sample(s + look, at);
    const l = guide.lateralAt(s + look);
    const x = at.pos.x - at.right.x * l - state.position.x, z = at.pos.z - at.right.z * l - state.position.z;
    const q = state.quaternion;
    const fx = 2 * (q.x * q.z + q.w * q.y), fz = 1 - 2 * (q.x * q.x + q.y * q.y);
    const want = (Math.atan2(fz * x - fx * z, fx * x + fz * z) * 2 * speed) / look;
    const gap = want - state.angularVelocity.y, most = 12 / speed;
    input.analog = !pilot.keys;
    if (pilot.keys) input.steer = Math.abs(gap) > 0.05 ? Math.sign(gap) : 0;
    else {
      const x1 = Math.max(-1, Math.min(1, (want + gap * 0.25) / most));
      input.steer = Math.sign(x1) * Math.abs(x1) ** 0.6;
    }
    const goal = guide.speedAt(s + speed * 0.12) * pilot.pace;
    input.throttle = pilot.flat || speed < goal - 0.5 ? 1 : 0;
    input.brake = !pilot.flat && speed > goal + 0.8 ? 1 : 0;
  }

  const step = vehicle.step.bind(vehicle);
  vehicle.step = (dt) => {
    vehicle.interpolate(1);
    steer();
    step(dt);
  };

  pilot.to = (target, { flatFrom } = {}) => {
    loop.stop();
    let steps = 0;
    for (; steps < 120 * 240; steps++) {
      pilot.flat = flatFrom !== undefined && state.trackS > flatFrom && state.trackS < target;
      vehicle.step(1 / 120);
      if (Math.abs(state.trackS - target) < 2) break;
    }
    pilot.flat = false;
    return { s: Math.round(state.trackS), kmh: Math.round(state.speed * 3.6), seconds: +(steps / 120).toFixed(1) };
  };
  pilot.show = async (frames = 60) => {
    loop.stop();
    for (let i = 0; i < frames; i++) {
      loop.draw(1 / 30);
      if (i % 5 === 4) await new Promise((resolve) => setTimeout(resolve, 0));
    }
    return { ...guide.advice };
  };
  pilot.run = () => loop.start();
  window.__pilot = pilot;
}
