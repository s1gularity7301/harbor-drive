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
  root.lang = 'zh-Hant';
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
    const note = el('p', '', '把車開上起跑線…'), cover = el('div', 'pt-cover');
    cover.append(el('h1', '', '準備起跑'), note);
    show(cover);
    try {
      await breath();
      await stage.enter(players, rules, async (i, n) => {
        note.textContent = `把車開上起跑線　${i + 1}/${n}`;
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
    const node = el('div', 'pt-pause'), go = controls.button('繼續比賽', () => pause(false), 'is-large'), tiles = el('div', 'hd-tiles');
    tiles.append(go, controls.button('重新開始', () => { stage.pause(false); again(); }), controls.button('回大廳', toLobby), controls.button('結束多人', party.close));
    node.append(el('h1', '', '比賽暫停'), tiles);
    show(node, go);
  }

  // ---- Race
  function news(what, r) {
    if (what === 'lap') {
      const time = r.times.at(-1), best = r.times.length > 1 && time <= r.best, last = r.laps === rules.laps - 1;
      display.tell(r, last ? '最後一圈' : `第 ${r.laps + 1} 圈`, `${best ? '最快圈　' : '上一圈　'}${lapClock(time, 3)}`, 3);
    } else if (what === 'finish') {
      display.tell(r, r.place === 1 ? '優勝' : `第 ${r.place} 名`, lapClock(r.finished.time, 3), 4);
      if (r.place === 1) for (const other of stage.racers) if (other !== r && !other.finished) display.tell(other, `${r.seat.name} 完賽`, '60 秒內跑完才算成績', 3);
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
    const more = controls.button('再來一場', again, 'is-large');
    more.append(el('span', '', '這場最後一名下場先起跑'));
    const made = createResult(stage, seats, rules, [more, controls.button('回大廳', toLobby), controls.button('結束多人', party.close)]);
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
        display.tell(r, '回到賽道', '', 1.4);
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
      const b = waiting !== null ? `${waiting} 秒後開始` : seat.ready ? '等待其他玩家' : seats.present().length < 2 ? '請朋友也掃描 QR 碼' : '左右選車，上下換色';
      return [about.name, mine ? `${b}　比賽 ${rules.laps} 圈` : b, [seat.ready ? '取消準備' : '準備', '', mine ? '圈數 −' : '', mine ? '圈數 ＋' : '']];
    }
    if (scene === 'loading') return ['準備起跑', '把手機打橫握好', []];
    if (!r) return ['比賽進行中', '下一場就會加入', []];
    if (scene === 'result') {
      const mine = seat === seats.host;
      return [r.finished ? `第 ${r.place} 名` : '未完賽', `${r.finished ? lapClock(r.finished.time, 3) : ''}　累計 ${seat.points} 分`.trim(), mine ? ['再來一場', '回大廳'] : []];
    }
    if (stage.paused) return ['比賽暫停', '等電腦繼續比賽', []];
    if (number !== null && number > 0) return [String(number), '可以先踩油門', []];
    if (r.finished) return [`第 ${r.place} 名`, lapClock(r.finished.time, 3), []];
    return [`${r.place}/${stage.racers.length}`, `第 ${Math.min(rules.laps, r.laps + 1)}/${rules.laps} 圈`, []];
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
    if (name === 'reset') display.tell(r, '回到賽道', '', 1.4);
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
