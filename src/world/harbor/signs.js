// Lettering: hull names and numbers, shop boards, notices, painted ground marks.
import * as THREE from 'three';
import { rng } from '../../core/math.js';

const H = 1024;
const GOTHIC = '"Yu Gothic", "BIZ UDGothic", Meiryo, "Noto Sans JP", "Noto Sans CJK JP", "Microsoft JhengHei", sans-serif';
const MINCHO = '"Yu Mincho", "BIZ UDMincho", "MS PMincho", "Noto Serif JP", "PMingLiU", serif';

// Every boat has one row of the left half: name, then registration.
export const ROW = { width: 512, height: 48, perColumn: 20, split: 232 };
export const NAMES = [
  '第八汐丸', '第三浜吉丸', '海鳴丸', '潮音丸', '朝凪丸', '第二澪丸', '沖津丸', '白波丸', '千鳥丸', '磯路丸',
  '第七鴎丸', '渚丸', '波切丸', '浦風丸', '第五灯丸', '帆影丸', '汐路丸', '岬丸', '第十一凪丸', '夕波丸',
  '若潮丸', '浜千代丸', '第六舵丸', '晴海丸', '小波丸', '月代丸', '風待丸', '第二磯丸', '星崎丸', '荒磯丸',
  '貝風丸', '沖風丸', '遠凪丸', '第一帆丸', '青嶺丸', '汐見丸', '潮騒丸', '澪標丸', '宵凪丸', '第九渡丸',
];

// cheap: without boat names and weathering, at a share of the size.
export function signAtlas(anisotropy, { scale = 1, cheap = false } = {}) {
  // The names fill the left half, the boards the right.
  const W = cheap ? 1024 : 2048, left = W - 1022, canvas = document.createElement('canvas');
  canvas.width = W * scale; canvas.height = H * scale;
  const g = canvas.getContext('2d'), random = rng(4401), rects = {};
  g.scale(scale, scale);
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  g.textBaseline = 'middle';

  const text = (t, x, y, w, h, colour, font = GOTHIC, weight = 900, align = 'center', fill = 0.8, bold = false) => {
    g.fillStyle = colour; g.textAlign = 'left';
    let size = h * fill;
    g.font = `${weight} ${size}px ${font}`;
    const wide = g.measureText(t).width, k = Math.min(1, w / wide);
    g.save();
    g.translate(align === 'center' ? x + (w - wide * k) / 2 : x, y + h * 0.53);
    g.scale(k, 1); g.fillText(t, 0, 0);
    if (bold) { g.strokeStyle = colour; g.strokeText(t, 0, 0); }
    g.restore();
  };
  const vertical = (t, x, y, w, h, colour, font = GOTHIC, weight = 900) => {
    const step = h / t.length;
    [...t].forEach((c, i) => text(c, x, y + step * i, w, step, colour, font, weight));
  };

  // Names in white on black: the shader reads them as coverage over the hull paint.
  if (!cheap) NAMES.forEach((name, i) => {
    const x = Math.floor(i / ROW.perColumn) * ROW.width, y = (i % ROW.perColumn) * ROW.height;
    text(name, x + 6, y + 1, ROW.split - 14, ROW.height - 2, '#fff', i % 3 === 0 ? GOTHIC : MINCHO, 900, 'center', 0.86);
    const reg = `SM${2 + (i % 2)}-${1000 + Math.floor(random() * 8900)}`;
    text(reg, x + ROW.split + 6, y + 4, ROW.width - ROW.split - 14, ROW.height - 8, '#fff', '"Arial Narrow", Arial, sans-serif', 700, 'center', 0.95);
  });

  // Rust that has run down from a fitting, under the names: white where it covers the paint,
  // thinning out below.
  if (!cheap) {
    const x = 4, y = 963, w = 60, h = 58, random = rng(4402);
    for (let i = 0; i < 40; i++) {
      const px = x + w * (0.14 + 0.72 * random()), l = h * (0.25 + 0.75 * random() ** 1.6), wide = 1 + random() * 5, fade = g.createLinearGradient(0, y, 0, y + l), a = 0.12 + 0.3 * random();
      fade.addColorStop(0, `rgba(255,255,255,${a})`); fade.addColorStop(0.4, `rgba(255,255,255,${a * 0.6})`); fade.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = fade; g.fillRect(px - wide / 2, y, wide, l);
    }
    rects.streak = [x / W, 1 - (y + h) / H, (x + w) / W, 1 - (y + 1) / H];
  }

  // The boards are only noted here; at the end they go on shelves, the tallest first.
  const boards = [];
  const board = (name, w, h, paint) => boards.push({ name, w, h, paint });
  const plate = (x, y, w, h, back, edge, line = 4) => {
    g.fillStyle = back; g.fillRect(x, y, w, h);
    if (edge) { g.strokeStyle = edge; g.lineWidth = line; g.strokeRect(x + line, y + line, w - line * 2, h - line * 2); }
  };
  // Sun, salt and rust on anything painted.
  const age = (x, y, w, h, amount) => {
    if (cheap) return;
    for (let i = 0; i < 26 * amount; i++) {
      g.fillStyle = `rgba(${random() < 0.4 ? '110,66,34' : '236,232,220'},${0.05 + 0.12 * random()})`;
      const px = x + random() * w, l = h * random.range(0.1, 0.7);
      g.fillRect(px, y + random() * h * 0.4, random.range(1, 4), l);
    }
    for (let i = 0; i < 60 * amount; i++) { g.fillStyle = `rgba(90,70,50,${0.2 * random()})`; g.fillRect(x + random() * w, y + random() * h, 2, 2); }
  };

  board('market', 1016, 132, (x, y, w, h) => {
    plate(x, y, w, h, '#e9e4d4', '#1d3f73', 6);
    g.lineWidth = 7; g.lineJoin = 'round';
    text('汐見浦魚市場', x + 150, y, w - 300, h, '#10244a', MINCHO, 900, 'center', 0.86, true);
    g.strokeStyle = '#c23b2c'; g.lineWidth = 7; g.beginPath(); g.arc(x + 78, y + h / 2, 42, 0, 7); g.stroke();
    text('汐', x + 40, y + 24, 76, h - 48, '#c23b2c', MINCHO, 900, 'center', 0.8);
    age(x, y, w, h, 0.7);
  });
  board('coop', 620, 66, (x, y, w, h) => {
    plate(x, y, w, h, '#274b78'); text('汐見浦漁業協同組合', x + 20, y, w - 40, h, '#f3f1e8', GOTHIC, 900); age(x, y, w, h, 0.8);
  });
  board('stripe', 256, 32, (x, y, w, h) => {
    g.fillStyle = '#d8a51c'; g.fillRect(x, y, w, h); g.fillStyle = '#1c1b19';
    for (let i = -1; i < 9; i++) { g.beginPath(); g.moveTo(x + i * 32, y + h); g.lineTo(x + i * 32 + 16, y + h); g.lineTo(x + i * 32 + 48, y); g.lineTo(x + i * 32 + 32, y); g.fill(); }
  });
  board('truck', 120, 32, (x, y, w, h) => { plate(x, y, w, h, '#eceae4'); text('汐見浦漁協', x + 4, y, w - 8, h, '#23466f'); });
  board('ice', 200, 200, (x, y, w, h) => {
    plate(x, y, w, h, '#1f5ca6', '#f4f3ee', 8); text('氷', x + 20, y + 14, w - 40, h - 28, '#f6f5f0', MINCHO, 900, 'center', 0.92); age(x, y, w, h, 0.7);
  });
  board('fuel', 256, 96, (x, y, w, h) => {
    plate(x, y, w, h, '#b8322a'); text('船舶給油所', x + 10, y + 2, w - 20, 60, '#f7f3ea'); text('汐見浦漁協', x + 50, y + 62, w - 100, 30, '#f3dc9a'); age(x, y, w, h, 0.6);
  });
  board('fire', 128, 96, (x, y, w, h) => { plate(x, y, w, h, '#f0eee6', '#c2281f', 5); text('火気', x + 14, y + 6, w - 28, 42, '#c2281f'); text('厳禁', x + 14, y + 47, w - 28, 42, '#c2281f'); });
  board('danger', 128, 96, (x, y, w, h) => { plate(x, y, w, h, '#e7bb1f', '#1b1a18', 5); text('転落', x + 14, y + 6, w - 28, 42, '#1b1a18'); text('注意', x + 14, y + 47, w - 28, 42, '#1b1a18'); });
  board('keepout', 256, 96, (x, y, w, h) => { plate(x, y, w, h, '#efece2', '#b8322a', 5); text('関係者以外立入禁止', x + 14, y + 8, w - 28, 44, '#b8322a'); text('汐見浦漁協', x + 60, y + 54, w - 120, 30, '#333'); age(x, y, w, h, 0.6); });
  for (const [k, n] of [['shed1', '第一漁具倉庫'], ['shed2', '第二漁具倉庫'], ['shed3', '定置網番屋']]) {
    board(k, 300, 56, (x, y, w, h) => { plate(x, y, w, h, '#dcd6c4'); text(n, x + 12, y, w - 24, h, '#2d2a25', MINCHO); age(x, y, w, h, 1); });
  }
  board('prices', 256, 160, (x, y, w, h) => {
    plate(x, y, w, h, '#f1f1ec', '#8d8f8f', 5);
    text('本日の水揚げ', x + 40, y + 8, w - 80, 30, '#1f3f70');
    const fish = [['まあじ', '八二〇'], ['さば', '五四〇'], ['いなだ', '七六〇'], ['かます', '九三〇'], ['するめいか', '一一〇〇']];
    fish.forEach(([f, p], i) => { text(f, x + 16, y + 42 + i * 22, 110, 21, i % 2 ? '#222' : '#a8271f', GOTHIC, 700, 'left'); text(p, x + 150, y + 42 + i * 22, 92, 21, '#222', GOTHIC, 700, 'left'); });
  });
  board('notice', 200, 160, (x, y, w, h) => {
    plate(x, y, w, h, '#3c5b48', '#8a6d4a', 7);
    for (const [px, py, pw, ph, c] of [[16, 16, 52, 70, '#f2efe4'], [76, 20, 44, 58, '#e9d9a4'], [130, 14, 54, 74, '#f4f2ec'], [24, 96, 70, 48, '#cfe0ea'], [106, 98, 74, 44, '#f1eee2']]) {
      g.fillStyle = c; g.fillRect(x + px, y + py, pw, ph); g.fillStyle = '#4b4a47';
      for (let q = 10; q < ph - 6; q += 8) g.fillRect(x + px + 5, y + py + q, pw - 10 - random() * 14, 2);
      g.fillStyle = '#b8322a'; g.fillRect(x + px + 6, y + py + 4, pw * 0.5, 4);
    }
  });
  board('clock', 96, 96, (x, y) => {
    plate(x, y, 96, 96, '#dedbd0'); g.fillStyle = '#f7f6f1'; g.beginPath(); g.arc(x + 48, y + 48, 44, 0, 7); g.fill(); g.strokeStyle = '#2a2c30'; g.lineWidth = 5; g.stroke();
    for (let i = 0; i < 12; i++) { const a = (i * Math.PI) / 6; g.lineWidth = 3; g.beginPath(); g.moveTo(x + 48 + Math.cos(a) * 34, y + 48 + Math.sin(a) * 34); g.lineTo(x + 48 + Math.cos(a) * 39, y + 48 + Math.sin(a) * 39); g.stroke(); }
    // Half past three.
    for (const [a, l, k] of [[(3.5 / 12) * 6.283 - 1.571, 22, 5], [Math.PI / 2, 33, 4]]) { g.lineWidth = k; g.beginPath(); g.moveTo(x + 48, y + 48); g.lineTo(x + 48 + Math.cos(a) * l, y + 48 + Math.sin(a) * l); g.stroke(); }
  });
  // Good-catch flags: bright, flown when a boat comes home full.
  for (const [k, sky, sun, fishy] of [['flag1', '#1d57a5', '#d5352b', '#f0c13a'], ['flag2', '#c8322b', '#f2c235', '#f3efe2'], ['flag3', '#1c7a5b', '#e5542e', '#f3e9c8']]) {
    board(k, 210, 140, (x, y, w, h) => {
      plate(x, y, w, h, sky, '#f4f0e2', 5);
      g.fillStyle = sun; g.beginPath(); g.arc(x + w * 0.72, y + h * 0.42, 40, 0, 7); g.fill();
      g.fillStyle = '#f4f0e2'; for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(x + 20 + i * 44, y + h + 4, 26, 0, 7); g.fill(); }
      g.fillStyle = fishy; g.beginPath(); g.ellipse(x + w * 0.66, y + h * 0.62, 44, 17, -0.25, 0, 7); g.fill();
      g.beginPath(); g.moveTo(x + w * 0.46, y + h * 0.68); g.lineTo(x + w * 0.36, y + h * 0.54); g.lineTo(x + w * 0.37, y + h * 0.86); g.fill();
      vertical('大漁', x + 14, y + 12, 58, h - 24, '#fdfaf0', MINCHO);
    });
  }
  board('ring', 128, 32, (x, y, w, h) => { plate(x, y, w, h, '#e2571f'); text('汐見浦', x + 12, y, w - 24, h, '#fbf6ea'); });
  board('berths', 320, 40, (x, y, w, h) => { [...'一二三四五六七八'].forEach((c, i) => text(c, x + i * 40, y, 40, h, '#fff')); });
  board('slow', 160, 64, (x, y, w, h) => text('徐行', x + 4, y, w - 8, h, '#fff'));
  board('banner', 72, 224, (x, y, w, h) => { plate(x, y, w, h, '#c4342a'); vertical('活魚直売', x + 8, y + 10, w - 16, h - 20, '#fbf6ea', MINCHO); });
  board('banner2', 72, 224, (x, y, w, h) => { plate(x, y, w, h, '#22548c'); vertical('朝市日曜', x + 8, y + 10, w - 16, h - 20, '#fbf6ea', MINCHO); });
  board('banner3', 72, 224, (x, y, w, h) => { plate(x, y, w, h, '#d99a2b'); vertical('朝定食', x + 8, y + 10, w - 16, h - 20, '#fbf6ea', MINCHO); });
  board('canteen', 432, 72, (x, y, w, h) => { plate(x, y, w, h, '#efe6cf', '#5a4633', 4); text('浜の食堂 なぎさ', x + 18, y, w - 36, h, '#2a2119', MINCHO); age(x, y, w, h, 0.5); });
  board('boatyard', 300, 56, (x, y, w, h) => { plate(x, y, w, h, '#e4dcc6'); text('磯辺造船所', x + 12, y, w - 24, h, '#1f3f70', MINCHO); age(x, y, w, h, 1); });
  board('plant', 300, 56, (x, y, w, h) => { plate(x, y, w, h, '#e9e6da'); text('水産加工場', x + 12, y, w - 24, h, '#274b48'); age(x, y, w, h, 0.9); });
  board('welcome', 585, 90, (x, y, w, h) => { plate(x, y, w, h, '#e6e1d3'); text('汐見浦漁港', x + 20, y, w - 40, h, '#173a63', MINCHO, 900, 'center', 0.9, true); age(x, y, w, h, 0.5); });
  board('vending', 96, 160, (x, y, w, h) => {
    plate(x, y, w, h, '#c4342a'); g.fillStyle = '#f7f3e6'; g.fillRect(x + 6, y + 6, w - 12, 84);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 7; c++) { g.fillStyle = ['#2f7fc0', '#d8432f', '#e9b22b', '#3f8f57', '#efefe9', '#6f4a2f'][(r * 5 + c * 2) % 6]; g.fillRect(x + 11 + c * 11, y + 14 + r * 26, 7, 17); }
    g.fillStyle = '#1d1e20'; g.fillRect(x + 12, y + 128, w - 24, 18); g.fillStyle = '#e9e6da'; g.fillRect(x + 66, y + 98, 18, 24);
  });
  board('foamside', 160, 72, (x, y, w, h) => { plate(x, y, w, h, '#efefec'); text('鮮魚', x + 20, y + 4, w - 40, 40, '#2561a8', MINCHO); text('汐見浦漁協', x + 24, y + 44, w - 48, 22, '#2561a8'); });

  let sx = left, sy = 2, shelf = 0;
  for (const { name, w, h, paint } of boards.sort((p, q) => q.h - p.h)) {
    if (sx + w > W - 2) { sx = left; sy += shelf + 4; shelf = 0; }
    g.save(); g.beginPath(); g.rect(sx, sy, w, h); g.clip();
    paint(sx, sy, w, h);
    g.restore();
    rects[name] = [(sx + 0.75) / W, 1 - (sy + h - 0.75) / H, (sx + w - 0.75) / W, 1 - (sy + 0.75) / H];
    sx += w + 4; shelf = Math.max(shelf, h);
  }
  if (sy + shelf > H) throw new Error(`the board atlas is full: ${sy + shelf} of ${H}`);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  // Row 0, column 0; the fleet shader steps to the others.
  const v = (y) => 1 - y / H;
  return {
    texture, rects,
    name: [3 / W, v(ROW.height - 1), (ROW.split - 4) / W, v(1)],
    number: [(ROW.split + 2) / W, v(ROW.height - 1), (ROW.width - 4) / W, v(1)],
    step: [ROW.width / W, ROW.height / H],
  };
}
