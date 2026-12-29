// Chase, hood, cockpit and orbit cameras. Everything is solved relative to the
// interpolated car pose, never as a chase in world space, so frame-time noise
// cannot shake the car on screen. A zero dt (paused game) holds the view still.
import { Euler, Quaternion, Vector3 } from 'three';
import { CAR } from '../core/carSpec.js';
import { clamp, damp, lerp, noise2, saturate, smoothstep, wrapAngle } from '../core/math.js';

const MODES = ['chase', 'hood', 'cockpit', 'orbit'];
const FAR = 6000;
// fov is vertical, [standing, at 90 m/s].
const VIEWS = {
  chase: { fov: [50, 69], near: 0.25 },
  hood: { fov: [54, 70], near: 0.15 },
  cockpit: { fov: [60, 68], near: 0.08 },
  orbit: { fov: [38, 38], near: 0.1 },
};
const CHASE = { distance: 5.9, height: 1.72, aim: 0.95, clearance: 0.45 };
// How fast the view turns after the car, 1/s: lagging a little, and by `wide` rad or more.
const FOLLOW = { calm: 2.2, keen: 4.4, wide: 0.24 };
// Turning the view into a bend: look this many seconds ahead, by this share of the angle.
const LEAD = { time: 1.6, share: 0.65, most: 0.34 };
const HOOD = { x: 0, y: 0.95, z: 0.98 };
const TAIL = { x: 0, y: 1.02, get z() { return CAR.rearAxleZ - CAR.rearOverhang - 0.06; } };

const UP = new Vector3(0, 1, 0);

export function createCameras(ctx) {
  const { camera, bus, input } = ctx;
  let mode = 'chase', lastDriving = 'chase', cut = true;

  // Car pose this frame.
  const q = new Quaternion(), p = new Vector3();
  const nose = new Vector3();
  const accel = new Vector3(); // smoothed, car axes
  let speed = 0, yawRate = 0, heading = 0, travel = 0;

  // Chase state, all relative to the car.
  let lag = 0; // camera yaw minus target yaw
  let lastTarget = 0, floorY = 0, climb = 0, slope = 0, stretch = 0, arm = 1, lean = 0, corner = 0, lead = 0, lift = 0;
  // Head and look state.
  const head = new Vector3(), headSpeed = new Vector3();
  let gaze = 0, stickX = 0, stickY = 0, time = 0, trauma = 0;

  const eye = new Vector3(), aim = new Vector3(), dir = new Vector3(), spot = new Vector3();
  const turnQ = new Quaternion(), euler = new Euler(0, 0, 0, 'YXZ');

  // Menu showcase: a slow, composed move around the car, seen from its lit side.
  let showing = false, shownMode = 'chase';
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const orbit = { yaw: 2.5, pitch: 0.2, distance: 6.2, wantYaw: 2.5, wantPitch: 0.2, wantDistance: 6.2, clock: 0 };

  function setMode(next) {
    if (!MODES.includes(next) || next === mode) return;
    if (mode !== 'orbit') lastDriving = mode;
    mode = next;
    cut = true;
    if (mode === 'orbit') {
      // Start from a three-quarter front view, wherever the car points.
      orbit.yaw = orbit.wantYaw = heading + 0.65;
      orbit.pitch = orbit.wantPitch = 0.17;
      orbit.distance = orbit.wantDistance = 6.2;
    }
    bus.emit('camera', { mode });
  }

  // ---- World queries; both are optional.
  const groundOut = { height: 0, normal: new Vector3(0, 1, 0), surface: 'asphalt' };
  function groundHeight(x, z, y) {
    const world = ctx.world;
    if (!world?.ground) return 0;
    const g = world.ground(x, z, y, groundOut) ?? groundOut;
    return Number.isFinite(g.height) ? g.height : -Infinity;
  }

  let t0 = 0, t1 = 1; // the part of a segment inside a box, narrowed axis by axis
  function slab(o, d, h) {
    if (Math.abs(d) < 1e-6) {
      if (Math.abs(o) > h) t1 = -1;
      return;
    }
    const u = (-h - o) / d, v = (h - o) / d;
    t0 = Math.max(t0, Math.min(u, v));
    t1 = Math.min(t1, Math.max(u, v));
  }

  const near = [];
  // Share of the way from a to b that is free of walls.
  function clearShare(a, b, margin) {
    const colliders = ctx.world?.colliders;
    if (!colliders?.query) return 1;
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
    colliders.query((a.x + b.x) / 2, (a.z + b.z) / 2, Math.hypot(dx, dz) / 2 + 1, near);
    let share = 1;
    for (const box of near) {
      if (box.kind === 'person' || box.kind === 'pole' || box.kind === 'prop') continue;
      const c = Math.cos(box.yaw), s = Math.sin(box.yaw);
      const ox = a.x - box.cx, oz = a.z - box.cz;
      t0 = 0;
      t1 = 1;
      slab(ox * c - oz * s, dx * c - dz * s, box.hx + margin);
      slab(ox * s + oz * c, dx * s + dz * c, box.hz + margin);
      slab(a.y - box.cy, dy, box.hy + margin * 0.5);
      if (t0 < t1 && t0 > 0) share = Math.min(share, t0);
    }
    return share;
  }

  // ---- Shared per-frame signals.
  function follow(dt, state) {
    p.copy(state.position);
    q.copy(state.quaternion);
    nose.set(0, 0, 1).applyQuaternion(q);
    speed = state.speed;
    heading = Math.atan2(nose.x, nose.z);
    const v = state.velocity;
    const flat = Math.hypot(v.x, v.z);
    // Angle from the nose to where the car is really going; meaningless when slow or reversing.
    const slide = speed > 1 ? wrapAngle(Math.atan2(v.x, v.z) - heading) : 0;
    travel = damp(travel, clamp(slide, -1, 1) * smoothstep(4, 12, flat), 6, dt);
    yawRate = damp(yawRate, state.angularVelocity.y, 8, dt);
    const a = state.accelLocal;
    accel.x = damp(accel.x, clamp(a.x, -25, 25), 7, dt);
    accel.y = damp(accel.y, clamp(a.y, -25, 25), 12, dt);
    accel.z = damp(accel.z, clamp(a.z, -25, 25), 5, dt);
    stickX = damp(stickX, input.lookX ?? 0, 9, dt);
    stickY = damp(stickY, input.lookY ?? 0, 9, dt);
    trauma = Math.max(0, trauma - dt * 1.7);
    time += dt;
  }

  // How far the road ahead turns away from the nose, so that a bend and its exit come
  // into view before the car gets there. 0 when the car is not following the road.
  const here = {}, there = {};
  function roadAhead(state) {
    const track = ctx.track, v = Math.abs(speed);
    if (!track?.sample || v < 5) return 0;
    track.sample(state.trackS, here);
    const road = Math.atan2(here.tangent.x, here.tangent.z);
    const along = Math.cos(road - heading), way = along < 0 ? -1 : 1;
    const beside = Math.abs((p.x - here.pos.x) * here.right.x + (p.z - here.pos.z) * here.right.z) - here.width / 2;
    const following = smoothstep(0.6, 0.9, Math.abs(along)) * (1 - smoothstep(1, 5, beside)) * smoothstep(5, 16, v);
    if (following === 0) return 0;
    track.sample(state.trackS + way * clamp(v * LEAD.time, 14, 90), there);
    const bend = wrapAngle(Math.atan2(there.pos.x - here.pos.x, there.pos.z - here.pos.z) - heading);
    return clamp(bend * LEAD.share, -LEAD.most, LEAD.most) * following;
  }

  const shake = (seed, rate) => (noise2(time * rate, seed) - 0.5) * 2;

  // ---- Chase
  function chase(dt, state) {
    // Aim between the nose and the direction of travel: a slide shows the car's flank.
    const target = heading + travel * 0.55;
    if (cut) {
      lag = 0;
      floorY = p.y;
      climb = 0;
      slope = nose.y;
      stretch = lean = corner = lead = lift = 0;
      arm = 1;
    } else {
      lag = wrapAngle(lag - wrapAngle(target - lastTarget));
      // A small turn happens inside the picture and the view drifts after it; only a
      // big one takes the camera along. So the steering is seen on the car itself.
      lag = clamp(damp(lag, 0, lerp(FOLLOW.calm, FOLLOW.keen, saturate(Math.abs(lag) / FOLLOW.wide)), dt), -1.2, 1.2);
      // Height follows the road, not the suspension, so the body is seen to move.
      floorY = damp(floorY + climb * dt, p.y, 9, dt);
      floorY = clamp(floorY, p.y - 0.35, p.y + 0.35);
    }
    lastTarget = target;
    slope = damp(slope, nose.y, 3.5, dt);

    const v = Math.abs(speed);
    stretch = damp(stretch, clamp(accel.z * 0.05, -0.4, 0.65), 3.2, dt);
    lean = damp(lean, clamp(accel.x, -15, 15), 3.5, dt);
    corner = damp(corner, clamp(yawRate * 0.1 + travel * 0.2, -0.2, 0.2) * smoothstep(3, 14, v), 2.5, dt);
    lead = damp(lead, input.lookBack ? 0 : roadAhead(state), 3.2, dt);

    const back = input.lookBack ? Math.PI : 0;
    const yaw = target + lag + back - stickX * 2.4;
    const flatDir = dir.set(Math.sin(yaw), 0, Math.cos(yaw));
    const along = Math.cos(yaw - heading); // the slope helps only when looking along the car
    const distance = CHASE.distance + 0.9 * smoothstep(0, 85, v) + stretch;
    const raise = CHASE.height + 0.12 * smoothstep(20, 80, v) + stickY * 1.1;

    aim.set(p.x, floorY + CHASE.aim, p.z);
    eye.copy(aim).addScaledVector(flatDir, -distance);
    eye.y = floorY + raise - distance * slope * along * 0.85;
    // The camera's own inertia: it drifts to the outside of a corner.
    eye.x -= flatDir.z * lean * 0.008;
    eye.z += flatDir.x * lean * 0.008;

    const free = clearShare(aim, eye, 0.25);
    arm = free < arm ? Math.max(free, 0.2) : damp(arm, free, 2.5, dt);
    if (arm < 0.999) eye.lerpVectors(aim, eye, arm);
    const ground = groundHeight(eye.x, eye.z, eye.y) + CHASE.clearance;
    const need = Math.max(0, ground - eye.y);
    lift = need > lift ? need : damp(lift, need, 4, dt);
    eye.y += lift;

    // Look past the car along the road, turned into the corner.
    const ahead = 7;
    const view = yaw + (back ? -corner : clamp(corner + lead, -0.42, 0.42));
    spot.set(p.x + Math.sin(view) * ahead, floorY + 0.85 + ahead * slope * along * 0.85, p.z + Math.cos(view) * ahead);
    const flat = Math.hypot(spot.x - eye.x, spot.z - eye.z);
    let pitch = Math.atan2(spot.y - eye.y, flat);
    let turn = Math.atan2(spot.x - eye.x, spot.z - eye.z);
    let roll = lean * 0.0005; // hardly any, and into the bend: the body roll shows against it

    const jolt = trauma * trauma, hum = smoothstep(45, 95, v) * 0.0009;
    pitch += shake(3, 17) * (jolt * 0.045 + hum);
    turn += shake(7, 15) * (jolt * 0.04 + hum);
    roll += shake(11, 13) * jolt * 0.05;
    eye.y += shake(19, 16) * jolt * 0.12;
    camera.position.copy(eye);
    camera.quaternion.setFromEuler(euler.set(pitch, turn + Math.PI, roll));
  }

  // ---- Views fixed to the car. Yaw + = left, pitch + = up.
  function mount(point, yaw, pitch, roll) {
    camera.position.set(point.x, point.y, point.z).applyQuaternion(q).add(p);
    camera.quaternion.copy(q).multiply(turnQ.setFromEuler(euler.set(pitch, Math.PI + yaw, roll)));
  }

  function rearView() {
    const jolt = trauma * trauma;
    mount(TAIL, Math.PI, -0.03 + shake(3, 17) * jolt * 0.03, shake(5, 15) * jolt * 0.03);
  }

  function hood() {
    if (input.lookBack) return rearView();
    const v = Math.abs(speed), jolt = trauma * trauma, hum = 0.0007 * smoothstep(10, 90, v);
    return mount(
      HOOD,
      clamp(yawRate * 0.05 + travel * 0.25, -0.2, 0.2) - stickX * 1.6,
      -0.035 - stickY * 0.5 + shake(3, 21) * (jolt * 0.03 + hum),
      shake(5, 19) * (jolt * 0.03 + hum * 0.7),
    );
  }

  function cockpit(dt, state) {
    // The head is a damped mass on a neck: it lags behind the car's acceleration.
    const steps = Math.max(1, Math.ceil(dt / 0.008)), h = dt / steps;
    for (let i = 0; i < steps && h > 0; i++) {
      for (const axis of ['x', 'y', 'z']) {
        const pull = -clamp(accel[axis], -18, 18) * (axis === 'y' ? 0.6 : 1);
        headSpeed[axis] += (pull - 210 * head[axis] - 21 * headSpeed[axis]) * h;
        head[axis] = clamp(head[axis] + headSpeed[axis] * h, -0.07, 0.07);
      }
    }
    if (input.lookBack) return rearView();
    const v = Math.abs(speed);
    const want = clamp(state.steer * 0.4 * smoothstep(1, 8, v) + yawRate * 0.07 + travel * 0.3, -0.3, 0.3);
    gaze = damp(gaze, want, 4, dt);

    let rough = 0;
    for (const w of state.wheels) if (w.contact) rough += w.surface === 'grass' || w.surface === 'gravel' ? 0.9 : 0.25;
    const hum = rough * smoothstep(3, 85, v), jolt = trauma * trauma;
    spot.set(
      CAR.eye.x + head.x + shake(3, 23) * hum * 0.0006,
      CAR.eye.y + head.y + shake(5, 29) * hum * 0.0014 + shake(8, 14) * jolt * 0.02,
      CAR.eye.z + head.z,
    );
    return mount(
      spot,
      gaze - stickX * 1.9,
      -0.045 - head.z * 0.25 - stickY * 0.6 + shake(13, 26) * hum * 0.0007 + shake(3, 17) * jolt * 0.035,
      head.x * 0.55 + shake(17, 15) * jolt * 0.04,
    );
  }

  // ---- Orbit, on real time so that it works while the game is paused.
  function orbitView() {
    const now = performance.now();
    const real = clamp((now - orbit.clock) / 1000, 0, 0.1);
    orbit.clock = now;
    orbit.wantYaw -= (input.lookX ?? 0) * 2.2 * real;
    orbit.wantPitch = clamp(orbit.wantPitch + (input.lookY ?? 0) * 1.4 * real, -0.05, 1.45);
    orbit.yaw = damp(orbit.yaw, orbit.wantYaw, 14, real);
    orbit.pitch = damp(orbit.pitch, orbit.wantPitch, 14, real);
    orbit.distance = damp(orbit.distance, orbit.wantDistance, 10, real);
    aim.set(p.x, p.y + 0.55, p.z);
    const flat = Math.cos(orbit.pitch);
    dir.set(Math.sin(orbit.yaw) * flat, Math.sin(orbit.pitch), Math.cos(orbit.yaw) * flat);
    eye.copy(aim).addScaledVector(dir, orbit.distance);
    const free = clearShare(aim, eye, 0.2);
    if (free < 1) eye.lerpVectors(aim, eye, Math.max(free, 0.35));
    eye.y = Math.max(eye.y, groundHeight(eye.x, eye.z, Math.max(eye.y, p.y + 1)) + 0.16);
    camera.position.copy(eye);
    camera.up.copy(UP);
    camera.lookAt(aim);
  }

  // Menu shots as angles off the car's heading, in order of preference; positive
  // values mean the side the sun is on. Front three-quarter first, then round the car.
  const SHOTS = [0.7, 1.15, 2.3, 0.42, -0.7, -2.3];
  let shot = 0, shotHeld = 0;

  // Is a vehicle on the line from the car to the lens, now or a moment from now?
  function blocked() {
    const bodies = ctx.dynamics ?? [];
    const x = eye.x - aim.x, z = eye.z - aim.z, len = x * x + z * z || 1;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      if (!b.active || b.kind !== 'vehicle') continue;
      for (let lead = 0; lead <= 0.8; lead += 0.8) {
        const bx = b.cx + b.vx * lead - aim.x, bz = b.cz + b.vz * lead - aim.z;
        const t = Math.min(1.15, Math.max(0.25, (bx * x + bz * z) / len));
        if (Math.hypot(bx - x * t, bz - z * t) < b.hz * 0.75 + 0.7) return true;
      }
    }
    return false;
  }

  // Places eye for one shot and tells whether it sees the car clearly.
  function frameShot(index, t, lit) {
    const yaw = heading + lit * SHOTS[index] + 0.14 * Math.sin(t * 0.085);
    const pitch = 0.1 + 0.025 * Math.sin(t * 0.061 + 1.7);
    const distance = 6.6 + 0.4 * Math.sin(t * 0.047);
    dir.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    eye.copy(aim).addScaledVector(dir, distance);
    const free = clearShare(aim, eye, 0.2);
    if (free < 1) eye.lerpVectors(aim, eye, Math.max(free, 0.5));
    return free > 0.85 && !blocked();
  }

  function showView() {
    const now = performance.now();
    const t = still ? 0 : now / 1000;
    aim.set(p.x, p.y + 0.6, p.z);
    const sun = ctx.sun?.direction;
    const lit = sun && Math.sin(Math.atan2(sun.x, sun.z) - heading) < 0 ? -1 : 1;
    // Hold a shot until something gets in the way, and go back to the best one later.
    if (!frameShot(shot, t, lit) || (shot > 0 && now - shotHeld > 6000)) {
      let next = 0;
      while (next < SHOTS.length - 1 && !frameShot(next, t, lit)) next++;
      if (next !== shot) shotHeld = now;
      shot = next;
      frameShot(shot, t, lit);
    }
    eye.y = Math.max(eye.y, groundHeight(eye.x, eye.z, Math.max(eye.y, p.y + 1)) + 0.35);
    camera.position.copy(eye);
    camera.up.copy(UP);
    camera.lookAt(aim);
    // Leave room for the menu: the car sits right of centre, or above it in a tall window.
    const half = Math.tan((camera.fov * Math.PI) / 360);
    const wide = camera.aspect > 1.1;
    if (wide) camera.rotateY(Math.atan(0.27 * half * camera.aspect));
    camera.rotateX(-Math.atan((wide ? 0.14 : 0.3) * half));
  }

  function showcase(on) {
    if (on === showing) return;
    showing = on;
    if (on) {
      shownMode = mode;
      setMode('orbit');
    } else setMode(shownMode === 'orbit' ? lastDriving : shownMode);
  }

  function lens() {
    const view = VIEWS[mode];
    const t = saturate(Math.abs(speed) / 90);
    let fov = lerp(view.fov[0], view.fov[1], t * (1.35 - 0.35 * t))
      + (mode === 'orbit' ? 0 : clamp(accel.z * 0.16, -1.5, 2.2));
    if (ctx.fov) fov = ctx.fov(fov); // for a view of another shape
    if (Math.abs(camera.fov - fov) > 0.005 || camera.near !== view.near || camera.far !== FAR) {
      camera.fov = fov;
      camera.near = view.near;
      camera.far = FAR;
      camera.updateProjectionMatrix();
    }
  }

  // ---- Mouse
  const canvas = ctx.renderer?.domElement;
  let dragging = null;
  const onDown = (e) => {
    if (mode !== 'orbit' || (e.button !== 0 && e.pointerType === 'mouse')) return;
    dragging = { id: e.pointerId, x: e.clientX, y: e.clientY };
    canvas.setPointerCapture?.(e.pointerId);
  };
  const onMove = (e) => {
    if (!dragging || e.pointerId !== dragging.id) return;
    orbit.wantYaw -= (e.clientX - dragging.x) * 0.006;
    orbit.wantPitch = clamp(orbit.wantPitch + (e.clientY - dragging.y) * 0.005, -0.05, 1.45);
    dragging.x = e.clientX;
    dragging.y = e.clientY;
  };
  const onUp = (e) => {
    if (dragging?.id === e.pointerId) dragging = null;
  };
  const onWheel = (e) => {
    if (mode !== 'orbit') return;
    e.preventDefault();
    orbit.wantDistance = clamp(orbit.wantDistance * Math.exp(clamp(e.deltaY, -240, 240) * 0.0012), 2.6, 24);
  };
  if (canvas) {
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });
  }

  const off = [
    bus.on('action', (name) => {
      if (showing) return;
      if (name === 'camera') setMode(MODES[(MODES.indexOf(mode) + 1) % MODES.length]);
      else if (name === 'photo') setMode(mode === 'orbit' ? lastDriving : 'orbit');
    }),
    // Modules built after this one learn the opening view.
    bus.on('ready', () => bus.emit('camera', { mode })),
    bus.on('reset', () => { cut = true; }),
    bus.on('impact', ({ impulse }) => {
      trauma = Math.min(1, trauma + 0.9 * Math.sqrt(saturate((impulse - 300) / 45000)));
    }),
  ];

  return {
    get mode() { return mode; },
    setMode,
    showcase,
    update(dt, state) {
      if (!state) return;
      follow(dt, state);
      if (cut) {
        travel = yawRate = gaze = 0;
        accel.set(0, 0, 0);
        head.set(0, 0, 0);
        headSpeed.set(0, 0, 0);
      }
      // Backwards and faster than life: the height comes from the car, the rest keeps up.
      const back = state.rewinding || 0;
      climb = cut || back ? 0 : damp(climb, state.velocity.y, 3, dt);
      if (mode === 'chase') chase(dt * Math.max(1, back), state);
      else if (mode === 'hood') hood();
      else if (mode === 'cockpit') cockpit(dt, state);
      else if (showing) showView();
      else orbitView();
      cut = false;
      lens();
      // Audio and effects read the listener before the frame is drawn.
      camera.updateMatrixWorld();
    },
    dispose() {
      off.forEach((remove) => remove());
      if (!canvas) return;
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('wheel', onWheel);
    },
  };
}
