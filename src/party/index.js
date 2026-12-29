// Several people, one screen: the order of events. Lobby, start, race, result, and round
// again until somebody leaves. seats.js knows who plays, stage.js moves and draws the cars.
import './party.css';
import { CARS } from '../car/garage.js';
import { createControls } from '../ui/controls.js';
import { el } from '../ui/dom.js';
import { lapClock } from '../ui/format.js';
import { createMenuPad } from '../ui/pad.js';
import { createDisplay, createResult } from './display.js';
import { createLobby, LAPS } from './lobby.js';
import { createSeats } from './seats.js';
import { createStage } from './stage.js';
import { LANG, laps, place, t } from '../core/lang.js';

const KEY = 'harbor-drive.party';
const MOVES = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  Enter: 'confirm', NumpadEnter: 'confirm', Space: 'confirm', Escape: 'back', Backspace: 'back',
};
const TO_CAR = new Set(['reset', 'shiftUp', 'shiftDown', 'transmission']);
const GONE = 12; // s without a phone until nobody waits for that player any more

// `done` is called when the party is over and the title may come back.
export function createParty(ctx, { done }) {
  const { bus, input, modules } = ctx;
  const rules = { laps: 3, contact: true, stacked: false };
  try {
    const kept = JSON.parse(localStorage.getItem(KEY)) ?? {};
    if (LAPS.includes(kept.laps)) rules.laps = kept.laps;
    for (const name of ['contact', 'stacked']) if (typeof kept[name] === 'boolean') rules[name] = kept[name];
  } catch { /* none kept */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(rules)); } catch { /* for this visit only */ } };

  const root = el('div', 'hd hd-party');
  root.lang = LANG;
  root.classList.toggle('is-cheap', ctx.quality.detail < 2);

  // closed, lobby, loading, race, result
  let scene = 'closed', page = null, lobby = null, display = null, items = [], waiting = null, since = 0, number = null, muted = false, told = 0, clock = 0;
  const stage = createStage(ctx), seats = createSeats(ctx, hear);
  const cue = (kind) => bus.emit('ui', { kind });
  const focus = (node, sound = false) => {
    if (!node) return;
    if (sound && node !== document.activeElement) cue('move');
    node.focus({ preventScroll: true });
    node.scrollIntoView({ block: 'nearest' });
  };
  const controls = createControls({ cue, focus });

  // ---- One page over the picture at a time; its tiles and rows take the keys.
  const find = () => { items = page ? [...page.querySelectorAll('.hd-tile, [tabindex="0"]')].filter((node) => !node.disabled && !node.closest('[hidden]')) : []; };
  function show(node, first) {
    page?.remove();
    page = node;
    if (node) {
      root.append(node);
      // Only a mouse that moves: one that lies where a new page opens has chosen nothing.
      node.addEventListener('pointermove', (e) => {
        if (!e.movementX && !e.movementY) return;
        const over = e.target.closest?.('.hd-row, .hd-tile');
        if (over && !over.disabled && over !== document.activeElement) focus(over, true);
      });
    }
    find();
    if (node) focus(first?.disabled ? items[0] : first); else document.activeElement?.blur?.();
  }
  function press(name) {
    if (!page) return false;
    find();
    const node = items.includes(document.activeElement) ? document.activeElement : items[0];
    if (name === 'confirm') node?.hdRun?.();
    else if (name === 'back') back();
    else if ((name === 'left' || name === 'right') && node?.hdStep) node.hdStep(name === 'left' ? -1 : 1);
    else if (MOVE.has(name)) focus(items[(items.indexOf(node) + (name === 'up' || name === 'left' ? -1 : 1) + items.length) % items.length], true);
    return true;
  }
  const MOVE = new Set(['up', 'down', 'left', 'right']);
  function back() {
    cue('back');
    if (scene === 'lobby') party.close();
    else if (scene === 'race') pause(false);
    else if (scene === 'result') toLobby();
  }

  // ---- Lobby
  function toLobby() {
    scene = 'lobby';
    waiting = null;
    display?.node.remove();
    display = null;
    stage.close();
    modules.cameras?.showcase?.(true);
    input.enabled = false;
    for (const s of seats.list) s.ready = s.desk;
    lobby = createLobby(ctx, controls, seats, rules, {
      start: begin, leave: party.close, changed: () => { waiting = null; find(); }, ruled: save,
      desk(join) {
        if (!seats.desk(join)) return;
        waiting = null;
        cue(join ? 'select' : 'back');
      },
    });
    lobby.draw(null);
    show(lobby.node, lobby.first);
  }

  // Everybody ready: a moment to change one's mind, then off.
  function wait(dt) {
    const all = seats.present(), before = waiting;
    if (all.length < 2 || all.some((s) => !s.ready) || !all.some((s) => !s.desk)) waiting = null;
    else {
      if (waiting === null) { waiting = 3; since = 0; }
      since += dt;
      if (since >= 1) { since -= 1; waiting--; }
      if (waiting <= 0) { begin(); return; }
    }
    if (waiting !== before && waiting !== null) cue('move');
  }

  const breath = () => new Promise((resolve) => setTimeout(resolve, 30));
  async function begin(places) {
    const players = seats.present();
    if (scene === 'loading' || players.length < 2) return;
    scene = 'loading';
    const note = el('p', '', t('把車開上起跑線…', 'Cars to the line…')), cover = el('div', 'pt-cover');
    cover.append(el('h1', '', t('準備起跑', 'Get ready')), note);
    show(cover);
    try {
      await breath();
      await stage.enter(players, rules, async (i, n) => {
        note.textContent = t(`把車開上起跑線　${i + 1}/${n}`, `Cars to the line　${i + 1}/${n}`);
        await breath();
      }, places);
    } catch (error) {
      console.error('[party] the race could not begin', error);
      stage.leave();
      toLobby();
      return;
    }
    modules.cameras?.showcase?.(false);
    display = createDisplay(ctx, stage, seats, rules);
    root.prepend(display.node);
    display.resize();
    run();
  }
  function again() {
    // The same people with the same cars need no new cars, only the line.
    const before = stage.racers.map((r) => r.seat), now = seats.present();
    if (before.length !== now.length || before.some((s, i) => s !== now[i])) {
      display?.node.remove();
      begin();
      return;
    }
    stage.line(rules, [...stage.field.order].reverse());
    run();
  }
  function run() {
    show(null);
    display.node.classList.remove('is-over');
    scene = 'race';
    number = null;
    input.enabled = true;
    for (const r of stage.racers) r.gone = false;
  }

  function pause(on) {
    if (scene !== 'race' || on === stage.paused) return;
    stage.pause(on);
    input.enabled = !on;
    if (!on) { show(null); return; }
    const node = el('div', 'pt-pause'), go = controls.button(t('繼續比賽', 'Continue race'), () => pause(false), 'is-large'), tiles = el('div', 'hd-tiles');
    tiles.append(go, controls.button(t('重新開始', 'Restart'), () => { stage.pause(false); again(); }), controls.button(t('回大廳', 'Back to lobby'), toLobby), controls.button(t('結束多人', 'Leave multiplayer'), party.close));
    node.append(el('h1', '', t('比賽暫停', 'Race paused')), tiles);
    show(node, go);
  }

  // ---- Race
  function news(what, r) {
    if (what === 'lap') {
      const time = r.times.at(-1), best = r.times.length > 1 && time <= r.best, last = r.laps === rules.laps - 1;
      display.tell(r, last ? t('最後一圈', 'Final lap') : t(`第 ${r.laps + 1} 圈`, `Lap ${r.laps + 1}`), t(`${best ? '最快圈　' : '上一圈　'}${lapClock(time, 3)}`, `${best ? 'Best lap　' : 'Last lap　'}${lapClock(time, 3)}`), 3);
    } else if (what === 'finish') {
      display.tell(r, r.place === 1 ? t('優勝', 'Winner') : place(r.place), lapClock(r.finished.time, 3), 4);
      if (r.place === 1) for (const other of stage.racers) if (other !== r && !other.finished) display.tell(other, t(`${r.seat.name} 完賽`, `${r.seat.name} finished`), t('60 秒內跑完才算成績', 'Finish within 60 seconds to be counted'), 3);
      tellAll(true);
    } else if (what === 'end') {
      for (const one of stage.racers) { one.seat.points += one.points; one.seat.races++; }
      setTimeout(() => { if (scene === 'race') result(); }, 1600);
    }
  }
  function result() {
    scene = 'result';
    input.enabled = false;
    for (const s of seats.list) s.ready = false;
    const more = controls.button(t('再來一場', 'Race again'), again, 'is-large');
    more.append(el('span', '', t('這場最後一名下場先起跑', 'Last place starts first')));
    const made = createResult(stage, seats, rules, [more, controls.button(t('回大廳', 'Back to lobby'), toLobby), controls.button(t('結束多人', 'Leave multiplayer'), party.close)]);
    show(made.node, made.first);
    display.node.classList.add('is-over');
    tellAll(true);
  }

  // ---- What the phones say
  function hear(seat, what) {
    if (scene === 'closed') return;
    const key = what.startsWith('menu:') ? what.slice(5) : null, r = stage.active ? stage.racers.find((one) => one.seat === seat) : null;
    if (what === 'on' && scene === 'lobby') cue('select');
    if (scene === 'lobby') {
      if (key === 'left' || key === 'right') { if (!seat.ready) { seats.turnCar(seat, key === 'left' ? -1 : 1); cue('move'); } }
      else if (key === 'up' || key === 'down') { if (!seat.ready) { seats.turnPaint(seat, key === 'up' ? -1 : 1); cue('move'); } }
      else if (key === 'confirm') { seat.ready = !seat.ready; cue(seat.ready ? 'select' : 'back'); }
      else if ((key === 'prevTab' || key === 'nextTab') && seat === seats.host) {
        const i = LAPS.indexOf(rules.laps) + (key === 'prevTab' ? -1 : 1);
        if (LAPS[i]) { rules.laps = LAPS[i]; save(); cue('move'); }
      }
      if (what === 'off') seat.ready = false;
    } else if (scene === 'race') {
      if (r && what === 'reset' && !stage.paused) {
        r.bus.emit('action', 'reset');
        display.tell(r, t('回到賽道', 'Back to track'), '', 1.4);
      } else if (r && what === 'camera') r.nextView();
      else if (r && TO_CAR.has(what)) r.bus.emit('action', what);
    } else if (scene === 'result' && seat === seats.host) {
      if (key === 'confirm') { cue('select'); again(); } else if (key === 'back') { cue('back'); toLobby(); }
    }
    tell(seat, true);
  }

  // Two lines on every phone and what its keys are for; what it shows while driving, too.
  function lines(seat, r) {
    if (scene === 'lobby') {
      const mine = seat === seats.host, about = CARS[seat.car].about;
      const b = waiting !== null ? t(`${waiting} 秒後開始`, `Starts in ${waiting} s`) : seat.ready ? t('等待其他玩家', 'Waiting for the others') : seats.present().length < 2 ? t('請朋友也掃描 QR 碼', 'Ask a friend to scan too') : t('左右選車，上下換色', '◀ ▶ car, ▲ ▼ colour');
      return [about.name, mine ? t(`${b}　比賽 ${rules.laps} 圈`, `${b}　${laps(rules.laps)}`) : b, [seat.ready ? t('取消準備', 'Not ready') : t('準備', 'Ready'), '', mine ? t('圈數 −', 'Laps −') : '', mine ? t('圈數 ＋', 'Laps +') : '']];
    }
    if (scene === 'loading') return [t('準備起跑', 'Get ready'), t('把手機打橫握好', 'Hold the phone sideways'), []];
    if (!r) return [t('比賽進行中', 'Race in progress'), t('下一場就會加入', 'You join the next one'), []];
    if (scene === 'result') {
      const mine = seat === seats.host;
      return [r.finished ? place(r.place) : t('未完賽', 'Did not finish'), t(`${r.finished ? lapClock(r.finished.time, 3) : ''}　累計 ${seat.points} 分`, `${r.finished ? lapClock(r.finished.time, 3) : ''}　${seat.points} pts in all`).trim(), mine ? [t('再來一場', 'Race again'), t('回大廳', 'Back to lobby')] : []];
    }
    if (stage.paused) return [t('比賽暫停', 'Race paused'), t('等電腦繼續比賽', 'Continue on the computer'), []];
    if (number !== null && number > 0) return [String(number), t('可以先踩油門', 'You can rev the engine now'), []];
    if (r.finished) return [place(r.place), lapClock(r.finished.time, 3), []];
    return [`${r.place}/${stage.racers.length}`, t(`第 ${Math.min(rules.laps, r.laps + 1)}/${rules.laps} 圈`, `Lap ${Math.min(rules.laps, r.laps + 1)}/${rules.laps}`), []];
  }
  function tell(seat, now = false) {
    if (!seat.taken || seat.desk || !seat.on) return;
    const r = stage.active ? stage.racers.find((one) => one.seat === seat) : null, state = r?.state, [a, b, y] = lines(seat, r);
    const driving = scene === 'race' && !!r && !stage.paused;
    seats.tell(seat, {
      k: Math.round(Math.abs(state?.speed ?? 0) * 3.6), g: state?.gear ?? 0, r: r ? Math.round(Math.min(1, state.rpm / r.redline) * 100) / 100 : 0,
      m: driving ? 0 : 1, u: driving ? Math.round(r.rumble.hum * 100) / 100 : 0, n: r?.rumble.blows ?? 0, h: Math.round((r?.rumble.power ?? 0) * 100) / 100,
      q: { w: seats.title(seat), c: seat.color, a, b, y },
    }, now);
  }
  const tellAll = (now) => { for (const s of seats.list) tell(s, now); };

  // ---- Every frame, whether the lobby or the race is on
  stage.onNews((what, r, dt) => {
    if (what === 'hands') hands(dt); else if (what !== 'frame') news(what, r);
    else display?.draw(performance.now());
  });
  function hands(dt) {
    seats.read(dt, scene === 'race' && !stage.paused, (seat, on) => stage.racers.find((r) => r.seat === seat)?.bus.emit('horn', { on }));
    for (const r of stage.racers) r.gone = !r.seat.desk && r.seat.idle > GONE;
    if (scene === 'race' && stage.field.phase === 'done' || scene === 'result') for (const r of stage.racers) roll(r);
    if (page) pad.update();
    const now = performance.now();
    if (now - told > 60) { told = now; tellAll(false); }
  }
  // After the race the cars roll to a stop by themselves.
  function roll({ hands: h, state }) {
    if (h === input) input.enabled = false;
    h.throttle = 0;
    h.steer = 0;
    h.brake = state.speed > 4 ? 0.5 : 0;
    h.handbrake = state.speed > 4 ? 0 : 1;
  }
  const pad = createMenuPad((name) => press(name));

  // A keyboard or gamepad action; nothing of it reaches the car on the title screen.
  function divert(name) {
    if (name === 'pause') {
      if (scene === 'race') pause(!stage.paused);
      return;
    }
    if (name === 'mute') {
      muted = !muted;
      modules.audio?.setMuted?.(muted);
      for (const r of stage.racers) r.mute(muted);
      return;
    }
    const r = scene === 'race' && !stage.paused ? stage.racers.find((one) => one.seat.desk) : null;
    if (!r) return;
    if (name === 'camera') r.nextView();
    else if (TO_CAR.has(name)) r.bus.emit('action', name);
    if (name === 'reset') display.tell(r, t('回到賽道', 'Back to track'), '', 1.4);
  }
  function onKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (!page) return; // driving: core/input.js and divert()
    const name = e.code === 'Tab' ? (e.shiftKey ? 'up' : 'down') : MOVES[e.code];
    if (!name) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    if (!e.repeat || MOVE.has(name)) press(name);
  }
  const onKeyUp = (e) => { if (page && (e.code === 'Space' || e.code === 'Enter')) e.preventDefault(); };

  const off = bus.on('countdown', ({ step }) => {
    if (scene !== 'race') return;
    number = step < 0 ? null : step;
    display?.count(step);
    tellAll(true);
  });
  const fit = () => {
    const floor = innerWidth > 900 ? Math.min(0.72, innerWidth / 1850) : 0.72;
    root.style.setProperty('--u', `${Math.min(Math.max(Math.min(innerWidth / 1920, innerHeight / 1080), floor), 1.4)}px`);
  };

  // The lobby has no stage to call it, so it runs on a clock of its own.
  let timer = 0;
  function tick() {
    const now = performance.now(), dt = Math.min(0.25, (now - clock) / 1000);
    clock = now;
    if (scene !== 'lobby') return;
    input.phone.update(0);
    wait(dt);
    if (scene !== 'lobby') return;
    lobby.draw(waiting);
    find();
    pad.update();
    if (now - told > 100) { told = now; tellAll(false); }
  }

  const party = {
    stage, seats, rules, root,
    get scene() { return scene; },
    get active() { return stage.active; },
    step: (dt) => stage.step(dt),
    render: (dt, alpha) => stage.render(dt, alpha),
    resize() {
      stage.resize();
      display?.resize();
    },
    open() {
      if (scene !== 'closed') return;
      document.getElementById('ui').append(root);
      fit();
      addEventListener('resize', fit);
      addEventListener('keydown', onKey, true);
      addEventListener('keyup', onKeyUp, true);
      input.divert = divert;
      pad.reset();
      seats.open();
      clock = performance.now();
      timer = setInterval(tick, 50);
      toLobby();
    },
    close() {
      if (scene === 'closed') return;
      scene = 'closed';
      clearInterval(timer);
      show(null);
      display?.node.remove();
      display = lobby = null;
      stage.leave();
      seats.close();
      root.remove();
      removeEventListener('resize', fit);
      removeEventListener('keydown', onKey, true);
      removeEventListener('keyup', onKeyUp, true);
      input.divert = null;
      input.enabled = false;
      if (muted) modules.audio?.setMuted?.(muted = false);
      done();
    },
    dispose() { party.close(); off(); },
  };
  return party;
}
