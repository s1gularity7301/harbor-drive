// A QR code of a short address: byte mode, error correction level L, versions 1 to 5
// (up to 106 characters), which keeps everything in a single block. ISO/IEC 18004.
const DATA = [19, 34, 55, 80, 108], CHECK = [7, 10, 15, 20, 26]; // codewords per version

const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = EXP[i + 255] = x;
  LOG[x] = i;
  x = (x << 1) ^ (x & 128 ? 0x11d : 0);
}
const times = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

// Reed-Solomon: the remainder of the data divided by (x - 1)(x - 2)(x - 4)...
export function checkwords(data, count) {
  let divisor = [1];
  for (let i = 0; i < count; i++) {
    const next = [...divisor, 0];
    divisor.forEach((c, j) => { next[j + 1] ^= times(c, EXP[i]); });
    divisor = next;
  }
  const rest = new Array(count).fill(0);
  for (const byte of data) {
    const lead = byte ^ rest.shift();
    rest.push(0);
    for (let i = 0; i < count; i++) rest[i] ^= times(divisor[i + 1], lead);
  }
  return rest;
}

const MASKS = [
  (x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

// Rows of true (dark) and false, without the quiet border.
export function qrCode(text) {
  const bytes = new TextEncoder().encode(text);
  const v = DATA.findIndex((n) => bytes.length + 2 <= n) + 1;
  if (!v) throw new Error('address too long for the code');
  const size = 17 + 4 * v;

  const bits = [];
  const push = (value, n) => { for (let i = n - 1; i >= 0; i--) bits.push((value >> i) & 1); };
  push(4, 4);
  push(bytes.length, 8);
  for (const b of bytes) push(b, 8);
  const room = DATA[v - 1] * 8;
  push(0, Math.min(4, room - bits.length));
  while (bits.length % 8) bits.push(0);
  for (let i = 0; bits.length < room; i++) push(i % 2 ? 0x11 : 0xec, 8);
  const data = [];
  for (let i = 0; i < room; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  const words = [...data, ...checkwords(data, CHECK[v - 1])];

  const dark = Array.from({ length: size }, () => new Array(size).fill(false));
  const fixed = Array.from({ length: size }, () => new Array(size).fill(false));
  const put = (x, y, on) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    dark[y][x] = on;
    fixed[y][x] = true;
  };
  for (let i = 0; i < size; i++) {
    put(6, i, i % 2 === 0);
    put(i, 6, i % 2 === 0);
  }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let y = -4; y <= 4; y++) {
      for (let x = -4; x <= 4; x++) {
        const ring = Math.max(Math.abs(x), Math.abs(y));
        put(cx + x, cy + y, ring !== 2 && ring !== 4);
      }
    }
  }
  if (v > 1) {
    for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) put(size - 7 + x, size - 7 + y, Math.max(Math.abs(x), Math.abs(y)) !== 1);
  }
  const format = (mask) => {
    const value = (1 << 3) | mask; // 1: level L
    let rest = value;
    for (let i = 0; i < 10; i++) rest = (rest << 1) ^ ((rest >> 9) * 0x537);
    const code = ((value << 10) | rest) ^ 0x5412;
    const bit = (i) => ((code >> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) put(8, i, bit(i));
    put(8, 7, bit(6));
    put(8, 8, bit(7));
    put(7, 8, bit(8));
    for (let i = 9; i < 15; i++) put(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) put(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) put(8, size - 15 + i, bit(i));
    put(8, size - 8, true);
  };
  format(0);

  let n = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step++) {
      const up = ((right + 1) & 2) === 0;
      const y = up ? size - 1 - step : step;
      for (const x of [right, right - 1]) {
        if (fixed[y][x]) continue;
        dark[y][x] = n < words.length * 8 && ((words[n >> 3] >> (7 - (n & 7))) & 1) === 1;
        n++;
      }
    }
  }

  const apply = (mask) => {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fixed[y][x] && MASKS[mask](x, y)) dark[y][x] = !dark[y][x];
  };
  // The mask that leaves the fewest long runs, blocks and false finder marks.
  const cost = () => {
    let sum = 0, count = 0;
    for (const get of [(a, b) => dark[a][b], (a, b) => dark[b][a]]) {
      for (let a = 0; a < size; a++) {
        let run = 0, line = '';
        for (let b = 0; b < size; b++) {
          const on = get(a, b);
          line += on ? 1 : 0;
          run = b && on === get(a, b - 1) ? run + 1 : 1;
          if (run === 5) sum += 3;
          else if (run > 5) sum++;
        }
        for (let b = 0; b + 11 <= size; b++) if (/^(10111010000|00001011101)$/.test(line.slice(b, b + 11))) sum += 40;
      }
    }
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (dark[y][x]) count++;
        if (x && y && dark[y][x] === dark[y - 1][x] && dark[y][x] === dark[y][x - 1] && dark[y][x] === dark[y - 1][x - 1]) sum += 3;
      }
    }
    return sum + Math.floor(Math.abs((count * 20) / (size * size) - 10)) * 10;
  };
  let best = 0, least = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    format(mask);
    apply(mask);
    const c = cost();
    if (c < least) [best, least] = [mask, c];
    apply(mask);
  }
  format(best);
  apply(best);
  return dark;
}

export function drawQr(canvas, text) {
  const code = qrCode(text), quiet = 4, dot = 8, side = (code.length + 2 * quiet) * dot;
  canvas.width = canvas.height = side;
  const c = canvas.getContext('2d');
  c.fillStyle = '#fff';
  c.fillRect(0, 0, side, side);
  c.fillStyle = '#000';
  code.forEach((row, y) => row.forEach((on, x) => { if (on) c.fillRect((x + quiet) * dot, (y + quiet) * dot, dot, dot); }));
}
