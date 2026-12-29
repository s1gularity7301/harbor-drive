import { approach, clamp } from './math.js';
import { createPhone } from './phone.js';

const KEYS = {
  throttle: ['KeyW', 'ArrowUp'],
  brake: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  handbrake: ['Space'],
  horn: ['KeyH'],
  lookBack: ['KeyB'],
  rewind: ['KeyR'],
};
const ACTIONS = {
  KeyC: 'camera', KeyR: 'rewind', Backspace: 'reset', KeyE: 'shiftUp', KeyQ: 'shiftDown',
  KeyM: 'transmission', KeyL: 'lights', Escape: 'pause', KeyP: 'photo', KeyN: 'mute',
};
const PAD_ACTIONS = { 3: 'rewind', 2: 'camera', 8: 'reset', 5: 'shiftUp', 4: 'shiftDown', 9: 'pause' };

const deadzone = (v, d) => (Math.abs(v) < d ? 0 : (v - Math.sign(v) * d) / (1 - d));

// Raw driver intent only. Steering assists live in the physics department.
export function createInput(bus) {
  const down = new Set();
  const padHeld = new Set();
  const state = {
    throttle: 0, brake: 0, steer: 0, handbrake: 0, horn: false, lookBack: false, rewind: false,
    lookX: 0, lookY: 0, analog: false, wheel: false, enabled: true,
    phone: null,
    divert: null, // set during a party: hears the actions instead of the bus
  };
  state.phone = createPhone(bus, () => state.enabled); // an iPhone as the steering wheel

  const act = (name) => (state.divert ? state.divert(name) : bus.emit('action', name));
  const isDown = (name) => KEYS[name].some((k) => down.has(k));

  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    if (e.repeat) return;
    down.add(e.code);
    if (ACTIONS[e.code]) act(ACTIONS[e.code]);
  });
  addEventListener('keyup', (e) => down.delete(e.code));
  addEventListener('blur', () => down.clear());

  state.update = (dt) => {
    const pad = [...(navigator.getGamepads?.() ?? [])].find((p) => p?.connected);
    let throttle = isDown('throttle') ? 1 : 0;
    let brake = isDown('brake') ? 1 : 0;
    // + = left, matching the car's local X axis.
    let steer = (isDown('left') ? 1 : 0) - (isDown('right') ? 1 : 0);
    let handbrake = isDown('handbrake') ? 1 : 0;
    let horn = isDown('horn');
    state.analog = state.wheel = false;
    state.lookX = state.lookY = 0;

    if (pad) {
      const axis = deadzone(pad.axes[0] ?? 0, 0.08);
      const rt = pad.buttons[7]?.value ?? 0;
      const lt = pad.buttons[6]?.value ?? 0;
      if (axis || rt > 0.02 || lt > 0.02) state.analog = true;
      if (axis) steer = -Math.sign(axis) * Math.abs(axis) ** 1.4;
      throttle = Math.max(throttle, rt);
      brake = Math.max(brake, lt);
      if (pad.buttons[0]?.pressed) handbrake = 1;
      if (pad.buttons[10]?.pressed) horn = true;
      state.lookX = deadzone(pad.axes[2] ?? 0, 0.12);
      state.lookY = deadzone(pad.axes[3] ?? 0, 0.12);
      for (const [index, name] of Object.entries(PAD_ACTIONS)) {
        const pressed = pad.buttons[index]?.pressed;
        if (pressed && !padHeld.has(index) && (state.enabled || name === 'pause')) act(name);
        if (pressed) padHeld.add(index); else padHeld.delete(index);
      }
    }

    const { phone } = state;
    phone.update(dt);
    if (phone.live) {
      // A steering key goes before the phone, so the keyboard always works.
      if (!steer) {
        steer = phone.steer;
        state.analog = state.wheel = true;
      }
      throttle = Math.max(throttle, phone.throttle);
      brake = Math.max(brake, phone.brake);
      if (phone.handbrake) handbrake = 1;
      horn ||= phone.horn;
    }

    if (!state.enabled) throttle = brake = steer = handbrake = 0;
    state.rewind = state.enabled && (isDown('rewind') || !!pad?.buttons[3]?.pressed);
    const ramp = state.analog ? 40 : 1;
    state.throttle = approach(state.throttle, throttle, dt * (throttle > state.throttle ? 5 : 9) * ramp);
    state.brake = approach(state.brake, brake, dt * (brake > state.brake ? 6 : 12) * ramp);
    state.steer = clamp(steer, -1, 1);
    state.handbrake = handbrake;
    if (horn !== state.horn && !state.divert) bus.emit('horn', { on: horn });
    state.horn = horn;
    state.lookBack = isDown('lookBack') || !!pad?.buttons[11]?.pressed || phone.lookBack;
  };
  return state;
}
