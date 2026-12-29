// The boats of the fleet: open skiffs, coastal boats, a charter boat, a set-net
// boat and squid boats. Each is built three times, for near, middle and far.
import { clamp, lerp, smoothstep } from '../../core/math.js';
import { Kit, LAYER } from './kit.js';
import { SLOT, buildDeck, buildKeel, buildSkin, buildStem, plainHull, hullLetters, hullShape, scuppers, sweepRail } from './hull.js';
import { awning, ballFender, coil, dress, floatLine, furled, handrail, hatch, hauler, house, jigger, lampRows, litter, mast, netPile, outboard, pane, rigging, tyre } from './fittings.js';
import { glazing, rounded } from './wheelhouse.js';

const { PLAIN, PAINT, GALV, WOOD, ROPE, TARP, RUBBER, DECK } = LAYER;

function common(k, h, detail, { foredeck = 0.66, deck, from = 0, wall = 0.07, letters = true, tyres = [], strake = true, screw = true, ports = 0 }) {
  if (k.least) { plainHull(k, h, deck, foredeck); return () => deck; }
  buildSkin(k, h, detail);
  if (detail < 2) { buildStem(k, h, detail); buildKeel(k, h, detail, screw); }
  const level = (u) => deck + 0.02 * smoothstep(0.4, 0, u), fore = (u) => h.sheer(u) - 0.1;
  buildDeck(k, h, { from, to: foredeck, level, wall, detail, ribs: strake ? 0.62 : 0.8 });
  buildDeck(k, h, { from: foredeck, to: 0.975, level: fore, wall, detail });
  // Bulkhead under the foredeck.
  const t = fore(foredeck), z = h.along(foredeck, level), zt = h.along(foredeck, fore), w = h.room(zt, t) - wall, w0 = h.room(z, deck) - wall;
  k.paletted(SLOT.INNER, PLAIN, 0.5).open(0.6).face([w0, deck, z], [-w0, deck, z], [-w, t, zt], [w, t, zt]).open(1);
  // Rail cap, with a rubbing strake outside it.
  const n = [26, 12, 6][detail];
  k.paletted(SLOT.BAND, PLAIN, 0.6);
  sweepRail(k, h, detail === 0 ? [[0.006, -0.05], [0.036, -0.036], [0.048, -0.004], [0.038, 0.026], [0.012, 0.04], [-wall - 0.02, 0.04], [-wall - 0.045, 0.02], [-wall - 0.045, -0.03]] : [[0.02, 0], [0.01, 0.035], [-wall - 0.02, 0.035]], n);
  if (strake && detail < 2) {
    k.use(RUBBER, '#ffffff', 0.35);
    // Follows the skin at its own height, so that it ends on the raked stem.
    sweepRail(k, h, detail === 0 ? [[-0.02, -0.06], [0.03, -0.057], [0.05, -0.035], [0.058, 0], [0.05, 0.035], [0.03, 0.057], [-0.02, 0.06]] : [[0, -0.05], [0.05, 0], [0, 0.05]], n, { base: (u) => h.sheer(u) - 0.155 });
  }
  if (detail === 0) {
    // A moulded ridge along the side, which keeps the spray down and catches the light.
    const foot = (h.boot ?? 0.1) + (h.stripe ?? 0.13), ridge = (u) => lerp(foot, h.sheer(u) - (h.band ?? 0.16), 0.35);
    k.paletted(SLOT.HULL, PLAIN, 0.5);
    sweepRail(k, h, [[-0.01, -0.03], [0.014, -0.022], [0.022, 0], [0.014, 0.022], [-0.01, 0.03]], n, { from: 0.004, base: ridge });
    // Breast hook: the plate that ties the rails together at the stem.
    const v = h.sheerZ(0.93), x = h.half(0.93), y = h.sheer(0.93) + 0.043;
    k.paletted(SLOT.BAND, PLAIN, 0.55); k.tri(k.vert(x, y, v, 0, 1, 0), k.vert(-x, y, v, 0, 1, 0), k.vert(0, h.bow + 0.043, h.sheerZ(1), 0, 1, 0));
    k.face([-x, y, v], [x, y, v], [x, y - 0.04, v], [-x, y - 0.04, v]);
    if (ports) scuppers(k, h, Array.from({ length: ports }, (_, i) => lerp(h.sheerZ(0.12), h.sheerZ(foredeck) - 0.6, (i + 0.5) / ports)), deck, k.signs.rects.streak);
  }
  const ts = h.half(0);
  k.paletted(SLOT.BAND, PLAIN, 0.6);
  if (detail === 0) k.rbox(0, h.sheer(0) + 0.01, h.sheerZ(0) + 0.025, ts + 0.03, 0.036, 0.075, 0.022); else k.box(0, h.sheer(0) + 0.012, h.sheerZ(0) + 0.04, ts, 0.024, 0.05);
  if (letters && detail < 2) {
    const size = clamp(h.length * 0.022, 0.15, 0.34), drop = (h.band ?? 0.16) + 0.08;
    const long = (size * 4.6) / h.length;
    for (const side of [1, -1]) {
      hullLetters(k, h, k.signs.name, { from: 0.93 - long, to: 0.93, low: drop + size, high: drop, side, detail });
      hullLetters(k, h, k.signs.number, { from: 0.9 - long * 2.25, to: 0.9 - long * 1.12, low: drop + size * 0.92, high: drop + size * 0.1, side, detail });
    }
    if (detail === 0) {
      k.paletted(SLOT.NAME, LAYER.SIGN, 0.35);
      const r = k.signs.name, y = h.stern * 0.62, s = 0.13, zt = h.along(0, () => y) - 0.02;
      k.face([0.62, y - s, zt + 0.02], [-0.62, y - s, zt + 0.02], [-0.62, y + s, zt - 0.03], [0.62, y + s, zt - 0.03], r);
      if (screw) {
        // Exhaust and bilge outlets through the transom.
        for (const [x, y1, r1] of [[-ts * 0.62, 0.3, 0.055], [-ts * 0.62 + 0.2, 0.34, 0.022], [ts * 0.6, 0.32, 0.022]]) {
          const ze = h.tail(y1);
          k.push().move(x, y1, ze).pitch(-Math.PI / 2).use(GALV, '#d2d3cf', 0.5).lathe([[r1 * 1.7, 0, 1], [r1 * 1.7, 0.008, 1], [r1 * 1.12, 0.012], [r1 * 1.12, 0.07, 1], [r1 * 0.9, 0.07, 1], [r1 * 0.9, 0.01]], 12).use(PLAIN, '#0f0f10', 0.3).lathe([[r1 * 0.92, 0.02], [0, 0.02]], 12).pop();
        }
      }
    }
  }
  for (const [tz, side] of tyres) if (detail < 2) tyre(k, h, tz, side, detail);
  return level;
}

// Turns of rope round a post or a pair of horns, the way a line is made fast.
function belay(k, x, y, z, r, turns, thick, long = 0) {
  const p = [], n = turns * 10;
  for (let i = 0; i <= n; i++) { const a = (i / 10) * Math.PI * 2, eight = Math.sin(a) * (long ? Math.cos(a) : 1); p.push([x + (long ? eight * r * 1.5 : Math.cos(a) * r), y + (i / n - 0.5) * turns * thick * (long ? 0.7 : 1.9), z + (long ? Math.cos(a) * long : Math.sin(a) * r)]); }
  k.use(ROPE, '#cfc5a6', 0.35).tube(p, thick, 5);
}

// Samson post with the lines belayed on it, roller and anchor in the bow, horned cleats aft.
function groundTackle(k, h, detail, scale = 1) {
  if (detail > 0) return;
  const u = 0.86, y = h.sheer(u) - 0.1, z = h.along(u, h.sheer), q = scale, steel = () => k.use(GALV, '#ffffff', 0.4);
  k.use(PAINT, '#d9d6cb', 0.6).turned(0, y, z, [[0.11 * q, 0], [0.11 * q, 0.012, 1], [0.062 * q, 0.02], [0.058 * q, 0.3 * q], [0.074 * q, 0.31 * q], [0.074 * q, 0.35 * q], [0.05 * q, 0.37 * q], [0, 0.37 * q]], 14);
  steel().cyl(-0.18 * q, y + 0.22 * q, z, 0.18 * q, y + 0.22 * q, z, 0.02 * q, 0.02 * q, 8);
  belay(k, 0, y + 0.12 * q, z, 0.075 * q, 4, 0.0145);
  coil(k, 0.02, y, z - 0.55 * q, 0.22 * q, '#d8cfae', 4);
  const zb = h.sheerZ(1), yb = h.bow + 0.05;
  // The lines to the quay lead over the bow; the ones from the shoulders through chocks.
  k.use(ROPE, '#cfc5a6', 0.35).tube([[0.07 * q, y + 0.13 * q, z + 0.02], [0.05, h.sheer(0.93) + 0.06, h.sheerZ(0.93)], [0, h.sheer(0.97) + 0.056, h.sheerZ(0.97)]], 0.018, 5);
  for (const s of [1, -1]) {
    const v = 0.8, x = s * (h.half(v) - 0.02), g = h.sheer(v) + 0.04, w = h.sheerZ(v), turn = Math.atan2(h.outward(v)[1], h.outward(v)[0]);
    k.push().move(x, g, w).yaw(-s * turn); steel();
    k.box(0, 0.006, 0, 0.035, 0.007, 0.14).rbox(0, 0.045, 0.1, 0.026, 0.04, 0.022, 0.012).rbox(0, 0.045, -0.1, 0.026, 0.04, 0.022, 0.012).tube([[0, 0.08, 0.115], [0, 0.088, 0.03]], 0.014, 6).tube([[0, 0.08, -0.115], [0, 0.088, -0.03]], 0.014, 6).pop();
    k.use(ROPE, '#cfc5a6', 0.35).tube([[s * 0.075 * q, y + 0.09 * q, z], [x * 0.98, g + 0.022, w], [x + s * 0.05, g + 0.01, w]], 0.0145, 5);
  }
  // Roller between its cheeks.
  steel();
  for (const s of [1, -1]) k.push().move(s * 0.075, 0, 0).extrude([[zb - 0.42, yb], [zb + 0.17, yb], [zb + 0.25, yb + 0.05], [zb + 0.22, yb + 0.11], [zb + 0.12, yb + 0.1], [zb + 0.02, yb + 0.03], [zb - 0.42, yb + 0.02]], 0.006, 0).pop();
  k.box(0, yb + 0.004, zb - 0.12, 0.075, 0.006, 0.3).use(PLAIN, '#26282a', 0.4).push().move(-0.066, yb + 0.055, zb + 0.18).roll(-Math.PI / 2).lathe([[0.045, 0], [0.028, 0.045], [0.026, 0.066], [0.028, 0.087], [0.045, 0.132]], 12).pop();
  // Stocked anchor lying in it, with palms on its arms, and the chain back to the post.
  const at = zb + 0.27, ay = yb + 0.1;
  k.use(PAINT, '#55585a', 0.85).cyl(0, ay + 0.02, zb - 0.45 * q, 0, ay, at, 0.02 * q, 0.024 * q, 8).cyl(-0.24 * q, ay + 0.03, zb - 0.38 * q, 0.24 * q, ay + 0.03, zb - 0.38 * q, 0.014, 0.014, 6);
  k.tube([[-0.24, -0.15, -0.13], [-0.17, -0.05, -0.02], [-0.08, 0, 0.035], [0, 0.01, 0.05], [0.08, 0, 0.035], [0.17, -0.05, -0.02], [0.24, -0.15, -0.13]].map(([a, b, c]) => [a * q, ay + b * q, at + c * q]), 0.02 * q, 7);
  for (const s of [1, -1]) k.push().move(s * 0.21 * q, ay - 0.1 * q, at - 0.09 * q).roll(s * 0.75).pitch(0.5).rbox(0, 0, 0, 0.012, 0.075 * q, 0.05 * q, 0.01).pop();
  k.use(LAYER.RUST, '#a39a92', 0.3).ring(0, ay + 0.02, zb - 0.48 * q, 0.03, 0.007, 10, 4);
  for (let i = 0; i < 9; i++) { const t = i / 9; k.push().move(0, lerp(ay + 0.02, y + 0.06, t) - 0.05 * Math.sin(t * Math.PI), lerp(zb - 0.53 * q, z + 0.1, t)); if (i % 2) k.roll(Math.PI / 2); k.size(0.7, 1, 1.5).ring(0, 0, 0, 0.022, 0.006, 8, 4).pop(); }
  for (const s of [1, -1]) {
    const v = 0.05, x = s * (h.half(v) - 0.05), g = h.sheer(v) + 0.04, w = h.sheerZ(v) + 0.12;
    steel().box(x, g + 0.005, w, 0.032, 0.006, 0.1).post(x, g, w + 0.035, 0.014, 0.06, 8, 0).post(x, g, w - 0.035, 0.014, 0.06, 8, 0).tube([[x, g + 0.078, w - 0.15], [x, g + 0.066, w - 0.08], [x, g + 0.064, w + 0.08], [x, g + 0.078, w + 0.15]], 0.014, 7);
    belay(k, x, g + 0.055, w, 0.03, 3, 0.0145, 0.062);
  }
}

const TYPES = {
  skiff(detail, k) {
    const h = hullShape({ length: 6.2, beam: 1.78, draft: 0.3, free: 0.55, bow: 0.98, stern: 0.6, rake: 0.75, flare: 1.5, band: 0.1, boot: 0.05, stripe: 0.07 });
    common(k, h, detail, { deck: 0.17, foredeck: 0.74, wall: 0.05, strake: false, screw: false });
    const level = () => 0.17;
    // Thwarts, a fish well and oars.
    k.paletted(SLOT.GEAR, WOOD, 0.4);
    for (const z of [-1.5, 0.35]) { const u = h.at(z); k.push().move(0, 0.45, z).roll(Math.PI / 2).box(0, 0, 0, 0.02, h.breadth(u, 0.45) - 0.05, 0.13).pop(); }
    k.paletted(SLOT.HULL, DECK, 0.5).box(0, 0.3, -0.55, 0.42, 0.13, 0.38, 'y');
    outboard(k, h.sheerZ(0), h.stern - 0.15, detail);
    if (detail === 0) {
      k.use(WOOD, '#e9dcc0', 0.2).cyl(0.52, 0.5, -1.9, 0.44, 0.62, 1.6, 0.022, 0.018, 6).box(0.555, 0.49, -2.2, 0.012, 0.055, 0.32);
      k.use(PLAIN, '#c43a2c', 0.4).rbox(-0.38, 0.3, -2.25, 0.16, 0.13, 0.2, 0.03);
    }
    litter(k, h, [[0.35, 1.0], [-0.42, 0.95], [-0.38, -1.1], [0.05, 0.25]], level, 31, detail);
    groundTackle(k, h, detail, 0.7);
    return h;
  },
  skiffCabin(detail, k) {
    const h = hullShape({ length: 7.4, beam: 2.05, draft: 0.34, free: 0.66, bow: 1.22, stern: 0.72, rake: 0.95, flare: 1.6, band: 0.12, boot: 0.06, stripe: 0.09 });
    common(k, h, detail, { deck: 0.2, foredeck: 0.68, wall: 0.06, tyres: [[-1.6, 1], [0.6, -1]], screw: false });
    // Standing console with a screen, under a small cover.
    if (detail === 0) console(k, 0.2, -0.6);
    else { k.paletted(SLOT.HOUSE, PLAIN, 0.4).box(0, 0.68, -0.6, 0.42, 0.48, 0.3); pane(k, [-0.4, 1.16, -0.36], [0.4, 1.16, -0.36], [0.36, 1.62, -0.56], [-0.36, 1.62, -0.56], detail); }
    awning(k, { z0: -1.9, z1: 0.1, w: 0.82, y: 2.08, foot: 0.62 }, detail);
    outboard(k, h.sheerZ(0), h.stern - 0.12, detail);
    hauler(k, h, 0.95, -1, detail);
    netPile(k, 0, 0.2, 0.95, 0.5, 0.55, 0.42, '#3f5a50', 12, detail);
    litter(k, h, [[0.5, -1.3], [-0.5, -2.0], [0.45, -2.3]], () => 0.2, 57, detail);
    groundTackle(k, h, detail, 0.8);
    return h;
  },
  coastal(detail, k) {
    const h = hullShape({ length: 10.2, beam: 2.75, draft: 0.55, free: 0.88, bow: 1.8, stern: 0.94, rake: 1.5, flare: 1.75, band: 0.16, run: 0.6 });
    common(k, h, detail, { deck: 0.42, foredeck: 0.68, tyres: [[-2.6, 1], [-0.2, 1], [1.7, 1], [-1.4, -1], [1.1, -1]], ports: 3 });
    house(k, { z: -1.1, y: 0.42, w: 0.82, l: 2.0, h: 1.95, r: 0.4 }, detail);
    awning(k, { z0: -4.6, z1: -2.2, w: 1.05, y: 2.18, foot: 0.9 }, detail);
    mast(k, { z: -1.5, y: 2.42, h: 3.3 }, detail);
    hauler(k, h, 1.7, -1, detail);
    hatch(k, 0, 0.42, 0.75, 0.55, 0.42, detail);
    netPile(k, 0.25, 0.42, -3.4, 0.7, 0.7, 0.5, '#5b4735', 5, detail);
    litter(k, h, [[0.8, 0.5], [-0.85, 0.1], [0.75, 1.45], [-0.8, -3.0], [0.8, -4.2]], () => 0.42, 91, detail);
    handrail(k, h, 0.7, 0.97, 0.42, detail);
    if (detail === 0) for (const z of [-3.4, 2.4]) ballFender(k, h, z, 1, '#e8692b');
    rigging(k, [[[0, 5.5, -1.5], [0, 1.95, 4.6]], [[0, 5.5, -1.5], [0, 1.02, -4.95]]], detail);
    groundTackle(k, h, detail);
    return h;
  },
  coastalAft(detail, k) {
    // House well aft, long foredeck, steadying sail furled on its boom.
    const h = hullShape({ length: 11.8, beam: 3.05, draft: 0.62, free: 0.98, bow: 2.1, stern: 1.08, rake: 1.8, flare: 1.9, band: 0.2, boot: 0.12, stripe: 0.16, run: 0.6 });
    common(k, h, detail, { deck: 0.5, foredeck: 0.71, tyres: [[-3.6, 1], [-1.4, 1], [0.8, 1], [-2.4, -1], [0, -1], [2.2, -1]], ports: 3 });
    house(k, { z: -2.6, y: 0.5, w: 0.95, l: 2.4, h: 2.05, r: 0.5, windows: 2 }, detail);
    mast(k, { z: -4.2, y: 0.5, h: 6.9, radar: false, r: 0.065 }, detail);
    mast(k, { z: -2.9, y: 2.6, h: 2.3 }, detail);
    furled(k, [0, 1.95, -4.3], [0, 2.3, -6.3], detail);
    hauler(k, h, 1.6, -1, detail);
    hatch(k, 0, 0.5, 0.2, 0.62, 0.5, detail); hatch(k, 0, 0.5, 1.5, 0.55, 0.45, detail);
    netPile(k, -0.35, 0.5, -0.75, 0.75, 0.55, 0.5, '#36584f', 8, detail);
    litter(k, h, [[0.95, 1.2], [-1.0, 1.3], [0.95, -0.4], [0.85, 2.3], [-0.9, -4.6], [0.9, -4.8]], () => 0.5, 17, detail);
    handrail(k, h, 0.72, 0.975, 0.5, detail);
    if (detail === 0) for (const z of [-2.2, 0.3, 2.9]) ballFender(k, h, z, z > 0 ? -1 : 1, '#e8692b', 0.2);
    rigging(k, [[[0, 7.2, -4.2], [0, 4.7, -2.9]], [[0, 7.2, -4.2], [0, 1.2, -5.8]], [[0, 4.8, -2.9], [0, 2.2, 5.3]]], detail);
    groundTackle(k, h, detail, 1.15);
    return h;
  },
  sailer(detail, k) {
    // The same boat with the steadying sail set, for the ones out at sea.
    const h = TYPES.coastalAft(detail, k);
    k.use(TARP, '#e9e2d0', 0.25);
    const n = [8, 4, 2][detail];
    k.patch(n, n, (u, v) => { const z = lerp(-4.32, -6.2, u * (1 - v * 0.86)); return [0.16 * Math.sin(u * Math.PI) * Math.sin(v * 2.4 + 0.3), lerp(2.1 + 0.25 * u, 7.0, v), z]; }, [2, 3.4]);
    return h;
  },
  charter(detail, k) {
    const h = hullShape({ length: 12.8, beam: 3.25, draft: 0.6, free: 1.02, bow: 2.0, stern: 1.0, rake: 2.0, flare: 1.9, band: 0.12, boot: 0.1, stripe: 0.1, wear: 0.25, fine: 2.8, run: 0.6 });
    common(k, h, detail, { deck: 0.52, foredeck: 0.6, tyres: [], ports: 2 });
    house(k, { z: -0.7, y: 0.52, w: 1.08, l: 4.4, h: 2.1, r: 0.8, windows: 4 }, detail);
    awning(k, { z0: -6.0, z1: -2.95, w: 1.3, y: 2.6, foot: 1.0, bow: 0.14 }, detail);
    mast(k, { z: -2.0, y: 2.7, h: 3.0 }, detail);
    handrail(k, h, 0.05, 0.97, 0.6, detail);
    // Rod holders and buckets for the customers.
    if (detail === 0) for (const s of [1, -1]) for (let i = 0; i < 5; i++) { const u = h.at(-5.4 + i * 0.6); k.use(GALV, '#ffffff', 0.1).cyl(s * (h.half(u) - 0.05), h.sheer(u) + 0.03, -5.4 + i * 0.6, s * (h.half(u) + 0.02), h.sheer(u) + 0.3, -5.4 + i * 0.6, 0.022, 0.022, 6, 0); }
    if (detail === 0) for (const z of [-3.6, 0.2, 2.6]) for (const s of [1, -1]) ballFender(k, h, z, s, s > 0 ? '#e9e8e2' : '#31619c', 0.18);
    hatch(k, 0, 0.52, -4.4, 0.6, 0.8, detail);
    litter(k, h, [[0.9, -3.4], [-0.95, -5.4]], () => 0.52, 44, detail);
    rigging(k, [[[0, 5.6, -2.0], [0, 2.1, 5.9]], [[0, 5.6, -2.0], [0, 2.8, -5.9]]], detail);
    groundTackle(k, h, detail, 1.1);
    return h;
  },
  setnet(detail, k) {
    const h = hullShape({ length: 18.6, beam: 4.7, draft: 0.95, free: 1.42, bow: 2.75, stern: 1.5, rake: 2.3, flare: 1.8, transom: 0.9, shoulder: 0.5, fine: 3, band: 0.24, boot: 0.16, stripe: 0.2, wear: 0.6, run: 0.5 });
    common(k, h, detail, { deck: 0.8, foredeck: 0.78, wall: 0.1, tyres: [-6.6, -4.4, -2.2, 0, 1.9].flatMap((z) => [[z, 1], [z + 0.8, -1]]), ports: 5 });
    house(k, { z: -5.6, y: 0.8, w: 1.35, l: 3.0, h: 2.3, r: 0.45, windows: 3 }, detail);
    house(k, { z: -5.9, y: 3.15, w: 1.05, l: 1.9, h: 1.75, r: 0.35, windows: 2, door: false }, detail);
    mast(k, { z: -6.4, y: 4.95, h: 3.6, r: 0.065 }, detail);
    // Hydraulic crane amidships, folded, and a gantry over the stern.
    const s = [10, 6, 4][detail];
    k.use(PAINT, '#d8a21f', 0.6).post(1.35, 0.8, -3.1, 0.2, 1.5, detail ? s : 16).rbox(1.35, 2.5, -3.1, 0.24, 0.25, 0.28, 0.06);
    k.cyl(1.35, 2.62, -3.1, 0.9, 4.1, 0.1, 0.13, 0.11, detail ? 4 : 10).cyl(0.9, 4.1, 0.1, 0.5, 2.7, 2.6, 0.1, 0.07, detail ? 4 : 10);
    if (detail === 0) {
      // Foot and slewing ring with their bolts, valve block with levers, hoses along the boom.
      k.turned(1.35, 0.8, -3.1, [[0.36, 0], [0.36, 0.03, 1], [0.22, 0.05], [0.2, 0.2]], 18).turned(1.35, 2.2, -3.1, [[0.2, 0], [0.29, 0.02, 1], [0.29, 0.07, 1], [0.24, 0.09]], 18);
      k.use(GALV, '#ffffff', 0.3); for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; k.post(1.35 + Math.cos(a) * 0.29, 0.83, -3.1 + Math.sin(a) * 0.29, 0.02, 0.03, 6); }
      k.use(PAINT, '#4d5457', 0.4).rbox(1.05, 1.65, -3.1, 0.1, 0.09, 0.16, 0.02).use(GALV, '#ffffff', 0.2);
      for (let i = 0; i < 4; i++) k.cyl(1.03, 1.72, -3.22 + i * 0.08, 0.99, 1.9, -3.22 + i * 0.08, 0.008, 0.008, 5).use(PLAIN, '#1c1d1f', 0.2).ball(0.99, 1.91, -3.22 + i * 0.08, 0.018, 6, 4).use(GALV, '#ffffff', 0.2);
      k.use(PLAIN, '#1c1d1f', 0.3); for (const o of [0, 0.05]) k.tube([[1.12, 1.7, -3 + o], [1.1, 2.5, -2.8 + o], [1.2 + o, 2.9, -2.75], [1.0 + o, 3.62, -1.05], [0.8 + o, 4.26, 0.08], [0.66 + o, 3.7, 0.95]], 0.016, 5);
      k.use(PAINT, '#d8a21f', 0.6).push().move(0.9, 4.1, 0.1).roll(Math.PI / 2).lathe([[0, -0.17], [0.13, -0.17, 1], [0.15, -0.16], [0.15, 0.16], [0.13, 0.17, 1], [0, 0.17]], 14).pop();
    }
    if (detail === 0) k.use(GALV, '#ffffff', 0.2).cyl(1.28, 2.75, -2.7, 1.06, 3.55, -1.2, 0.05, 0.035, 10).use(GALV, '#77756f', 0.3).tube([[0.5, 2.7, 2.6], [0.5, 1.9, 2.62]], 0.012, 4).use(PAINT, '#d8a21f', 0.6).ball(0.5, 1.82, 2.62, 0.09, 8, 5);
    k.use(PAINT, '#e4e4df', 0.55);
    for (const x of [1, -1]) k.post(x * 1.7, 1.4, -8.6, 0.06, 2.4, detail ? 4 : 10, 0);
    k.cyl(-1.7, 3.8, -8.6, 1.7, 3.8, -8.6, 0.06, 0.06, detail ? 4 : 10);
    // Net rollers along the rail and capstans on deck.
    if (detail < 2) {
      k.use(PLAIN, '#e0752e', 0.35).cyl(-h.half(0.45) - 0.02, h.sheer(0.45) + 0.12, -2.4, -h.half(0.62) + 0.06, h.sheer(0.62) + 0.12, 3.0, 0.08, 0.08, detail ? 7 : 12);
      for (const [x, z] of [[-1.35, 2.0], [1.35, 2.0], [-1.55, -2.9]]) k.use(PAINT, '#3f7f9a', 0.6).push().move(x, 0.8, z).lathe([[0.2, 0], [0.2, 0.3, 1], [0.11, 0.34], [0.1, 0.55], [0.19, 0.68], [0.17, 0.72], [0, 0.73]], detail ? 6 : 18).pop();
    }
    hatch(k, 0, 0.8, -1.4, 0.95, 0.8, detail); hatch(k, 0, 0.8, 0.8, 0.95, 0.8, detail);
    netPile(k, -0.15, 0.8, 3.2, 0.95, 1.1, 0.95, '#2f4f49', 21, detail);
    netPile(k, 0.15, 0.8, 4.7, 0.55, 0.75, 0.75, '#5b4735', 22, detail);
    if (detail === 0) floatLine(k, [[-1.2, 1.0, 1.9], [-0.7, 1.6, 2.6], [0.1, 1.75, 3.3], [0.55, 1.45, 4.0], [0.5, 1.3, 4.9]], '#e8692b');
    litter(k, h, [[1.5, 0.4], [1.6, 1.3], [-1.6, 0.2], [-1.7, -0.9], [1.6, -0.6], [-1.5, -7.9], [1.4, -7.6], [0.2, -8.3]], () => 0.8, 63, detail);
    if (detail === 0) for (const z of [-5.4, -1, 3.2]) for (const q of [1, -1]) ballFender(k, h, z + q * 0.3, q, '#e8692b', 0.26);
    handrail(k, h, 0.79, 0.98, 0.7, detail);
    rigging(k, [[[0, 8.3, -6.4], [0, 2.95, 8.3]], [[0, 8.3, -6.4], [0, 3.8, -8.6]]], detail);
    groundTackle(k, h, detail, 1.5);
    return h;
  },
  squid(detail, k) { return squidBoat(k, detail, { length: 14.8, beam: 3.45, count: 12, seed: 71 }); },
  squidLarge(detail, k) { return squidBoat(k, detail, { length: 17.6, beam: 3.95, count: 15, seed: 72, up: 0.2 }); },
  // The same boat dressed overall with its good-catch flags.
  gala(detail, k) {
    const h = TYPES.squidLarge(detail, k), top = [0, 8.4, -6.2], fore = [0, 6.9, 5.1];
    dress(k, top, fore, 7, detail); dress(k, fore, [0, h.bow + 0.75, 8.6], 3, detail); dress(k, top, [0, 2.2, -8.7], 4, detail);
    return h;
  },
};

// Steering stand of a small open boat, with its screen in a frame.
function console(k, y, z) {
  k.paletted(SLOT.HOUSE, PLAIN, 0.4).extrude([[z - 0.3, y], [z + 0.3, y], [z + 0.27, y + 0.96], [z + 0.06, y + 1.0], [z - 0.22, y + 0.82]], 0.42, 0.035);
  const O = [-0.38, y + 0.95, z + 0.24], T = [0, 0.916, -0.4], ring = rounded([[0, 0], [0.76, 0], [0.71, 0.52], [0.05, 0.52]], 0.09, 4);
  glazing(k, O, [1, 0, 0], T, ring, { width: 0.018, depth: 0, density: 0.22 });
  k.use(GALV, '#ffffff', 0.2);
  for (const s of [1, -1]) k.tube([[s * 0.4, y + 0.9, z + 0.05], [s * 0.4, y + 1.2, z + 0.02], [s * 0.36, y + 1.38, z + 0.06]], 0.011, 5);
  // Dash: plotter, gauges, wheel and throttle on the side of the helmsman.
  k.push().move(0, y + 0.92, z - 0.09).pitch(-0.96).use(PLAIN, '#23262a', 0.25).rbox(0.14, 0, 0.012, 0.14, 0.1, 0.014, 0.01).use(PLAIN, '#17363f', 0).box(0.13, 0.004, 0.028, 0.1, 0.075, 0.002, 'z');
  for (const q of [-0.1, -0.21, -0.32]) k.push().move(q, 0.03, 0).pitch(Math.PI / 2).use(GALV, '#ffffff', 0.1).lathe([[0.043, 0], [0.043, 0.014, 1], [0.036, 0.016]], 12).use(PLAIN, '#f0efe8', 0.1).lathe([[0.037, 0.01], [0, 0.01]], 12).pop();
  k.pop();
  k.push().move(-0.16, y + 0.8, z - 0.34).pitch(-1.2).use(PLAIN, '#26282b', 0.25).ring(0, 0, 0, 0.17, 0.014, 18, 5).use(GALV, '#ffffff', 0.15).cyl(0, 0, 0, 0, 0.1, 0, 0.02, 0.028, 8);
  for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; k.cyl(0, 0.01, 0, Math.cos(a) * 0.165, 0, Math.sin(a) * 0.165, 0.009, 0.008, 4, 0); }
  k.pop();
  k.use(PLAIN, '#23262a', 0.3).rbox(0.3, y + 0.9, z - 0.2, 0.05, 0.05, 0.05, 0.012).use(GALV, '#ffffff', 0.1).cyl(0.3, y + 0.94, z - 0.2, 0.3, y + 1.06, z - 0.25, 0.007, 0.007, 5).use(PLAIN, '#1c1d1f', 0.2).ball(0.3, y + 1.07, z - 0.25, 0.022, 7, 5);
  // Locker door low on the front.
  k.paletted(SLOT.HOUSE, PLAIN, 0.6).push().move(0, y + 0.42, z + 0.292).pitch(0.03).rbox(0, 0, 0, 0.27, 0.24, 0.012, 0.008).use(GALV, '#ffffff', 0.3).box(0.2, 0, 0.016, 0.012, 0.04, 0.008).pop();
}

function squidBoat(k, detail, { length: L, beam, count, seed, up = 0 }) {
  const free = 1.12 + up, deck = 0.58 + up * 0.8;
  const h = hullShape({ length: L, beam, draft: 0.75, free, bow: 2.35 + up, stern: 1.25 + up, rake: 2.1, flare: 1.95, transom: 0.8, fine: 2.6, band: 0.2, boot: 0.13, stripe: 0.17, run: 0.6 });
  const a = -L / 2;
  common(k, h, detail, { deck, foredeck: 0.74, wall: 0.08, tyres: [0.24, 0.4, 0.56].flatMap((t) => [[a + L * t, 1], [a + L * (t + 0.06), -1]]), ports: 4 });
  const hz = a + L * 0.25;
  house(k, { z: hz, y: deck, w: 1.12 + up * 0.4, l: 2.9, h: 2.2, r: 0.5, windows: 3 }, detail);
  mast(k, { z: hz - 1.8, y: deck, h: 7.6 + up, r: 0.075, radar: false }, detail);
  mast(k, { z: hz - 0.3, y: deck + 2.28, h: 1.8 }, detail);
  mast(k, { z: a + L * 0.79, y: h.sheer(0.79) - 0.1, h: 5.4, r: 0.065, radar: false }, detail);
  const top = deck + 3.75, z0 = hz + 1.75, z1 = a + L * 0.76;
  lampRows(k, { z0, z1, y: top, x: 0.62, count, foot: (z) => (h.at(z) > 0.735 ? h.sheer(h.at(z)) - 0.1 : deck), width: (z) => h.room(z, h.at(z) > 0.735 ? h.sheer(h.at(z)) - 0.1 : deck) - 0.16 }, detail);
  furled(k, [0, deck + 1.5, hz - 1.9], [0, deck + 1.9, a - 0.3], detail);
  for (const t of [0.43, 0.52, 0.61, 0.7]) for (const s of [1, -1]) if (detail < 2) jigger(k, h, a + L * t, s, detail);
  hatch(k, 0, deck, a + L * 0.47, 0.6, 0.55, detail); hatch(k, 0, deck, a + L * 0.6, 0.55, 0.5, detail);
  litter(k, h, [[0.75, a + L * 0.5], [-0.8, a + L * 0.56], [0.9, a + L * 0.08], [-0.9, a + L * 0.07], [0.1, a + L * 0.68]], () => deck, seed, detail);
  // Sea anchor in its bag on the foredeck.
  if (detail < 2) netPile(k, 0, h.sheer(0.79) - 0.1, a + L * 0.815, 0.5, 0.45, 0.35, '#c8c3b4', 4, detail);
  const fm = a + L * 0.79, ft = h.sheer(0.79) + 5.2, am = hz - 1.8, at = deck + 7.5 + up;
  rigging(k, [[[0, at, am], [0, ft, fm]], [[0, ft, fm], [0, h.bow, L / 2 - 0.1]], [[0, at, am], [0, h.stern, a + 0.1]]], detail);
  handrail(k, h, 0.76, 0.975, 0.5, detail);
  groundTackle(k, h, detail, 1.3);
  return h;
}

export const BOAT_TYPES = Object.keys(TYPES);

// detail 0 to 2; grade as in kit.js, 'lite' for the simplest of all.
// Boats are built one after another, all in the same memory.
const bench = { boat: new Kit(24000), glass: new Kit(1500) };

export function buildBoat(type, detail, signs, grade = 'high', cheap = false) {
  const k = bench.boat.clean(grade);
  k.signs = signs;
  // Glass one can see through has a mesh of its own, only near by.
  k.glass = detail === 0 ? bench.glass.clean(grade) : null;
  const shape = TYPES[type](detail, k);
  // Where the mooring lines leave the boat.
  const w = 0.05, cleats = {
    bow: [0, shape.sheer(0.97) + 0.05, shape.sheerZ(0.97)],
    fore: [shape.half(0.8), shape.sheer(0.8) + 0.05, shape.sheerZ(0.8)],
    aft: [shape.half(w) - 0.04, shape.sheer(w) + 0.1, shape.sheerZ(w) + 0.12],
  };
  return { geometry: k.geometry(cheap && 'fleet'), glass: k.glass?.geometry(), shape, cleats };
}
