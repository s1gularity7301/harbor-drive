// The game's end of the phone steering wheel. wheel/server.js stands in between and
// passes messages on as they are; on a public site meeting.js takes its place.
import { english } from './lang.js';
import { createMeeting } from './meeting.js';

const KEY = 'harbor-drive.phone';
const LOST = 0.45; // s of silence on a line that carries at least 16 messages a second
const REPLACED = 4001;
const BITS = { handbrake: 1, horn: 2, lookBack: 4 };
const ACTIONS = new Set(['camera', 'reset', 'rewind', 'pause', 'shiftUp', 'shiftDown']);
const MENU = new Set(['up', 'down', 'left', 'right', 'confirm', 'back', 'prevTab', 'nextTab']);

const share = (v, low = 0) => (Number.isFinite(v) ? Math.min(1, Math.max(low, v)) : 0);

// What one phone has its hands on, and when it was last heard.
const createHands = () => ({
  steer: 0, throttle: 0, brake: 0, handbrake: false, horn: false, lookBack: false,
  via: '', stamp: null, heardAt: 0, silence: 0, told: 0,
});
const rest = (hands) => {
  hands.steer = hands.throttle = hands.brake = 0;
  hands.handbrake = hands.horn = hands.lookBack = false;
};
const take = (hands, [time, steer, throttle, brake, bits]) => {
  hands.stamp = time;
  hands.heardAt = performance.now();
  hands.silence = 0;
  hands.steer = share(steer, -1);
  hands.throttle = share(throttle);
  hands.brake = share(brake);
  for (const name in BITS) hands[name] = !!(bits & BITS[name]);
};

// `driving` says whether keys for the road are wanted now; in a menu they are not.
export function createPhone(bus, driving) {
  let socket = null, wanted = false, retry = 0;
  const phone = Object.assign(createHands(), {
    // off: not switched on. none: no server for it. waiting: no phone yet. linked: driving.
    status: 'off',
    code: '', port: 0, page: '', addresses: [], fault: '',
    // During a party: one entry per seat, each with hands of its own. Null otherwise.
    seats: null,
  });
  Object.defineProperty(phone, 'live', { get: () => phone.status === 'linked' });
  let most = 4, hear = null;

  const still = () => rest(phone);
  const set = (status) => {
    if (status === phone.status) return;
    const lost = phone.status === 'linked';
    phone.status = status;
    if (status !== 'linked') still();
    bus.emit('phone', { status, lost });
  };

  // One phone of several: `on` as long as its line is open, `live` while it sends.
  function onSeat(i, message) {
    const seat = phone.seats?.[i];
    if (!seat || !message) return;
    if (Array.isArray(message.s)) {
      take(seat, message.s);
      if (!seat.live) { seat.on = seat.live = true; hear(i, 'live'); }
      for (const name of Array.isArray(message.e) ? message.e.slice(0, 8) : []) {
        if (name === 'away') quiet(i);
        else hear(i, String(name).slice(0, 40));
      }
    } else if (message.type === 'phone') {
      seat.via = message.via;
      if (seat.on === message.on) return;
      seat.on = message.on;
      if (!seat.on) quiet(i);
      hear(i, seat.on ? 'on' : 'off');
    }
  }
  function quiet(i) {
    const seat = phone.seats[i];
    rest(seat);
    if (!seat.live) return;
    seat.live = false;
    hear(i, 'away');
  }

  function onMessage(message) {
    if (phone.seats && message.p !== undefined) {
      onSeat(message.p, message.m ?? message);
    } else if (Array.isArray(message.s)) {
      if (phone.seats) return; // said before the server knew of the party
      take(phone, message.s);
      set('linked');
      for (const name of Array.isArray(message.e) ? message.e.slice(0, 8) : []) {
        if (name === 'away') set('waiting'); // the phone was put away or got a call
        else if (ACTIONS.has(name)) {
          if (driving()) bus.emit('action', name);
        }
        else if (MENU.has(String(name).slice(5))) bus.emit('menuKey', name.slice(5));
      }
    } else if (message.type === 'here') {
      const { code, port, page = '', addresses, fault } = message;
      Object.assign(phone, { code, port, page, addresses, fault });
      bus.emit('phone', { status: phone.status, same: true });
    } else if (message.type === 'phone' && !message.p) {
      phone.via = message.via;
      if (!message.on) set('waiting');
    }
  }

  function connect() {
    clearTimeout(retry);
    if (!wanted || socket) return;
    let opened = false;
    const s = socket = __WEB__ ? createMeeting() : new WebSocket(`${location.origin.replace('http', 'ws')}/wheel`);
    s.onopen = () => {
      opened = true;
      set('waiting');
      if (phone.seats) order({ type: 'seats', n: phone.seats.length, most });
    };
    s.onmessage = (e) => {
      try {
        onMessage(JSON.parse(e.data));
      } catch { /* a broken message is worth nothing; the next one is on its way */ }
    };
    s.onclose = (e) => {
      if (socket !== s) return;
      socket = null;
      set(wanted ? 'none' : 'off');
      phone.seats?.forEach((seat, i) => { if (seat.on) onSeat(i, { type: 'phone', on: false }); });
      if (e.code === REPLACED) wanted = false; // the game is open in another tab, which has it now
      else if (wanted) retry = setTimeout(connect, opened ? 1000 : 15000);
    };
  }

  phone.open = () => {
    wanted = true;
    connect();
  };
  phone.close = () => {
    wanted = false;
    try { localStorage.removeItem(KEY); } catch { /* storage blocked */ }
    const s = socket;
    socket = null;
    s?.close();
    clearTimeout(retry);
    set('off');
  };
  // Leaving the pairing page without a phone: nothing stays open that was never used.
  phone.rest = () => {
    let known = false;
    try { known = !!localStorage.getItem(KEY); } catch { /* storage blocked */ }
    if (!known && !phone.live && phone.status !== 'off') phone.close();
  };
  // `en` or `zh` in it: the phone speaks the language of the game.
  phone.address = (ip) => (phone.page || `https://${ip}:${phone.port}/#${phone.code}`).replace('#', `${english ? '?en' : '?zh'}#`);

  // Once a frame. A slow frame of the game is no silence of the phone, so it counts for little.
  phone.update = (dt) => {
    if (phone.seats) {
      phone.seats.forEach((seat, i) => {
        if (!seat.live) return;
        seat.silence += Math.min(dt, 0.05);
        if (seat.silence > LOST) quiet(i);
      });
      return;
    }
    if (!phone.live) return;
    phone.silence += Math.min(dt, 0.05);
    if (phone.silence > LOST) set('waiting');
  };
  const words = (hands, news, time) => {
    hands.told = time;
    return JSON.stringify({ ...news, t: hands.stamp, w: Math.round((time - hands.heardAt) * 10) / 10 });
  };
  // What the phone shows and lets the driver feel. `now` skips the wait for the next turn.
  phone.tell = (news, now = false) => {
    if (!socket || socket.readyState !== 1 || phone.status !== 'linked') return;
    const time = performance.now();
    if (!now && time - phone.told < 66) return;
    socket.send(words(phone, news, time));
  };

  // ---- Several phones at once. wheel/server.js gives each a seat and keeps it for them.
  const order = (message) => { if (socket?.readyState === 1) socket.send(JSON.stringify(message)); };
  // `listen(seat, what)` hears 'on' and 'off' (the line), 'live' and 'away' (somebody holds
  // the phone, or put it down), and the names of the keys.
  phone.gather = (n, listen) => {
    hear = listen;
    most = n;
    if (phone.status === 'linked') phone.status = 'waiting'; // no fault: the same phone gets a seat
    still();
    phone.seats = Array.from({ length: n }, () => Object.assign(createHands(), { on: false, live: false }));
    phone.open();
    order({ type: 'seats', n, most });
  };
  // How many of the seats phones may take.
  phone.invite = (count) => {
    most = count;
    order({ type: 'seats', n: phone.seats.length, most });
  };
  // Gives the seat of somebody who left to the next one.
  phone.free = (p) => order({ type: 'free', p });
  phone.part = () => {
    phone.seats = hear = null;
    order({ type: 'seats', n: 1 });
  };
  phone.tellSeat = (i, news, now = false) => {
    const seat = phone.seats?.[i], time = performance.now();
    if (!seat?.on || socket?.readyState !== 1 || (!now && time - seat.told < 66)) return;
    socket.send(`{"p":${i},"m":${words(seat, news, time)}}`);
  };

  bus.on('phone', ({ status }) => {
    if (status !== 'linked') return;
    try { localStorage.setItem(KEY, '1'); } catch { /* asks for it again next time */ }
  });
  // Used before: the wheel is ready as soon as the game is.
  try {
    if (localStorage.getItem(KEY)) phone.open();
  } catch { /* storage blocked */ }
  return phone;
}
