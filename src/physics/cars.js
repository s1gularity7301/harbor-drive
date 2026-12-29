// How each car drives, over the measures in its spec.js. The GT-H is the one from
// docs/research/vehicle.md and the measure for the others: steering, assists and tyres are
// the same for all (config.js, tyre.js), the machinery makes the difference.
const share = (car, front, rear, drive) => ({ ...drive, axles: [{ ...car.axles[0], ...front }, { ...car.axles[1], ...rear }] });

const gth = {
  // Research Iy (pitch) 2000, Iz (yaw) 2200, Ix (roll) 550, on car axes X left, Y up, Z forward.
  inertia: { x: 2000, y: 2200, z: 550 },
  // Springs and bars are about a third softer than the research (67000/102000 and
  // 19000/5000), so that the weight is seen to move: 2.8 degrees of roll at 1.3 g.
  // grip: over the tyres of the GT-H.
  axles: [
    { spring: 42000, bump: 3700, rebound: 5800, arb: 9500, rollCentre: 0.03, brake: 3000, rolling: 0.335, inertia: 1.2, grip: 1 },
    { spring: 64000, bump: 5100, rebound: 8000, arb: 3000, rollCentre: 0.06, brake: 1800, rolling: 0.34, inertia: 1.5, grip: 1 },
  ],
  // Drag is above the research's 0.72 estimate: with 0.72 the car ran to 390 km/h.
  aero: { cdA: 0.86, clA: 1.3, front: 0.42 },
  engine: {
    inertia: 0.18,
    torque: [[0, 200], [1000, 380], [1500, 480], [2000, 600], [2500, 690], [3000, 740], [4000, 770],
      [5000, 790], [6000, 800], [6500, 785], [7000, 765], [7500, 731], [8000, 660], [8200, 600], [9000, 0]],
    turbo: 0.45, // share of the torque that waits for the turbos
    spoolUp: 0.25, spoolDown: 0.4,
  },
  // cruise: the last gear is only for rolling along; top speed is reached in the one before.
  gearbox: {
    ratios: [0, 3.455, 2.263, 1.654, 1.29, 1.029, 0.837, 0.664, 0.481], final: 4.511,
    efficiency: 0.92, upshiftRpm: 7900, clutchTorque: 1500, cruise: true,
  },
  electric: {
    systemPower: 162000, frontPower: 120000, rearPower: 150000, frontTorque: 85, rearTorque: 266, frontRatio: 9,
    cutSpeed: 210 / 3.6, rearFade: [250 / 3.6, 310 / 3.6], capacity: 7.9 * 3.6e6, reverseSpeed: 30 / 3.6,
  },
};
// One motor on the gearbox and none in front.
const rearMotor = (power, torque, kWh) => ({
  ...gth.electric, systemPower: power, rearPower: power, frontPower: 0, frontTorque: 0, rearTorque: torque,
  rearFade: [320 / 3.6, 380 / 3.6], capacity: kWh * 3.6e6,
});

export const DRIVE = {
  gth,
  // Rear drive and 840 PS without any help: all of it at the top of the revs.
  nowaki: share(gth, { rolling: 0.329, spring: 41000 }, { rolling: 0.351, spring: 63000, brake: 1900, grip: 1.04 }, {
    inertia: { x: 1900, y: 2100, z: 530 },
    aero: { cdA: 0.84, clA: 1.35, front: 0.41 },
    engine: {
      inertia: 0.13, turbo: 0, spoolUp: 0.05, spoolDown: 0.05,
      torque: [[0, 180], [1000, 330], [2000, 470], [3000, 560], [4000, 612], [5000, 648], [6000, 680], [7000, 697],
        [7600, 697], [8300, 677], [9200, 642], [9400, 615], [10200, 0]],
    },
    gearbox: { ratios: [0, 3.05, 2.19, 1.71, 1.41, 1.2, 1.04, 0.915], final: 3.98, efficiency: 0.92, upshiftRpm: 9150, clutchTorque: 1500, cruise: false },
    electric: rearMotor(0, 0, 1),
  }),
  // The same kind of V12, with a motor that fills in below.
  raimei: share(gth, { rolling: 0.328, spring: 40000 }, { rolling: 0.348, spring: 64000, brake: 1900, grip: 1.05 }, {
    inertia: { x: 1880, y: 2050, z: 520 },
    aero: { cdA: 0.88, clA: 1.75, front: 0.41 },
    engine: {
      inertia: 0.13, turbo: 0, spoolUp: 0.05, spoolDown: 0.05,
      torque: [[0, 180], [1000, 330], [2000, 480], [3000, 570], [4000, 625], [5000, 660], [6000, 690], [6750, 700],
        [7500, 692], [8300, 665], [9000, 624], [9300, 590], [10100, 0]],
    },
    gearbox: { ratios: [0, 3.08, 2.19, 1.69, 1.37, 1.15, 0.99, 0.865], final: 3.96, efficiency: 0.92, upshiftRpm: 9050, clutchTorque: 1700, cruise: false },
    electric: rearMotor(120000, 270, 2.3),
  }),
  // Big turbos: a moment of nothing, then all of it. The most downforce but one.
  oroshi: share(gth, { rolling: 0.324, spring: 43000 }, { rolling: 0.343, spring: 66000, brake: 1850, grip: 1.05 }, {
    inertia: { x: 1800, y: 1960, z: 500 },
    aero: { cdA: 0.94, clA: 2.1, front: 0.42 },
    engine: {
      inertia: 0.16, turbo: 0.55, spoolUp: 0.4, spoolDown: 0.5,
      torque: [[0, 160], [1000, 300], [1500, 420], [2000, 540], [2500, 630], [3000, 690], [4000, 720], [5500, 720],
        [6500, 712], [7500, 690], [8000, 640], [8500, 570], [9200, 0]],
    },
    gearbox: { ratios: [0, 3.2, 2.24, 1.7, 1.36, 1.12, 0.945, 0.81], final: 3.82, efficiency: 0.92, upshiftRpm: 8150, clutchTorque: 1700, cruise: false },
    electric: rearMotor(132000, 260, 4.7),
  }),
  // Light, and pressed onto the road with more than its own weight when it is quick.
  hiten: share(gth, { rolling: 0.335, spring: 58000, bump: 4200, rebound: 6500, brake: 2900, grip: 1.04 }, { rolling: 0.35, spring: 82000, bump: 5600, rebound: 8600, arb: 3500, brake: 1900, grip: 1.08 }, {
    inertia: { x: 1600, y: 1750, z: 430 },
    aero: { cdA: 1.12, clA: 3.3, front: 0.43 },
    engine: {
      inertia: 0.1, turbo: 0, spoolUp: 0.05, spoolDown: 0.05,
      torque: [[0, 150], [1000, 290], [2000, 420], [3000, 520], [4000, 600], [5000, 665], [6000, 715], [7000, 740],
        [8000, 738], [9000, 716], [10000, 688], [10500, 668], [11000, 630], [11200, 600], [12000, 0]],
    },
    gearbox: { ratios: [0, 3.0, 2.2, 1.74, 1.45, 1.245, 1.09, 0.97], final: 4.3, efficiency: 0.93, upshiftRpm: 10800, clutchTorque: 1700, cruise: false },
    electric: rearMotor(104000, 280, 1.7),
  }),
};
