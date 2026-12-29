// The server's end of a WebSocket: short text messages, which is all the wheel needs.
import { createHash } from 'node:crypto';

const MOST = 4096; // bytes in a message; anything longer is not ours

export function acceptSocket(req, socket, { onText, onClose }) {
  const key = req.headers['sec-websocket-key'];
  if (!key) {
    socket.destroy();
    return null;
  }
  const answer = createHash('sha1').update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
  socket.setNoDelay(true); // every message leaves at once
  socket.setTimeout(0);
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${answer}\r\n\r\n`);

  let held = Buffer.alloc(0), open = true;
  const frame = (opcode, body) => {
    const long = body.length > 125;
    const head = Buffer.alloc(long ? 4 : 2);
    head[0] = 0x80 | opcode;
    head[1] = long ? 126 : body.length;
    if (long) head.writeUInt16BE(body.length, 2);
    return Buffer.concat([head, body]);
  };
  const finish = () => {
    if (!open) return;
    open = false;
    onClose();
  };
  const link = {
    send(text) {
      if (open) socket.write(frame(1, Buffer.from(text)));
    },
    // True while earlier messages still wait to leave: newer ones make them pointless.
    get busy() { return socket.writableLength > 0; },
    close(code = 1000) {
      if (!open) return;
      const body = Buffer.alloc(2);
      body.writeUInt16BE(code);
      socket.end(frame(8, body));
      finish();
    },
  };

  socket.on('data', (chunk) => {
    held = held.length ? Buffer.concat([held, chunk]) : chunk;
    while (open && held.length >= 2) {
      const opcode = held[0] & 15, whole = held[0] & 0x80, masked = held[1] & 0x80;
      let length = held[1] & 127, at = 2;
      if (length === 126) {
        if (held.length < 4) return;
        length = held.readUInt16BE(2);
        at = 4;
      }
      if (!masked || !whole || length > MOST) {
        socket.destroy();
        return;
      }
      if (held.length < at + 4 + length) return;
      const mask = held.subarray(at, at + 4), body = Buffer.from(held.subarray(at + 4, at + 4 + length));
      for (let i = 0; i < length; i++) body[i] ^= mask[i & 3];
      held = held.subarray(at + 4 + length);
      if (opcode === 1) onText(body.toString());
      else if (opcode === 8) link.close();
      else if (opcode === 9) socket.write(frame(10, body));
    }
  });
  socket.on('close', finish);
  socket.on('error', finish);
  return link;
}
