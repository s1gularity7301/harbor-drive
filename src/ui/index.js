import './ui.css';
import { CAR } from '../core/carSpec.js';
import { el } from './dom.js';
import { createCountdown } from './countdown.js';
import { createHud } from './hud.js';
import { createMenus } from './menus.js';
import { createMenuPad } from './pad.js';
import { createRumble } from '../core/rumble.js';
import { ASSISTS, LINES, createSettings } from './settings.js';
import { LANG, t } from '../core/lang.js';

const CAMERA_NAMES = { chase: t('追車視角', 'Chase camera'), hood: t('引擎蓋視角', 'Bonnet camera'), cockpit: t('車內視角', 'Cockpit camera') };
const PHOTO = new Set(['orbit', 'photo']);
// Keys that core/input.js turns into actions; a menu keeps them to itself.
const ACTION_KEYS = new Set(['Escape', 'Backspace', 'KeyC', 'KeyR', 'KeyE', 'KeyQ', 'KeyM', 'KeyL', 'KeyP', 'KeyN']);
const MOVES = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
};

export function createUi(ctx) {
  const { bus, input } = ctx;
  const host = document.getElementById('ui');
  const root = el('div', 'hd');
  root.dataset.view = 'chase';
  root.lang = LANG;
  host.append(root);

  const settings = createSettings(ctx);
  settings.restore();

  const hud = createHud(ctx, root, settings);
  // Lite and low tiers may be drawing without much of a graphics card: no large blurs.
  const tier = ctx.quality?.tier;
  root.classList.toggle('is-cheap', tier === 'lite' || tier === 'low');
  const countdown = createCountdown(root);
  const fps = el('div', 'hd-fps');
  fps.hidden = true;
  root.append(fps);
  let fpsSince = performance.now(), fpsFrames = 0, drawn = 0;
  const toast = el('div', 'hd-toast');
  toast.setAttribute('role', 'status');
  root.append(toast);

  const params = new URLSearchParams(location.search);
  const skipStart = ['nostart', 'cam', 'trackcam'].some((name) => params.has(name));
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let started = false, ready = false, photo = false, showing = false;
  let view = 'chase', muted = false, toastTimer = 0, veilTimer = 0, frame = 0;

  const veil = el('div', 'hd-veil');
  root.append(veil);

  // Driving notices stay out of menus and photos; an urgent one shows anywhere.
  const say = (text, anywhere = false) => {
    if (!anywhere && (!started || photo || menus.screen)) return;
    toast.textContent = text;
    toast.classList.toggle('is-urgent', anywhere);
    toast.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('is-on', 'is-urgent'), anywhere ? 2600 : 1600);
  };

  const refresh = () => {
    root.dataset.view = view;
    root.classList.toggle('is-photo', photo);
    root.classList.toggle('is-idle', !started || !!menus.screen);
  };

  // The camera circles the car behind the title screen and the paint choice.
  const showcase = (on) => {
    if (!ready || !ctx.modules?.cameras?.showcase || on === showing) return;
    showing = on;
    ctx.modules.cameras.showcase(on);
  };

  const closeMenu = () => {
    showcase(false);
    menus.hide();
    input.enabled = true;
    refresh();
  };
  const freeze = () => {
    input.enabled = false;
    pad.reset();
  };
  // The lights run from the moment the driving camera is on screen.
  const go = () => {
    closeMenu();
    bus.emit('start');
    if (!ctx.modules?.race) countdown.showTips(false);
  };
  // A short dip to ink covers the cut from the showcase to the driving camera.
  const start = () => {
    if (!ready || started) return;
    started = true;
    if (still?.matches) {
      go();
      return;
    }
    veil.classList.add('is-on');
    veilTimer = setTimeout(() => {
      go();
      veil.classList.remove('is-on');
    }, 220);
  };
  const resume = () => {
    closeMenu();
    bus.emit('pause', { on: false });
  };
  // Out of a paused run and back to the title, where the other modes are. The car waits on
  // the grid; the next start counts down as the first one did.
  const home = () => {
    const race = ctx.modules?.race;
    race?.stop?.();
    ctx.modules?.vehicle?.toGrid?.();
    started = photo = false;
    clearTimeout(toastTimer);
    toast.classList.remove('is-on', 'is-urgent');
    bus.emit('pause', { on: false });
    menus.title(0);
    freeze();
    refresh();
  };
  const pause = () => {
    freeze();
    menus.pause();
    refresh();
    bus.emit('pause', { on: true });
  };

  const menus = createMenus(ctx, root, settings, {
    say: (text) => say(text, true),
    start,
    resume,
    home,
    showcase,
    ready: () => ready,
    cue: (kind) => bus.emit('ui', { kind }),
    // Several people on one screen; the title comes back when they are done.
    async party() {
      if (ctx.party?.open === undefined) {
        try {
          const { createParty } = await import('../party/index.js');
          ctx.party = createParty(ctx, {
            done() {
              root.hidden = false;
              menus.title();
              refresh();
            },
          });
        } catch (error) {
          console.error('[ui] the party could not be loaded', error);
          say(t('多人模式載入失敗，請重新整理頁面', 'Multiplayer could not be loaded. Please reload the page.'), true);
          return;
        }
      }
      showcase(true);
      menus.hide();
      root.hidden = true;
      ctx.party.open();
    },
    restart() {
      resume();
      bus.emit('start');
    },
    reset() {
      resume();
      bus.emit('action', 'reset');
    },
  });

  const device = (name) => {
    if (root.dataset.device !== name) root.dataset.device = name;
  };
  device('kb');
  const onPointer = () => device('kb');

  const menuKey = (name) => {
    if (name === 'up' || name === 'down') menus.move(name === 'up' ? -1 : 1);
    else if (name === 'left' || name === 'right') menus.step(name === 'left' ? -1 : 1);
    else if (name === 'prevTab' || name === 'nextTab') menus.switchTab(name === 'prevTab' ? -1 : 1);
    else if (name === 'confirm') menus.confirm();
    else menus.back();
  };
  const pad = createMenuPad((name) => {
    device('pad');
    menuKey(name);
  });

  // The phone's screen and hands: a few numbers fifteen times a second, a blow at once.
  const { phone } = input;
  const rumble = createRumble(bus);
  let driven = null;
  const tellPhone = (now) => {
    const driving = started && !menus.screen;
    phone.tell({
      k: Math.round(Math.abs(driven?.speed || 0) * 3.6), g: driven?.gear ?? 0,
      r: Math.round(Math.min(1, (driven?.rpm || 0) / CAR.engine.redline) * 100) / 100,
      m: driving ? 0 : 1, u: driving ? Math.round(rumble.hum * 100) / 100 : 0,
      n: rumble.blows, h: Math.round(rumble.power * 100) / 100,
    }, now);
  };
  rumble.onBlow = () => tellPhone(true);

  const cycleLine = () => {
    const i = LINES.findIndex(([id]) => id === settings.line());
    const [mode, name] = LINES[(i + 1) % LINES.length];
    settings.setLine(mode);
    say(t(`行車線：${name}`, `Driving line: ${name}`));
  };

  // Capture phase, so that handled keys never reach the driving input.
  const onKey = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || root.hidden) return; // hidden: src/party has the keys
    device('kb');
    if (!menus.screen) {
      if (e.code === 'KeyG' && !e.repeat && settings.has.line()) cycleLine();
      return;
    }
    if (ACTION_KEYS.has(e.code)) e.stopImmediatePropagation();
    const move = MOVES[e.code];
    if (move === 'up' || move === 'down') menus.move(move === 'up' ? -1 : 1);
    else if (move) menus.step(move === 'left' ? -1 : 1);
    else if (e.code === 'Tab') menus.move(e.shiftKey ? -1 : 1);
    else if (e.code === 'KeyQ' || e.code === 'PageUp') menus.switchTab(-1);
    else if (e.code === 'KeyE' || e.code === 'PageDown') menus.switchTab(1);
    else if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') {
      if (!e.repeat && !(started && menus.screen === 'title')) menus.confirm();
    } else if (e.code === 'Escape' || e.code === 'Backspace') {
      if (!e.repeat) menus.back();
    } else return;
    e.preventDefault();
  };
  // A focused button would otherwise click again when Space is released.
  const onKeyUp = (e) => {
    if (menus.screen && (e.code === 'Space' || e.code === 'Enter')) e.preventDefault();
  };
  addEventListener('keydown', onKey, true);
  addEventListener('keyup', onKeyUp, true);
  addEventListener('pointermove', onPointer);
  addEventListener('pointerdown', onPointer);

  const resize = () => {
    // Menus keep a readable floor, but never one too wide for the row of title tiles.
    const floor = innerWidth > 900 ? Math.min(0.72, innerWidth / 1850) : 0.72;
    const u = Math.min(Math.max(Math.min(innerWidth / 1920, innerHeight / 1080), floor), 1.4);
    root.style.setProperty('--u', `${u}px`);
    // The driving display keeps the same share of the picture as at 1920x1080, so it
    // has no floor to speak of. A tall narrow window has its own layout and keeps u.
    const h = innerWidth <= 900 && innerHeight > innerWidth ? u
      : Math.min(Math.max(Math.min(innerWidth / 1920, innerHeight / 1080), 0.42), 1.4);
    root.style.setProperty('--h', `${h}px`);
    hud.resize(h, Math.min(devicePixelRatio, 2));
  };
  addEventListener('resize', resize);
  resize();

  const off = [
    bus.on('ready', () => {
      ready = true;
      settings.applyBlur();
      hud.wear();
      hud.warm();
      if (menus.screen) {
        menus.title();
        refresh();
      }
    }),
    bus.on('camera', ({ mode }) => {
      const changed = mode !== view;
      photo = PHOTO.has(mode) && !showing;
      view = mode;
      refresh();
      if (changed && !menus.screen && CAMERA_NAMES[mode]) say(CAMERA_NAMES[mode]);
    }),
    bus.on('assist', ({ name } = {}) => {
      const known = ASSISTS.find(([id]) => id === name);
      say(known ? t(`駕駛輔助：${known[1]}`, `Driving assists: ${known[1]}`) : t('駕駛輔助已切換', 'Driving assists changed'));
    }),
    bus.on('lap', hud.lap),
    bus.on('car', () => { hud.wear(); settings.wear(); menus.sync(); }),
    bus.on('start', hud.reset),
    bus.on('countdown', ({ step }) => {
      countdown.step(step);
      // No section names over the numbers, nor straight after them.
      hud.quiet(step > 0 ? 60000 : step === 0 ? 5000 : 0);
    }),
    bus.on('fullscreen', ({ on, refused }) => {
      menus.sync();
      // Browsers take a gamepad press for no gesture at all and turn the request down.
      if (refused) say(t('請按 F 鍵切換全螢幕', 'Press F for full screen'), true);
      else say(on ? t('全螢幕', 'Full screen') : t('已離開全螢幕', 'Left full screen'));
    }),
    bus.on('phone', ({ status, lost, same }) => {
      menus.sync();
      if (same) return;
      if (status === 'linked') {
        device('phone');
        say(t('手機方向盤已連線', 'Phone wheel connected'), true);
      } else if (lost) {
        // No hands on the wheel: stop the world, not only the throttle.
        if (started && !menus.screen) pause();
        say(t('手機方向盤中斷了', 'Phone wheel disconnected'), true);
      }
    }),
    bus.on('menuKey', (name) => {
      if (!menus.screen) return;
      device('phone');
      menuKey(name);
    }),
    bus.on('action', (name) => {
      if (name === 'pause') {
        // The pad's Start button; Escape in a menu is handled by onKey.
        if (!started) {
          if (menus.screen === 'title') start();
          else menus.back();
        } else if (menus.screen === 'menu') resume();
        else if (!menus.screen) pause();
      } else if (name === 'transmission' && settings.has.gearbox()) {
        // Physics hears the same action; read its answer after it has handled it.
        queueMicrotask(() => say(settings.noteGearbox() === 'manual' ? t('手排', 'Manual') : t('自排', 'Automatic')));
      } else if (name === 'mute' && ctx.modules?.audio?.setMuted) {
        muted = !muted;
        ctx.modules.audio.setMuted(muted);
        say(muted ? t('已靜音', 'Sound off') : t('聲音已開啟', 'Sound on'));
      } else if (name === 'photo' && !ctx.modules?.cameras) {
        photo = !photo;
        refresh();
      }
    }),
  ];

  if (skipStart) {
    started = true;
    refresh();
  } else {
    freeze();
    menus.title();
    refresh();
  }

  // Frame rate and resolution share, twice a second, from the clock: dt stops in pause.
  const countFrames = (now) => {
    const wanted = settings.fps() && !photo;
    if (fps.hidden === wanted) {
      fps.hidden = !wanted;
      fpsSince = now;
      fpsFrames = 0;
      fps.textContent = '';
    }
    if (!wanted) return;
    fpsFrames++;
    if (now - fpsSince < 500) return;
    const share = Math.round((ctx.quality?.scale?.() ?? 1) * 100);
    fps.textContent = t(`${Math.round((fpsFrames * 1000) / (now - fpsSince))} 幀　解析度 ${share}%`, `${Math.round((fpsFrames * 1000) / (now - fpsSince))} fps　Resolution ${share}%`);
    fpsSince = now;
    fpsFrames = 0;
  };

  return {
    // True while the title itself is showing; main.js may then reload at a lower tier.
    get onTitle() { return !started && menus.screen === 'title'; },
    update(dt, state) {
      const now = performance.now();
      countFrames(now);
      driven = state;
      rumble.update(state);
      tellPhone(false);
      if (phone.live && !menus.screen && (Math.abs(phone.steer) > 0.1 || phone.throttle)) device('phone');
      if (menus.screen) pad.update();
      else if (++frame % 30 === 0) {
        const gp = navigator.getGamepads?.();
        for (let i = 0; gp && i < gp.length; i++) {
          const p = gp[i];
          if (p && (Math.abs(p.axes[0]) > 0.3 || p.buttons[7]?.value > 0.2 || p.buttons[6]?.value > 0.2)) device('pad');
        }
      }
      if (photo) return;
      // In lite the dial and the map redraw at most 30 times a second.
      const draw = tier !== 'lite' || now - drawn >= 32;
      if (draw) drawn = now;
      hud.update(state, started && !menus.screen, draw);
    },
    dispose() {
      removeEventListener('keydown', onKey, true);
      removeEventListener('keyup', onKeyUp, true);
      removeEventListener('pointermove', onPointer);
      removeEventListener('pointerdown', onPointer);
      removeEventListener('resize', resize);
      off.forEach((remove) => remove());
      clearTimeout(toastTimer);
      clearTimeout(veilTimer);
      rumble.dispose();
      hud.dispose();
      countdown.dispose();
      input.enabled = true;
      root.remove();
    },
  };
}
