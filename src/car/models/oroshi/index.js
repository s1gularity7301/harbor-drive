// Kaze Oroshi: one smooth body, a black drop of glass sunk into it, a long thin tail. What a
// car's index.js has to give is told in docs/ARCHITECTURE.md, "Cars".
import { buildCabin, buildDriver } from '../../exterior/cabin.js';
import { bag } from '../../exterior/mesher.js';
import { buildPlate, buildWipers } from '../../exterior/pieces.js';
import { BONE } from '../../exterior/rig.js';
import { buildBody, canopyFields } from './body.js';
import { buildExhaust, buildMirror, buildPlateHolder, buildTail, EXHAUST, moveTail, PLATE_AT } from './details.js';
import { buildEngineBay } from './engine.js';
import { buildBadges, buildLamps } from './lamps.js';
import { picture } from './picture.js';
import { shadow } from './shadow.js';
import { simple } from './simple.js';
import { SPEC } from './spec.js';
import { buildStructure } from './structure.js';
import { shape } from './surface.js';
import { wheels } from './wheels.js';

function full(q) {
  const rich = q === 1, half = bag(), outer = bag(), one = bag(), engine = bag(), wing = bag(), sheets = buildBody(half, outer, q);
  buildStructure(half, sheets, rich ? 1 : 0.5);
  buildLamps(half, sheets, rich ? 1 : 0.6);
  buildTail(half, wing, sheets, rich ? 1 : 0.6);
  buildEngineBay(engine, half, rich ? 1 : 0.6);
  buildMirror(half, rich ? 1 : 0.5);
  buildExhaust(half, q);
  buildBadges(one.badge);
  buildPlateHolder(one);
  buildPlate(one.plate, one.gloss, PLATE_AT);
  buildWipers(one, shape);
  const cabin = bag(), driver = bag(), { wheel: steering } = buildCabin(cabin, driver, 2, shape, canopyFields);
  buildDriver(driver, true);
  return { half, outer, one, engine, moving: [[BONE.wing, wing]], cabin, driver, steering };
}

export default {
  spec: SPEC, shape, wheels, picture, shadow, full, simple,
  look: { rim: ['#aeb4ba', 0.42, 1, 0], wrinkle: ['#74542f', 0.45, 0.8], anodised: ['#a5803f', 0.36, 1] }, // bronze in the engine bay
  glass: 0.86, // dark from outside, so that the canopy reads as one black drop
  badge: 'OROSHI', move: moveTail, hot: EXHAUST.z,
  exhausts: [1, -1].map((s) => ({ position: [s * EXHAUST.x, EXHAUST.y, EXHAUST.z], direction: [0, 0.03, -1] })),
};
