// Who holds the wheel: seats for the phones, and what goes from whom to whom. Used by
// server.js between computer and phone in one room, and by the game itself on a public site,
// where phones call it directly (see line.js). Knows nothing of how a line is made: a link has
// send(text), close(code) and `busy`.
export const REPLACED = 4001, REFUSED = 4003, FULL = 4004, OVER = 4005;

const SILENT = 1500; // ms without a request before a phone without a link counts as gone

export function createSwitchboard({ toGame }) {
  let seats = 1, most = 1; // places, and how many of them phones may take
  const phones = new Map(); // id -> { id, link, seen, seat }
  const kept = new Map(); // id -> seat, also of phones that are away
  const news = []; // by seat: what the game said last, and when
  const replaced = new Set(), over = new Set(); // ids sent away by a newer phone, or with the end of a party

  const at = (seat) => { for (const phone of phones.values()) if (phone.seat === seat) return phone; return null; };
  const reportPhone = (seat) => {
    const phone = at(seat);
    toGame(JSON.stringify({ type: 'phone', p: seat, on: !!phone, via: phone?.link ? 'socket' : 'requests' }));
  };
  const drop = (phone, code) => {
    phones.delete(phone.id);
    phone.link?.close(code);
  };
  const leave = (phone) => {
    if (phones.get(phone.id) !== phone) return;
    phones.delete(phone.id);
    reportPhone(phone.seat);
  };
  const pass = (phone, text) => toGame(seats === 1 ? text : `{"p":${phone.seat},"m":${text}}`);

  // The place a phone has or may take. -1: none left.
  function seatFor(id) {
    if (kept.has(id)) return kept.get(id);
    // Somebody who is away loses his place only when there is no other.
    if (kept.size >= most) {
      const gone = [...kept.keys()].find((one) => !phones.has(one));
      if (gone === undefined) return -1;
      kept.delete(gone);
    }
    const taken = new Set(kept.values());
    for (let i = 0; i < seats; i++) if (!taken.has(i)) return i;
    return -1;
  }

  // What the game wants of this program itself.
  function order({ type, n, most: many, p }) {
    if (type === 'seats') {
      const before = seats;
      seats = Math.min(4, Math.max(1, n | 0));
      most = Math.min(seats, Math.max(1, many ?? seats));
      if (before === 1 && seats > 1) {
        replaced.clear();
        over.clear();
      } else if (before > 1 && seats === 1) {
        // The first phone keeps the wheel; the others are free to take it by hand.
        const [first] = [...phones.values()].sort((a, b) => a.seat - b.seat);
        for (const phone of [...phones.values()]) {
          if (phone === first) continue;
          over.add(phone.id);
          drop(phone, OVER);
        }
        kept.clear();
        if (first) {
          first.seat = 0;
          kept.set(first.id, 0);
        }
      }
      news.length = 0;
      for (let i = 0; i < seats; i++) reportPhone(i);
    } else if (type === 'free') {
      const phone = at(p);
      if (phone) return; // back in the meantime
      for (const [id, seat] of kept) if (seat === p) kept.delete(id);
    }
  }

  return {
    order,
    // Why a phone may not come in; 0 when it may.
    turnedAway: (id) => (replaced.has(id) ? REPLACED : over.has(id) ? OVER : 0),
    // False when there is no place for this phone.
    welcome(id, link) {
      const phone = phones.get(id);
      if (!phone) {
        if (seats === 1) {
          // The newest phone page drives; the one before it is told so and stays away.
          for (const other of [...phones.values()]) {
            replaced.add(other.id);
            drop(other, REPLACED);
          }
          kept.clear();
        }
        const seat = seatFor(id);
        if (seat < 0) return false;
        kept.set(id, seat);
        phones.set(id, { id, link, seen: Date.now(), seat });
        reportPhone(seat);
        return true;
      }
      if (link) {
        const old = phone.link;
        phone.link = link;
        if (old) old.close(REPLACED); // the same phone in another tab, or on a new line
        else reportPhone(phone.seat);
      }
      phone.seen = Date.now();
      return true;
    },
    // Words from a phone: over its link, or by a request (no link) once it is welcome.
    said(id, link, text) {
      const phone = phones.get(id);
      if (!phone || (link && phone.link !== link)) return;
      phone.seen = Date.now();
      pass(phone, text);
    },
    left(id, link) {
      const phone = phones.get(id);
      if (phone?.link === link) leave(phone);
    },
    // The latest news for a phone that asks for them.
    newsFor: (id) => news[phones.get(id).seat] ?? { text: '{}', at: performance.now() },
    // Words from the game.
    hear(text) {
      if (text.startsWith('{"type"')) {
        try { order(JSON.parse(text)); } catch { /* not from this game */ }
        return;
      }
      const cut = seats === 1 ? null : /^\{"p":([0-3]),"m":/.exec(text);
      if (seats > 1 && !cut) return;
      const seat = cut ? +cut[1] : 0, words = cut ? text.slice(cut[0].length, -1) : text;
      news[seat] = { text: words, at: performance.now() };
      const phone = at(seat);
      if (phone?.link && !phone.link.busy) phone.link.send(words);
    },
    // Once a second.
    beat() {
      for (const phone of [...phones.values()]) {
        phone.link?.send('{}'); // the line is alive, even while the game draws nothing
        if (!phone.link && Date.now() - phone.seen > SILENT) leave(phone);
      }
    },
    close() {
      for (const phone of [...phones.values()]) drop(phone, 1000);
      kept.clear();
    },
  };
}
