// The phone as a steering wheel: a Vite plugin that stands between the game and the phone.
//   game  <- WebSocket on its own address (/wheel) ->  here  <- https, port + 300 ->  phone
// The https side is open only while a game has the wheel switched on, serves one page, and
// passes on input only from a phone that knows the code shown by the game.
//
// One phone drives as long as the game does not ask for more: the newest one, and what it
// says goes to the game as it is. For a party the game sends {"type":"seats","n":4,"most":4}.
// From then on every phone has a seat, which it keeps while it is away; its words arrive as
// {"p":seat,"m":…}, and the game's are sent to one phone in the same wrapping.
import { randomInt, timingSafeEqual, X509Certificate } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:https';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeCertificate } from './cert.js';
import { acceptSocket } from './socket.js';
import { createSwitchboard, FULL, OVER, REFUSED, REPLACED } from './switchboard.js';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const KEEP = join(HERE, '..', '.wheel'); // key, certificate and code, made on first use

// An iPhone's hotspot always hands out 172.20.10.2 to .14, by cable and by Wi-Fi alike.
const HOTSPOT = '172.20.10.';
const RANK = { usb: 0, hotspot: 1, wifi: 2, lan: 3, other: 4 };
function addresses() {
  const list = [];
  for (const [name, entries] of Object.entries(networkInterfaces())) {
    for (const { family, internal, address } of entries) {
      if (family !== 'IPv4' || internal || address.startsWith('169.254.')) continue;
      const wireless = /wi-?fi|wlan|wireless|無線/i.test(name);
      let kind = wireless ? 'wifi' : 'lan';
      if (address.startsWith(HOTSPOT)) kind = wireless ? 'hotspot' : 'usb';
      else if (/tailscale|vethernet|virtual|vmware|vpn|wsl/i.test(name)) kind = 'other';
      list.push({ ip: address, kind });
    }
  }
  list.sort((a, b) => RANK[a.kind] - RANK[b.kind]);
  // A private network of some program is offered only when there is nothing else.
  return list.filter(({ kind }) => kind !== 'other' || list[0].kind === 'other');
}

function keep(name, make, good = () => true) {
  const file = join(KEEP, name);
  try {
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    if (good(saved)) return saved;
  } catch { /* not made yet, or unreadable: make it anew */ }
  const fresh = make();
  mkdirSync(KEEP, { recursive: true });
  writeFileSync(file, JSON.stringify(fresh));
  return fresh;
}
const pairingCode = () => keep('code.pem', () => ({ code: String(randomInt(1e5, 1e6)) })).code;
// Kept as long as it covers the address in use: a new one makes Safari ask again.
function certificate(ips) {
  const wanted = [...Array.from({ length: 13 }, (_, i) => HOTSPOT + (i + 2)), ...ips.filter((ip) => !ip.startsWith(HOTSPOT))];
  return keep('certificate.pem', () => makeCertificate(['127.0.0.1', ...wanted]), ({ cert }) => {
    const known = new X509Certificate(cert);
    return Date.parse(known.validTo) > Date.now() + 30 * 86400e3 && wanted.every((ip) => known.checkIP(ip));
  });
}

function createWheel(host) {
  let game = null, https = null, watch = 0, shut = 0, shown = '', wrong = 0, fault = '';
  const board = createSwitchboard({ toGame: (text) => game?.send(text) }); // seats, and who hears whom
  const code = pairingCode();
  const port = () => (host.address()?.port ?? 4173) + 300;

  const report = () => {
    const now = { type: 'here', code, port: port(), addresses: addresses(), fault };
    const text = JSON.stringify(now);
    if (text === shown) return;
    // Another network than before: the certificate has to name the new address.
    if (https?.listening) https.setSecureContext(certificate(now.addresses.map(({ ip }) => ip)));
    shown = text;
    game?.send(text);
  };
  function allowed(url) {
    if (wrong > 20) return false; // somebody is guessing; a restart of the server clears it
    const given = Buffer.from(String(url.searchParams.get('k')).padEnd(6).slice(0, 6));
    const ok = given.length === 6 && timingSafeEqual(given, Buffer.from(code));
    if (!ok) wrong++;
    return ok;
  }

  function onRequest(req, res) {
    const url = new URL(req.url, 'https://phone');
    const say = (status, body = '', type = 'text/plain') => {
      res.writeHead(status, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
      res.end(body);
    };
    if (req.method === 'GET' && url.pathname === '/') {
      say(200, readFileSync(join(HERE, 'phone.html')), 'text/html');
    } else if (req.method === 'POST' && url.pathname === '/send') {
      const id = url.searchParams.get('id') ?? '';
      if (!allowed(url)) return say(403);
      if (!game) return say(503);
      const away = board.turnedAway(id);
      if (away) return say(away === OVER ? 410 : 409);
      let text = '';
      req.on('data', (chunk) => { if (text.length < 4096) text += chunk; });
      req.on('end', () => {
        if (!board.welcome(id, null)) return say(423);
        const told = board.newsFor(id);
        board.said(id, null, text);
        // How long the news lay here is no part of the way.
        say(200, `${told.text.slice(0, -1)}${told.text.length > 2 ? ',' : ''}"a":${Math.round(performance.now() - told.at)}}`, 'application/json');
      });
    } else say(404);
  }
  function onUpgrade(req, socket) {
    const url = new URL(req.url, 'https://phone');
    const id = url.searchParams.get('id') ?? '';
    if (url.pathname !== '/link') return socket.destroy();
    const link = acceptSocket(req, socket, {
      onText(text) { board.said(id, link, text); },
      onClose() { board.left(id, link); },
    });
    if (!link) return;
    if (!allowed(url)) link.close(REFUSED);
    else if (board.turnedAway(id)) link.close(board.turnedAway(id));
    else if (!game) link.close();
    else if (!board.welcome(id, link)) link.close(FULL);
  }

  function open() {
    clearTimeout(shut);
    shown = '';
    if (!https) {
      https = createServer(certificate(addresses().map(({ ip }) => ip)), onRequest);
      https.on('connection', (socket) => socket.setNoDelay(true));
      https.on('upgrade', onUpgrade);
      https.on('tlsClientError', () => { /* Safari hangs up while it asks about the certificate */ });
      https.on('error', (error) => { fault = error.code ?? 'error'; report(); });
      https.on('listening', () => { fault = ''; report(); });
      https.listen(port(), '0.0.0.0');
    }
    clearInterval(watch);
    watch = setInterval(() => {
      report(); // plugging the cable in brings a new address
      board.beat();
    }, 1000);
    report();
  }
  function close() {
    clearInterval(watch);
    board.close();
    https?.closeAllConnections();
    https?.close();
    https = null;
  }

  host.on('upgrade', (req, socket) => {
    if (new URL(req.url, 'http://game').pathname !== '/wheel') return; // Vite's own
    // Only the game itself may switch the wheel on, not some other site in the same browser.
    if (req.headers.origin !== `http://${req.headers.host}`) return socket.destroy();
    const link = acceptSocket(req, socket, {
      onText(text) { if (game === link) board.hear(text); },
      onClose() {
        if (game !== link) return;
        game = null;
        shut = setTimeout(close, 5000); // a reload of the page is back sooner
      },
    });
    if (!link) return;
    const before = game;
    game = link;
    before?.close(REPLACED);
    open();
    board.order({ type: 'seats', n: 1 }); // a fresh page knows nothing of a party
  });
  host.on('close', close);
}

export function phoneWheel() {
  const attach = (server) => { if (server.httpServer) createWheel(server.httpServer); };
  return { name: 'phone-wheel', configureServer: attach, configurePreviewServer: attach };
}
