// The quay as people leave it: small scenes that belong together, from the fence to the
// edge, with open water between them. x runs along the road (s = x + 430); the fence
// stands at z 607.5, the boats at 632.
import { lerp, rng } from '../../core/math.js';
import { LAYER } from './kit.js';
import { gable, nobori, onWall, shed, windowUnit } from './buildings.js';
import { keiTruck, parkedCar } from './cars.js';
import { forklift, netRack, pots } from './gear.js';
import { DECK, MARK } from './layout.js';
import { BLUES, YELLOWS, bench, boxWall, hoseReel, motorRack, parasol, scaffold, squidLines, stall, timber, tub, tyreHeap, tyreTracks } from './wares.js';

const { PLAIN, PAINT, GALV, RUST, WOOD, CONCRETE, TILES, TARP } = LAYER;
// Paper over bamboo hoops: the paper draws in between them.
const LANTERN = Array.from({ length: 13 }, (_, i) => [0.07 + 0.105 * Math.sin((i / 12) * Math.PI) ** 0.6 - (i % 2 ? 0.006 : 0), (i / 12) * 0.4]);
const Y = DECK, EAST = Math.PI / 2, WEST = -Math.PI / 2, ROAD = Math.PI, MIXED = [...BLUES, ...YELLOWS, '#3d8f6a', '#c9ccc8'];

// Where the fishermen have breakfast: timber walls, tiled hood, lanterns, a drinks machine.
function canteen(yard, xm, zm) {
  const k = yard.big(xm), { rects } = yard.signs, hx = 4, hz = 2.8, h = 2.75, y = Y;
  k.use(WOOD, '#e8cfa6', 0.35).box(xm, y + h / 2 + 0.15, zm, hx, h / 2 - 0.15, hz, 'yY').use(CONCRETE, '#bab5a8', 0.7).box(xm, y + 0.16, zm, hx + 0.06, 0.16, hz + 0.06, 'y');
  for (const s of [1, -1]) {
    // Gable ends, closed with boards.
    const x = xm + s * hx, a = k.use(WOOD, '#d8bd92', 0.4).vert(x, y + h, zm - hz, s, 0, 0, 0, 0);
    k.vert(x, y + h, zm + hz, s, 0, 0, 4.6, 0); k.vert(x, y + h + 1.5, zm, s, 0, 0, 2.3, 0.6); k.tri(a, a + 1, a + 2);
  }
  gable(k, xm - hx, xm + hx, zm - hz, zm + hz, y + h, y + h + 1.5, 0.55, '#4a5a63', 0.45, 0.5);
  onWall(k, xm, y, zm - hz - 0.01, ROAD, () => {
    // Hood over the doors with a row of lanterns.
    k.push().move(0, 2.45, 0.62).pitch(0.3).use(TILES, '#56636b', 0.4).box(0, 0, 0, hx - 0.3, 0.035, 0.68).pop();
    for (const s of [1, -1]) k.use(WOOD, '#8d7353', 0.4).cyl(s * (hx - 0.7), 1.75, 0.03, s * (hx - 0.7), 2.4, 0.95, 0.04, 0.04, 5, 0);
    k.push().move(-1.9, 1.15, 0); windowUnit(k, 1.3, 0.62, { bars: 3 }); k.pop();
    k.push().move(1.25, 1.1, 0); windowUnit(k, 0.95, 1.05, { sill: false }); k.pop();
    k.open(0.7).use(PLAIN, '#ffd9a0', 0, 0.7).face([-3.1, 0.62, 0.03], [-0.7, 0.62, 0.03], [-0.7, 1.7, 0.03], [-3.1, 1.7, 0.03]).open(1);
    // Short curtain in the doorway.
    for (let i = 0; i < 4; i++) k.use(TARP, '#274b78', 0.2).face([0.35 + i * 0.46, 1.62 + 0.02 * (i % 2), 0.32 + 0.03 * (i % 2)], [0.78 + i * 0.46, 1.62, 0.3], [0.78 + i * 0.46, 2.12, 0.28], [0.35 + i * 0.46, 2.12, 0.28]);
    for (let i = 0; i < 5; i++) {
      const a = -3.1 + i * 1.55;
      k.use(PLAIN, '#d8392a', 0.1, 0.55).turned(a, 1.86, 1.12, k.plain ? [[0.07, 0], [0.15, 0.07], [0.17, 0.2], [0.15, 0.33], [0.07, 0.4]] : LANTERN, k.plain ? 10 : 20).use(PLAIN, '#1c1b1a', 0).turned(a, 2.25, 1.12, [[0.08, 0], [0.08, 0.04], [0, 0.05]], 8);
    }
    k.use(WOOD, '#5a4633', 0.3).box(0, 3.2, 0.42, 2.3, 0.42, 0.05).sign(rects.canteen, 0, 3.2, 0.475, 2.22, 0.37);
  });
  onWall(k, xm + hx + 0.01, y + 1.45, zm + 0.4, EAST, () => windowUnit(k, 0.8, 0.5));
  onWall(k, xm - hx - 0.01, y + 1.45, zm + 0.4, WEST, () => windowUnit(k, 0.8, 0.5));
  // Kitchen flue, gas bottles, drinks machine.
  k.use(GALV, '#ffffff', 0.5).post(xm + 2.2, y + 3.2, zm + 1.2, 0.13, 2.1, 16).turned(xm + 2.2, y + 5.35, zm + 1.2, [[0.24, 0], [0.05, 0.16]], 16);
  for (const q of [0, 0.42]) k.use(PAINT, '#c9cdcb', 0.4).turned(xm - 2.6 + q, y, zm + hz + 0.28, [[0.17, 0], [0.175, 1.0], [0.15, 1.1], [0.09, 1.17], [0.05, 1.19], [0.05, 1.26], [0, 1.26]], 18);
  k.push().move(xm + hx + 0.75, y, zm - hz + 0.45).yaw(ROAD).use(PAINT, '#c4342a', 0.2).rbox(0, 0.95, 0, 0.5, 0.93, 0.36, 0.03).sign(rects.vending, 0, 1.05, 0.372, 0.44, 0.73).pop();
  k.use(PLAIN, '#fff4dc', 0, 1.1).box(xm + hx + 0.75, y + 1.52, zm - hz + 0.45 - 0.378, 0.42, 0.2, 0.004, 'Zx');
  k.proxy(() => { k.use(PLAIN).box(xm, y + h / 2, zm, hx, h / 2, hz, 'yY'); for (const s of [1, -1]) k.face([xm - hx - 0.5, y + h - 0.2, zm + s * (hz + 0.5)], [xm + hx + 0.5, y + h - 0.2, zm + s * (hz + 0.5)], [xm + hx + 0.5, y + h + 1.5, zm], [xm - hx - 0.5, y + h + 1.5, zm]); k.box(xm, y + 2.45, zm - hz - 0.6, hx - 0.3, 0.05, 0.6).box(xm + hx + 0.75, y + 0.95, zm - hz + 0.45, 0.5, 0.95, 0.36, 'y'); });
  yard.solid(xm, zm, hx, hz, h + 1, { kind: 'wall' }); yard.solid(xm + hx + 0.75, zm - hz + 0.45, 0.5, 0.36, 1.9);
}

// The name of the harbour where the coast road comes in, with a retired anchor beside it.
function welcome(yard, x, z, yaw) {
  const k = yard.big(x), { rects } = yard.signs;
  k.push().move(x, Y, z).yaw(yaw);
  k.use(CONCRETE, '#cfcabd', 0.75).rbox(0, 0.35, 0, 3.7, 0.65, 0.42, 0.06).use(CONCRETE, '#e2ddd0', 0.5).rbox(0, 1.55, 0, 3.4, 0.62, 0.2, 0.05).sign(rects.welcome, 0, 1.55, 0.212, 3.25, 0.5);
  k.push().move(4.9, 0.95, 0.3).roll(0.42).pitch(-0.2).use(RUST, '#7d8a94', 0.3);
  k.cyl(0, -1.0, 0, 0, 1.25, 0, 0.1, 0.075, 8).cyl(-0.75, 0.98, 0, 0.75, 0.98, 0, 0.055, 0.055, 7).ring(0, 1.42, 0, 0.02, 0.02);
  k.tube(Array.from({ length: 9 }, (_, i) => { const a = Math.PI * (0.06 + 0.88 * (i / 8)); return [Math.cos(a) * 1.0, -0.15 - Math.sin(a) * 0.9, 0]; }), 0.085, 7);
  for (const s of [1, -1]) k.push().move(s * 0.97, -0.28, 0).roll(-s * 0.35).box(0, 0.1, 0, 0.13, 0.22, 0.05).pop();
  k.pop();
  k.use(PLAIN, '#e0622a', 0.5).ball(-4.5, 0.62, 0.1, 0.62, 26, 14).use(PLAIN, '#efeee8', 0.4).turned(-4.5, 0.62, 0.1, [[0.627, -0.09], [0.632, 0], [0.627, 0.09]], 26);
  k.proxy(() => k.use(PLAIN).box(0, 1.1, 0, 3.5, 1.1, 0.25, 'y').box(4.9, 0.9, 0.3, 0.5, 0.9, 0.12).box(-4.5, 0.6, 0.1, 0.45, 0.5, 0.45));
  k.pop();
  yard.solid(x, z, 5.6, 0.7, 2.2, { yaw, kind: 'wall' });
}

export function placeScenes(yard) {
  const random = rng(5150), { world } = yard.ctx;
  const row = (x, z, n, colours, fill) => { for (let i = 0; i < n; i++) tub(yard, x + i * 1.66, z + random.range(-0.07, 0.07), random.range(-0.06, 0.06), colours[i % colours.length], fill?.[i] ?? 'ice'); };
  const tubs = ['#2c68ad', '#d8dad3', '#2c68ad', '#d9752e'];

  // Coming in from the coast: the harbour's name, two old boats on the grass, somebody's truck.
  const ground = (x, z) => world.terrainHeight(x, z) - DECK;
  const on = (x, z, build) => yard.raised(x, ground(x, z), build);
  on(-526, 611.2, () => welcome(yard, -526, 611.2, ROAD + 0.62));
  on(-549, 610.4, () => keiTruck(yard, -549, 610.4, 2.3, { load: 'nets', seed: 21, colour: '#8fa7a0' }));
  on(-540, 616, () => netRack(yard, -540, 616, 8, 0.25, '#2f5f58', 22));
  on(-512, 612.6, () => { boxWall(yard, -512, 612.6, 0.2, 4, 2, 6, 23, BLUES); pots(yard, -508.4, 611.4, 0.1, 9, 5); });
  on(-558, 613, () => tyreHeap(yard, -558, 613, 24));

  // Boatyard: a squid boat on trestles, half painted.
  shed(yard, -487, 626.7, { hx: 4.9, hz: 2.7, h: 3.3, colour: '#8f7a5c', roof: '#37618a', board: 'boatyard', open: false, seed: 11 });
  scaffold(yard, -489.6, 616.8, -0.05, 9.4, 25); timber(yard, -495.6, 612.2, 0.04, 4.2, 6, 26); timber(yard, -494.9, 614.0, -0.06, 3.6, 3, 27);
  motorRack(yard, -489.6, 611.2, ROAD, 5, 28); parkedCar(yard, -484.4, 613.4, 0.14, { body: 'van', colour: '#dfe3e0' });

  // The start line: squid drying in the sun, boxes from the night's catch.
  squidLines(yard, -430.4, 612.0, 0, 7.8, 31); squidLines(yard, -421.2, 612.2, 0.02, 7.8, 32);
  boxWall(yard, -446.4, 611.0, 0.03, 3, 2, 6, 33, YELLOWS); boxWall(yard, -412.4, 611.0, 0.02, 5, 2, 8, 34);
  hoseReel(yard, -407.6, 611.0, 0.1); parkedCar(yard, -402.4, 611.2, EAST + 0.02, { body: 'van', colour: '#86a9bd' });
  boxWall(yard, -379.8, 611.2, 0.06, 5, 2, 8, 35, MIXED); tyreHeap(yard, -376.0, 612.6, 36);

  // Behind the opening by the market: the last of the morning's landing.
  forklift(yard, -363.4, 624.6, 2.5, 0.3, true); boxWall(yard, -368.6, 627.2, 0.04, 4, 2, 6, 37, MIXED); boxWall(yard, -357.2, 626.9, -0.05, 3, 2, 5, 38); row(-353.4, 623.6, 2, tubs, ['fish', 'ice']);

  // Before the market: tubs of ice, boxes ready for the trucks.
  boxWall(yard, -343.6, 610.5, 0, 6, 2, 8, 41); boxWall(yard, -337.6, 610.5, 0.02, 4, 2, 6, 42, YELLOWS);
  row(-333.4, 610.5, 4, tubs, ['ice', 'fish', 'ice', 'lid']); hoseReel(yard, -325.4, 610.6, -0.1);
  parkedCar(yard, -319.6, 610.4, WEST, { body: 'van', colour: '#e9e9e4' }); row(-312.8, 610.6, 3, ['#d9752e', '#2c68ad', '#d8dad3'], ['fish', 'lid', 'ice']);

  // Net-mending ground, after a gap where only a bench looks out over the water.
  bench(yard, -279.4, 612.6, 0);
  boxWall(yard, -263.4, 610.8, -0.02, 5, 2, 7, 51); hoseReel(yard, -258.6, 611.0, 0.2); motorRack(yard, -243.8, 611.0, ROAD, 4, 52);
  row(-233.6, 611.2, 2, tubs, ['lid', 'ice']);

  // The opening beside the co-op: boxes and a loaded forklift at its sides, a skiff and
  // the davit by the water. Everything stays below the eye, so that the sea shows above it.
  boxWall(yard, -206.4, 611.3, 0.02, 6, 2, 6, 53, MIXED); forklift(yard, -207.0, 618.2, 2.7, 0.16, true);
  boxWall(yard, -205.6, 627.4, -0.03, 5, 2, 5, 54); row(-201.2, 627.2, 3, tubs, ['fish', 'ice', 'lid']); boxWall(yard, -229.6, 621.8, 0.3, 3, 2, 5, 55, YELLOWS); boxWall(yard, -229.2, 626.2, 0.04, 5, 2, 6, 59);
  for (const x of [-224.4, -209.6]) yard.mark(MARK.LINE, x, 616.4, 0.07, 6.2, { colour: '#d8a62c', strength: 0.75 });
  for (let i = 0; i < 7; i++) yard.mark(MARK.LINE, -223.2 + i * 2.05, 621.6, 0.07, 1.25, { yaw: 0.75, colour: '#d8a62c', strength: 0.7 });
  yard.mark(MARK.DAMP, -217, 626.6, 6, 1.8, { strength: 1 }); yard.mark(MARK.SCALES, -205, 625.4, 3.6, 1.4, { colour: '#c9d2d6', strength: 0.8, y: DECK + 0.009 });
  timber(yard, -178.4, 620.8, 0.05, 4.0, 5, 56); boxWall(yard, -184.8, 620.2, 0.04, 5, 2, 7, 57); boxWall(yard, -174.6, 625.2, 0.05, 6, 2, 6, 58, MIXED);

  // The co-op's yard: cars of those who work there, and breakfast next door.
  for (const x of [-181.9, -179.2, -176.5]) yard.mark(MARK.LINE, x, 614.6, 0.06, 2.4, { colour: '#dcdad0', strength: 0.8 });
  parkedCar(yard, -183.3, 614.4, ROAD + 0.03, { body: 'hatch', colour: '#a83a30' }); parkedCar(yard, -180.5, 614.7, 0.02, { body: 'hatch', colour: '#e3d8ba' }); parkedCar(yard, -177.8, 614.5, ROAD - 0.02, { body: 'van', colour: '#5f7f70' });
  canteen(yard, -167.4, 617.6);
  parasol(yard, -170.3, 611.4, ['#c8452f', '#f2ede0'], 61); parasol(yard, -165.6, 611.3, ['#2f6fa8', '#f2ede0'], 62); bench(yard, -174.4, 611.6, ROAD, '#8a5a3a');
  for (const [i, x] of [-173.2, -161.4, -159.9].entries()) nobori(yard, x, 609.7, i % 2 ? 'banner2' : 'banner3', 0.3);

  // Dried goods, and the long row towards the net sheds.
  squidLines(yard, -148.6, 612.0, 0, 13, 71); row(-140.2, 611.4, 3, ['#d8dad3', '#2c68ad', '#2c68ad'], ['ice', 'fish', 'ice']);
  boxWall(yard, -125.6, 610.9, 0.02, 5, 2, 8, 72); hoseReel(yard, -121.0, 611.0, 0); tyreHeap(yard, -116.4, 611.9, 73);
  keiTruck(yard, -109.6, 610.9, WEST + 0.02, { load: 'foam', seed: 12, colour: '#4f6f9a' }); boxWall(yard, -103.4, 610.9, -0.03, 4, 2, 7, 74, YELLOWS);

  // Sunday market.
  parkedCar(yard, -77.0, 611.2, WEST - 0.03, { body: 'hatch', colour: '#d9dcd8' });
  for (const [i, x] of [-57.2, -53.5, -49.8].entries()) stall(yard, x, 612.0, 0, [['#c8452f', '#f2ede0'], ['#2f6fa8', '#f2ede0'], ['#3f8a5c', '#f2ede0']][i], 81 + i);
  for (const [i, x] of [-59.6, -55.35, -51.65].entries()) nobori(yard, x, 609.4, i % 2 ? 'banner' : 'banner2', 0.3);
  boxWall(yard, -31.3, 609.8, 0, 3, 1, 6, 84); hoseReel(yard, -21.4, 610.8, 0); keiTruck(yard, -10.4, 610.9, EAST, { load: 'nets', seed: 13, colour: '#e6e3d6' });

  // Another hull ashore for its yearly coat.
  row(12.4, 611.2, 2, tubs, ['ice', 'lid']); boxWall(yard, 18.8, 610.9, 0.02, 4, 2, 7, 91);
  scaffold(yard, 27.8, 615.5, 0.22, 7.0, 92); timber(yard, 31.6, 611.5, 0.03, 4.4, 5, 93); motorRack(yard, 36.4, 611.0, ROAD, 3, 94);
  row(43.6, 611.3, 3, ['#2c68ad', '#d9752e', '#2c68ad'], ['fish', 'ice', 'ice']); boxWall(yard, 51.6, 610.9, -0.02, 5, 2, 7, 95, MIXED);

  // Two benches and the open basin; then the fuel point and its customers.
  bench(yard, 98.6, 612.8, 0); bench(yard, 102.4, 612.8, 0);
  boxWall(yard, 117.4, 610.9, 0.02, 4, 2, 7, 101); parkedCar(yard, 124.4, 611.0, EAST, { body: 'van', colour: '#d8cfb8' }); parkedCar(yard, 129.6, 611.1, EAST - 0.03, { body: 'hatch', colour: '#7f9db5' });
  squidLines(yard, 137.0, 612.0, 0, 7.8, 102); hoseReel(yard, 155.0, 610.8, 0); squidLines(yard, 168.4, 612.0, 0.01, 10.4, 103);
  shed(yard, 181.4, 621.6, { hx: 5.6, hz: 4.3, h: 4.2, colour: '#a9b7b4', roof: '#3f6f8f', board: 'plant', open: true, seed: 17 }); row(191.0, 611.2, 3, tubs, ['ice', 'fish', 'lid']);

  // Last stretch before the slipway.
  boxWall(yard, 268.6, 622.4, 0.4, 4, 2, 6, 117, MIXED); netRack(yard, 279.6, 623.4, 9, 0.06, '#38586f', 118); tyreHeap(yard, 293.4, 617.2, 119); timber(yard, 311.4, 617.0, 0.1, 4.2, 6, 120); motorRack(yard, 296.8, 611.6, ROAD, 4, 121);
  boxWall(yard, 215.6, 610.9, 0, 5, 2, 9, 111); tyreHeap(yard, 221.8, 612.0, 112); scaffold(yard, 235.4, 615.0, -0.2, 6.4, 113);
  row(241.0, 611.3, 3, ['#d8dad3', '#2c68ad', '#d9752e'], ['ice', 'ice', 'fish']); timber(yard, 248.8, 611.6, 0.02, 4.0, 5, 114); boxWall(yard, 260.4, 610.9, 0.03, 5, 2, 7, 115, MIXED);
  keiTruck(yard, 284.0, 610.9, WEST, { load: 'foam', seed: 14 }); parkedCar(yard, 289.4, 611.0, WEST + 0.02, { body: 'hatch', colour: '#c9a24a' });
  bench(yard, 306, 612.8, 0); boxWall(yard, 317.6, 611.6, 0, 3, 2, 5, 116, YELLOWS);

  // What wheels, hoses and fish leave on the concrete.
  for (const x of [-475, -366, -217, -86, 79, 204]) {
    tyreTracks(yard, x - 0.8, 609.4, 0, 9.5, -1.5, 0.55); tyreTracks(yard, x + 0.8, 609.4, 0, 8.6, 1.5, 0.5); tyreTracks(yard, x + 2.2, 609, 0.15, 24, 0.5, 0.35);
    yard.mark(MARK.OIL, x + 1.4, 615.4, 0.9, 1.6, { yaw: 0.4, strength: 0.7 });
  }
  for (const [x, z, a, b] of [[-325, 611.4, 17, 1.7], [-430, 613.6, 12, 1.5], [-412, 612.6, 3.4, 1.2], [-261, 612.6, 5, 1.3], [-125, 612.6, 5, 1.2], [18.8, 612.6, 4, 1.2], [215, 612.6, 5, 1.2], [47, 612.8, 6, 1.2]]) {
    yard.mark(MARK.DAMP, x, z, a, b, { strength: 1 }); yard.mark(MARK.SCALES, x, z, a * 0.9, b, { colour: '#c9d2d6', strength: 0.8, y: DECK + 0.009 });
  }
  for (let i = 0; i < 20; i++) { const x = lerp(-494, 324, (i + random()) / 20); yard.mark(MARK.RUST, x, random.range(613, 626), random.range(0.4, 1.0), random.range(1.5, 3.5), { yaw: random.range(-0.4, 0.4), strength: 0.5 }); }
}
