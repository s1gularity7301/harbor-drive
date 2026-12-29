import { CAR } from '../core/carSpec.js';
import { clamp, saturate, damp } from '../core/math.js';
import { set, buffers } from './util.js';
import { createMixer, BUSES } from './mixer.js';
import { createEngine } from './engine.js';
import { createEffects } from './effects.js';
import { createTyres } from './tyres.js';
import { createAmbience } from './ambience.js';
import { createCrash } from './crash.js';
import { createCountdown } from './countdown.js';
import { createMenu } from './menu.js';

const SOUND_SPEED = 343;
const GESTURES = ['keydown', 'pointerdown', 'touchend'];

// All sound is synthesised. The AudioContext is made on the first key press or
// click; `ctx.audioContext` may supply one instead (offline tests).
export function createAudio(ctx) {
  const { bus } = ctx;
  const offline = !!ctx.audioContext;
  const volumes = { master: 0.9, engine: 1, tyres: 1, ambience: 1, effects: 1 };
  let ac = null, mixer, engine, effects, tyres, ambience, crash, countdown, menu;
  let menuUntil = 0, idleTimer = 0;
  let muted = false, paused = false, disposed = false;
  let view = 'chase';
  let lastDist = -1, doppler = 1, spool = 0;
  let speed = 0, throttle = 0;
  let readyResolve;
  const ready = new Promise((resolve) => { readyResolve = resolve; });

  const running = () => ac && (offline || ac.state === 'running');

  function wake() {
    if (!ac || offline || disposed) return;
    // Paused, the context runs only long enough to sound a menu click.
    const wanted = !document.hidden && (!paused || performance.now() < menuUntil);
    if (wanted && ac.state !== 'running') ac.resume().catch(() => {});
    else if (!wanted && ac.state === 'running') ac.suspend().catch(() => {});
  }

  function start() {
    if (disposed) return;
    if (!ac) {
      const Context = window.AudioContext ?? window.webkitAudioContext;
      if (!ctx.audioContext && !Context) return;
      ac = ctx.audioContext ?? new Context({ latencyHint: 'interactive' });
      // Old machines: no convolver, fewer impact variants and ambience layers.
      const lite = ctx.quality?.tier === 'low' || ctx.quality?.tier === 'lite';
      mixer = createMixer(ac, { lite });
      const noise = buffers(ac);
      engine = createEngine(ac, mixer, noise, { forceFallback: ctx.params?.get('audio') === 'fallback', car: CAR.id });
      effects = createEffects(ac, mixer, noise);
      crash = createCrash(ac, mixer, engine, { lite });
      crash.view = view;
      countdown = createCountdown(ac, mixer, engine, crash.bank);
      if (!offline) crash.warm();
      tyres = createTyres(ac, mixer, noise);
      ambience = createAmbience(ac, mixer, noise, ctx, lite);
      mixer.master.gain.value = volumes.master;
      for (const name of BUSES) mixer.vol[name].gain.value = volumes[name];
      mixer.mute.gain.value = muted ? 0 : 1;
      mixer.world.gain.value = paused ? 0 : 1;
      menu = createMenu(ac, mixer.master);
      menu.out.gain.value = volumes.effects;
      engine.ready.then(readyResolve);
    }
    wake();
  }

  // Look again after `ms`: fade first, then suspend.
  function later(ms) {
    clearTimeout(idleTimer);
    idleTimer = setTimeout(wake, ms);
  }

  function pause(on) {
    paused = on;
    if (!ac) return;
    set(ac, mixer.world.gain, on ? 0 : 1, 0.015);
    if (on && !offline) later(Math.max(130, menuUntil - performance.now() + 20));
    else wake();
  }

  // Menu clicks. No context yet means no key or click yet: stay silent.
  function click(kind) {
    if (!ac || disposed || !menu.play(kind) || offline) return;
    menuUntil = performance.now() + 400;
    wake();
    if (paused) later(420);
  }

  const onGesture = () => start();
  const onHidden = () => wake();
  if (offline) start();
  else {
    for (const name of GESTURES) addEventListener(name, onGesture, { capture: true, passive: true });
    document.addEventListener('visibilitychange', onHidden);
  }

  // Events arriving while silent are dropped, not queued up for later.
  const on = (name, fn) => bus.on(name, (payload) => { if (running()) fn(payload ?? {}); });
  const off = [
    on('impact', (e) => crash.impact(e, speed)),
    // Also while the context is still waking: the first tone follows the first click.
    bus.on('countdown', (e) => { if (ac && !paused) countdown(e?.step); }),
    on('backfire', () => effects.pop(0.8)),
    on('blowoff', () => effects.blowoff(spool)),
    on('shift', ({ from, to }) => {
      engine.shift();
      effects.thud(0.3);
      if (to > from && throttle > 0.7) effects.pop(1.2);
    }),
    on('horn', (e) => effects.horn(e.on)),
    on('reset', () => { effects.reset(); crash.reset(); }),
    on('rewind', (e) => { effects.rewind(!!e.on); crash.reset(); }),
    on('chain', (e) => { if (!e.lost) effects.tick(e.best ? 3 : 1); }),
    on('stunt', (e) => {
      if (e.stunt.kind === 'trap') effects.shutter();
      effects.tick(e.stars);
    }),
    bus.on('car', ({ id }) => engine?.speakAs(id)),
    bus.on('camera', (e) => { view = e?.mode ?? view; if (crash) crash.view = view; }),
    bus.on('pause', (e) => pause(!!e?.on)),
    bus.on('ui', (e) => click(e?.kind)),
  ];

  // Pan, distance, Doppler and tunnel echo of the car as seen from the camera.
  function place(dt, state, listener) {
    let pan = 0, att = 1;
    const p = state.position;
    if (listener && p) {
      const dx = p.x - listener[12], dy = p.y + 0.6 - listener[13], dz = p.z - listener[14];
      const d = Math.hypot(dx, dy, dz);
      if (view !== 'cockpit' && view !== 'hood' && d > 0.5) {
        pan = ((dx * listener[0] + dy * listener[1] + dz * listener[2]) / d) * 0.75 * saturate(d / 8);
        att = 7 / (7 + Math.max(0, d - 7));
      }
      if (dt > 0) {
        const radial = lastDist < 0 ? 0 : (d - lastDist) / dt;
        lastDist = d;
        // A camera cut looks like a huge radial speed: ignore it.
        const target = Math.abs(radial) < 110 ? clamp(SOUND_SPEED / (SOUND_SPEED + radial), 0.8, 1.25) : 1;
        doppler = damp(doppler, view === 'cockpit' || view === 'hood' ? 1 : target, 8, dt);
      }
    }
    const cockpit = view === 'cockpit';
    for (const name of ['engine', 'tyres', 'effects']) {
      const c = mixer.car[name];
      set(ac, c.panner.pan, clamp(pan + (ctx.pan ?? 0), -1, 1), 0.03); // ctx.pan: where the view is on the screen
      set(ac, c.dist.gain, att, 0.03);
      c.enclose(cockpit ? (name === 'tyres' ? 1200 : 1500) : 0);
      set(ac, c.level.gain, (cockpit ? 0.75 : 1) * (state.rewinding && name !== 'effects' ? 0.16 : 1), 0.05);
    }

    const tunnel = ctx.world?.tunnel, s = state.trackS;
    let inside = 0;
    if (tunnel && Number.isFinite(s)) {
      const { s0, s1 } = tunnel;
      const within = s0 <= s1 ? s >= s0 && s <= s1 : s >= s0 || s <= s1;
      if (within) inside = saturate(Math.min(Math.abs(s - s0), Math.abs(s1 - s)) / 8);
    }
    mixer.tunnel(inside);
  }

  return {
    ready,
    get context() { return ac; },
    get engineKind() { return engine?.kind ?? 'none'; },
    get nodes() { return mixer; },
    update(dt, state) {
      if (!running()) return;
      const listener = ctx.camera?.matrixWorld?.elements;
      ambience.update(listener, view);
      if (!state) return;
      speed = state.speed ?? 0;
      throttle = state.throttle ?? 0;
      spool = saturate(state.boost ?? 0);
      place(dt, state, listener);
      const load = saturate(state.engineLoad ?? throttle);
      const rpm = clamp(state.rpm || 0, 600, 12000) * doppler;
      engine.update(rpm, load, spool, !!state.limiter, view);
      tyres.update(dt, state, view);
      effects.update(dt, state, view);
      crash.update(dt, state);
    },
    getVolume(name) { return volumes[name]; },
    setVolume(name, value) {
      if (!(name in volumes) || !Number.isFinite(value)) return;
      volumes[name] = clamp(value, 0, 1.5);
      if (!ac) return;
      set(ac, name === 'master' ? mixer.master.gain : mixer.vol[name].gain, volumes[name]);
      // The menu follows the effects slider.
      if (name === 'effects') set(ac, menu.out.gain, volumes.effects);
    },
    setMuted(value) {
      muted = !!value;
      if (ac) set(ac, mixer.mute.gain, muted ? 0 : 1, 0.015);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      clearTimeout(idleTimer);
      for (const stop of off) stop();
      if (!offline) {
        for (const name of GESTURES) removeEventListener(name, onGesture, { capture: true });
        document.removeEventListener('visibilitychange', onHidden);
      }
      engine?.dispose();
      if (ac && !offline) ac.close().catch(() => {});
    },
  };
}
