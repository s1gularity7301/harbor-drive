// Turns raw contacts, step by step, into what others want to know: a bang when the car
// meets something, and `scrape` for as long as it slides along it.
import { Vector3 } from 'three';
import { saturate } from '../core/math.js';

const APART = 0.2; // s without touching, after which the next contact is a new one
const SOFT = 0.35; // m/s, meeting something slower than this makes no bang
const KNOCK = { impulse: 700, speed: 1.2 }; // N s and m/s, a real blow in the middle of a contact
const TRICKLE = { every: 0.05, speed: 4, impulse: 60 }; // sparks while sliding fast
export const FORGET = 0.06; // s, a blow is what happened within about this time
const PRESS = 14000; // N, scrape level 1: leaning on a rail with the key held into it

export const createHit = () => ({
  touching: false, impulse: 0, most: 0, closing: 0, sliding: 0,
  x: 0, y: 0, z: 0, nx: 0, ny: 1, nz: 0, kind: 'ground',
});

export function clearHit(hit) {
  hit.touching = false;
  hit.impulse = hit.most = hit.closing = hit.sliding = 0;
}

// One blow of `impulse` N s: the biggest of a step says where it was and what it hit.
export function noteHit(hit, impulse, x, y, z, nx, ny, nz, kind) {
  hit.touching = true;
  if (!(impulse > hit.most) && hit.most > 0) {
    hit.impulse += Math.max(0, impulse);
    return;
  }
  hit.impulse += Math.max(0, impulse);
  hit.most = impulse;
  hit.x = x;
  hit.y = y;
  hit.z = z;
  hit.nx = nx;
  hit.ny = ny;
  hit.nz = nz;
  hit.kind = kind;
}

export function createContact(bus) {
  const impact = { point: new Vector3(), normal: new Vector3(), impulse: 0, kind: 'ground', speed: 0, first: true };
  const scrape = { level: 0, kind: 'wall', speed: 0, point: new Vector3() };
  // One entry per kind of thing. A wall met while the car still drags over a kerb is a first
  // contact too, as long as it is a real blow.
  const known = new Map();
  let apart = 1, fresh = true, since = 1, pending = 0, closing = 0, force = 0, clock = 0;

  function meet(kind) {
    let one = known.get(kind);
    if (!one) known.set(kind, (one = { last: -1, told: false }));
    if (clock - one.last > APART) one.told = false;
    one.last = clock;
    return one;
  }

  return {
    scrape,
    // turned: the momentum along the normal that this step took from the car, N s.
    update(dt, hit, turned) {
      since += dt;
      clock += dt;
      if (!hit.touching) {
        apart += dt;
        if (apart > APART) {
          fresh = true;
          pending = closing = 0;
        }
      } else {
        apart = 0;
        const one = meet(hit.kind);
        const keep = Math.exp(-dt / FORGET);
        pending = pending * keep + hit.impulse;
        closing = Math.max(closing * keep, hit.closing);
        const bang = fresh ? pending > 15 && closing > SOFT : pending > KNOCK.impulse && closing > KNOCK.speed;
        const sparks = hit.sliding > TRICKLE.speed && pending > TRICKLE.impulse && since > TRICKLE.every;
        if (bang || sparks) {
          impact.point.set(hit.x, hit.y, hit.z);
          impact.normal.set(hit.nx, hit.ny, hit.nz);
          impact.impulse = pending;
          impact.kind = hit.kind;
          impact.speed = closing;
          impact.first = bang && (fresh || !one.told);
          if (bang) {
            fresh = false;
            one.told = true;
          }
          pending = closing = since = 0;
          bus.emit('impact', impact);
        }
      }

      // Contact comes and goes from step to step; the ear hears one long scrape.
      // What stops the car's way into the wall is the blow, and that is the impact's. The
      // scrape is the rest: how hard the tyres keep pressing it on.
      const press = hit.touching && hit.sliding > 1.5 ? Math.max(0, hit.impulse - Math.max(0, turned)) / dt : 0;
      force += (press - force) * (1 - Math.exp(-dt / 0.07));
      scrape.level = force < 40 ? 0 : saturate(force / PRESS);
      if (hit.touching) {
        scrape.speed = hit.sliding;
        scrape.kind = hit.kind;
        scrape.point.set(hit.x, hit.y, hit.z);
      }
    },
    reset() {
      apart = since = 1;
      fresh = true;
      known.clear();
      pending = closing = force = scrape.level = scrape.speed = 0;
    },
  };
}
