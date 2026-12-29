// The player's car: six-degree-of-freedom body on four raycast wheels.
// Chassis logic, ground queries and collisions run at 120 Hz; body, tyres and
// driveline are integrated together at 960 Hz inside each step.
// `compression` is the wheel's travel from its static position, so the hub sits
// at local height radius + compression.
import { Matrix4, Quaternion, Vector3 } from 'three';
import { CAR } from '../core/carSpec.js';
import { approach, clamp, lerp, noise2, saturate } from '../core/math.js';
import { createBody } from './body.js';
import { createCollider } from './collide.js';
import { createContact } from './contact.js';
import { AERO, AXLES, BANK, BODY, ELECTRIC, ENGINE, G, PRESETS, RHO, SUBSTEPS, SURFACES, SUSPENSION, retune } from './config.js';
import { createDriver } from './driver.js';
import { KEY_FEELS } from './keys.js';
import { createDynamics } from './dynamics.js';
import { createLapTimer } from './lap.js';
import { limitsAt } from './limits.js';
import { MID, REACH, createOverlap, measure } from './overlap.js';
import { createPowertrain } from './powertrain.js';
import { createRewind } from './rewind.js';
import { RELAX_X, RELAX_Y, TYRES, tyreForces } from './tyre.js';

const HOLD_TORQUE = 2500; // N m per wheel, keeps a stopped car where it is
const START_BEHIND = 16; // m before the line on the starting grid

const createWheel = (i) => ({
  axle: AXLES[i >> 1], tyre: TYRES[i >> 1], front: i < 2, x: 0, z: 0, // x, z: see fit()
  // Contact plane, refreshed at 120 Hz.
  gx: 0, gy: 0, gz: 0, nx: 0, ny: 1, nz: 0, surface: 'asphalt', mu: 1, drag: 0.015,
  fresh: true, blocked: false,
  // The bare ground here: its height, and its slope if it is a bank.
  high: 0, bank: false, bx: 0, by: 1, bz: 0,
  contact: false, travel: 0, rate: 0, load: 0, cos: 1, sin: 0,
  kappa: 0, tanA: 0, spinVel: 0, spin: 0, fx: 0, fy: 0, rho: 0, slipSpeed: 0,
  abs: 1, tcs: 0, tcsI: 0, free: 0,
  // Contact point relative to the centre of gravity.
  rx: 0, ry: 0, rz: 0,
});

const isBlocked = (w) => w.blocked;

export function createVehicle(ctx) {
  const { bus, input } = ctx;
  retune();
  measure();
  const b = createBody(BODY);
  const power = createPowertrain(bus);
  const driver = createDriver();
  let keyFeel = 'normal';
  const laps = createLapTimer(bus, !ctx.guest);
  const wheels = [0, 1, 2, 3].map(createWheel);
  let down = 0, airDrag = 0; // N per (m/s)^2
  const overlap = createOverlap(b);
  const collider = createCollider(b, overlap);
  const others = createDynamics(ctx, b, overlap);
  const contact = createContact(bus);

  let presetName = 'arcade', preset = PRESETS.arcade, gearbox = 'auto';
  let throttle = 0, brake = 0, handbrake = 0, reverseWait = 0, hold = 0;
  let helped = 1; // how much of the preset's extra cornering is on, 0..1
  let grounded = 4, sliding = false, time = 0, stepCount = 0;
  let waiting = false, launch = 0; // held on the starting grid; 1 to 0 in the moments after
  let vf = 0; // forward speed at the start of the step
  let motorAverage = 0, reverseFade = 1;

  const state = {
    position: new Vector3(), quaternion: new Quaternion(),
    velocity: new Vector3(), angularVelocity: new Vector3(),
    speed: 0, rpm: CAR.engine.idle, gear: 1, shifting: false,
    throttle: 0, brake: 0, handbrake: 0, steer: 0,
    engineLoad: 0, boost: 0, motorPower: 0, battery: power.battery, limiter: false,
    accelLocal: new Vector3(),
    lapTime: 0, lastLap: 0, bestLap: laps.bestLap, trackS: 0, wrongWay: false,
    turbo: true, electric: true, // what the car has; without, boost and motorPower stay 0
    // Beyond the contract: body slip angle (rad, + = travelling left of the nose).
    slip: 0, drifting: false, airborne: false, offRoad: false,
    // How many times faster than life the drive is running backwards; 0 while driving.
    rewinding: 0, lap: 0, // laps finished since the start
    // While the bodywork slides along something: {level 0..1, kind, speed, point}.
    scrape: contact.scrape,
    wheels: wheels.map(() => ({
      contact: false, point: new Vector3(), normal: new Vector3(0, 1, 0), surface: 'asphalt',
      spin: 0, spinVel: 0, steer: 0, compression: 0,
      slipRatio: 0, slipAngle: 0, slipSpeed: 0, load: 0,
    })),
  };

  // ---- World access. Everything still works on flat ground without a world.
  const flat = { height: 0, normal: new Vector3(0, 1, 0), surface: 'asphalt' };
  const groundOut = { height: 0, normal: new Vector3(0, 1, 0), surface: 'asphalt' };
  function ground(x, z, y) {
    const world = ctx.world;
    if (!world?.ground) return flat;
    const g = world.ground(x, z, y, groundOut) ?? groundOut;
    if (!Number.isFinite(g.height)) {
      groundOut.height = -50;
      groundOut.normal.set(0, 1, 0);
      return groundOut;
    }
    return g;
  }
  const nearby = [];
  let nearCount = 0;
  function findBoxes(speed) {
    nearCount = 0;
    const colliders = ctx.world?.colliders;
    if (!colliders?.query) return;
    colliders.query(b.px, b.pz, REACH + speed / 100 + 0.5, nearby);
    nearCount = nearby.length;
  }

  // ---- Pedals: holding the brake at a standstill selects reverse.
  function pedals(dt, vx, speed) {
    const gas = saturate(input.throttle), stop = saturate(input.brake);
    if (waiting) {
      // Neutral in all but name: the engine revs, the clutch is open and the wheels are held.
      throttle = gas;
      brake = stop;
      handbrake = reverseWait = 0;
      hold = HOLD_TORQUE;
      return;
    }
    if (power.gear >= 0) {
      throttle = gas;
      brake = stop;
      reverseWait = stop > 0.2 && gas < 0.1 && speed < 0.7 ? reverseWait + dt : 0;
      if (reverseWait > 0.18) power.setReverse(true);
    } else {
      throttle = stop;
      brake = gas;
      if (gas > 0.1 && vx > -0.7) {
        power.setReverse(false);
        throttle = gas;
        brake = 0;
      }
    }
    // Traction control lets the rear tyres smoke for a moment off the line.
    launch = throttle > 0.5 ? Math.max(0, launch - dt / 1.3) : 0;
    handbrake = approach(handbrake, saturate(input.handbrake), 10 * dt);
    const parked = speed < 0.6 && throttle < 0.02 && grounded > 0;
    hold = parked ? HOLD_TORQUE : Math.max(0, hold - (HOLD_TORQUE * dt) / 0.12);
  }

  // How fast a bank would lift the car (m/s); -Infinity if the ground is no bank.
  // Steep ones met at a shallow angle are walls to slide along, met head-on they
  // are climbed at the cost of speed.
  function climbRate(n) {
    if (!(n.y < BANK.gentle && n.y > BANK.wall)) return -Infinity;
    const into = -(b.vx * n.x + b.vz * n.z) / Math.hypot(n.x, n.z);
    if (n.y < BANK.steep && into < 0.6 * Math.hypot(b.vx, b.vz)) return -Infinity;
    return (into * Math.hypot(n.x, n.z)) / n.y;
  }

  // ---- Contact planes for this step.
  function sampleGround(dt) {
    for (const w of wheels) {
      const y0 = -BODY.cgY, z0 = w.z - BODY.cgZ;
      const x = b.px + b.lx * w.x + b.ux * y0 + b.dx * z0;
      const y = b.py + b.ly * w.x + b.uy * y0 + b.dy * z0;
      const z = b.pz + b.lz * w.x + b.uz * y0 + b.dz * z0;
      const g = ground(x, z, y + w.axle.hub);
      const surface = SURFACES[g.surface] ?? SURFACES.asphalt;
      const k = surface.rough > 0.01 ? 0.8 : 0.35;
      let h = g.height + (noise2(x * k, z * k) - 0.5) * surface.rough;
      w.blocked = false;
      w.high = g.height;
      const n = g.normal;
      const rate = climbRate(n);
      w.bank = rate > -Infinity;
      w.bx = n.x;
      w.by = n.y;
      w.bz = n.z;
      if (!w.fresh) {
        // Where the ground should be here if it carried on as it was.
        const expected = w.contact ? w.gy - (w.nx * (x - w.gx) + w.nz * (z - w.gz)) / w.ny : y;
        const jump = h - expected;
        const most = w.bank ? 0.35 + 1.2 * dt * Math.max(0, rate) : 0.35;
        if (jump > most || (jump > 0 && n.y < BANK.steep && !w.bank)) {
          // A wall for the bodywork, not something to drive up.
          w.blocked = true;
          w.gx = x;
          w.gy = w.contact ? expected : y - 1;
          w.gz = z;
          continue;
        }
        // A kerb or a seam reaches the wheel as a quick ramp, not as a jump.
        if (w.contact && jump > -0.4) h = expected + clamp(jump, -5 * dt - 0.006, 3.2 * dt + 0.006);
      }
      w.fresh = false;
      w.gx = x;
      w.gy = h;
      w.gz = z;
      if (n.y > 0.2) {
        w.nx = n.x;
        w.ny = n.y;
        w.nz = n.z;
      }
      w.surface = g.surface ?? 'asphalt';
      w.mu = surface.mu;
      w.drag = surface.drag;
    }
  }

  // ---- Banks taken at speed. The springs cannot turn a car uphill that fast, so it
  // is carried up the slope while it ploughs off speed over a few tenths of a second,
  // and it leaves the top at a modest climbing speed.
  let climbing = 0, groundWas = 0, groundKnown = false;
  function climb(dt) {
    climbing = Math.max(0, climbing - dt);
    let steepest = null, mean = 0;
    for (const w of wheels) {
      mean += w.high / 4;
      if (w.bank && !(steepest?.by <= w.by)) steepest = w;
    }
    const rising = groundKnown ? (mean - groundWas) / dt : 0;
    groundWas = mean;
    groundKnown = true;
    if (steepest) {
      const { bx, by, bz } = steepest;
      const flat = Math.hypot(bx, bz), slope = flat / by;
      const ex = -bx / flat, ez = -bz / flat;
      const into = b.vx * ex + b.vz * ez;
      if (into * slope > BANK.lift) {
        const slower = Math.max(BANK.lift / slope, into - BANK.slow * slope * dt) - into;
        b.vx += ex * slower;
        b.vz += ez * slower;
        climbing = 0.6;
      }
    }
    if (climbing === 0) return;

    // Follow the ground under the four wheels: up with it, but never much faster.
    const [fl, fr, rl, rr] = wheels;
    const gap = mean + b.uy * BODY.cgY - b.py, up = clamp(rising, 0, 40);
    if (gap > 0.03) b.vy = Math.max(b.vy, Math.min(up + Math.min(6, gap * 14), b.vy + 900 * dt));
    const most = Math.max(up + 0.5, BANK.lift);
    if (b.vy > most) b.vy = Math.max(most, b.vy - 400 * dt);
    const ax = fl.gx + fr.gx - rl.gx - rr.gx, ay = fl.high + fr.high - rl.high - rr.high, az = fl.gz + fr.gz - rl.gz - rr.gz;
    const cx = fl.gx + rl.gx - fr.gx - rr.gx, cy = fl.high + rl.high - fr.high - rr.high, cz = fl.gz + rl.gz - fr.gz - rr.gz;
    const ux = ay * cz - az * cy, uy = az * cx - ax * cz, uz = ax * cy - ay * cx;
    const k = 1 / Math.hypot(ux, uy, uz);
    if (uy * k < 0.5) return;
    // Quickly onto the slope, gently back to level over the top.
    const gain = (gap > -0.1 ? 10 : 3) * k, step = 160 * dt;
    b.wx += clamp((b.uy * uz - b.uz * uy) * gain - b.wx, -step, step);
    b.wz += clamp((b.ux * uy - b.uy * ux) * gain - b.wz, -step, step);
  }

  // ---- One 960 Hz step. Math.sqrt here, because Math.hypot is several times slower.
  function substep(h) {
    b.clearForces();
    b.fy = -G * b.mass;

    // Wheel travel and vertical loads.
    for (let i = 0; i < 4; i++) {
      const w = wheels[i];
      const y0 = -BODY.cgY, z0 = w.z - BODY.cgZ;
      const ax = b.lx * w.x + b.ux * y0 + b.dx * z0;
      const ay = b.ly * w.x + b.uy * y0 + b.dy * z0;
      const az = b.lz * w.x + b.uz * y0 + b.dz * z0;
      const lean = w.nx * b.ux + w.ny * b.uy + w.nz * b.uz;
      let c = -SUSPENSION.droop - 1;
      if (lean > 0.35) {
        c = (w.nx * (w.gx - b.px - ax) + w.ny * (w.gy - b.py - ay) + w.nz * (w.gz - b.pz - az)) / lean;
      }
      w.contact = c > -SUSPENSION.droop;
      w.travel = clamp(c, -SUSPENSION.droop, 0.3);
      w.rx = ax + b.ux * w.travel;
      w.ry = ay + b.uy * w.travel;
      w.rz = az + b.uz * w.travel;
      if (w.contact) {
        const vx = b.vx + b.wy * w.rz - b.wz * w.ry;
        const vy = b.vy + b.wz * w.rx - b.wx * w.rz;
        const vz = b.vz + b.wx * w.ry - b.wy * w.rx;
        w.rate = -(w.nx * vx + w.ny * vy + w.nz * vz) / lean;
      } else w.rate = 0;
    }

    let any = 0;
    for (let i = 0; i < 4; i++) {
      const w = wheels[i], a = w.axle;
      w.load = 0;
      w.fx = w.fy = w.rho = 0;
      if (w.contact) {
        const s = Math.abs(w.rate);
        const knee = SUSPENSION.kneeSpeed;
        const damped = Math.sign(w.rate) * (s < knee ? s : knee + (s - knee) * SUSPENSION.kneeSlope);
        const over = w.travel - SUSPENSION.bumpTravel;
        w.load = clamp(
          a.spring * (a.preload + w.travel) + (w.rate > 0 ? a.bump : a.rebound) * damped
            + a.arb * (w.travel - wheels[i ^ 1].travel) + (over > 0 ? SUSPENSION.stopRate * over : 0),
          0, SUSPENSION.maxLoad,
        );
      }
      const R = a.rolling;
      if (w.load > 0) {
        any++;
        // Tyre frame on the contact plane: forward, then left = normal x forward.
        let fx = b.dx * w.cos + b.lx * w.sin, fy = b.dy * w.cos + b.ly * w.sin, fz = b.dz * w.cos + b.lz * w.sin;
        const dot = fx * w.nx + fy * w.ny + fz * w.nz;
        fx -= dot * w.nx;
        fy -= dot * w.ny;
        fz -= dot * w.nz;
        const inv = 1 / Math.sqrt(fx * fx + fy * fy + fz * fz);
        fx *= inv;
        fy *= inv;
        fz *= inv;
        const sx = w.ny * fz - w.nz * fy, sy = w.nz * fx - w.nx * fz, sz = w.nx * fy - w.ny * fx;

        const vx = b.vx + b.wy * w.rz - b.wz * w.ry;
        const vy = b.vy + b.wz * w.rx - b.wx * w.rz;
        const vz = b.vz + b.wx * w.ry - b.wy * w.rx;
        const along = vx * fx + vy * fy + vz * fz;
        const side = vx * sx + vy * sy + vz * sz;
        const slipX = along - w.spinVel * R;
        const speed = Math.abs(along);
        w.kappa = clamp((w.kappa - (h * slipX) / RELAX_X) / (1 + (h * speed) / RELAX_X), -1.5, 1.5);
        w.tanA = clamp((w.tanA - (h * side) / RELAX_Y) / (1 + (h * speed) / RELAX_Y), -1.5, 1.5);
        w.slipSpeed = Math.sqrt(slipX * slipX + side * side);
        tyreForces(w.tyre, w, w.mu * a.grip, slipX, side, speed, w.front ? 99 : preset.rearSlipCap, lerp(1, preset.share, helped));

        const N = w.load;
        b.push(N * w.nx + w.fx * fx, N * w.ny + w.fx * fy, N * w.nz + w.fx * fz, w.rx, w.ry, w.rz);
        // Side force acts at the roll centre, so the springs carry the right share.
        const rc = a.rollCentre;
        b.push(w.fy * sx, w.fy * sy, w.fy * sz, w.rx + b.ux * rc, w.ry + b.uy * rc, w.rz + b.uz * rc);
        // What the preset adds to it acts at the height of the CG: it turns the car
        // without leaning it over or lifting the inner wheels.
        const more = (preset.corner - 1) * helped * w.fy, up = BODY.cgY;
        if (more) b.push(more * sx, more * sy, more * sz, w.rx + b.ux * up, w.ry + b.uy * up, w.rz + b.uz * up);
      } else {
        w.kappa *= 0.98;
        w.tanA *= 0.98;
        w.slipSpeed = 0;
      }
      w.free = -R * w.fx;
    }
    grounded = any;

    traction(h);
    const rl = wheels[2], rr = wheels[3];
    const tcsRear = Math.max(rl.tcs, rr.tcs, driver.throttleCut);
    const freeL = rl.free - resist(rl, 2) * Math.sign(rl.spinVel);
    const freeR = rr.free - resist(rr, 3) * Math.sign(rr.spinVel);
    power.drive(h, rl.spinVel, rr.spinVel, freeL, freeR, tcsRear, waiting ? 0 : 1 - saturate(handbrake * 3));

    let electric = power.eMotorPower;
    for (let i = 0; i < 4; i++) {
      const w = wheels[i], I = w.axle.inertia;
      let torque = w.free;
      if (w.front) {
        const t = motorTorque(w, i);
        torque += t;
        electric += t * w.spinVel;
      } else torque += i === 2 ? power.left : power.right;
      // Brakes and rolling drag can stop a wheel but never reverse it.
      const next = w.spinVel + (h * torque) / I;
      const stop = (h * resist(w, i)) / I;
      w.spinVel = Math.abs(next) <= stop ? 0 : next - Math.sign(next) * stop;
      w.spin += w.spinVel * h;
    }
    motorAverage += electric / SUBSTEPS;

    // Air: drag against the motion, downforce shared by the axles.
    const speed = Math.sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz);
    b.fx -= airDrag * speed * b.vx;
    b.fy -= airDrag * speed * b.vy;
    b.fz -= airDrag * speed * b.vz;
    const vf = b.vx * b.dx + b.vy * b.dy + b.vz * b.dz;
    if (vf > 0 && b.uy > 0.3) {
      const F = down * vf * vf;
      const zf = BODY.a, zr = -BODY.b;
      const f = F * AERO.front, r = F - f;
      b.push(-b.ux * f, -b.uy * f, -b.uz * f, b.dx * zf, b.dy * zf, b.dz * zf);
      b.push(-b.ux * r, -b.uy * r, -b.uz * r, b.dx * zr, b.dy * zr, b.dz * zr);
    }

    const m = driver.yawMoment * (any / 4);
    b.tx += b.ux * m;
    b.ty += b.uy * m;
    b.tz += b.uz * m;
    steady(any);
    b.integrate(h);
  }

  // Keeps the car on its wheels: leaning on a wall or riding a ledge must not tip
  // it over, and in the air it keeps its attitude instead of tumbling. Ordinary
  // body roll (under 2 degrees) never reaches this.
  function steady(contacts) {
    let nx = 0, ny = 0, nz = 0;
    for (const w of wheels) {
      nx += w.nx;
      ny += w.ny;
      nz += w.nz;
    }
    const n = 1 / Math.sqrt(nx * nx + ny * ny + nz * nz);
    const cx = (b.uy * nz - b.uz * ny) * n, cy = (b.uz * nx - b.ux * nz) * n, cz = (b.ux * ny - b.uy * nx) * n;
    const tilt = Math.sqrt(cx * cx + cy * cy + cz * cz);
    if (b.uy > 0 && tilt > 0.14) {
      const k = (contacts ? 45000 : 12000) * (1 - 0.14 / tilt);
      b.tx += cx * k;
      b.ty += cy * k;
      b.tz += cz * k;
    }
    if (contacts === 0 || tilt > 0.14) {
      b.tx -= b.wx * 2500;
      b.ty -= contacts ? 0 : b.wy * 1500;
      b.tz -= b.wz * 2500;
    }
  }

  // Friction torque available at a wheel: pedal with ABS, handbrake, stability
  // braking, parking hold and rolling drag.
  function resist(w, i) {
    const pedal = brake * w.axle.brake * w.abs;
    const hand = w.front ? 0 : handbrake * 3500;
    return pedal + hand + driver.brakes[i] + hold + w.drag * w.load * w.axle.rolling;
  }

  function motorTorque(w, i) {
    if (power.gear < 0) return -power.motor(w.spinVel, throttle * reverseFade * (1 - w.tcs));
    if (waiting || (hold > 0 && throttle < 0.02)) return 0;
    let t = power.motor(w.spinVel, throttle * (1 - w.tcs) * (1 - driver.throttleCut));
    if (vf < ELECTRIC.cutSpeed) {
      t += driver.vectoring * (i === 0 ? -1 : 1) * (1 - w.tcs);
      if (throttle < 0.05 && vf > 2) t -= 110 * saturate(vf / 12) * (brake > 0.05 ? 0.4 : 1); // lift-off regeneration
    }
    const most = ELECTRIC.frontTorque * ELECTRIC.frontRatio;
    return clamp(t, -most, most);
  }

  // ABS and traction control, per wheel, on the slip states.
  function traction(h) {
    const direction = power.gear < 0 ? -1 : 1;
    const speed = Math.abs(vf);
    for (let i = 0; i < 4; i++) {
      const w = wheels[i];
      const target = w.front ? driver.slipTarget : driver.slipTargetRear && driver.slipTargetRear + 0.2 * launch;
      const k = w.kappa * direction;
      if (brake > 0.02 && speed > 3) {
        if (k < -0.13) w.abs = Math.max(0.2, w.abs - 12 * h);
        else if (k > -0.1) w.abs = Math.min(1, w.abs + 8 * h);
      } else w.abs = Math.min(1, w.abs + 8 * h);
      if (target > 0 && throttle > 0.02 && w.load > 0) {
        const e = k - target - 0.35 / Math.max(1, speed);
        w.tcsI = clamp(w.tcsI + 20 * e * h, 0, 1);
        w.tcs = clamp(6 * e + w.tcsI, 0, 1);
      } else w.tcs = w.tcsI = 0;
    }
  }

  // ---- Poses for interpolation: previous and current step.
  const before = { p: new Vector3(), q: new Quaternion(), spin: [0, 0, 0, 0], travel: [0, 0, 0, 0], steer: [0, 0, 0, 0] };
  const now = { p: new Vector3(), q: new Quaternion(), spin: [0, 0, 0, 0], travel: [0, 0, 0, 0], steer: [0, 0, 0, 0] };
  function record(to) {
    to.p.set(
      b.px - b.ux * BODY.cgY - b.dx * BODY.cgZ,
      b.py - b.uy * BODY.cgY - b.dy * BODY.cgZ,
      b.pz - b.uz * BODY.cgY - b.dz * BODY.cgZ,
    );
    to.q.set(b.qx, b.qy, b.qz, b.qw);
    for (let i = 0; i < 4; i++) {
      to.spin[i] = wheels[i].spin;
      to.travel[i] = clamp(wheels[i].travel, -SUSPENSION.droop, 0.1);
      to.steer[i] = driver.wheelAngle(i);
    }
  }
  function keepBefore() {
    before.p.copy(now.p);
    before.q.copy(now.q);
    for (let i = 0; i < 4; i++) {
      before.spin[i] = now.spin[i];
      before.travel[i] = now.travel[i];
      before.steer[i] = now.steer[i];
    }
  }

  // ---- Placing the car.
  const basis = new Matrix4(), axisL = new Vector3(), axisU = new Vector3(), axisD = new Vector3(), quat = new Quaternion();
  // Stands the car on the ground at x, z, heading along (hx, hz).
  function place(x, y, z, hx, hz, speed = 0) {
    const g = ground(x, z, y + 0.5);
    axisU.copy(g.normal).normalize();
    axisD.set(hx, 0, hz);
    axisD.addScaledVector(axisU, -axisD.dot(axisU)).normalize();
    axisL.crossVectors(axisU, axisD);
    quat.setFromRotationMatrix(basis.makeBasis(axisL, axisU, axisD));
    b.qx = quat.x;
    b.qy = quat.y;
    b.qz = quat.z;
    b.qw = quat.w;
    b.refresh();
    b.px = x + b.ux * BODY.cgY + b.dx * BODY.cgZ;
    b.py = g.height + b.uy * BODY.cgY + b.dy * BODY.cgZ;
    b.pz = z + b.uz * BODY.cgY + b.dz * BODY.cgZ;
    b.vx = b.dx * speed;
    b.vy = b.dy * speed;
    b.vz = b.dz * speed;
    b.wx = b.wy = b.wz = 0;
    for (const w of wheels) {
      w.kappa = w.tanA = w.tcs = w.tcsI = w.travel = w.rate = 0;
      w.abs = 1;
      w.fresh = true;
      w.spinVel = speed / w.axle.rolling;
      w.load = w.axle.staticLoad;
    }
    power.reset(speed);
    driver.reset();
    contact.reset();
    reverseWait = handbrake = hold = climbing = launch = 0;
    helped = 1;
    groundKnown = false;
    vf = speed;
    velocityBefore.set(b.vx, b.vy, b.vz);
    state.accelLocal.set(0, 0, 0);
    record(now);
    keepBefore();
    state.position.copy(now.p);
    state.quaternion.copy(now.q);
    publish(0);
  }

  // ---- Track bookkeeping and recovery.
  const at = { pos: new Vector3(), tangent: new Vector3(), up: new Vector3(), right: new Vector3() };
  const good = { s: null, x: 0, y: 0, z: 0, hx: 0, hz: 1, timer: 0 };
  const lost = { off: 0, over: 0, stuck: 0, still: 0 };
  let trackHint, lastReset = -99, setback = 0;
  const where = new Vector3();

  function sampleTrack(s) {
    return ctx.track.sample(s, at) ?? at;
  }

  function blockedAt(x, y, z) {
    if (others.occupied(x, y, z, 7)) return true;
    const colliders = ctx.world?.colliders;
    if (!colliders?.query) return false;
    colliders.query(x, z, REACH + 0.5, nearby);
    for (const box of nearby) {
      if (box.kind === 'person' || Math.abs(box.cy - y - 0.7) > box.hy + 0.6) continue;
      const c = Math.cos(box.yaw), s = Math.sin(box.yaw);
      const dx = x - box.cx, dz = z - box.cz;
      const ox = Math.max(0, Math.abs(dx * c - dz * s) - box.hx);
      const oz = Math.max(0, Math.abs(dx * s + dz * c) - box.hz);
      if (Math.hypot(ox, oz) < 1.4) return true;
    }
    return false;
  }

  function placeOnTrack(s, speed = 0) {
    const { track } = ctx;
    let p = sampleTrack(s);
    for (let tries = 0; tries < 12 && blockedAt(p.pos.x, p.pos.y, p.pos.z); tries++) {
      s -= 6;
      p = sampleTrack(((s % track.length) + track.length) % track.length);
    }
    s = ((s % track.length) + track.length) % track.length;
    place(p.pos.x, p.pos.y, p.pos.z, p.tangent.x, p.tangent.z, speed);
    trackHint = s;
    state.trackS = s;
    laps.moved(s);
  }

  function reset(reason = 'manual') {
    // Asking again straight away goes further back, out of a bad spot.
    setback = time - lastReset < 4 ? setback + 25 : 0;
    lastReset = time;
    if (rewind.busy) rewind.stop();
    state.rewinding = 0;
    rewind.trouble();
    lost.off = lost.over = lost.stuck = lost.still = 0;
    good.timer = 0;
    if (ctx.track) {
      const { length } = ctx.track;
      placeOnTrack((((good.s ?? length - START_BEHIND) - setback) % length + length) % length);
    } else place(good.x, good.y, good.z, good.hx, good.hz);
    bus.emit('reset', { reason });
  }

  function spawn(behind = START_BEHIND, beside) {
    if (!ctx.track) place(0, 0, 0, 0, 1);
    else if (beside === undefined) placeOnTrack(ctx.track.length - behind);
    else {
      // A place of one's own on a grid of several: it is free, whoever stands next to it.
      const s = ctx.track.length - behind, { pos, right, tangent } = sampleTrack(s);
      place(pos.x + right.x * beside, pos.y + right.y * beside, pos.z + right.z * beside, tangent.x, tangent.z);
      trackHint = state.trackS = s;
      laps.moved(s);
    }
    good.s = ctx.track ? state.trackS : null;
    rewind.clear();
    state.rewinding = 0;
  }

  // At 30 Hz: where on the track, lap times, and whether the car needs rescuing.
  function watch(dt) {
    const speed = Math.hypot(b.vx, b.vy, b.vz);
    let onRoad = true, aligned = true, far = false;
    where.copy(now.p);
    if (ctx.track) {
      const { s, lateral, distance } = ctx.track.project(where, trackHint);
      if (Number.isFinite(s)) {
        trackHint = s;
        const p = sampleTrack(s);
        const half = (p.width ?? 9) / 2;
        const along = b.vx * p.tangent.x + b.vy * p.tangent.y + b.vz * p.tangent.z;
        const facing = b.dx * p.tangent.x + b.dz * p.tangent.z;
        laps.update(dt, s, ctx.track.length, along, facing);
        onRoad = Math.abs(lateral) < half + 0.6;
        aligned = facing > 0.6 && along > -0.5;
        far = Math.max(Math.abs(lateral), distance ?? 0) > half + 55;
        state.trackS = s;
      }
    }
    state.lapTime = laps.lapTime;
    state.lastLap = laps.lastLap;
    state.bestLap = laps.bestLap;
    state.wrongWay = laps.wrongWay;
    state.lap = laps.lap;

    const upright = b.uy > 0.9;
    let paved = 0;
    for (const w of wheels) if (w.contact && w.surface !== 'grass' && w.surface !== 'gravel') paved++;
    state.offRoad = !onRoad;
    if (onRoad && aligned && upright && paved === 4 && !collider.hit.touching && !others.touching && b.py > 0) {
      good.timer += dt;
      if (good.timer > 0.4) {
        good.s = ctx.track ? state.trackS : null;
        good.x = now.p.x;
        good.y = now.p.y;
        good.z = now.p.z;
        const n = Math.hypot(b.dx, b.dz) || 1;
        good.hx = b.dx / n;
        good.hz = b.dz / n;
      }
    } else good.timer = 0;

    const trying = throttle > 0.3 && brake < 0.1 && handbrake < 0.1;
    lost.stuck = trying && !waiting && speed < 0.7 ? lost.stuck + dt : 0;
    lost.over = b.uy < 0.4 ? lost.over + dt : 0;
    // Wild ground is a mistake to recover from, for a few seconds; a paved quay
    // or a car park beside the road is fair game.
    lost.off = !onRoad && paved < 2 ? lost.off + dt : Math.max(0, lost.off - 3 * dt);
    lost.still = grounded < 2 && speed < 0.5 ? lost.still + dt : 0;
    if (!waiting) rewind.record(lost.off > 0 || b.uy < 0.5);
    if (now.p.y < -1) reset('sea');
    else if (lost.over > 1.4) reset('rollover');
    else if (lost.stuck > 3.5 || lost.still > 2.5) reset('stuck');
    else if (lost.off > 5 || far) reset('offroad');
  }

  // ---- Publishing.
  const velocityBefore = new Vector3();
  function publish(dt) {
    state.velocity.set(b.vx, b.vy, b.vz);
    state.angularVelocity.set(b.wx, b.wy, b.wz);
    state.speed = vf;
    state.rpm = power.omega * (30 / Math.PI);
    state.gear = power.gear;
    state.shifting = power.shifting;
    state.throttle = throttle;
    state.brake = brake;
    state.handbrake = handbrake;
    state.engineLoad = saturate(power.load);
    state.boost = saturate(power.spool);
    state.motorPower = power.motorPower;
    state.battery = power.battery;
    state.limiter = power.limiter;
    state.slip = driver.slip;
    state.drifting = driver.drifting;
    state.airborne = grounded === 0;
    if (dt > 0) {
      const k = (1 - Math.exp(-dt / 0.035)) / dt;
      const ax = b.vx - velocityBefore.x, ay = b.vy - velocityBefore.y, az = b.vz - velocityBefore.z;
      const a = state.accelLocal, limit = 80 * dt, e = Math.exp(-dt / 0.035);
      a.x = a.x * e + clamp(ax * b.lx + ay * b.ly + az * b.lz, -limit, limit) * k;
      a.y = a.y * e + clamp(ax * b.ux + ay * b.uy + az * b.uz, -limit, limit) * k;
      a.z = a.z * e + clamp(ax * b.dx + ay * b.dy + az * b.dz, -limit, limit) * k;
      velocityBefore.set(b.vx, b.vy, b.vz);
    }
    for (let i = 0; i < 4; i++) {
      const w = wheels[i], out = state.wheels[i];
      out.contact = w.contact && w.load > 0;
      out.point.set(b.px + w.rx, b.py + w.ry, b.pz + w.rz);
      out.normal.set(w.nx, w.ny, w.nz);
      out.surface = w.surface;
      out.spinVel = w.spinVel;
      // The slip states ring slightly at walking pace; readers want clean values.
      const calm = saturate((Math.abs(vf) + w.slipSpeed) * 1.5 - 0.1);
      out.slipRatio = w.kappa * calm;
      out.slipAngle = Math.atan(w.tanA) * calm;
      out.slipSpeed = w.slipSpeed;
      out.load = w.load;
    }
  }

  // ---- The rewind.
  const rewind = createRewind(bus, {
    body: b, wheels, power, driver, laps,
    waiting: () => waiting,
    held: () => !!input.rewind,
    more: {
      save(to, i) {
        to[i] = throttle;
        to[i + 1] = brake;
        to[i + 2] = handbrake;
        to[i + 3] = helped;
        to[i + 4] = state.trackS;
        to[i + 5] = good.s ?? -1;
        to[i + 6] = good.x;
        to[i + 7] = good.y;
        to[i + 8] = good.z;
        to[i + 9] = good.hx;
        to[i + 10] = good.hz;
      },
      load(from, i) {
        throttle = from[i];
        brake = from[i + 1];
        handbrake = from[i + 2];
        helped = from[i + 3];
        trackHint = state.trackS = from[i + 4];
        good.s = from[i + 5] < 0 ? null : from[i + 5];
        good.x = from[i + 6];
        good.y = from[i + 7];
        good.z = from[i + 8];
        good.hx = from[i + 9];
        good.hz = from[i + 10];
      },
    },
    // The car is about to be let go again.
    settle() {
      contact.reset();
      reverseWait = hold = climbing = launch = 0;
      lost.off = lost.over = lost.stuck = lost.still = good.timer = 0;
      groundKnown = false;
      velocityBefore.set(b.vx, b.vy, b.vz);
      for (const w of wheels) w.abs = 1;
    },
  });
  // Where the wheels touch the road in a pose that was not simulated.
  function stand() {
    const y0 = -BODY.cgY;
    for (const w of wheels) {
      const z0 = w.z - BODY.cgZ, up = y0 + w.travel;
      w.rx = b.lx * w.x + b.ux * up + b.dx * z0;
      w.ry = b.ly * w.x + b.uy * up + b.dy * z0;
      w.rz = b.lz * w.x + b.uz * up + b.dz * z0;
      w.contact = w.load > 0;
    }
  }
  // Tyres neither smoke nor squeal and the engine does not pull while time runs backwards.
  function calm() {
    state.rewinding = rewind.rate;
    state.lapTime = laps.lapTime;
    state.lastLap = laps.lastLap;
    state.lap = laps.lap;
    state.wrongWay = state.drifting = state.airborne = state.offRoad = false;
    state.engineLoad = state.motorPower = 0;
    state.accelLocal.set(0, 0, 0);
    for (const w of state.wheels) w.slipRatio = w.slipAngle = w.slipSpeed = 0;
  }

  // ---- Safety net.
  const complained = new Set();
  function complain(what, error) {
    if (complained.has(what)) return;
    complained.add(what);
    console.warn(`[vehicle] ${what}; the car was put back on the road`, error ?? '');
  }
  const healthy = () => Number.isFinite(
    b.px + b.py + b.pz + b.vx + b.vy + b.vz + b.wx + b.wy + b.wz + b.qx + b.qy + b.qz + b.qw + power.omega
    + wheels[0].spinVel + wheels[1].spinVel + wheels[2].spinVel + wheels[3].spinVel
    + wheels[0].kappa + wheels[1].kappa + wheels[2].kappa + wheels[3].kappa
    + wheels[0].tanA + wheels[1].tanA + wheels[2].tanA + wheels[3].tanA,
  );

  function advance(dt) {
    keepBefore();
    if (rewind.busy) {
      rewind.step(dt);
      vf = b.vx * b.dx + b.vy * b.dy + b.vz * b.dz;
      stand();
      record(now);
      state.steer = driver.steer;
      publish(0);
      calm();
      return;
    }
    time += dt;
    const speed0 = Math.hypot(b.vx, b.vy, b.vz);
    vf = b.vx * b.dx + b.vy * b.dy + b.vz * b.dz;
    const side = b.vx * b.lx + b.vy * b.ly + b.vz * b.lz;
    const yaw = b.wx * b.ux + b.wy * b.uy + b.wz * b.uz;

    pedals(dt, vf, speed0);
    sampleGround(dt);
    sliding = driver.drifting || (Math.abs(driver.slip) > 0.17 && speed0 > 6);
    // A slide and the handbrake need the tail to let go, as on a real tyre.
    helped = driver.drifting || handbrake > 0.1 ? Math.max(0, helped - 8 * dt) : Math.min(1, helped + 1.5 * dt);
    const a = state.accelLocal;
    driver.update(dt, {
      keyFeel,
      input, vx: vf, vy: side, yaw, preset, throttle, handbrake, corner: lerp(1, preset.corner, helped),
      pathRate: (a.x * vf - a.z * side) / Math.max(25, vf * vf + side * side),
      grounded: grounded > 2, mu: 0.25 * (wheels[0].mu + wheels[1].mu + wheels[2].mu + wheels[3].mu),
      frontLoad: 0.5 * (wheels[0].load + wheels[1].load),
    });
    reverseFade = saturate(ELECTRIC.reverseSpeed + vf);
    power.logic(dt, {
      throttle: power.gear < 0 ? 0 : throttle, backwards: power.gear < 0 ? throttle * reverseFade : 0, brake, speed: vf, gearbox, sliding, airborne: grounded === 0,
    });
    for (let i = 0; i < 4; i++) {
      const angle = driver.wheelAngle(i);
      wheels[i].cos = Math.cos(angle);
      wheels[i].sin = Math.sin(angle);
    }

    findBoxes(speed0);
    collider.begin();
    others.begin(dt);
    motorAverage = 0;
    for (let i = 0; i < SUBSTEPS; i++) {
      substep(dt / SUBSTEPS);
      if (i % 4 !== 3) continue;
      others.solve((4 * dt) / SUBSTEPS, preset.wallYaw, preset.wallSpin);
      if (nearCount) collider.boxes(nearby, nearCount, preset.wallYaw, preset.wallSpin);
    }
    climb(dt);
    let low = b.uy < 0.93 || grounded < 4;
    for (const w of wheels) low ||= w.travel > 0.055 || w.blocked;
    if (low) collider.hull(ground, climbRate, climbing > 0 && !wheels.some(isBlocked));

    // Friction brakes hand part of the work to the front motors.
    let regen = 0;
    if (brake > 0.05 && vf > 3 && vf < ELECTRIC.cutSpeed) {
      regen = Math.min(ELECTRIC.frontPower, 0.5 * brake * AXLES[0].brake * (wheels[0].abs * wheels[0].spinVel + wheels[1].abs * wheels[1].spinVel));
    }
    power.motorPower = (motorAverage - regen) / 1000;

    if (!healthy()) {
      complain('the simulation produced an invalid number');
      reset('fault');
      return;
    }
    // Nothing on this car gains more than 60 m/s^2 of speed, short of being rammed:
    // anything more is an error.
    const speed1 = Math.hypot(b.vx, b.vy, b.vz), most = Math.min(speed0 + 60 * dt + others.gained, 130);
    if (speed1 > most) {
      const k = most / speed1;
      b.vx *= k;
      b.vy *= k;
      b.vz *= k;
    }
    const turn = Math.hypot(b.wx, b.wy, b.wz);
    if (turn > 9) {
      const k = 9 / turn;
      b.wx *= k;
      b.wy *= k;
      b.wz *= k;
    }

    easeOff(dt);
    const { hit } = collider, u = velocityBefore;
    contact.update(dt, hit, BODY.mass * ((b.vx - u.x) * hit.nx + (b.vy - u.y) * hit.ny + (b.vz - u.z) * hit.nz));
    others.finish(dt);
    record(now);
    state.steer = driver.steer;
    publish(dt);
    if (++stepCount % 4 === 0) watch(4 * dt);
  }

  // After a shallow brush the nose is turned a touch away from the wall, so the car slides
  // along and comes free instead of being pressed on by its own tyres. Steering into the
  // wall switches this off, and a real crash never gets here.
  function easeOff(dt) {
    const { hit } = collider;
    if (!hit.touching || !preset.wallEase || vf < 5 || hit.ny > 0.3 || hit.kind === 'ground') return;
    const into = -(b.dx * hit.nx + b.dz * hit.nz), side = b.lx * hit.nx + b.lz * hit.nz; // side: + = the wall is on the right
    if (into > 0.3 || Math.abs(side) < 0.9) return;
    const wants = saturate(1 + 2 * driver.wish * side); // 0 while the driver steers into it
    const turn = clamp(6 * (into + 0.025), 0, 0.5) * side * preset.wallEase * wants;
    if (turn * side > b.wy * side) b.wy += clamp(turn - b.wy, -14 * dt, 14 * dt);
  }

  const api = {
    state,
    step(dt) {
      try {
        advance(dt);
      } catch (error) {
        complain('a physics step failed', error);
        try {
          reset('fault');
        } catch { /* the world itself is broken; keep the last pose */ }
      }
    },
    interpolate(alpha) {
      const t = clamp(alpha, 0, 1);
      state.position.lerpVectors(before.p, now.p, t);
      state.quaternion.slerpQuaternions(before.q, now.q, t);
      for (let i = 0; i < 4; i++) {
        const out = state.wheels[i];
        out.spin = before.spin[i] + (now.spin[i] - before.spin[i]) * t;
        out.compression = before.travel[i] + (now.travel[i] - before.travel[i]) * t;
        out.steer = before.steer[i] + (now.steer[i] - before.steer[i]) * t;
      }
    },
    // The owners of dynamic objects refresh them in this same frame.
    update() { others.refresh(); },
    reset,
    // The last seconds of the drive, backwards. A call goes back a few seconds, or to just
    // before the last crash; `held` true keeps going for as long as it stays true.
    rewind: (held) => rewind.start(held),
    get rewindLeft() { return rewind.left; }, // s of driving still on the tape
    // Puts the car on the track at arc length s, already rolling at `speed`.
    placeOnTrack,
    place,
    // Start sequence. hold(true): the car stands still and the throttle only revs the
    // engine; hold(false) lets it go in the same step.
    hold(on) {
      if (waiting === !!on) return;
      waiting = !!on;
      launch = !waiting && throttle > 0.5 ? 1 : 0;
      if (waiting && power.gear < 0) power.setReverse(false);
      hold = 0;
    },
    // This car as others meet it; see "Dynamic objects" in docs/ARCHITECTURE.md.
    outline(out) {
      const flat = Math.hypot(b.dx, b.dz) || 1, fx = b.dx / flat, fz = b.dz / flat;
      out.cx = b.px + fx * MID;
      out.cz = b.pz + fz * MID;
      out.cy = b.py - BODY.cgY + CAR.height / 2;
      out.hx = CAR.width / 2 - 0.02;
      out.hy = CAR.height / 2;
      out.hz = CAR.length / 2;
      out.yaw = Math.atan2(fx, fz);
      out.vx = b.vx;
      out.vz = b.vz;
      out.yawRate = b.wy;
      out.mass = b.mass;
      return out;
    },
    // Another player's car ran into this one: what it was given, and where.
    shove(jx, jz, x, z) {
      const spin = b.wy;
      b.vx += jx / b.mass;
      b.vz += jz / b.mass;
      b.spin(0, preset.wallYaw * ((z - b.pz) * jx - (x - b.px) * jz), 0);
      const most = Math.max(preset.wallSpin, Math.abs(spin));
      b.wy = clamp(b.wy, -most, most);
    },
    // Stands the car on the starting grid with lap timing cleared: metres before the line,
    // and to the right of the middle.
    toGrid(behind, beside) {
      lost.off = lost.over = lost.stuck = lost.still = setback = 0;
      spawn(behind, beside);
      laps.clear();
      state.lapTime = state.lastLap = state.lap = 0;
      state.wrongWay = false;
      bus.emit('reset', { reason: 'grid' });
    },
    // Another car (CAR has its numbers by now) on the spot of the old one, standing still.
    wear() {
      const { x, y, z } = now.p, hx = b.dx, hz = b.dz;
      if (rewind.busy) rewind.stop();
      rewind.clear();
      state.rewinding = 0;
      retune();
      measure();
      power.wear();
      collider.wear();
      laps.wear();
      fit();
      place(x, y, z, hx, hz);
      laps.clear();
      state.bestLap = laps.bestLap;
      state.lapTime = state.lastLap = state.lap = 0;
    },
    // {lateral, brake, accel} in m/s^2 that the current preset reaches at v m/s.
    limits(v, out = {}) {
      out.relaxed = preset.relaxed;
      return limitsAt(presetName, v, out);
    },
    get assist() { return presetName; },
    setAssist(name) {
      if (!PRESETS[name] || name === presetName) return;
      presetName = name;
      preset = PRESETS[name];
      bus.emit('assist', { name, label: preset.label });
    },
    get keyFeel() { return keyFeel; },
    setKeyFeel(name) {
      if (KEY_FEELS[name]) keyFeel = name;
    },
    get gearbox() { return gearbox; },
    setGearbox(name) {
      if (name === 'auto' || name === 'manual') gearbox = name;
    },
    dispose() { off(); },
  };

  const off = bus.on('action', (name) => {
    if (name === 'rewind') rewind.start();
    else if (rewind.busy) return;
    else if (name === 'reset') reset();
    else if (name === 'shiftUp') power.request(1, vf);
    else if (name === 'shiftDown') power.request(-1, vf);
    else if (name === 'transmission') gearbox = gearbox === 'auto' ? 'manual' : 'auto';
  });

  function fit() {
    b.mass = BODY.mass;
    wheels.forEach((w, i) => { w.x = w.axle.x * (i % 2 ? -1 : 1); w.z = w.axle.z; });
    down = 0.5 * RHO * AERO.clA;
    airDrag = 0.5 * RHO * AERO.cdA;
    state.turbo = ENGINE.turbo > 0;
    state.electric = ELECTRIC.systemPower > 0;
  }

  fit();
  spawn();
  api.interpolate(1);
  return api;
}
