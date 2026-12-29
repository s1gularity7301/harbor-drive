// The public home of the game on Cloudflare's free plan: the files of release/web, and at
// /meet the small post office where a phone and a game find each other (wheel/line.js). After
// that they talk directly, and nothing that is driven comes past here.
//
// A room is one Durable Object with sockets that sleep: nothing is kept in memory, because the
// object may be put away between two letters. Settings in wrangler.jsonc.
const NAME = /^[a-z2-7]{20}$/, TOKEN = /^[a-z2-7]{8,32}$/;
const LONGEST = 16384, LETTERS = 80, PHONES = 8; // more than any honest phone or room needs

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/meet') return env.ASSETS.fetch(request);
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('for the game only', { status: 426 });
    const room = url.searchParams.get('room') ?? '', token = url.searchParams.get('token');
    if (!NAME.test(room) || (token !== null && !TOKEN.test(token))) return new Response('no such room', { status: 400 });
    return env.ROOMS.get(env.ROOMS.idFromName(room)).fetch(request);
  },
};

export class Room {
  constructor(ctx) {
    this.ctx = ctx;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); // without waking up
  }

  // The game has a token, and only who knows it may take its place; phones have none.
  async fetch(request) {
    const token = new URL(request.url).searchParams.get('token');
    const { 0: theirs, 1: ours } = new WebSocketPair();
    const refuse = (type) => {
      ours.accept();
      ours.send(JSON.stringify({ type }));
      ours.close(1000);
    };
    const [game] = this.ctx.getWebSockets('game');
    if (token) {
      if (game && game.deserializeAttachment().token !== token) refuse('ID-TAKEN');
      else {
        game?.close(4001); // its page was loaded again, or opened twice
        this.ctx.acceptWebSocket(ours, ['game']);
        ours.serializeAttachment({ token });
        ours.send('{"type":"OPEN"}');
      }
    } else if (this.ctx.getWebSockets('phone').length >= PHONES) refuse('ERROR');
    else {
      const name = crypto.randomUUID();
      this.ctx.acceptWebSocket(ours, ['phone', name]);
      ours.serializeAttachment({ name, letters: 0 });
      ours.send('{"type":"OPEN"}');
    }
    return new Response(null, { status: 101, webSocket: theirs });
  }

  webSocketMessage(ws, text) {
    if (typeof text !== 'string' || text.length > LONGEST) return ws.close(1009);
    let letter;
    try { letter = JSON.parse(text); } catch { return undefined; }
    const { type, dst, payload } = letter ?? {}, from = ws.deserializeAttachment();
    if (type !== 'OFFER' && type !== 'ANSWER' && type !== 'CANDIDATE') return undefined;
    if (from.token) {
      if (typeof dst === 'string' && dst !== 'game' && dst !== 'phone') this.ctx.getWebSockets(dst)[0]?.send(JSON.stringify({ type, payload }));
      return undefined;
    }
    if (++from.letters > LETTERS) return ws.close(1008);
    ws.serializeAttachment(from);
    // While a page is loaded again its old socket may still be on the way out.
    const game = this.ctx.getWebSockets('game').findLast((one) => one.readyState === 1);
    if (game) game.send(JSON.stringify({ type, src: from.name, payload }));
    else ws.send('{"type":"EXPIRE"}');
    return undefined;
  }

  webSocketClose(ws) { ws.close(1000); }
  webSocketError(ws) { ws.close(1011); }
}
