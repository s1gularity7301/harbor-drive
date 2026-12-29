// Kaze Nowaki: a V12 in the middle, high round wings, a deep waist. What a car's index.js
// has to give is told in docs/ARCHITECTURE.md, "Cars".
import { buildCabin, buildDriver } from '../../exterior/cabin.js';
import { bag } from '../../exterior/mesher.js';
import { buildPlate, buildWipers } from '../../exterior/pieces.js';
import { BONE } from '../../exterior/rig.js';
import { buildBody, canopyFields } from './body.js';
import { buildBadges, buildExhaust, buildFiller, buildLip, buildMirrors, buildPorts, buildSpine, EXHAUST, moveLip, PLATE_AT } from './details.js';
import { buildLamps, buildName } from './lamps.js';
import { picture } from './picture.js';
import { shadow } from './shadow.js';
import { simple } from './simple.js';
import { SPEC } from './spec.js';
import { buildBlades, buildStructure } from './structure.js';
import { shape } from './surface.js';
import { wheels } from './wheels.js';

function full(q) {
  const rich = q === 1, half = bag(), outer = bag(), one = bag(), m = rich ? 1 : 0.5;
  // The glass goes among what the driver does not see: from the seat the shared cabin has its own
  const hidden = new Set(['glass', 'frit']);
  const sheets = buildBody(new Proxy({}, { get: (_, k) => (hidden.has(k) ? outer : half)[k] }), q);
  buildStructure(half, sheets, m);
  buildBlades(half.shell, rich ? 44 : 24, rich ? 9 : 5);
  buildLamps(half, sheets, rich ? 1 : 0.6);
  buildPorts(outer, m);
  buildSpine(one.shell, rich ? 70 : 36);
  buildMirrors(half, rich ? 2 : 1);
  buildExhaust(half);
  buildFiller(half, m);
  buildName(one.badge, half.gloss);
  buildWipers(one, shape);
  buildPlate(one.plate, one.gloss, PLATE_AT);
  buildBadges(one.badge);
  const lip = bag();
  buildLip(lip, rich ? 44 : 24);
  const cabin = bag(), driver = bag(), { wheel: steering } = buildCabin(cabin, driver, 2, shape, canopyFields);
  buildDriver(driver, true);
  return { half, outer, one, moving: [[BONE.wing, lip]], cabin, driver, steering };
}

export default {
  spec: SPEC, shape, wheels, picture, shadow, full, simple,
  badge: 'NOWAKI', move: moveLip, hot: EXHAUST.z,
  exhausts: [1, -1].map((s) => ({ position: [s * EXHAUST.x, EXHAUST.y, EXHAUST.z], direction: [0, 0.05, -1] })),
  look: { rim: ['#b4afa6', 0.30, 1, 2] },
  plainLook: { rim: ['#9a958b', 0.55, 0.5], lip: ['#a39e94', 0.70, 0.8] },
};
