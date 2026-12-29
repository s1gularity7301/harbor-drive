// Measures and performance of the car that is being driven, for every department. The
// numbers belong to the cars (src/car/garage.js); this object takes over those of the
// chosen one, so read it when you need it and do not keep copies: on another car the bus
// says 'car'. Body files of a car use their own spec.js instead.
import { CARS, firstCar } from '../car/garage.js';

export const CAR = {};
export const setCar = (id) => {
  for (const key of Object.keys(CAR)) delete CAR[key];
  return Object.assign(CAR, { id }, CARS[id].spec);
};
setCar(firstCar());

export const wheelLocal = (i) => ({
  x: (i % 2 === 0 ? 1 : -1) * (i < 2 ? CAR.trackFront : CAR.trackRear) * 0.5,
  z: i < 2 ? CAR.frontAxleZ : CAR.rearAxleZ,
  radius: i < 2 ? CAR.tyre.front.radius : CAR.tyre.rear.radius,
  width: i < 2 ? CAR.tyre.front.width : CAR.tyre.rear.width,
});
