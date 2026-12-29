// Who plays: up to four phones, or three and whoever sits at the computer. A seat keeps its
// name, car and points for as long as the party lasts, also while its phone is away.
import { CARS } from '../car/garage.js';
import { PAINTS } from '../car/materials.js';
import { t } from '../core/lang.js';

export const COLORS = ['#ff8a4a', '#3dbbff', '#63dd94', '#d29bff'];
export const DESK = 3; // the seat of the keyboard; phones are given the lower ones first
const MOST = 4;
const IDS = Object.keys(CARS);
const LONGEST = 8; // letters in a name

const createHands = () => ({
  throttle: 0, brake: 0, steer: 0, handbrake: 0, horn: false, lookBack: false, rewind: false,
  lookX: 0, lookY: 0, analog: true, wheel: true, enabled: true,
});

// `hear(seat, what)`: 'on', 'off', 'live', 'away' and the keys; see gather() in core/phone.js.
export function createSeats(ctx, hear) {
  const { input } = ctx, { phone } = input;
  const seats = COLORS.map((color, index) => ({
    index, color, taken: false, desk: false, on: false, live: false, ready: false, idle: 0,
    name: '', car: IDS[index % IDS.length], paint: null, hands: createHands(), points: 0, races: 0,
  }));

  const taken = () => seats.filter((s) => s.taken);
  const label = (seat) => (seat.desk ? t('鍵盤', 'Keyboard') : `${seat.index + 1}P`);
  // Cars are told apart by colour first, so nobody starts in one that is on the grid already.
  const free = (seat, paint) => !seats.some((s) => s !== seat && s.taken && s.paint === paint);
  function dressUp(seat) {
    const own = CARS[seat.car].about.paint, list = [own, ...PAINTS.map((p) => p.color)];
    seat.paint = list.find((p) => free(seat, p)) ?? own;
  }
  function sit(seat, desk) {
    if (seat.taken) return;
    Object.assign(seat, { taken: true, desk, ready: desk, points: 0, races: 0, name: desk ? t('電腦玩家', 'PC player') : t(`玩家 ${seat.index + 1}`, `Player ${seat.index + 1}`) });
    seat.hands = desk ? input : createHands();
    dressUp(seat);
  }

  const api = {
    list: seats, taken, label,
    get host() { return seats.find((s) => s.taken && !s.desk && s.on) ?? null; },
    title: (seat) => `${label(seat)} ${seat.name}`,
    // Everybody who can drive now.
    present: () => taken().filter((s) => s.desk || s.on),

    open() {
      phone.gather(MOST, (i, what) => {
        const seat = seats[i];
        if (what === 'on') { sit(seat, false); seat.on = true; } else if (what === 'off') seat.on = seat.live = false;
        else if (what === 'live') seat.live = true;
        else if (what === 'away') seat.live = false;
        else if (what.startsWith('name:')) {
          const name = [...what.slice(5).replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, '').trim()].slice(0, LONGEST).join('');
          seat.name = name || t(`玩家 ${seat.index + 1}`, `Player ${seat.index + 1}`);
        }
        hear(seat, what);
      });
      phone.invite(seats[DESK].desk ? DESK : MOST);
    },
    close() {
      phone.part();
      for (const s of seats) Object.assign(s, { taken: false, desk: false, on: false, live: false, ready: false });
    },
    // The keyboard joins or leaves. False when a phone has its seat.
    desk(on) {
      const seat = seats[DESK];
      if (seat.taken && !seat.desk) return false;
      if (on) sit(seat, true); else Object.assign(seat, { taken: false, desk: false });
      phone.invite(on ? DESK : MOST);
      return true;
    },
    leave(seat) {
      if (seat.desk) { api.desk(false); return; }
      Object.assign(seat, { taken: false, on: false, live: false, ready: false });
      phone.free(seat.index);
    },
    turnCar(seat, dir) { api.setCar(seat, IDS[(IDS.indexOf(seat.car) + dir + IDS.length) % IDS.length]); },
    setCar(seat, id) { seat.car = id; dressUp(seat); },
    turnPaint(seat, dir) {
      const colors = PAINTS.map((p) => p.color), at = Math.max(0, colors.indexOf(seat.paint));
      seat.paint = colors[(at + dir + colors.length) % colors.length];
    },
    setPaint(seat, color) { seat.paint = color; },

    // Once a frame: the hands of every phone into the car. `horn(seat, on)` when that changes.
    read(dt, driving, horn) {
      for (const s of seats) {
        if (!s.taken || s.desk) continue;
        const from = phone.seats?.[s.index], h = s.hands, on = driving && s.live && !!from;
        h.throttle = on ? from.throttle : 0;
        h.brake = on ? from.brake : 0;
        h.steer = on ? from.steer : 0;
        h.handbrake = on && from.handbrake ? 1 : 0;
        h.lookBack = on && from.lookBack;
        if (h.horn !== (on && from.horn)) horn?.(s, h.horn = !h.horn);
        s.idle = s.live ? 0 : s.idle + dt;
      }
    },
    // What a phone shows and lets the hands feel; q: see "Phone" in docs/ARCHITECTURE.md.
    tell(seat, news, now) { if (!seat.desk) phone.tellSeat(seat.index, news, now); },
  };
  return api;
}

