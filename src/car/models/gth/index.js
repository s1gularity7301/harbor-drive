// Kaze GT-H: the plug-in hybrid V8 that the game began with. What a car's index.js has to
// give is told in docs/ARCHITECTURE.md, "Cars".
import { buildCabin, buildDriver } from '../../exterior/cabin.js';
import { buildEngine, buildLouvres } from '../../exterior/engine.js';
import { bag } from '../../exterior/mesher.js';
import { buildMirrors, buildPlate, buildWipers } from '../../exterior/pieces.js';
import { BONE } from '../../exterior/rig.js';
import { buildBody, canopyFields, windowHalf } from './body.js';
import { buildBadges, buildExhaust, buildWing, EXHAUST, MIRROR, moveWing, PLATE_AT } from './details.js';
import { buildLamps } from './lamps.js';
import { picture } from './picture.js';
import { shadow } from './shadow.js';
import { simple } from './simple.js';
import { SPEC } from './spec.js';
import { buildStructure } from './structure.js';
import { shape } from './surface.js';
import { wheels } from './wheels.js';

function full(q) {
  const rich = q === 1, half = bag(), one = bag(), engine = bag();
  const sheets = buildBody(half, q);
  // What is painted but has no place in the picture of the shut lines
  const onto = (names, set = half) => new Proxy({}, { get: (_, k) => set[names[k] ?? k] });
  buildStructure(onto({ paint: 'shell', anodised: 'reflector', black: 'well' }), sheets, rich ? 1 : 0.5);
  buildLamps(onto({ mirror: 'chrome', black: 'well' }), sheets, rich ? 1 : 0.6);
  buildMirrors(onto({ paint: 'shell' }), rich ? 2 : 1, MIRROR);
  buildExhaust(half, one.satin);
  buildLouvres(half.louvre, rich ? 14 : 8, shape, windowHalf);
  buildWipers(one, shape);
  buildPlate(one.plate, one.gloss, PLATE_AT);
  buildBadges(one.badge);
  buildEngine(engine, shape, windowHalf);
  const wing = bag(), flap = bag();
  buildWing(wing.satin, flap.shell, rich ? [34, 10] : [22, 6]);
  const cabin = bag(), driver = bag(), { wheel: steering } = buildCabin(cabin, driver, 2, shape, canopyFields);
  buildDriver(driver, true);
  return { half, one, engine, moving: [[BONE.wing, wing], [BONE.flap, flap]], cabin, driver, steering };
}

export default {
  spec: SPEC, shape, wheels, picture, shadow, full, simple,
  badge: 'GT-H', move: moveWing, hot: EXHAUST.z,
  exhausts: [1, -1].map((s) => ({ position: [s * EXHAUST.x, EXHAUST.y, EXHAUST.z], direction: [0, 0.05, -1] })),
};
