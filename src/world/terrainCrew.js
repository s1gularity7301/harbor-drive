// Shares the shaping of the ground out over a few workers, while the main thread
// builds the road. Without workers, or if one fails, the main thread does it.
import { planFor } from './roadPlan.js';
import { shapeShare } from './terrainShape.js';
import { buildRocks } from './terrainStacks.js';

export function hireCrew(sun, detail) {
  const light = { x: sun.x, y: sun.y, z: sun.z };
  const hands = Math.min(3, Math.max(1, (globalThis.navigator?.hardwareConcurrency ?? 4) - 3));
  const shares = ['verges', ...Array.from({ length: hands }, (_, i) => i)];
  const jobs = shares.map((share) => {
    if (typeof Worker === 'undefined') return { share };
    const worker = new Worker(new URL('./terrainWorker.js', import.meta.url), { type: 'module' }), job = { share };
    job.begun = new Promise((begin) => {
      job.result = new Promise((finish) => {
        const end = (result) => { worker.terminate(); begin(); finish(result); };
        worker.onmessage = ({ data }) => {
          if (data !== 'begun') { end(data); return; }
          worker.postMessage({ share, hands, sun: light, detail });
          begin();
        };
        worker.onerror = () => end(null);
      });
    });
    return job;
  });
  return {
    begun: Promise.all(jobs.map((job) => job.begun)),
    // `own` is the main thread's survey: for the rocks, a light job to do while
    // waiting, and for whatever a worker failed to deliver.
    async land(own) {
      const land = { tiles: [], verges: null, rocks: buildRocks({ field: own.field, sun: light }), took: [] };
      for (const job of jobs) {
        const { tiles, took, verges } = (await job.result) ?? shapeShare(job.share, hands, light, own, planFor({ detail }).tiles);
        if (took) land.took.push({ ...took, start: Math.round(took.start - performance.timeOrigin) });
        if (tiles) for (const [i, tile] of tiles) land.tiles[i] = tile;
        else land.verges = verges;
      }
      return land;
    },
  };
}
