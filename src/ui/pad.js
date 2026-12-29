// Menu navigation from a gamepad. Driving input stays in core/input.js; the
// Start button also arrives from there as the 'pause' action.
const BUTTONS = { 0: 'confirm', 1: 'back', 4: 'prevTab', 5: 'nextTab', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };

export function createMenuPad(handle) {
  const held = new Map(); // name -> time of the next repeat
  let armed = false;
  return {
    reset() { armed = false; },
    update() {
      const pad = [...(navigator.getGamepads?.() ?? [])].find((p) => p?.connected);
      if (!pad) return;
      const x = pad.axes[0] ?? 0, y = pad.axes[1] ?? 0;
      const now = performance.now();
      const on = {};
      for (const [index, name] of Object.entries(BUTTONS)) on[name] = !!pad.buttons[index]?.pressed;
      on.up ||= y < -0.6;
      on.down ||= y > 0.6;
      on.left ||= x < -0.6;
      on.right ||= x > 0.6;
      for (const name in on) {
        if (!on[name]) {
          held.delete(name);
          continue;
        }
        const due = held.get(name);
        const fresh = due === undefined;
        const repeats = name === 'up' || name === 'down' || name === 'left' || name === 'right';
        if (fresh || (repeats && now >= due)) {
          held.set(name, now + (fresh ? 380 : 110));
          // Buttons already down when the menu opened do not count.
          if (armed) handle(name);
        }
      }
      armed = true;
    },
  };
}
