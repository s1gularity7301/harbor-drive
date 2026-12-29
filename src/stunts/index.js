// Speed traps, speed zones and drift zones, with stars and personal records.
// Contract: docs/ARCHITECTURE.md, "Skills, challenges and the rewind".
import { mod } from '../core/math.js';
import { STUNTS, starsFor } from './list.js';
import { createPosts } from './posts.js';

const KEY = 'harbor-drive.stunts';
const NEAR = 230; // m before the start, where it is announced
const DEG = Math.PI / 180;

export function createStunts(ctx) {
  const { bus, track } = ctx;
  let kept = {};
  try {
    kept = JSON.parse(localStorage.getItem(KEY)) ?? {};
  } catch { /* no storage: records last for this visit */ }
  const list = STUNTS.map((one) => ({ ...one, best: kept[one.id] || 0, won: starsFor(one, kept[one.id] || 0) }));

  // What the display shows. phase: '' | 'near' | 'run'
  const live = { phase: '', stunt: null, value: 0, stars: 0, share: 0, distance: 0 };
  const posts = createPosts(ctx, list);
  let was = null, time = 0;

  function calm() {
    live.phase = '';
    live.stunt = null;
    live.value = live.stars = live.share = 0;
  }
  function done(stunt, value) {
    const stars = starsFor(stunt, value), record = value > stunt.best, gained = Math.max(0, stars - stunt.won);
    const before = stunt.best;
    if (record) {
      stunt.best = Math.round(value * 10) / 10;
      stunt.won = Math.max(stunt.won, stars);
      try {
        localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(list.map((one) => [one.id, one.best]))));
      } catch { /* as above */ }
    }
    calm();
    bus.emit('stunt', { stunt, value, stars, record, gained, before });
  }

  const off = [bus.on('start', calm), bus.on('reset', calm), bus.on('rewind', () => { calm(); was = null; })];

  return {
    object3d: posts.object3d,
    list,
    live,
    get stars() { return list.reduce((sum, one) => sum + one.won, 0); },
    update(dt, state) {
      posts.update(dt);
      if (!state || !track || dt <= 0 || state.rewinding || ctx.modules.race?.counting) return;
      const s = state.trackS || 0, { length } = track;
      if (was === null) {
        was = s;
        return;
      }
      const move = mod(s - was + length / 2, length) - length / 2, from = was;
      was = s;
      if (Math.abs(move) > 60) {
        calm();
        return;
      }

      if (live.phase === 'run') {
        const { stunt } = live, driven = mod(s - stunt.s, length), whole = stunt.end - stunt.s;
        time += dt;
        if (stunt.kind === 'zone') live.value = (Math.min(driven, whole) / time) * 3.6;
        else {
          const slide = Math.abs(state.slip) / DEG;
          if (!state.airborne && !state.offRoad && state.speed > 6 && slide > 8 && slide < 110) live.value += Math.min(45, slide) * Math.min(40, state.speed) * 1.1 * dt;
        }
        live.share = Math.min(1, driven / whole);
        live.stars = starsFor(stunt, live.value);
        if (driven > length / 2 || time > 60) calm(); // back out of the entrance, or parked in it
        else if (driven >= whole) done(stunt, live.value);
        return;
      }

      let next = null, ahead = NEAR;
      for (const stunt of list) {
        const into = mod(stunt.s - from, length);
        if (move > 0 && into < move && !state.wrongWay) {
          if (stunt.kind === 'trap') {
            posts.flash(stunt);
            done(stunt, Math.abs(state.speed) * 3.6);
            return;
          }
          calm();
          Object.assign(live, { phase: 'run', stunt });
          time = 0.001;
          return;
        }
        const distance = mod(stunt.s - s, length);
        if (distance < ahead && state.speed > 5 && !state.wrongWay) {
          ahead = distance;
          next = stunt;
        }
      }
      live.phase = next ? 'near' : '';
      live.stunt = next;
      live.distance = ahead;
    },
    dispose() {
      off.forEach((stop) => stop());
      posts.dispose();
    },
  };
}
