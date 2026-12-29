// Kaze Hiten (飛天): a racing car with a number plate. What a car's index.js has to give is
// told in docs/ARCHITECTURE.md, "Cars".
import { buildCabin, buildDriver } from '../../exterior/cabin.js';
import { bag } from '../../exterior/mesher.js';
import { BONE } from '../../exterior/rig.js';
import { buildBody, canopyFields } from './body.js';
import { buildDetails, moveWing } from './details.js';
import { buildBadges, buildLamps } from './lamps.js';
import { picture } from './picture.js';
import { shadow } from './shadow.js';
import { simple } from './simple.js';
import { SPEC } from './spec.js';
import { buildStructure, PIPE } from './structure.js';
import { shape } from './surface.js';
import { wheels } from './wheels.js';

function full(q) {
  const half = bag(), one = bag(), outer = bag(), wing = bag(), neck = bag(), sheets = buildBody(half, outer, q);
  buildLamps(half, one, sheets, q);
  buildBadges(one);
  buildStructure(half, one, q);
  buildDetails(half, one, wing, q, neck);
  const cabin = bag(), driver = bag(), { wheel: steering } = buildCabin(cabin, driver, 2, shape, canopyFields);
  buildDriver(driver, true);
  return { half, one, outer, moving: [[BONE.wing, wing], [BONE.extra, neck]], cabin, driver, steering };
}
const ORANGE = '#e8662a';
export default {
  spec: SPEC, shape, wheels, picture, shadow, full, simple,
  glass: 0.74, badge: 'HITEN', move: moveWing, hot: PIPE.z,
  exhausts: [{ position: [0, PIPE.y, PIPE.z], direction: [0, 0.05, -1] }],
  look: { stripe: [ORANGE, 0.35, 0.8], rim: ['#b9bfc6', 0.30, 1, 1], nut: ['#2a2c30', 0.34, 1, 1], caliper: [ORANGE, 0.36, 0.7, 2] },
  plainLook: { stripe: [ORANGE, 0.7, 0], caliper: [ORANGE, 0.5, 0] },
};
