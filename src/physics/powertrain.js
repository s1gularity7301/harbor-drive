// Engine, dual-clutch gearbox, rear motor on the gearbox input, two front motors. A car
// without motors, or without turbos, has zeros in cars.js.
import { approach, clamp, lerp, rng, saturate, smoothstep, table } from '../core/math.js';
import { AXLES, ELECTRIC, ENGINE, GEARBOX, RPM } from './config.js';

// Worked out from the car's numbers by p.wear().
let torqueAt, ratios, final, efficiency, TOP, FAST; // FAST: the gear for top speed
let k = 1; // how much higher this engine revs than the GT-H, for the shift points
let fastest = 960; // rad/s, a net under the engine speed
const ratio = (g) => (g > 0 ? ratios[g] * final : 0);
// Gear speed is judged from road speed, so wheelspin never triggers a shift.
const roadRpm = (g, speed) => (speed / AXLES[1].rolling) * ratio(g) * RPM;

const curves = new Map(); // one per engine, kept: with several cars this runs all the time
export function wear() {
  torqueAt = curves.get(ENGINE.torque);
  if (!torqueAt) curves.set(ENGINE.torque, torqueAt = table(ENGINE.torque));
  ({ ratios, final, efficiency } = GEARBOX);
  TOP = ratios.length - 1;
  FAST = GEARBOX.cruise ? TOP - 1 : TOP;
  k = ENGINE.redline / 8000;
  fastest = Math.max(960, (1.1 * ENGINE.limiter) / RPM);
}

const UP = { swap: 0.04, fill: 0.1, done: 0.18 };
const DOWN = { swap: 0.02, blipMax: 0.2, engage: 0.06 };
const REVERSE = 1530; // N m at the rear axle, going backwards

export function createPowertrain(bus) {
  wear();
  const random = rng(8);
  const p = {
    gear: 1, shifting: false, omega: ENGINE.idle / RPM, spool: 0, battery: 0.85,
    limiter: false, load: 0, motorPower: 0,
    // Written by drive() and motors() for the wheel loop.
    left: 0, right: 0, eMotorPower: 0, inputSpeed: 0,
  };
  let throttle = 0, backwards = 0; // backwards: the pedal while in reverse
  let from = 1, to = 1, clock = -1, engageAt = 0; // shift in progress while clock >= 0
  let mated = false; // clutch fully closed
  let cut = 1, grip = 1; // engine torque and clutch capacity factors during a shift
  let mood = 0, sinceShift = 1, holdAuto = 0, limited = 0;
  let sinceLift = 9, pull = 0; // seconds of hard throttle, decides whether a lift pops
  let rearMotor = 0, frontMotor = 0;

  function shiftTo(g) {
    if (clock >= 0 || g === p.gear || g < 1 || g > TOP) return false;
    from = p.gear;
    to = g;
    clock = 0;
    engageAt = 0;
    sinceShift = 0;
    p.shifting = true;
    bus.emit('shift', { from, to });
    if (to > from && throttle > 0.9 && random.chance(0.5)) bus.emit('backfire', { strength: 0.7 });
    return true;
  }

  function runShift(dt) {
    if (clock < 0) {
      cut = grip = 1;
      return;
    }
    clock += dt;
    if (to > from) {
      if (clock >= UP.swap) p.gear = to;
      cut = saturate((clock - UP.fill) / (UP.done - UP.fill));
      // Partial clutch capacity hands the engine's inertia to the wheels as a shove.
      grip = clock < UP.swap ? 1 : lerp(0.45, 1, saturate((clock - UP.fill) / (UP.done - UP.fill)));
      if (clock >= UP.done) clock = -1;
    } else {
      if (clock >= DOWN.swap) p.gear = to;
      const target = p.inputSpeed * 0.98;
      if (!engageAt && clock > DOWN.swap && (p.omega >= target || clock > DOWN.blipMax)) engageAt = clock;
      cut = 1;
      grip = engageAt ? lerp(0.1, 1, saturate((clock - engageAt) / DOWN.engage)) : 0.04;
      if (engageAt && clock > engageAt + DOWN.engage) clock = -1;
    }
    p.shifting = clock >= 0;
  }

  // Shift decisions, once per chassis step.
  p.logic = (dt, c) => {
    throttle = c.throttle;
    backwards = c.backwards;
    mood = approach(mood, Math.max(throttle, c.brake * 0.9), dt * (throttle > mood ? 6 : 0.35));
    sinceShift += dt;
    holdAuto = Math.max(0, holdAuto - dt);
    limited = p.limiter ? limited + dt : Math.max(0, limited - 0.5 * dt);

    if (p.gear < 0) {
      cut = grip = 0;
    } else {
      const speed = Math.max(0, c.speed);
      const manual = c.gearbox === 'manual' || holdAuto > 0;
      const g = p.gear;
      if (clock < 0 && !c.airborne) {
        if (g > 1 && roadRpm(g, speed) < 1150 && sinceShift > 0.15) {
          // Protects the engine in manual mode too.
          let low = g;
          while (low > 1 && roadRpm(low, speed) < 1500) low--;
          shiftTo(low);
        } else if (!manual) {
          const rpm = roadRpm(g, speed);
          const upAt = lerp(3400 * k, GEARBOX.upshiftRpm, saturate(mood * 1.15));
          const sliding = c.sliding && limited < 0.35;
          const useful = g < FAST || (g < TOP && mood < 0.8);
          if (useful && c.brake < 0.05 && sinceShift > 0.25 && !sliding && (throttle > 0.05 || mood < 0.4)
              && (rpm > upAt || (p.omega * RPM > upAt && rpm > upAt * 0.9))) {
            shiftTo(g + 1);
          } else if (g > 1 && sinceShift > (c.brake > 0.05 ? 0.24 : 0.4)) {
            const downBelow = c.brake > 0.05 ? lerp(3000 * k, 6800 * k, saturate(mood)) : 3000 * k;
            if (throttle > 0.85) {
              // Kick-down goes straight to the lowest useful gear.
              let low = g;
              while (low > 1 && roadRpm(low - 1, speed) < k * (low === 2 ? 4200 : 6300)) low--;
              shiftTo(low);
            } else if (throttle < 0.05 || c.brake > 0.05 || rpm < 2000) {
              if (roadRpm(g - 1, speed) < downBelow) shiftTo(g - 1);
            }
          }
        }
      }
      runShift(dt);
    }

    // Overrun: pops for a while after lifting off at high revs.
    const rpm = p.omega * RPM;
    if (throttle > 0.05) {
      pull = throttle > 0.6 ? Math.min(1.2, pull + dt) : Math.max(0, pull - dt);
      sinceLift = 0;
    } else {
      if (sinceLift === 0 && pull > 0.3 && p.spool > 0.4) bus.emit('blowoff', { boost: p.spool });
      sinceLift += dt;
      if (sinceLift < 1.5 && pull > 0.7 && rpm > 3500 && random.chance(8 * dt)) {
        bus.emit('backfire', { strength: 0.4 + 0.6 * random() });
      }
      if (sinceLift >= 1.5) pull = 0;
    }

    const boostTarget = p.gear > 0 && ENGINE.turbo ? throttle * saturate((rpm - 1400) / 2000) : 0;
    p.spool += (boostTarget - p.spool) * (1 - Math.exp(-dt / (boostTarget > p.spool ? ENGINE.spoolUp : ENGINE.spoolDown)));

    // Motors meet the fast part of the demand, within what the battery gives.
    const charge = saturate((p.battery - 0.05) / 0.1) * 0.7 + 0.3;
    frontMotor = c.speed < ELECTRIC.cutSpeed ? ELECTRIC.frontPower * charge : 0;
    rearMotor = Math.min(ELECTRIC.systemPower * charge - frontMotor * throttle, ELECTRIC.rearPower)
      * (1 - smoothstep(...ELECTRIC.rearFade, c.speed));
    p.battery = clamp(p.battery - (p.motorPower * 1000 * dt) / ELECTRIC.capacity, 0.03, 1);
    // The engine tops the battery up whenever it has power to spare.
    if (throttle < 0.7 && c.speed > 5) p.battery = Math.min(1, p.battery + (25000 * dt) / ELECTRIC.capacity);
  };

  p.request = (step, speed) => {
    const g = p.gear + step;
    if (p.gear < 1 || g < 1 || g > TOP) return;
    if (step < 0 && roadRpm(g, speed) > ENGINE.redline) return;
    if (shiftTo(g)) holdAuto = 4; // in automatic, a paddle pull is respected for a while
  };

  // Torque at one front wheel, N m, + = forward.
  p.motor = (spinVel, demand) => {
    if (p.limiter && p.gear > 0) return 0;
    const w = Math.max(1, Math.abs(spinVel) * ELECTRIC.frontRatio);
    return Math.min(ELECTRIC.frontTorque * demand, (0.5 * frontMotor * demand) / w) * ELECTRIC.frontRatio;
  };

  // One 960 Hz step of engine, clutch and differential. freeL and freeR are the
  // wheel torques already known; the clutch solves for the torque that locks it.
  p.drive = (h, wl, wr, freeL, freeR, tcs, clutch) => {
    const G = ratio(p.gear);
    const rpm = p.omega * RPM;
    if (rpm > ENGINE.limiter) p.limiter = true;
    else if (rpm < ENGINE.limiter - 180) p.limiter = false;

    const blip = p.shifting && to < from && !engageAt;
    const pedal = p.limiter ? 0 : blip ? 1 : throttle * cut * (1 - tcs);
    p.load = pedal;
    const friction = 30 + 0.012 * rpm;
    let engine = torqueAt(rpm) * (1 - ENGINE.turbo + ENGINE.turbo * p.spool) * pedal - friction * (1 - pedal);
    if (rpm < ENGINE.idle + 40) engine += clamp((ENGINE.idle + 40 - rpm) * 1.5, 0, 260);

    // Backwards without front motors: a gear as short as the first, on the rear wheels. As
    // strong as the motors of the GT-H are backwards, and the engine is heard working.
    if (p.gear < 0 && !ELECTRIC.frontTorque) {
      const back = backwards * (1 - tcs) * clutch * REVERSE;
      const aim = Math.max(ENGINE.idle + 1700 * backwards, -0.5 * (wl + wr) * ratio(1) * RPM);
      p.load = 0.5 * backwards;
      p.omega += (aim / RPM - p.omega) * Math.min(1, 9 * h);
      p.inputSpeed = 0;
      p.limiter = false;
      const transfer = clamp(400 * (wl - wr), -0.3 * back - 60, 0.3 * back + 60);
      p.left = 0.5 * (-back - transfer);
      p.right = 0.5 * (-back + transfer);
      return;
    }

    if (G === 0) {
      p.omega = Math.max(40, p.omega + (engine / ENGINE.inertia) * h);
      p.left = p.right = 0;
      p.inputSpeed = 0;
      return;
    }

    const input = 0.5 * G * (wl + wr);
    p.inputSpeed = input;
    // The limiter holds the motors back too, or they would drag the engine past it.
    const eMotor = p.limiter ? 0 : clutch * (1 - tcs) * cut
      * Math.min(ELECTRIC.rearTorque * throttle, (rearMotor * throttle) / Math.max(30, input));
    const Iw = AXLES[1].inertia;
    const eta = efficiency;
    const inputAcc = (G * (freeL + freeR + eMotor * G * eta)) / (2 * Iw);
    const inputSoft = (G * G) / (2 * Iw);

    // Closed above a crawl; below it the clutch bites as the revs rise, higher
    // up the range the harder the driver asks (3500 rpm at full throttle).
    const inputRpm = input * RPM;
    if (inputRpm < 950) mated = false;
    const bite = 1000 + 2100 * throttle;
    const engage = mated ? 1 : saturate((Math.max(rpm, inputRpm) - bite) / 1200);
    const cap = GEARBOX.clutchTorque * engage * grip * clutch * (1 - 0.8 * tcs);
    const need = (p.omega - input + h * (engine / ENGINE.inertia - inputAcc)) / (h * (1 / ENGINE.inertia + inputSoft));
    const Tc = clamp(need, -cap, cap);
    if (!mated && inputRpm > 1000 && Math.abs(p.omega - input) < 12) mated = true;

    p.omega = clamp(p.omega + ((engine - Tc) / ENGINE.inertia) * h, 40, fastest);
    const axleTorque = (Tc + eMotor) * G * eta;
    const lock = 100 + (axleTorque > 0 ? 0.35 : 0.2) * Math.abs(axleTorque);
    const transfer = clamp(400 * (wl - wr), -lock, lock);
    p.left = (axleTorque - transfer) / 2;
    p.right = (axleTorque + transfer) / 2;
    p.eMotorPower = eMotor * input;
  };

  p.setReverse = (on) => {
    clock = -1;
    p.shifting = false;
    p.gear = on ? -1 : 1;
    mated = false;
    sinceShift = 0;
    cut = grip = 1;
  };

  p.wear = wear;

  // For the rewind: gear, revs and boost as they were, with no shift under way.
  p.keep = (to, i) => {
    to[i] = p.gear;
    to[i + 1] = p.omega;
    to[i + 2] = p.spool;
    to[i + 3] = p.battery;
  };
  p.recall = (from, i, speed) => {
    p.reset(speed);
    p.gear = from[i];
    p.omega = from[i + 1];
    p.spool = from[i + 2];
    p.battery = from[i + 3];
  };

  p.reset = (speed = 0) => {
    clock = -1;
    p.shifting = false;
    p.gear = 1;
    while (p.gear < TOP && roadRpm(p.gear, speed) > 6500 * k) p.gear++;
    p.omega = Math.max(ENGINE.idle, roadRpm(p.gear, speed)) / RPM;
    mated = speed > 8;
    p.spool = p.motorPower = p.load = 0;
    p.limiter = false;
    mood = pull = limited = 0;
    sinceLift = 9;
    sinceShift = 1;
    holdAuto = 0;
    cut = grip = 1;
  };
  return p;
}
