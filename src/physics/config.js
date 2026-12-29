// Vehicle parameters. Sources and estimates: docs/research/vehicle.md. Values that
// were tuned away from the research say so.
import { CAR } from '../core/carSpec.js';
import { DRIVE } from './cars.js';
import { t } from '../core/lang.js';

export const G = 9.81;
export const RHO = 1.225;
export const SUBSTEPS = 8; // 960 Hz: the wheel/tyre mode needs it
export const DEG = Math.PI / 180;
export const RPM = 60 / (2 * Math.PI); // rad/s to rpm

// The numbers of the car being driven: its spec.js and cars.js put together. The objects
// stay the same ones when the car changes, only what is in them does.
export const BODY = { inertia: {} };
export const AXLES = [{}, {}]; // front, rear
export const AERO = {}, ENGINE = {}, GEARBOX = {}, ELECTRIC = {};
// Cornering the arcade car can hold, m/s^2: base + aero * v^2. Keys ask for a share of it.
export const GRIP = {};

export function retune() {
  const car = DRIVE[CAR.id];
  const cgZ = CAR.frontAxleZ - (1 - CAR.frontWeight) * CAR.wheelbase; // behind the origin
  Object.assign(BODY, {
    mass: CAR.mass,
    cgY: CAR.cgHeight,
    cgZ,
    a: CAR.frontAxleZ - cgZ, // CG to front axle
    b: cgZ - CAR.rearAxleZ, // CG to rear axle
  });
  Object.assign(BODY.inertia, car.inertia);
  AXLES.forEach((axle, i) => {
    const front = i === 0;
    Object.assign(axle, car.axles[i], {
      x: (front ? CAR.trackFront : CAR.trackRear) / 2,
      z: front ? CAR.frontAxleZ : CAR.rearAxleZ,
      hub: front ? CAR.tyre.front.radius : CAR.tyre.rear.radius,
      staticLoad: (CAR.mass * G * (front ? CAR.frontWeight : 1 - CAR.frontWeight)) / 2,
    });
    axle.preload = axle.staticLoad / axle.spring; // compression at rest
  });
  Object.assign(AERO, car.aero);
  Object.assign(ENGINE, CAR.engine, car.engine);
  Object.assign(GEARBOX, car.gearbox);
  Object.assign(ELECTRIC, car.electric);
  // Measured on the GT-H; for the others in proportion to tyres, downforce and weight.
  GRIP.base = 11.8 * car.axles[0].grip;
  GRIP.aero = CAR.id === 'gth' ? 5.2e-4 : (5.2e-4 * (car.aero.clA / 1.3) * 1750) / CAR.mass;
}
retune();

export const SUSPENSION = {
  bumpTravel: 0.075, // hard cornering at 300 km/h just stays off the stops
  droop: 0.07,
  stopRate: 600000,
  maxLoad: 45000, // keeps a kerb or a landing from launching the car
  kneeSpeed: 0.3, // m/s, dampers blow off above it
  kneeSlope: 0.45,
};

// mu multiplies tyre peaks; drag is rolling resistance; rough is bump height in metres.
export const SURFACES = {
  asphalt: { mu: 1, drag: 0.015, rough: 0.0022 },
  concrete: { mu: 0.97, drag: 0.015, rough: 0.0026 },
  paint: { mu: 0.92, drag: 0.015, rough: 0.0022 },
  metal: { mu: 0.8, drag: 0.015, rough: 0.003 },
  gravel: { mu: 0.6, drag: 0.07, rough: 0.014 },
  grass: { mu: 0.52, drag: 0.06, rough: 0.018 },
};

// Banks beside the road, by the height of their normal: below `gentle` they are too
// steep to take at speed, below `wall` they stop the car like one. `lift` is the
// climbing speed (m/s) that the car may keep, so a ramp never becomes a launch pad;
// above it the car loses `slow` times the slope in m/s^2.
export const BANK = { gentle: 0.985, steep: 0.78, wall: 0.62, lift: 4.5, slow: 160 };

// How the driver's input becomes steering; see driver.js.
// kAlpha: share of the front tyre's peak slip angle that full input may ask for.
// quick: speed of the hands on a key (1/s) when slow and when fast; tau for a stick (s).
// soften: extra curve on the stick. curve: how gently mid-range asks for slip.
// align: how far the wheels follow the direction of travel when released.
// yawHold: rad of steer per rad/s of turn that is missing.
const keyboard = {
  kAlpha: 1, countersteer: 0.6, curve: 0.45, align: 0.7, yawHold: 0.35, yawDamp: 6000,
  rearSteer: [1.2 * DEG, 2 * DEG], swingDamp: [5000, 9000],
  // Steering keys (keys.js), [in town, from 215 km/h]: share of the grip per second, `first`
  // up to the knee and `rest` beyond it, growing by `insist` per second of holding on. `back`
  // is the unwinding (1/s) after a soft `shoulder` (s), `swap` what the other key adds.
  first: [4.6, 2.9], knee: [0.7, 0.55], rest: [1.8, 1.2], insist: 2.5,
  back: [10, 7.5], shoulder: 0.12, swap: 3, catch: 9, round: 40,
};
const gamepad = {
  kAlpha: 1, countersteer: 0.35, tau: 0.06, tauReturn: 0.045, soften: 0.5, curve: 0.45, align: 0.6,
  yawHold: 0.3, yawDamp: 4000, rearSteer: [2.2 * DEG, 2.2 * DEG], swingDamp: [10000, 10000],
};

export const PRESETS = {
  arcade: {
    label: t('街機', 'Arcade'),
    // corner: cornering force against the real tyre. share: see tyreForces. yield: share of
    // the power held back at full steering. relaxed: share of the cornering that the driving
    // line counts on; the rest is in hand for a late or an early turn.
    corner: 1.2, share: 0.5, yield: 0.4, relaxed: 0.66,
    keyboard,
    gamepad,
    tcs: 0.14, tcsTurn: 0.2, tcsDrift: 0.35, esc: 1, escBeta: 8 * DEG, vectoring: 1, spinGuard: 12000,
    rearSlipCap: 2, driftHold: 1, wallYaw: 0.45, wallSpin: 2.2, wallEase: 1,
  },
  sport: {
    label: t('運動', 'Sport'),
    corner: 1.16, share: 0.6, yield: 0.3, relaxed: 0.67,
    keyboard: {
      ...keyboard, kAlpha: 1, countersteer: 0.4, yawDamp: 3000,
      first: [4.8, 3.2], knee: [0.7, 0.55], rest: [1.9, 1.2], back: [11, 8.5], shoulder: 0.08,
      rearSteer: [0.5 * DEG, 0.8 * DEG], swingDamp: [1500, 3000],
    },
    gamepad: {
      ...gamepad, kAlpha: 1.15, countersteer: 0.2, yawDamp: 2000,
      rearSteer: [0.8 * DEG, 0.8 * DEG], swingDamp: [3000, 3000],
    },
    tcs: 0.2, tcsTurn: 0.22, tcsDrift: 0.45, esc: 0.45, escBeta: 13 * DEG, vectoring: 1, spinGuard: 6000,
    rearSlipCap: 3, driftHold: 0.5, wallYaw: 0.7, wallSpin: 3.5, wallEase: 0.5,
  },
  sim: {
    label: t('擬真', 'Simulation'),
    corner: 1, share: 1, yield: 0, relaxed: 0.78,
    keyboard: {
      ...keyboard, kAlpha: 1.15, countersteer: 0.15, yawDamp: 0,
      first: [2.6, 2], rest: [2.6, 2], insist: 0, back: [7, 6], shoulder: 0.05, swap: 4, catch: 6,
      rearSteer: [0, 0], swingDamp: [0, 0],
    },
    gamepad: { ...gamepad, kAlpha: 1.6, countersteer: 0, yawDamp: 0, rearSteer: [0, 0], swingDamp: [0, 0] },
    tcs: 0, tcsTurn: 0, tcsDrift: 0, esc: 0, escBeta: 99, vectoring: 0.5, spinGuard: 0,
    rearSlipCap: 99, driftHold: 0, wallYaw: 1, wallSpin: 8, wallEase: 0,
  },
};

// A wheel is turned by whole hands: it is precise by itself and needs no easing. `curve` is
// set so that the sideways pull grows evenly with the angle of the phone.
for (const preset of Object.values(PRESETS)) {
  const { gamepad } = preset;
  preset.wheel = { ...gamepad, kAlpha: Math.min(gamepad.kAlpha, 1.15), tau: 0.022, tauReturn: 0.022, soften: 0, curve: 0.55 };
}
