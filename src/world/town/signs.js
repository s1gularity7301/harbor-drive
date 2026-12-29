// Every sign, poster, curtain and machine front in town, drawn once into a shared
// atlas. All names are invented. Rects are [u0, v0, u1, v1] with v up.
import { rng } from '../../core/math.js';

const GOTHIC = '"Yu Gothic UI", "Yu Gothic", "Meiryo", "Noto Sans JP", "MS PGothic", sans-serif';
const MINCHO = '"Yu Mincho", "Hiragino Mincho ProN", "Noto Serif JP", "MS PMincho", serif';
const BRUSH = '"HGP行書体", "HG行書体", "UD Digi Kyokasho N-B", "Yu Mincho", "MS PMincho", serif';
const ROUND = '"HG丸ｺﾞｼｯｸM-PRO", "Meiryo", "Yu Gothic UI", sans-serif';

const WIDTH = 4096;
const random = rng(90210);
const measured = new Map();

// Text fitted to a box, optionally squeezed; vertical text stacks its characters.
function text(g, str, x, y, w, h, { font = GOTHIC, weight = 800, fill = '#111', stroke = null, line = 0, align = 'center', vertical = false } = {}) {
  g.save();
  g.fillStyle = fill;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  const put = (s, cx, cy, bw, bh) => {
    const size = 100;
    // These families stop at bold; asking for one weight keeps the font lookups few.
    const face = `${weight >= 700 ? 700 : 400} ${size}px ${font}`, key = face + s;
    g.font = face;
    let m = measured.get(key);
    if (!m) measured.set(key, (m = g.measureText(s)));
    const tall = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent || size, wide = m.actualBoundingBoxLeft + m.actualBoundingBoxRight || size;
    const k = Math.min(bw / wide, bh / tall);
    g.save();
    g.translate(align === 'left' ? cx - bw / 2 + (wide * k) / 2 : cx, cy);
    g.scale(k, k);
    const dx = (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2, dy = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
    if (stroke) { g.strokeStyle = stroke; g.lineJoin = 'round'; g.lineWidth = line / k; g.strokeText(s, dx, dy); }
    g.fillText(s, dx, dy);
    g.restore();
  };
  if (vertical) {
    const chars = [...str], cell = h / chars.length;
    chars.forEach((c, i) => {
      const long = c === 'ー' || c === '～';
      if (long) {
        g.save(); g.translate(x + w / 2, y + cell * (i + 0.5)); g.rotate(Math.PI / 2);
        put(c, 0, 0, cell * 0.82, w * 0.2); g.restore();
      } else put(c, x + w / 2, y + cell * (i + 0.5), w, cell * 0.84);
    });
  } else put(str, x + w / 2, y + h / 2, w, h);
  g.restore();
}

const fillRect = (g, c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };

// Sun, salt and rust: streaks down the board and stains in from the edges.
function weather(g, w, h, amount) {
  g.save();
  for (let i = 0; i < 26 * amount; i++) {
    const x = random() * w, len = h * random.range(0.2, 1), wide = random.range(1, 7);
    const grad = g.createLinearGradient(0, 0, 0, len);
    grad.addColorStop(0, `rgba(90,62,40,${0.20 * amount * random()})`);
    grad.addColorStop(1, 'rgba(90,70,50,0)');
    g.fillStyle = grad;
    g.fillRect(x, 0, wide, len);
  }
  for (let i = 0; i < 10 * amount; i++) {
    const edge = random.int(0, 3), t = random();
    const x = edge < 2 ? t * w : edge === 2 ? 0 : w, y = edge === 0 ? 0 : edge === 1 ? h : t * h, r = random.range(4, 24);
    const grad = g.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, `rgba(116,66,34,${0.75 * amount})`);
    grad.addColorStop(1, 'rgba(116,66,34,0)');
    g.fillStyle = grad;
    g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  g.fillStyle = `rgba(206,196,176,${0.10 * amount})`;
  g.fillRect(0, 0, w, h);
  g.restore();
}

const items = [];
export { items as signItems };
const add = (name, w, h, draw) => items.push({ name, w, h, draw });

// Shop fascias: [key, background, ink, name, small print left, small print right, font, wear]
const FASCIA = [
  ['hamakaze', '#e9e2cf', '#1d5a3a', '浜風商店', '青果・食料品', '☎ 2-3107', GOTHIC, 0.7],
  ['tanabe', '#17467f', '#f6f3e6', 'たなべ釣具', 'つりえさ・氷', '早朝四時より', GOTHIC, 0.5],
  ['shokudo', '#5a2f1c', '#f3e4bf', '灯台食堂', '海鮮丼・定食', '地魚あります', BRUSH, 0.35],
  ['sakeya', '#efe8d8', '#7d1e1a', '汐屋酒店', '地酒・ビール', '配達いたします', MINCHO, 0.6],
  ['barber', '#f3f3ee', '#1f3f7a', '青波理容', 'BARBER AONAMI', '', GOTHIC, 0.45],
  ['books', '#29483d', '#efe6c9', '潮音堂書店', '本・文具', '', MINCHO, 0.7],
  ['pharmacy', '#f1f5ef', '#1b7a4c', 'みなと薬局', 'くすり', '処方せん受付', GOTHIC, 0.25],
  ['denki', '#d8432c', '#fff6dc', '磯田電器', '修理・取付', 'でんきのことなら', GOTHIC, 0.8],
  ['kanamono', '#c9c3b2', '#26282a', '大森金物店', '工具・船具', '合鍵', GOTHIC, 0.9],
  ['kissa', '#3b2a20', '#eac98b', '喫茶かもめ', '珈琲・軽食', '', ROUND, 0.4],
  ['sengyo', '#1d6fa3', '#ffffff', '村井鮮魚店', '魚', '朝どれ直送', BRUSH, 0.55],
  ['cleaning', '#f4f1e8', '#d1562a', '汐見クリーニング', '', '即日仕上げ', ROUND, 0.6],
  ['wagashi', '#efe9da', '#3a2a22', '松葉屋', '御菓子司', '名物 潮もなか', BRUSH, 0.2],
  ['jitensha', '#e6b325', '#1c1c1e', '三好自転車店', 'パンク修理', '', GOTHIC, 0.85],
  ['salon', '#e9d6d3', '#6a2f45', '美容室なみ', 'パーマ・セット', '', ROUND, 0.5],
  ['photo', '#2a2a30', '#e9e4d6', '港写真館', '記念写真', '証明写真', MINCHO, 0.65],
  ['zosen', '#9aa5a6', '#1b2d3a', '浦野造船所', '船体整備・塗装', '㈲', GOTHIC, 0.95],
  ['kumiai', '#e7e7e0', '#17467f', '汐見浦漁業倉庫', '第二号', '', GOTHIC, 0.8],
  // Closed long ago, the lettering bleached by the sun.
  ['gone', '#cfc6b2', '#8f8a80', '丸福呉服店', '婦人服・寝具', '', MINCHO, 1.5], ['goneB', '#9db0ab', '#d9ddd2', '小島玩具店', 'おもちゃ', 'プラモデル', ROUND, 1.5],
];
for (const [key, back, ink, name, left, right, font, wear] of FASCIA) {
  add(key, 900, 118, (g, w, h) => {
    fillRect(g, back, 0, 0, w, h);
    fillRect(g, 'rgba(255,255,255,0.10)', 0, 0, w, 5);
    fillRect(g, 'rgba(0,0,0,0.25)', 0, h - 4, w, 4);
    const nameW = Math.min(w * 0.62, name.length * 104), x = left && right ? (w - nameW) / 2 : left ? w * 0.97 - nameW : (w - nameW) / 2;
    text(g, name, x, 14, nameW, h - 28, { font, fill: ink, weight: 900 });
    if (left) text(g, left, 18, h * 0.3, Math.max(60, x - 40), h * 0.4, { font: GOTHIC, fill: ink, weight: 700 });
    if (right) text(g, right, x + nameW + 20, h * 0.33, w - x - nameW - 40, h * 0.34, { font: GOTHIC, fill: ink, weight: 700 });
    weather(g, w, h, wear);
  });
}

// Upright signs standing out from the wall.
const UPRIGHT = [
  ['uSake', '#f0ece0', '#8a1c18', '地酒ビール', MINCHO], ['uTabako', '#b8231c', '#fff8e6', 'たばこ', GOTHIC],
  ['uRiyo', '#f5f5f0', '#1f3f7a', '理容青波', GOTHIC], ['uShokudo', '#f3dfa8', '#6a1d12', '灯台食堂', BRUSH],
  ['uMinshuku', '#24453b', '#f4ecd2', '民宿さざなみ', MINCHO], ['uTsuri', '#f2c81e', '#13294b', 'つり具えさ', GOTHIC],
  ['uKissa', '#5a3b28', '#f2dcae', '喫茶かもめ', ROUND], ['uShika', '#eaf3f4', '#17709a', '汐見歯科', GOTHIC],
  ['uKusuri', '#e8f4e6', '#14794a', 'くすり', ROUND], ['uDenki', '#f4f1e6', '#c23a22', '磯田電器', GOTHIC],
  ['uSnack', '#402a55', '#f6cfe0', 'スナック渚', ROUND], ['uShashin', '#e9e4d6', '#25262b', '港写真館', MINCHO],
];
for (const [key, back, ink, name, font] of UPRIGHT) {
  add(key, 104, 380, (g, w, h) => {
    fillRect(g, '#d9d6cc', 0, 0, w, h);
    fillRect(g, back, 5, 5, w - 10, h - 10);
    text(g, name, 16, 20, w - 32, h - 40, { font, fill: ink, weight: 900, vertical: true });
    weather(g, w, h, 0.35);
  });
}

add('toLet', 168, 240, (g, w, h) => {
  fillRect(g, '#efece0', 0, 0, w, h); fillRect(g, '#b5372c', 0, 0, w, 74);
  text(g, 'テナント', 14, 12, w - 28, 50, { fill: '#fff6e4' }); text(g, '募集中', 14, 88, w - 28, 62, { fill: '#26282c' });
  text(g, '汐見不動産', 20, 164, w - 40, 24, { fill: '#26282c', weight: 700 }); text(g, '☎ 2-0163', 20, 198, w - 40, 28, { fill: '#17467f' });
  weather(g, w, h, 0.5);
});
add('closed', 120, 168, (g, w, h) => {
  fillRect(g, '#e9e4d2', 0, 0, w, h); text(g, '閉店のお知らせ', 10, 12, w - 20, 20, { fill: '#2a2a2c' });
  for (let i = 0; i < 6; i++) fillRect(g, 'rgba(40,40,44,0.55)', 12, 46 + i * 16, (w - 24) * random.range(0.6, 1), 4);
  weather(g, w, h, 0.8);
});

// Cloths over shop doors.
const cloth = (g, w, h, colour, slits) => {
  fillRect(g, colour, 0, 0, w, h);
  for (let i = 0; i < 60; i++) fillRect(g, `rgba(${random.chance(0.5) ? '255,255,255' : '0,0,0'},0.05)`, random() * w, 0, random.range(4, 30), h);
  for (let i = 1; i < slits; i++) fillRect(g, 'rgba(0,0,0,0.55)', (w * i) / slits - 1.5, h * 0.24, 3, h);
};
add('norenShokudo', 512, 190, (g, w, h) => {
  cloth(g, w, h, '#23395d', 4);
  [...'灯台食堂'].forEach((c, i) => text(g, c, (w * i) / 4 + 28, 60, w / 4 - 56, 96, { font: BRUSH, fill: '#f2ead6' }));
});
add('norenWagashi', 512, 190, (g, w, h) => {
  cloth(g, w, h, '#e6dcc4', 3);
  [...'松葉屋'].forEach((c, i) => text(g, c, (w * i) / 3 + 46, 58, w / 3 - 92, 96, { font: BRUSH, fill: '#4a2c1d' }));
});
add('norenRed', 512, 190, (g, w, h) => {
  cloth(g, w, h, '#a8332a', 4);
  [...'なぎさ'].forEach((c, i) => text(g, c, (w * (i + 0.5)) / 4 + 24, 60, w / 4 - 48, 92, { font: BRUSH, fill: '#f6ecd4' }));
});

// Vending machines: the lit window, buttons, coin panel and delivery flap.
const DRINKS = ['#c8372d', '#2c6fb8', '#e9b52c', '#3b8f54', '#f0efe8', '#6a3d24', '#e2793a', '#8a4b9b', '#1f2a44', '#79b7d6'];
const vending = (key, body, title, ink) => add(key, 250, 440, (g, w, h) => {
  fillRect(g, body, 0, 0, w, h);
  fillRect(g, 'rgba(255,255,255,0.18)', 0, 0, w, 6);
  text(g, title, 20, 12, w - 40, 26, { fill: ink, font: ROUND });
  const top = 48, bottom = 262;
  fillRect(g, '#e9f5fb', 14, top, w - 28, bottom - top);
  for (let r = 0; r < 3; r++) {
    const y = top + 6 + r * 70;
    fillRect(g, '#cfdde4', 14, y + 47, w - 28, 3);
    for (let c = 0; c < 10; c++) {
      const x = 19 + c * 21.4, col = DRINKS[(c * 3 + r * 7 + title.length) % DRINKS.length], can = (c + r) % 3 === 0;
      const tall = can ? 30 : 42;
      g.fillStyle = col;
      g.beginPath(); g.roundRect(x, y + 46 - tall, can ? 16 : 14, tall, 4); g.fill();
      if (!can) fillRect(g, col, x + 4, y + 1, 6, 5);
      fillRect(g, 'rgba(255,255,255,0.75)', x + 2, y + 46 - tall * 0.62, can ? 12 : 10, tall * 0.26);
      fillRect(g, 'rgba(255,255,255,0.35)', x + 2, y + 46 - tall + 3, 2.5, tall - 6);
      fillRect(g, r === 2 && c > 4 ? '#d8402e' : '#2f7fc4', x - 1, y + 51, 18, 8);
      fillRect(g, '#f6f6f2', x + 2, y + 61, 11, 4);
    }
  }
  fillRect(g, 'rgba(0,0,0,0.35)', 14, bottom, w - 28, 3);
  fillRect(g, '#c9cdce', 182, 276, 54, 92);
  fillRect(g, '#22262a', 188, 282, 42, 18);
  text(g, '110', 190, 284, 38, 14, { fill: '#ff6a3a' });
  fillRect(g, '#51575b', 200, 310, 20, 5);
  fillRect(g, '#8b9194', 192, 324, 34, 24);
  fillRect(g, '#23272a', 20, 296, 146, 44);
  text(g, 'つめた～い', 26, 302, 134, 30, { fill: '#8fd0f2', font: ROUND });
  fillRect(g, '#1d2022', 24, 384, 150, 40);
  fillRect(g, '#3a3f43', 28, 388, 142, 10);
  fillRect(g, 'rgba(0,0,0,0.3)', 0, h - 8, w, 8);
});
vending('vendWhite', '#e6e8e4', '潮しずく', '#1f6f9b');
vending('vendRed', '#bf2f28', 'うみかぜ飲料', '#fff4e0');
vending('vendBlue', '#1f4e9b', '岬サイダー', '#eaf4ff');
add('vendTobacco', 250, 440, (g, w, h) => {
  fillRect(g, '#d9dad4', 0, 0, w, h);
  text(g, 'たばこ', 40, 10, w - 80, 34, { fill: '#a9211b' });
  fillRect(g, '#f4f1e2', 14, 52, w - 28, 210);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 9; c++) {
    fillRect(g, DRINKS[(c * 7 + r * 5) % 10], 20 + c * 24, 60 + r * 50, 18, 32);
    fillRect(g, '#f7f5ec', 22 + c * 24, 64 + r * 50, 14, 10);
  }
  fillRect(g, '#40454a', 20, 290, 210, 60);
  fillRect(g, '#1d2022', 40, 384, 170, 36);
});

// ---- しおマート ---------------------------------------------------------------
const stripes = (g, x, y, w, h) => {
  fillRect(g, '#f4f1e6', x, y, w, h);
  fillRect(g, '#0f8a8c', x, y + h * 0.10, w, h * 0.26);
  fillRect(g, '#f28c3a', x, y + h * 0.74, w, h * 0.14);
};
add('shioFascia', 2000, 112, (g, w, h) => {
  stripes(g, 0, 0, w, h);
  fillRect(g, '#0f8a8c', w * 0.36, 0, w * 0.28, h);
  text(g, 'しおマート', w * 0.385, 14, w * 0.23, h - 28, { fill: '#fffaf0', font: ROUND, weight: 900 });
  g.fillStyle = '#f28c3a';
  g.beginPath(); g.arc(w * 0.655, h * 0.5, 30, 0, 7); g.fill();
});
add('shioStripe', 256, 112, (g, w, h) => stripes(g, 0, 0, w, h));
add('shioPole', 300, 300, (g, w, h) => {
  fillRect(g, '#f7f4ea', 0, 0, w, h);
  fillRect(g, '#0f8a8c', 0, 0, w, h * 0.62);
  fillRect(g, '#f28c3a', 0, h * 0.62, w, h * 0.06);
  g.strokeStyle = '#fffaf0'; g.lineWidth = 13; g.lineCap = 'round';
  for (let k = 0; k < 2; k++) {
    g.beginPath();
    for (let i = 0; i <= 40; i++) g.lineTo(60 + i * 4.5, 62 + k * 42 + Math.sin(i * 0.47) * 12);
    g.stroke();
  }
  text(g, 'しおマート', 18, h * 0.71, w - 36, h * 0.15, { fill: '#0c6b6d', font: ROUND, weight: 900 });
  text(g, '24時間営業　P 5台', 40, h * 0.89, w - 80, h * 0.07, { fill: '#444' });
});
// Packets and cans on shelves, in the reds, yellows, greens and whites of real ones.
const PACK = ['#b3261e', '#c8452a', '#d99a1c', '#e8c33a', '#efe9da', '#f4f1e8', '#2f6b3a', '#6f9a3c', '#24507f', '#7fa7c4', '#6a3a22', '#94653a', '#1f2022', '#c9b48c', '#d9d4c6', '#a8372f'];
const goods = (g, w, h, rows, hot) => {
  fillRect(g, '#5b564c', 0, 0, w, h);
  const rh = h / rows;
  for (let r = 0; r < rows; r++) {
    let x = 4;
    while (x < w - 10) {
      const bw = random.range(8, 20), bh = rh * random.range(0.45, 0.76), n = random.int(2, 5), c = PACK[random.int(0, hot ? 7 : PACK.length - 1)], d = PACK[random.int(0, PACK.length - 1)];
      for (let i = 0; i < n && x < w - 10; i++) {
        fillRect(g, c, x, (r + 0.9) * rh - bh, bw - 1.5, bh);
        fillRect(g, d, x + bw * 0.15, (r + 0.9) * rh - bh * 0.68, bw * 0.6, bh * 0.24);
        fillRect(g, 'rgba(0,0,0,0.22)', x + bw - 3.5, (r + 0.9) * rh - bh, 2, bh);
        x += bw;
      }
      x += random.range(0, 4);
    }
    fillRect(g, '#c9c5b8', 0, (r + 0.9) * rh, w, rh * 0.1);
    for (let q = 6; q < w; q += 34) fillRect(g, r % 2 ? '#e8cf5a' : '#f4f2ea', q, (r + 0.915) * rh, 16, rh * 0.06);
  }
};
add('goodsA', 512, 340, (g, w, h) => goods(g, w, h, 5, false));
add('goodsB', 512, 340, (g, w, h) => goods(g, w, h, 4, true));
add('cooler', 512, 340, (g, w, h) => {
  goods(g, w, h, 5, false);
  fillRect(g, 'rgba(200,235,255,0.22)', 0, 0, w, h);
  for (let i = 0; i <= 5; i++) fillRect(g, '#c4cacc', (w * i) / 5 - 5, 0, 10, h);
});
add('magazines', 512, 150, (g, w, h) => {
  fillRect(g, '#4a4a48', 0, 0, w, h);
  for (let r = 0; r < 2; r++) for (let i = 0; i < 17; i++) {
    const hue = random.int(0, 360);
    fillRect(g, PACK[random.int(0, PACK.length - 1)], 4 + i * 30, 6 + r * 72, 27, 60);
    fillRect(g, `hsl(${(hue + 150) % 360},35%,88%)`, 6 + i * 30, 10 + r * 72, 23, 12);
    fillRect(g, `hsla(${(hue + 40) % 360},25%,58%,0.9)`, 9 + i * 30, 28 + r * 72, 17, 26);
  }
});
// Posters: [key, background, heading, sub, ink]
for (const [key, back, head, sub, ink, extra] of [
  ['posterOden', '#f2c318', 'おでん', '70円セール', '#b3201a', '#8a4a1e'],
  ['posterOnigiri', '#fdfdf6', 'おにぎり', '新のり', '#1a1a1a', '#22352a'],
  ['posterFes', '#16335c', '港まつり', '十一月三日', '#ffe9a8', '#e8572c'],
  ['posterFire', '#c8281f', '火の用心', '汐見浦消防団', '#fff8ea', '#ffb52e'],
  ['posterSafe', '#fbe35a', '飛び出し注意', '交通安全', '#1a1a1a', '#2d6fb0'],
  ['posterBento', '#f4efe2', '海の幸弁当', '四百八十円', '#8a2a1a', '#d96a2c'],
]) {
  add(key, 150, 212, (g, w, h) => {
    fillRect(g, back, 0, 0, w, h);
    g.fillStyle = extra;
    g.beginPath(); g.ellipse(w / 2, h * 0.58, w * 0.34, h * 0.16, 0, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.5)';
    g.beginPath(); g.ellipse(w * 0.42, h * 0.54, w * 0.14, h * 0.05, -0.4, 0, 7); g.fill();
    text(g, head, 10, 14, w - 20, h * 0.24, { fill: ink, weight: 900 });
    text(g, sub, 20, h * 0.82, w - 40, h * 0.11, { fill: ink, weight: 700 });
    weather(g, w, h, 0.2);
  });
}
add('barberPole', 64, 256, (g, w, h) => {
  fillRect(g, '#f6f6f2', 0, 0, w, h);
  for (const [c, off] of [['#c22a2a', 0], ['#2453a0', 43]]) {
    g.fillStyle = c;
    for (let y = -64; y < h + 64; y += 85.33) { g.beginPath(); g.moveTo(0, y + off + 40); g.lineTo(w, y + off); g.lineTo(w, y + off + 20); g.lineTo(0, y + off + 60); g.fill(); }
  }
});

// ---- streets --------------------------------------------------------------------
const disc = (g, w, back, rim, rimW) => {
  g.fillStyle = '#b9bcbc'; g.fillRect(0, 0, w, w);
  g.fillStyle = rim; g.beginPath(); g.arc(w / 2, w / 2, w / 2 - 1, 0, 7); g.fill();
  g.fillStyle = back; g.beginPath(); g.arc(w / 2, w / 2, w / 2 - rimW, 0, 7); g.fill();
};
add('rsStop', 180, 160, (g, w, h) => {
  fillRect(g, '#b9bcbc', 0, 0, w, h);
  const tri = (k, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(w / 2 - (w / 2) * k, h * 0.42 - h * 0.42 * k); g.lineTo(w / 2 + (w / 2) * k, h * 0.42 - h * 0.42 * k); g.lineTo(w / 2, h * 0.36 + h * 0.64 * k); g.fill(); };
  tri(1, '#c8102e'); tri(0.9, '#fbfbf8'); tri(0.82, '#c8102e');
  text(g, '止まれ', w * 0.25, h * 0.14, w * 0.5, h * 0.24, { fill: '#fff' });
  text(g, 'STOP', w * 0.36, h * 0.42, w * 0.28, h * 0.12, { fill: '#fff' });
});
add('rs40', 150, 150, (g, w) => { disc(g, w, '#fbfbf8', '#c8102e', 17); text(g, '40', 34, 44, w - 68, w - 88, { fill: '#163a8a', weight: 900 }); });
add('rsNoPark', 150, 150, (g, w) => {
  disc(g, w, '#1c57a8', '#c8102e', 15);
  g.strokeStyle = '#c8102e'; g.lineWidth = 15; g.beginPath(); g.moveTo(32, 32); g.lineTo(w - 32, w - 32); g.stroke();
});
add('rsNoEntry', 150, 150, (g, w) => { disc(g, w, '#c8102e', '#f4f4f0', 5); fillRect(g, '#fbfbf8', 26, 62, w - 52, 26); });
add('rsCross', 150, 150, (g, w) => {
  fillRect(g, '#b9bcbc', 0, 0, w, w);
  g.fillStyle = '#1457a8'; g.beginPath(); g.moveTo(w / 2, 2); g.lineTo(w - 3, 56); g.lineTo(w - 3, w - 3); g.lineTo(3, w - 3); g.lineTo(3, 56); g.fill();
  g.fillStyle = '#fbfbf8'; g.beginPath(); g.moveTo(w / 2, 24); g.lineTo(w - 24, w - 18); g.lineTo(24, w - 18); g.fill();
  g.strokeStyle = '#15181c'; g.lineWidth = 9; g.lineCap = 'round';
  g.beginPath(); g.arc(w / 2, 58, 6, 0, 7); g.moveTo(w / 2, 72); g.lineTo(w / 2 - 2, 98); g.lineTo(w / 2 - 14, 122); g.moveTo(w / 2 - 2, 98); g.lineTo(w / 2 + 14, 120); g.moveTo(w / 2, 78); g.lineTo(w / 2 + 14, 92); g.stroke();
});
add('rsRail', 160, 160, (g, w) => {
  g.fillStyle = '#b9bcbc'; g.fillRect(0, 0, w, w);
  g.save(); g.translate(w / 2, w / 2); g.rotate(Math.PI / 4);
  fillRect(g, '#15181c', -55, -55, 110, 110); fillRect(g, '#f7c600', -50, -50, 100, 100); g.restore();
  // Small tank engine in black.
  g.fillStyle = '#15181c';
  g.fillRect(46, 66, 44, 26); g.fillRect(84, 50, 28, 42); g.fillRect(52, 48, 9, 20); g.fillRect(68, 58, 9, 10); g.fillRect(40, 92, 76, 7);
  for (const x of [54, 74, 98]) { g.beginPath(); g.arc(x, 103, 9, 0, 7); g.fill(); }
  g.fillStyle = '#f7c600'; g.fillRect(90, 56, 15, 13);
});
add('station', 380, 200, (g, w, h) => {
  fillRect(g, '#f4f2e8', 0, 0, w, h); fillRect(g, '#2f6f8f', 0, h * 0.66, w, h * 0.12);
  text(g, '汐見浦', 90, 20, w - 180, 62, { fill: '#1c2226' });
  text(g, 'しおみうら', 120, 88, w - 240, 22, { fill: '#1c2226' });
  text(g, 'SHIOMIURA', 130, 114, w - 260, 14, { fill: '#1c2226', weight: 600 });
  text(g, 'みさきぐち', 250, 164, 110, 20, { fill: '#1c2226' });
  text(g, '終点', 24, 164, 50, 20, { fill: '#6a6f72' });
  g.fillStyle = '#c8432c'; g.fillRect(w / 2 - 10, h * 0.66, 20, h * 0.12);
  g.strokeStyle = '#8a8d8c'; g.lineWidth = 5; g.strokeRect(2, 2, w - 4, h - 4);
});
add('rcTo', 190, 44, (g, w, h) => { fillRect(g, '#16181a', 0, 0, w, h); text(g, '汐見浦', 42, 6, w - 84, h - 12, { fill: '#f3efe0' }); });
add('rcNo', 220, 56, (g, w, h) => { fillRect(g, '#b0432c', 0, 0, w, h); text(g, 'シオ 203', 14, 8, w - 28, h - 16, { fill: '#efe9d6' }); });
add('rsSchool', 150, 150, (g, w) => {
  fillRect(g, '#b9bcbc', 0, 0, w, w);
  g.save(); g.translate(w / 2, w / 2); g.rotate(Math.PI / 4);
  fillRect(g, '#15181c', -52, -52, 104, 104); fillRect(g, '#f7c600', -47, -47, 94, 94); g.restore();
  g.strokeStyle = '#15181c'; g.fillStyle = '#15181c'; g.lineWidth = 7; g.lineCap = 'round';
  for (const [x, s] of [[56, 1.1], [90, 0.85]]) {
    g.beginPath(); g.arc(x, 54, 7 * s, 0, 7); g.fill();
    g.beginPath(); g.moveTo(x, 64); g.lineTo(x, 82); g.lineTo(x - 9, 100); g.moveTo(x, 82); g.lineTo(x + 9, 100); g.moveTo(x - 10, 74); g.lineTo(x + 11, 72); g.stroke();
  }
});
add('rsGuide', 420, 190, (g, w, h) => {
  g.fillStyle = '#fbfbf8'; g.fillRect(0, 0, w, h); fillRect(g, '#1457a8', 6, 6, w - 12, h - 12);
  g.strokeStyle = '#fbfbf8'; g.lineWidth = 16;
  g.beginPath(); g.moveTo(90, 164); g.lineTo(90, 60); g.moveTo(90, 118); g.lineTo(150, 118); g.stroke();
  g.fillStyle = '#fbfbf8';
  g.beginPath(); g.moveTo(90, 26); g.lineTo(112, 64); g.lineTo(68, 64); g.fill();
  g.beginPath(); g.moveTo(182, 118); g.lineTo(148, 98); g.lineTo(148, 138); g.fill();
  text(g, '岬トンネル', 200, 26, 200, 40, { fill: '#fbfbf8' });
  text(g, 'Misaki Tunnel', 220, 72, 160, 18, { fill: '#fbfbf8', weight: 600 });
  text(g, '汐見浦漁港', 200, 100, 200, 40, { fill: '#fbfbf8' });
  text(g, 'Shiomiura Port', 220, 146, 160, 18, { fill: '#fbfbf8', weight: 600 });
});
add('rsTown', 420, 130, (g, w, h) => {
  fillRect(g, '#fbfbf8', 0, 0, w, h); fillRect(g, '#1457a8', 5, 5, w - 10, h - 10);
  text(g, '汐見浦町', 60, 18, w - 120, 58, { fill: '#fbfbf8' });
  text(g, 'Shiomiura Town', 100, 88, w - 200, 22, { fill: '#fbfbf8', weight: 600 });
});
add('busStop', 150, 260, (g, w, h) => {
  fillRect(g, '#e9e7dc', 0, 0, w, h);
  g.fillStyle = '#1d5fa6'; g.beginPath(); g.arc(w / 2, 56, 48, 0, 7); g.fill();
  text(g, 'バス', 42, 38, w - 84, 36, { fill: '#fff' });
  fillRect(g, '#f0a02c', 0, 112, w, 44);
  text(g, '汐見浦港', 10, 118, w - 20, 32, { fill: '#1b1b1b' });
  for (let r = 0; r < 10; r++) { fillRect(g, r % 2 ? '#f8f7f0' : '#e2e6e8', 12, 166 + r * 9, w - 24, 9); for (let c = 0; c < 6; c++) if (random.chance(0.6)) fillRect(g, '#444', 20 + c * 20, 169 + r * 9, 11, 3); }
});
add('notice', 460, 260, (g, w, h) => {
  fillRect(g, '#5d6f5e', 0, 0, w, h);
  const sheets = [[14, 20, 92, 128, '#f6f4ea'], [116, 14, 74, 104, '#f6e9a9'], [202, 26, 110, 78, '#fbfaf4'], [326, 16, 118, 164, '#dfeaf2'], [22, 160, 120, 84, '#f3d7d3'], [156, 130, 74, 106, '#fbfaf4'], [244, 118, 68, 98, '#e4f0dc'], [338, 190, 100, 60, '#f6f4ea']];
  for (const [x, y, sw, sh, c] of sheets) {
    fillRect(g, 'rgba(0,0,0,0.3)', x + 3, y + 3, sw, sh); fillRect(g, c, x, y, sw, sh);
    fillRect(g, random.pick(['#c23a2a', '#2a5fa0', '#333', '#2a7a4a']), x + 8, y + 8, sw - 16, sh * 0.14);
    for (let r = 0; r < (sh - 34) / 9; r++) fillRect(g, 'rgba(40,40,40,0.55)', x + 8, y + 14 + sh * 0.16 + r * 9, (sw - 16) * random.range(0.5, 1), 3);
  }
});
add('address', 60, 150, (g, w, h) => { fillRect(g, '#1c4f91', 0, 0, w, h); text(g, '汐見浦一丁目', 14, 8, 32, 108, { fill: '#fff', vertical: true }); text(g, '7', 16, 120, 28, 24, { fill: '#fff' }); });
add('poleWrap', 128, 256, (g, w, h) => {
  fillRect(g, '#eab70c', 0, 0, w, h); g.fillStyle = '#17171a';
  for (let y = -64; y < h + 64; y += 64) { g.beginPath(); g.moveTo(0, y + 64); g.lineTo(w, y); g.lineTo(w, y + 32); g.lineTo(0, y + 96); g.fill(); }
});
add('poleAdA', 120, 260, (g, w, h) => { fillRect(g, '#f6f5ee', 0, 0, w, h); text(g, '汐見歯科', 24, 16, w - 48, 150, { fill: '#17709a', vertical: true }); text(g, '↑ 200m', 14, 182, w - 28, 28, { fill: '#c23a2a' }); text(g, '2-4418', 18, 222, w - 36, 22, { fill: '#222' }); weather(g, w, h, 0.3); });
add('poleAdB', 120, 260, (g, w, h) => { fillRect(g, '#f3e08a', 0, 0, w, h); text(g, '民宿さざなみ', 32, 12, w - 64, 176, { fill: '#24453b', vertical: true }); text(g, '港すぐ', 18, 204, w - 36, 36, { fill: '#a22a1e' }); weather(g, w, h, 0.4); });
add('manhole', 200, 200, (g, w) => {
  fillRect(g, '#4c4a47', 0, 0, w, w);
  g.save(); g.translate(w / 2, w / 2);
  g.fillStyle = '#5a5855'; g.beginPath(); g.arc(0, 0, 94, 0, 7); g.fill();
  g.beginPath(); g.arc(0, 0, 82, 0, 7); g.clip();
  g.strokeStyle = '#7d7a75'; g.lineWidth = 5;
  for (let q = -3; q < 5; q++) for (let k = -4; k < 5; k++) for (const e of [20, 12, 4]) { g.beginPath(); g.arc(k * 42 + (q & 1) * 21, q * 19 + 44, e, Math.PI, 0); g.stroke(); }
  g.restore();
});
add('ac', 160, 116, (g, w, h) => {
  fillRect(g, '#dcdad0', 0, 0, w, h);
  g.fillStyle = '#2c2e30'; g.beginPath(); g.arc(62, h / 2, 48, 0, 7); g.fill();
  g.strokeStyle = '#c9c7be'; g.lineWidth = 2.2;
  for (let r = 8; r < 50; r += 7) { g.beginPath(); g.arc(62, h / 2, r, 0, 7); g.stroke(); }
  for (let a = 0; a < 8; a++) { g.beginPath(); g.moveTo(62, h / 2); g.lineTo(62 + 48 * Math.cos(a * 0.785), h / 2 + 48 * Math.sin(a * 0.785)); g.stroke(); }
  fillRect(g, '#b9b7ae', 122, 10, 2, h - 20); weather(g, w, h, 0.3);
});
add('meter', 70, 90, (g, w, h) => { fillRect(g, '#a7aaa6', 0, 0, w, h); g.fillStyle = '#e8ecec'; g.beginPath(); g.arc(35, 38, 26, 0, 7); g.fill(); fillRect(g, '#b9bfc0', 15, 22, 40, 14); fillRect(g, '#23262a', 17, 24, 36, 10); text(g, '04271', 18, 25, 34, 8, { fill: '#f2f2ea' }); text(g, 'kWh', 26, 39, 18, 6, { fill: '#30363a' }); fillRect(g, '#8d9698', 19, 47, 32, 3); fillRect(g, '#c23a2c', 33, 46, 3, 5); fillRect(g, '#5b6164', 24, 53, 22, 2); fillRect(g, '#6a6d6b', 14, 72, 42, 8); });
add('postbox', 100, 110, (g, w, h) => { fillRect(g, '#c4171e', 0, 0, w, h); fillRect(g, '#b9bdbe', 12, 14, 76, 20); fillRect(g, '#17181a', 18, 20, 64, 8); fillRect(g, '#f6f4ee', 26, 46, 48, 40); text(g, '〒', 34, 50, 32, 32, { fill: '#c4171e' }); });

// ---- shops and halls ----------------------------------------------------------------
for (const [key, back, ink, str, font] of [
  ['noboriSoft', '#f7f3e6', '#d2452c', 'ソフトクリーム', ROUND], ['noboriSashimi', '#1d4f8f', '#ffffff', '地魚さしみ', BRUSH],
  ['noboriIce', '#d8f0fa', '#1766b0', '氷', BRUSH], ['noboriSale', '#d8301f', '#ffe98a', '大安売り', GOTHIC],
]) add(key, 96, 400, (g, w, h) => { fillRect(g, back, 0, 0, w, h); fillRect(g, ink, 0, 0, w, 10); fillRect(g, ink, 0, h - 10, w, 10); text(g, str, 16, 26, w - 32, h - 52, { font, fill: ink, weight: 900, vertical: true }); });
add('lanternRed', 128, 150, (g, w, h) => { fillRect(g, '#cf3527', 0, 0, w, h); for (let y = 0; y < h; y += 10) fillRect(g, 'rgba(60,0,0,0.25)', 0, y, w, 2); for (const x of [0, 64]) text(g, '食堂', x + 16, 22, 32, 106, { fill: '#170b08', vertical: true, font: BRUSH }); });
add('lanternWhite', 128, 150, (g, w, h) => { fillRect(g, '#efe6cf', 0, 0, w, h); for (let y = 0; y < h; y += 10) fillRect(g, 'rgba(80,60,30,0.22)', 0, y, w, 2); for (const x of [0, 64]) text(g, '御神燈', x + 18, 14, 28, 122, { fill: '#1a1614', vertical: true, font: BRUSH }); });
add('koban', 330, 92, (g, w, h) => { fillRect(g, '#f4f4ef', 0, 0, w, h); text(g, '汐見浦交番', 18, 12, 200, 46, { fill: '#15325c' }); text(g, 'KOBAN', 236, 20, 78, 28, { fill: '#15325c' }); fillRect(g, '#15325c', 0, h - 16, w, 16); });
add('school', 130, 420, (g, w, h) => { fillRect(g, '#4d4f4c', 0, 0, w, h); text(g, '汐見浦小学校', 26, 22, w - 52, h - 44, { fill: '#d9d3bd', vertical: true, font: MINCHO }); });
add('hall', 460, 84, (g, w, h) => { fillRect(g, '#d9d6cb', 0, 0, w, h); text(g, '汐見浦公民館', 30, 14, w - 60, h - 28, { fill: '#2c2f33', font: MINCHO }); });
add('clock', 130, 130, (g, w) => { fillRect(g, '#e9e8e2', 0, 0, w, w); g.fillStyle = '#fafaf6'; g.beginPath(); g.arc(65, 65, 61, 0, 7); g.fill(); g.strokeStyle = '#1b1d20'; g.lineWidth = 5; g.stroke(); for (let i = 0; i < 12; i++) { g.save(); g.translate(65, 65); g.rotate(i * Math.PI / 6); fillRect(g, '#1b1d20', -2.5, -55, 5, i % 3 ? 8 : 14); g.restore(); } g.lineWidth = 7; g.lineCap = 'round'; g.beginPath(); g.moveTo(65, 65); g.lineTo(92, 78); g.moveTo(65, 65); g.lineTo(65, 105); g.stroke(); });
add('shrineName', 90, 150, (g, w, h) => { fillRect(g, '#2b1d14', 0, 0, w, h); fillRect(g, '#c9a24a', 5, 5, w - 10, 3); fillRect(g, '#c9a24a', 5, h - 8, w - 10, 3); text(g, '潮守神社', 26, 14, w - 52, h - 28, { fill: '#d9b45c', vertical: true, font: BRUSH }); });
add('templeName', 210, 90, (g, w, h) => { fillRect(g, '#3a281b', 0, 0, w, h); text(g, '汐照寺', 22, 14, w - 44, h - 28, { fill: '#e4ddca', font: BRUSH }); });
add('priceA', 72, 54, (g, w, h) => { fillRect(g, '#fbf6d8', 0, 0, w, h); text(g, '一山', 6, 6, 60, 16, { fill: '#222' }); text(g, '200円', 6, 24, 60, 24, { fill: '#c22418' }); });
add('priceB', 72, 54, (g, w, h) => { fillRect(g, '#fdfdf8', 0, 0, w, h); text(g, 'みかん', 6, 5, 60, 18, { fill: '#222' }); text(g, '300円', 6, 26, 60, 22, { fill: '#1b5fa8' }); });
add('menu', 170, 230, (g, w, h) => { fillRect(g, '#23211f', 0, 0, w, h); fillRect(g, '#6b4a30', 0, 0, w, 7); fillRect(g, '#6b4a30', 0, h - 7, w, 7); fillRect(g, '#6b4a30', 0, 0, 7, h); fillRect(g, '#6b4a30', w - 7, 0, 7, h); text(g, '本日の定食', 22, 18, w - 44, 28, { fill: '#f6e8b0', font: ROUND }); ['あじフライ  750', '煮魚定食    850', '海鮮丼     1200', 'わかめ汁    150'].forEach((s, i) => text(g, s, 20, 62 + i * 38, w - 40, 24, { fill: '#efece2', font: ROUND, weight: 500 })); });
add('standCafe', 170, 230, (g, w, h) => { fillRect(g, '#f0e4c8', 0, 0, w, h); fillRect(g, '#5a3b28', 0, 0, w, 60); text(g, '喫茶かもめ', 14, 14, w - 28, 32, { fill: '#f2dcae', font: ROUND }); text(g, '珈琲', 34, 78, w - 68, 60, { fill: '#5a3b28', font: ROUND }); text(g, 'モーニング 450円', 16, 156, w - 32, 22, { fill: '#a33a22' }); text(g, '営業中', 40, 188, w - 80, 26, { fill: '#5a3b28' }); });
add('fishBox', 128, 96, (g, w, h) => { fillRect(g, '#e8f0f2', 0, 0, w, h); for (let i = 0; i < 30; i++) fillRect(g, 'rgba(255,255,255,0.8)', random() * w, random() * h, 8, 5); for (let i = 0; i < 7; i++) { g.save(); g.translate(20 + i * 15, 48 + (i % 2) * 10 - 5); g.rotate(1.35 + random() * 0.3); g.fillStyle = i % 2 ? '#7f95a3' : '#5f7686'; g.beginPath(); g.ellipse(0, 0, 36, 7, 0, 0, 7); g.fill(); g.fillStyle = '#dfe6e6'; g.beginPath(); g.ellipse(2, 3, 28, 3, 0, 0, 7); g.fill(); g.restore(); } });
for (const [key, colours, r] of [['fruitOrange', ['#ea8c22', '#f09c30', '#d97a18'], 9], ['fruitApple', ['#b7261f', '#c9382a', '#d9a23a'], 10], ['vegGreen', ['#4d8a34', '#6ba246', '#39702a', '#d9e3b0'], 13], ['vegRoot', ['#c9713a', '#e6e0cc', '#7a4a7a', '#b98a58'], 9]]) {
  add(key, 128, 96, (g, w, h) => { fillRect(g, '#3a2f22', 0, 0, w, h); for (let i = 0; i < 90; i++) { const x = random() * w, y = random() * h, q = r * random.range(0.8, 1.15); g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.arc(x + 1.5, y + 2, q, 0, 7); g.fill(); g.fillStyle = random.pick(colours); g.beginPath(); g.arc(x, y, q, 0, 7); g.fill(); g.fillStyle = 'rgba(255,255,255,0.28)'; g.beginPath(); g.arc(x - q * 0.3, y - q * 0.35, q * 0.3, 0, 7); g.fill(); } });
}
add('crossing', 120, 240, (g, w, h) => { fillRect(g, '#f3c411', 0, 0, w, h); g.fillStyle = '#16171a'; for (let y = -40; y < h; y += 60) { g.beginPath(); g.moveTo(0, y + 30); g.lineTo(w, y); g.lineTo(w, y + 30); g.lineTo(0, y + 60); g.fill(); } });
add('beer', 128, 96, (g, w, h) => { fillRect(g, '#e2b51f', 0, 0, w, h); for (let i = 0; i < 4; i++) fillRect(g, '#a67f10', 8 + i * 30, 12, 22, 30); text(g, '汐屋', 20, 50, w - 40, 34, { fill: '#7a1a14' }); });
// Family names for the door plates, eight side by side.
add('names', 400, 140, (g, w, h) => { fillRect(g, '#f4efe2', 0, 0, w, h); ['浜 田', '磯 部', '大 森', '村 井', '松 浦', '三 好', '田 辺', '岡 本'].forEach((s, i) => text(g, s.replace(' ', ''), i * 50 + 12, 22, 26, 96, { font: i % 2 ? BRUSH : MINCHO, fill: '#1c1917', vertical: true })); });
add('white', 24, 24, (g, w, h) => fillRect(g, '#ffffff', 0, 0, w, h));

export const rects = {};

export function paintAtlas() {
  // Shelves of falling height keep the waste small.
  const order = items.slice().sort((a, b) => b.h - a.h || b.w - a.w), pad = 6;
  let x = 0, y = 0, shelf = 0;
  for (const it of order) {
    if (x + it.w + pad > WIDTH) { x = 0; y += shelf; shelf = 0; }
    it.x = x + pad / 2; it.y = y + pad / 2;
    x += it.w + pad;
    shelf = Math.max(shelf, it.h + pad);
  }
  const H = Math.ceil((y + shelf) / 64) * 64;
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = H;
  const g = canvas.getContext('2d');
  g.fillStyle = '#7d7c78';
  g.fillRect(0, 0, WIDTH, H);
  for (const it of order) {
    g.save();
    // Bleed the border outwards so mip levels never pick up a neighbour.
    g.beginPath(); g.rect(it.x - pad / 2, it.y - pad / 2, it.w + pad, it.h + pad); g.clip();
    g.translate(it.x, it.y);
    it.draw(g, it.w, it.h);
    g.restore();
    const e = 1.5;
    rects[it.name] = [(it.x + e) / WIDTH, 1 - (it.y + it.h - e) / H, (it.x + it.w - e) / WIDTH, 1 - (it.y + e) / H];
  }
  return canvas;
}
