// Every car has the same cabin (src/car/interior), so the places of the driver are the same.
export const CABIN = {
  steeringRatio: 13,     // steering-wheel angle / road-wheel angle
  maxSteer: 0.541,       // 31 degrees at the road wheels
  // Driver's eye for left-hand drive; +X is the car's left.
  eye: { x: 0.37, y: 0.98, z: 0.06 },
  steeringWheel: { x: 0.37, y: 0.78, z: 0.5, radius: 0.178, tilt: 0.38 },
};
