// Runs the real vehicle and chase camera without a browser. `root` may be another
// copy of the project, so that two versions can be compared with the same test.
//   const rig = await openRig(root); const car = rig.car({ preset: 'arcade' });
import { pathToFileURL, fileURLToPath } from 'node:url';

export const DT = 1 / 120;
export const HERE = fileURLToPath(new URL('../../../', import.meta.url));

globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.window ??= {};

export async function openRig(root = HERE) {
  const base = pathToFileURL(root.replace(/[\\/]*$/, '/'));
  const load = (path) => import(new URL(path, base));
  const [three, { createBus }, { createVehicle }, { createCameras }] = await Promise.all([
    load('node_modules/three/build/three.module.js'), load('src/core/bus.js'),
    load('src/physics/vehicle.js'), load('src/camera/index.js'),
  ]);

  // Flat, dry, endless asphalt unless a world is given.
  function car({ preset = 'arcade', world, track, analog = false } = {}) {
    const input = { throttle: 0, brake: 0, steer: 0, handbrake: 0, lookX: 0, lookY: 0, analog: !!analog, wheel: analog === 'wheel' };
    const bus = createBus();
    const ctx = {
      bus, input, track, dynamics: [], camera: new three.PerspectiveCamera(50, 16 / 9, 0.1, 6000),
      world: world ?? {
        ground(x, z, y, out) {
          out.height = 0;
          out.normal.set(0, 1, 0);
          out.surface = 'asphalt';
          return out;
        },
      },
    };
    const vehicle = createVehicle(ctx);
    vehicle.setAssist(preset);
    const cameras = createCameras(ctx);
    const { state } = vehicle;
    const last = { x: 0, z: 0 };
    let time = 0;
    const c = {
      ctx, bus, input, vehicle, cameras, state, lateral: 0, get time() { return time; },
      // One physics step, and the camera at 60 pictures a second.
      step() {
        last.x = state.velocity.x;
        last.z = state.velocity.z;
        vehicle.step(DT);
        vehicle.interpolate(1);
        const { x, z } = state.velocity, v = Math.hypot(x, z) || 1;
        c.lateral = ((x - last.x) * z - (z - last.z) * x) / v / DT; // m/s^2, + = left
        time += DT;
        if (Math.round(time / DT) % 2 === 0) cameras.update(2 * DT, state);
      },
      // Holds the speed as a calm right foot would.
      cruise(v) {
        input.throttle = Math.max(0, Math.min(1, 0.22 + v / 140 + (v - state.speed) * 0.5));
      },
      heading() {
        const q = state.quaternion;
        return Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y));
      },
      roll() { // rad, + = leaning to the right, as in a left bend
        const q = state.quaternion;
        return Math.asin(2 * (q.x * q.y + q.w * q.z));
      },
      // How the car sits in the picture: how far its nose is turned from the line of sight,
      // its place across the screen (-1..1), and the roll of the body against the view.
      picture() {
        const { camera } = ctx, { position } = state;
        const sight = Math.atan2(position.x - camera.position.x, position.z - camera.position.z);
        const p = new three.Vector3().copy(position);
        p.y += 0.6;
        p.project(camera);
        const right = new three.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
        return { yaw: wrap(c.heading() - sight), x: p.x, roll: c.roll() + Math.asin(right.y) };
      },
    };
    return c;
  }
  return { car, load, three, root };
}

export const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
