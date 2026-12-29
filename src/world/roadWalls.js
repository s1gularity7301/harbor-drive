// Walls that follow the land instead of the road: the low sea wall behind the
// village beach, and the stone wall at the foot of the hill beyond it. Together
// they join the root of the inner breakwater to the guardrail, so from the village
// the slipway is the only way for wheels into the sea.
import { lerp } from '../core/math.js';
import { HARD } from './roadMesher.js';

// Plan points, village on the left hand going along them.
const SEA = [[382.5, 634.6], [392, 634.2], [402, 631.4], [413, 628], [424, 627.6], [434, 629], [446, 624], [466, 611], [490, 597], [514, 584], [538, 570], [560, 556], [580, 544], [597, 531]];
const HILL = [[597, 531], [600, 516], [604, 500], [618, 489], [640, 483], [662, 477], [684, 467], [704, 455], [719, 443], [722, 430], [714, 418], [703.5, 411.5]];
const STAIRS = [112, 196]; // metres along the sea wall: steps down to the beach
const STAIR_HALF = 0.62;  // too narrow for a car

// Evenly spaced points along a rounded polyline.
function trace(points, step) {
  let line = points;
  for (let k = 0; k < 3; k++) {
    const next = [line[0]];
    for (let i = 0; i + 1 < line.length; i++) {
      const [a, b] = [line[i], line[i + 1]];
      if (i > 0) next.push([lerp(a[0], b[0], 0.25), lerp(a[1], b[1], 0.25)]);
      if (i + 2 < line.length) next.push([lerp(a[0], b[0], 0.75), lerp(a[1], b[1], 0.75)]);
    }
    next.push(line[line.length - 1]);
    line = next;
  }
  const out = [];
  let run = 0, due = 0;
  for (let i = 0; i + 1 < line.length; i++) {
    const [a, b] = [line[i], line[i + 1]], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (; due <= run + len; due += step) { const t = (due - run) / len; out.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t), due]); }
    run += len;
  }
  out.push([...line[line.length - 1], run]);
  return out;
}

export function buildWalls({ track, field, stations, meshers, colliders, plan }) {
  // section: [towards the village, height above the crown line] from one foot to the other.
  function wall(points, { layer, tint, height, section, thick, openings = [], least = -Infinity }) {
    const stops = trace(points, 1.5).flatMap((p, i, all) => {
      // Put a point exactly at both sides of every opening.
      const next = all[i + 1], cuts = [];
      if (next) for (const o of openings) for (const at of [o - STAIR_HALF, o + STAIR_HALF]) if (at > p[2] && at < next[2]) { const t = (at - p[2]) / (next[2] - p[2]); cuts.push([lerp(p[0], next[0], t), lerp(p[1], next[1], t), at]); }
      return [p, ...cuts];
    });
    const n = stops.length, side = [], ground = [];
    for (let i = 0; i < n; i++) {
      const a = stops[Math.max(0, i - 1)], b = stops[Math.min(n - 1, i + 1)], l = 1 / Math.hypot(b[0] - a[0], b[1] - a[1]);
      side.push([(b[1] - a[1]) * l, -(b[0] - a[0]) * l]); // left of the way, the village side
      ground.push(field.height(stops[i][0] + side[i][0] * 0.8, stops[i][1] + side[i][1] * 0.8));
    }
    // The crown runs in long even lines over uneven ground, never below `least`.
    const crown = ground.map((_, i) => {
      let sum = 0, w = 0;
      for (let k = Math.max(0, i - 8); k <= Math.min(n - 1, i + 8); k++) { const q = 9 - Math.abs(k - i); sum += q * ground[k]; w += q; }
      return Math.max(sum / w + height, ground[i] - 0.15 + height, least);
    });
    const m = meshers.for(stations.chunkAt(track.locate(points[points.length >> 1][0], points[points.length >> 1][1], -1).s));
    m.style(layer, tint).casts();
    const at = (i, o, y) => [stops[i][0] + side[i][0] * o, y, stops[i][1] + side[i][1] * o];
    const low = (i, o) => Math.min(field.height(stops[i][0] + side[i][0] * o, stops[i][1] + side[i][1] * o), ground[i]) - 0.45;
    const profile = (i) => section.map(([o, h], k) => at(i, o, k === 0 || k === section.length - 1 ? low(i, o) : crown[i] + h));
    const open = (i) => openings.some((o) => stops[i][2] >= o - STAIR_HALF - 1e-6 && stops[i + 1][2] <= o + STAIR_HALF + 1e-6);
    let last = null, drawn = 0;
    for (let i = 0; i < n; i++) {
      const ends = i === n - 1 || open(i), begins = i === 0 || open(i - 1);
      if (i > 0 && !begins) {
        const [a, b] = [stops[i - 1], stops[i]], y0 = Math.min(ground[i - 1], ground[i]) - 0.4, y1 = Math.max(crown[i - 1], crown[i]);
        colliders.add({ cx: (a[0] + b[0]) / 2, cy: (y0 + y1) / 2, cz: (a[1] + b[1]) / 2, hx: thick, hy: (y1 - y0) / 2, hz: Math.hypot(b[0] - a[0], b[1] - a[1]) / 2 + 0.05, yaw: Math.atan2(b[0] - a[0], b[1] - a[1]), kind: 'wall', dynamic: false });
      }
      // The cheap tiers draw every fourth stop.
      if (plan.cheap && !ends && !begins && i - drawn < 4) continue;
      const here = profile(i);
      if (last && !begins) {
        let v = 0;
        for (let k = 0; k + 1 < here.length; k++) {
          const w = Math.hypot(here[k + 1][0] - here[k][0], here[k + 1][1] - here[k][1], here[k + 1][2] - here[k][2]);
          if (!plan.cheap || w > 0.12) m.face(last[k], here[k], here[k + 1], last[k + 1], [stops[drawn][2], stops[i][2]], [v, v + w]);
          v += w;
        }
      }
      if ((ends !== begins || (ends && begins)) && !plan.cheap) {
        // Close the end: the section as a flat fan.
        const f = ends ? 1 : -1, c = m.count, nx = side[i][1] * -f, nz = side[i][0] * f;
        here.forEach((p, k) => m.vertex(...p, nx, 0, nz, section[k][0], p[1]));
        for (let k = 1; k + 1 < here.length; k++) if (f > 0) m.tri(c, c + k, c + k + 1); else m.tri(c, c + k + 1, c + k);
      }
      last = here;
      drawn = i;
    }
    m.casts(false);
    // Steps through the wall and down to the shingle.
    for (const o of plan.cheap ? [] : openings) {
      const i = stops.findIndex((p) => p[2] >= o - 1e-6), [sx, sz] = side[i], X = [-sz, 0, sx], from = ground[i];
      for (let k = 0; k < 5; k++) {
        const d = 0.25 - 0.42 * k, y = from + 0.06 - 0.17 * k;
        m.style(HARD.concrete, [0.95, 0.94, 0.9]).box([stops[i][0] + sx * d, y - 0.4, stops[i][1] + sz * d], X, [0, 1, 0], [sx, 0, sz], STAIR_HALF, 0.4, 0.21, 'b');
      }
    }
  }
  // Upright towards the houses, leaning back from the waves and capped with a lip.
  wall(SEA, {
    layer: HARD.concrete, tint: [0.98, 0.97, 0.93], height: 0.82, thick: 0.24, openings: STAIRS,
    least: 2.7, // clear of the tide where it passes the houses
    section: [[-0.62, 0], [-0.24, -0.22], [-0.34, -0.14], [-0.34, 0], [0.2, 0], [0.2, 0]],
  });
  wall(HILL, { layer: HARD.stone, tint: [1.02, 1, 0.96], height: 1.0, thick: 0.24, section: [[-0.24, 0], [-0.2, 0], [0.16, 0], [0.28, 0]] });
}
