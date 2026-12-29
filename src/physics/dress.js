// Several cars on the road at once. The numbers of a car live in shared objects (CAR, BODY,
// ENGINE and so on), so whoever moves or draws one car of several puts its numbers on first.
import { CAR, setCar } from '../core/carSpec.js';
import { retune } from './config.js';
import { measure } from './overlap.js';
import { wear } from './powertrain.js';

export function dress(id) {
  if (CAR.id === id) return;
  setCar(id);
  retune();
  measure();
  wear();
}
