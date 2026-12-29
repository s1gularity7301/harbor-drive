// Stands in for the socket to wheel/server.js on a public site: the seats are kept here, and
// the phones call in directly (wheel/line.js).
import { awaitPhones, HOME, randomName } from '../../wheel/line.js';
import { createSwitchboard, FULL } from '../../wheel/switchboard.js';

const KEY = 'harbor-drive.room';
// Kept, so that a phone finds the way back after the game's page was loaded again.
function room(fresh) {
  try {
    const kept = fresh ? null : JSON.parse(localStorage.getItem(KEY));
    if (kept?.name && kept.token) return kept;
  } catch { /* none, or storage blocked */ }
  const made = { name: randomName(), token: randomName(8) };
  try { localStorage.setItem(KEY, JSON.stringify(made)); } catch { /* for this visit only */ }
  return made;
}

export function createMeeting() {
  let here = room(false), office = null, again = 0, wait = 2, opened = false, down = false;
  const board = createSwitchboard({ toGame: (data) => socket.onmessage?.({ data }) });
  const socket = {
    readyState: 0, onopen: null, onmessage: null, onclose: null,
    send: (text) => board.hear(text),
    close() {
      if (socket.readyState === 3) return;
      socket.readyState = 3;
      clearTimeout(again);
      clearInterval(beat);
      office?.close();
      board.close();
      socket.onclose?.({ code: 1000 });
    },
  };
  // The page for the phone lies next to the game, or where the office is.
  const page = () => `${HOME === location.origin ? new URL('phone.html', location.href.split(/[?#]/)[0]).href : `${HOME}/phone.html`}#${here.name}`;
  const report = () => socket.onmessage?.({
    data: JSON.stringify({ type: 'here', code: '', port: 0, page: page(), addresses: [{ ip: location.host, kind: 'other' }], fault: down ? 'office' : '' }),
  });
  function call() {
    office = awaitPhones(here.name, here.token, {
      onReady() {
        wait = 2;
        down = false;
        if (!opened) {
          opened = true;
          socket.readyState = 1;
          socket.onopen?.();
        }
        report();
      },
      onPhone(id, line) {
        const away = board.turnedAway(id);
        if (away) { line.close(away); return; }
        line.onmessage = ({ data }) => { if (data.length < 4096) board.said(id, line, data); };
        line.onclose = () => board.left(id, line);
        if (!board.welcome(id, line)) line.close(FULL);
      },
      // Phones that are linked do not notice; new ones have to wait.
      onLost(taken) {
        if (socket.readyState === 3) return;
        if (taken) here = room(true);
        else down = true;
        if (opened) report();
        else if (!taken) { socket.close(); return; }
        again = setTimeout(call, 1000 * (wait = Math.min(60, wait * 2)));
      },
    });
  }
  const beat = setInterval(() => board.beat(), 1000);
  call();
  return socket;
}
