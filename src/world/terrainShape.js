// Everything the ground is made of, as numbers, in shares that any thread can
// work out by itself from the same few definitions.
import { createLine } from './trackLine.js';
import { createProfile } from './trackProfile.js';
import { createStations } from './roadStations.js';
import { shapeVerges } from './roadVergeShape.js';
import { createField } from './terrainField.js';
import { createTileShaper, planTiles } from './terrainTiles.js';

// Just enough of a vector for the line to fill.
class Point {
  x = 0; y = 0; z = 0;
  set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
  normalize() { const k = 1 / (Math.hypot(this.x, this.y, this.z) || 1); return this.set(this.x * k, this.y * k, this.z * k); }
}

// The land every share starts from; the main thread has one of its own already.
export function survey() {
  const track = createLine(() => new Point()), profile = createProfile(track);
  return { track, profile, field: createField(track, profile) };
}

// One share: a number for a hand of tiles out of `hands`, or 'verges'.
export function shapeShare(share, hands, sun, { track, profile, field, stations }, tiles) {
  if (share === 'verges') return { verges: shapeVerges({ profile, field, sun, stations: stations ?? createStations(track, profile, field) }) };
  const { leaves } = planTiles({ track, field, tiles }), shape = createTileShaper({ profile, field, tiles });
  // Deal the largest first, so the hands come out even.
  const order = leaves.map((leaf, i) => [i, leaf.n ** 2 * (leaf.cell <= tiles.wanted(0) ? 1.6 : 1)]).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  const load = new Array(hands).fill(0), done = [];
  for (const [i, work] of order) {
    const hand = load.indexOf(Math.min(...load));
    load[hand] += work;
    if (hand === share) done.push([i, shape(leaves[i])]);
  }
  return { tiles: done };
}
