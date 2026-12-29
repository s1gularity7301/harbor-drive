// The way between phone and game on a public site, where wheel/server.js does not exist: a
// WebRTC connection straight from one to the other, so a turn of the wheel stays in the room.
// Only to find each other do both call the small post office of online/worker.js, which
// never sees what is driven.
//
// A line looks like a WebSocket: readyState, bufferedAmount, send, close, onopen, onmessage
// and onclose with a code. No imports: snapshot.mjs also puts this file into the phone page.
// Where that office is: on the site the page comes from, unless the build names another one
// (ONLINE, see snapshot.mjs). The phone page always comes from the site of the office.
export const HOME = typeof __ONLINE__ === 'string' ? __ONLINE__ : location.origin;
const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
const BEAT = 20000; // ms between two questions whether the office is still there
const SILENT = 5000; // ms without a sign of life until a line counts as cut

export const randomName = (letters = 20) => Array.from(crypto.getRandomValues(new Uint8Array(letters)), (v) => 'abcdefghijklmnopqrstuvwxyz234567'[v & 31]).join('');

// A box at the post office. `onLetter({ type, src, payload })`; `onClose(taken)`.
function openBox(room, token, { onOpen, onLetter, onClose }) {
  let done = false, beat = 0, answered = true;
  const ws = new WebSocket(`${HOME.replace('http', 'ws')}/meet?room=${room}${token ? `&token=${token}` : ''}`);
  const quit = () => {
    done = true;
    clearInterval(beat);
    clearTimeout(patience);
    ws.close();
  };
  const end = (taken) => {
    if (done) return;
    quit();
    onClose(taken);
  };
  const patience = setTimeout(end, 10000, false);
  ws.onmessage = ({ data }) => {
    answered = true;
    if (data === 'pong') return;
    let letter;
    try { letter = JSON.parse(data); } catch { return; }
    if (letter.type === 'OPEN') {
      clearTimeout(patience);
      beat = setInterval(() => {
        if (!answered) { end(false); return; }
        answered = false;
        ws.send('ping');
      }, BEAT);
      onOpen();
    } else if (letter.type === 'ID-TAKEN') end(true);
    else if (letter.type === 'ERROR') end(false);
    else onLetter(letter);
  };
  ws.onerror = () => end(false);
  ws.onclose = ({ code }) => end(code === 4001); // the game was opened in a second tab
  return {
    send(type, payload, dst) { if (ws.readyState === 1) ws.send(JSON.stringify({ type, dst, payload })); },
    close: quit,
  };
}

// One end of a line. `post(type, payload)` sends a letter to the other end.
function createLine(post) {
  const pc = new RTCPeerConnection({ iceServers: ICE });
  // Where hands and pedals are is worth nothing once something newer is on its way, so it is
  // never sent twice; a key that was pressed is.
  const fast = pc.createDataChannel('fast', { negotiated: true, id: 0, ordered: false, maxRetransmits: 0 });
  const sure = pc.createDataChannel('sure', { negotiated: true, id: 1 });
  let sent = 0, last = 0, early = [], lost = 0, open = 0, heard = 0, ticked = 0;
  const line = {
    readyState: 0, onopen: null, onmessage: null, onclose: null,
    get bufferedAmount() { return fast.bufferedAmount + sure.bufferedAmount; },
    get busy() { return line.bufferedAmount > 4096; },
    send(text) {
      if (line.readyState !== 1) return;
      if (text.includes('"e":[')) sure.send(text); else fast.send(`${++sent} ${text}`);
    },
    // From 4000 on the other end is told why.
    close(code = 1000) {
      if (line.readyState === 3) return;
      if (line.readyState === 1 && code >= 4000) {
        try { sure.send(`!${code}`); } catch { /* gone already */ }
        setTimeout(() => pc.close(), 400);
      } else pc.close();
      end(code);
    },
    // A letter from the other end.
    async take(type, payload) {
      if (type === 'CANDIDATE') {
        if (early) early.push(payload); else await pc.addIceCandidate(payload);
        return;
      }
      await pc.setRemoteDescription(payload.sdp);
      const waiting = early ?? [];
      early = null;
      if (type === 'OFFER') {
        await pc.setLocalDescription();
        post('ANSWER', { sdp: pc.localDescription });
      }
      for (const one of waiting) await pc.addIceCandidate(one).catch(() => {});
    },
    async call(more) {
      await pc.setLocalDescription();
      post('OFFER', { ...more, sdp: pc.localDescription });
    },
  };
  function end(code) {
    if (line.readyState === 3) return;
    line.readyState = 3;
    clearTimeout(lost);
    clearInterval(pulse);
    line.onclose?.({ code });
  }
  pc.onicecandidate = ({ candidate }) => { if (candidate) post('CANDIDATE', candidate.toJSON()); };
  pc.onconnectionstatechange = () => {
    clearTimeout(lost);
    if (pc.connectionState === 'failed' || pc.connectionState === 'closed') end(1006);
    // Wi-Fi may be back in a moment.
    else if (pc.connectionState === 'disconnected') lost = setTimeout(() => { pc.close(); end(1006); }, 3000);
  };
  for (const channel of [fast, sure]) {
    channel.onopen = () => {
      if (++open < 2 || line.readyState !== 0) return;
      line.readyState = 1;
      line.onopen?.();
    };
    channel.onclose = () => { if (line.readyState !== 3) { pc.close(); end(1006); } };
  }
  // Both ends say something every second, also while nobody drives. Whoever was asleep himself
  // (a locked phone, a tab in the background) has no right to complain about silence.
  const pulse = setInterval(() => {
    if (line.readyState !== 1) return;
    const now = performance.now();
    if (now - ticked > 2500) heard = now;
    ticked = now;
    if (now - heard > SILENT) { pc.close(); end(1006); } else fast.send('');
  }, 1000);
  const hear = (data) => { if (line.readyState === 1) line.onmessage?.({ data }); };
  fast.onmessage = ({ data }) => {
    heard = performance.now();
    if (!data) return;
    const cut = data.indexOf(' '), n = +data.slice(0, cut);
    if (n <= last) return; // overtaken on the way
    last = n;
    hear(data.slice(cut + 1));
  };
  sure.onmessage = ({ data }) => {
    if (data[0] !== '!') { hear(data); return; }
    const code = +data.slice(1);
    pc.close();
    end(code);
  };
  return line;
}

// The phone calls the game in `room`; `id` is the phone's own, by which it finds its seat again.
export function callGame(room, id) {
  const line = createLine((type, payload) => box.send(type, payload));
  const box = openBox(room, '', {
    onOpen: () => line.call({ id }).catch(() => line.close(1006)),
    onLetter({ type, payload }) {
      if (type === 'EXPIRE') { if (line.readyState === 0) line.close(1006); } // nobody at home
      else if (type === 'ANSWER' || type === 'CANDIDATE') line.take(type, payload).catch(() => {});
    },
    onClose: () => { if (line.readyState === 0) line.close(1006); },
  });
  // Once the two talk to each other the office is not needed any more.
  const watch = setInterval(() => { if (line.readyState) { clearInterval(watch); setTimeout(box.close, line.readyState === 1 ? 3000 : 0); } }, 250);
  return line;
}

// The game waits in `room` for phones. `onReady()` when the office has it, `onPhone(id, line)`
// for every phone, `onLost(taken)` when the office is gone; lines that are open stay so.
export function awaitPhones(room, token, { onReady, onPhone, onLost }) {
  const calls = new Map(); // by the caller's box
  const box = openBox(room, token, {
    onOpen: onReady,
    onLetter({ type, src, payload }) {
      let line = calls.get(src);
      if (type === 'OFFER' && !line && calls.size < 12 && payload?.sdp) {
        line = createLine((kind, words) => box.send(kind, words, src));
        calls.set(src, line);
        const giveUp = setTimeout(() => { if (line.readyState === 0) line.close(1006); }, 20000);
        line.onclose = () => { clearTimeout(giveUp); calls.delete(src); };
        line.onopen = () => { clearTimeout(giveUp); calls.delete(src); onPhone(String(payload.id).slice(0, 32), line); };
      }
      if (line && (type === 'OFFER' || type === 'CANDIDATE')) line.take(type, payload).catch(() => {});
    },
    onClose: onLost,
  });
  return {
    close() {
      box.close();
      for (const line of [...calls.values()]) line.close();
    },
  };
}
