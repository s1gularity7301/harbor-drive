import { bag } from '../../exterior/mesher.js';
import { buildCabin, buildDriver } from '../../exterior/cabin.js';
import { buildPlate, buildWipers } from '../../exterior/pieces.js';
import { BONE } from '../../exterior/rig.js';
import { wheels } from './wheels.js';
import { SPEC } from './spec.js';
import { buildBody, canopyFields } from './body.js';
import { buildStructure } from './structure.js';
import { shape } from './surface.js';
import { buildBadges, buildLamps } from './lamps.js';
import { buildExhaust, buildMirrors, buildWing, EXHAUST, moveWing, PLATE_AT } from './details.js';
import { buildBay, buildEngine, buildLouvres } from './engine.js';
import { picture } from './picture.js';
import { shadow } from './shadow.js';
import { simple } from './simple.js';

function full(q) {
  const m = q === 1 ? 1 : 0.5, half = bag(), one = bag(), outer = bag(), engine = bag(), wing = bag();
  const sheets = buildBody(half, outer, q);
  buildStructure(half, sheets, m);
  buildLamps(half, sheets);
  buildMirrors(half);
  buildExhaust(half, m);
  buildWing(wing, half, sheets);
  buildBay(outer);
  buildLouvres(outer, m);
  buildEngine(engine, m);
  buildPlate(one.plate, one.gloss, PLATE_AT);
  buildWipers(one, shape);
  buildBadges(one);
  const cabin = bag(), driver = bag();
  const { wheel: steering } = buildCabin(cabin, driver, 2, shape, canopyFields);
  buildDriver(driver, true);
  return { half, one, outer, engine, moving: [[BONE.wing, wing]], cabin, driver, steering };
}

export default {
  spec: SPEC, shape, wheels, picture, shadow, full, simple,
  move: moveWing, glass: 0.84, badge: 'RAIMEI',
  exhausts: [1, -1].map((s) => ({ position: [s * EXHAUST.x, EXHAUST.y, EXHAUST.z], direction: [0, 0.05, -1] })), hot: EXHAUST.z - 0.014,
  // Dull under a sharp lacquer: the field in the flank is so wide that a low sun on the usual carbon turned it white
  look: { bronze: ['#6b4526', 0.40, 1], satin: ['#8f8f8f', 0.72, 0.1, 0], carbon: ['#a0a0a0', 0.88, 0, 3] },
};
