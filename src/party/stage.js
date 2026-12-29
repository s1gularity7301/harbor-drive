// The cars of a party on the road and on the screen: brings them in, lines them up, moves
// and draws them. field.js knows the rules of the race, racer.js is one player's car,
// views.js the split screen.
import { dress } from '../physics/dress.js';
import { CAR } from '../core/carSpec.js';
import { createField } from './field.js';
import { createRacer } from './racer.js';
import { createViews, partsFor } from './views.js';

export function createStage(ctx) {
  const { bus, modules } = ctx;
  let racers = [], field = null, views = null, paused = false, home = null, listen = () => {};

  // The start lights hold and release whatever sits at `modules.vehicle`.
  const everybody = {
    toGrid() {},
    hold: (on) => field?.hold(on),
    get state() { return racers[0].state; },
    limits: (v, out) => racers[0].vehicle.limits(v, out),
  };

  const stage = {
    active: false,
    get racers() { return racers; },
    get field() { return field; },
    get views() { return views; },
    get paused() { return paused; },
    onNews(fn) { listen = fn; },

    // `seats`: { index, name, color, car, paint, hands }; rules: { laps, contact, stacked }.
    async enter(seats, rules, step = () => {}, places) {
      home ??= CAR.id;
      const old = racers, next = [];
      stage.close();
      for (const [i, seat] of seats.entries()) {
        await step(i, seats.length);
        // Somebody who stays keeps the car, with its marks on the road and all.
        const kept = old.find((r) => r.seat.index === seat.index && r.hands === seat.hands);
        if (kept) {
          await kept.wear(seat.car);
          kept.paint(seat.paint);
          kept.seat = seat;
        }
        next.push(kept ?? await createRacer(ctx, seat, seat.hands));
      }
      for (const r of old) if (!next.includes(r)) r.dispose();
      racers = next;
      dress(home);
      stage.open(rules, places);
    },
    open(rules, places) {
      field = createField(ctx, racers, { props: ctx.dynamics, say: (what, r) => listen(what, r) });
      views = createViews(ctx, racers, rules.stacked);
      const parts = partsFor(racers.length, rules.stacked), loud = [1, 1, 0.8, 0.68, 0.6][racers.length];
      racers.forEach((r, i) => r.voice(loud, racers.length > 1 ? (parts[i][0] + parts[i][2] / 2 - 0.5) * 1.5 : 0));
      for (const name of ['engine', 'tyres']) modules.audio?.nodes && (modules.audio.nodes.vol[name].gain.value = 0);
      stage.active = true;
      ctx.resize();
      stage.line(rules, places);
    },
    // On the grid; the one who was last starts first, so that everybody gets a chance.
    line(rules, places = racers) {
      stage.pause(false);
      modules.race?.stop();
      field.line(rules, places);
      bus.emit('reset', { reason: 'grid' }); // cones and crates back to their places
      for (const r of racers) { r.fx.clear(); r.cameras.setMode('chase'); }
      const alone = modules.vehicle;
      modules.vehicle = everybody;
      modules.race?.start();
      modules.vehicle = alone;
      if (!modules.race?.counting) field.hold(false);
    },
    pause(on) {
      if (on === paused) return;
      paused = on;
      bus.emit('pause', { on });
      for (const r of racers) r.mute(on);
    },

    step(dt) { if (!paused) field.step(dt); },
    render(dt, alpha) {
      const now = paused ? 0 : dt;
      listen('hands', null, dt);
      if (!paused) views.move(now, alpha);
      const alone = modules.vehicle;
      views.draw(now, everybody);
      modules.vehicle = alone;
      dress(home);
      listen('frame', null, dt);
    },
    resize() { views?.resize(); },

    // The split screen away, the cars stay for another race.
    close() {
      if (!views) return;
      modules.race?.stop();
      stage.pause(false);
      stage.active = false;
      views.dispose();
      views = null;
      field = null;
      dress(home);
      if (modules.audio?.nodes) for (const name of ['engine', 'tyres']) modules.audio.setVolume(name, modules.audio.getVolume(name));
      for (const r of racers) r.voice(0, 0);
    },
    leave() {
      stage.close();
      for (const r of racers) r.dispose();
      racers = [];
      if (home) dress(home);
      home = null;
    },
  };
  return stage;
}
