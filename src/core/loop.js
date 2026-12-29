export const FIXED_DT = 1 / 120;

// Fixed-step simulation with interpolated rendering. Long stalls are dropped
// rather than replayed, so returning to the tab never launches the car.
export function createLoop({ step, render }) {
  let last = 0, acc = 0, running = false, handle = 0;
  const frame = (now) => {
    if (!running) return;
    handle = requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    acc += dt;
    while (acc >= FIXED_DT) {
      step(FIXED_DT);
      acc -= FIXED_DT;
    }
    render(dt, acc / FIXED_DT);
  };
  return {
    start() {
      if (running) return;
      running = true;
      last = performance.now();
      acc = 0;
      handle = requestAnimationFrame(frame);
    },
    // One picture without waiting for the browser, for tests in a hidden tab.
    draw(dt) { render(dt, 1); },
    stop() {
      running = false;
      cancelAnimationFrame(handle);
    },
  };
}
