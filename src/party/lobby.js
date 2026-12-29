// The page where a party gathers: the code to scan, a card for every seat, the rules.
import { CARS } from '../car/garage.js';
import { PAINTS } from '../car/materials.js';
import { el, slot } from '../ui/dom.js';
import { drawQr } from '../ui/qr.js';
import { COLORS, DESK } from './seats.js';

const CARLIST = Object.entries(CARS).map(([id, { about }]) => [id, about.name]);
export const LAPS = [1, 2, 3, 5, 10];
const ROUTES = { wifi: 'Wi-Fi', lan: '網路線', hotspot: '手機熱點', usb: '傳輸線', other: '其他' };
const BEST = Object.keys(ROUTES); // a cable only helps the one phone that hangs on it

// `on`: what the page can do; see index.js.
export function createLobby(ctx, { button, choice }, seats, rules, on) {
  const { phone } = ctx.input;
  const page = el('div', 'pt-lobby');
  let route = null, drawn = '', deskRows = null;

  const head = el('header', 'pt-head');
  head.append(el('h1', '', '多人同樂'), el('p', '', '一人一支手機，掃描就能加入，最多四個人同場比賽'));

  // ---- The code
  const pair = el('section', 'pt-pair'), canvas = el('canvas'), code = el('b'), url = el('span'), fault = el('p', 'pt-fault'), lines = el('div', 'pt-routes');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', '給手機掃描的 QR 碼');
  const card = el('div', 'hd-qr'), steps = el('ol');
  card.append(canvas, code, url);
  const warned = ['放行', '看到連線警告時按「顯示詳細資訊」，再按「參觀此網站」。']; // of the computer's own certificate
  for (const [name, text] of [['掃碼', '手機和電腦連同一個 Wi-Fi，用相機掃描。'], ...(__WEB__ ? [] : [warned]), ['開始', '按「開始」，再用手機選車、換色、按準備。']]) {
    const li = el('li');
    li.append(el('b', '', name), el('span', '', text));
    steps.append(li);
  }
  pair.append(card, fault, lines, steps);

  function drawPair() {
    const { status, addresses, fault: broken, port } = phone;
    const list = [...addresses].sort((a, b) => BEST.indexOf(a.kind) - BEST.indexOf(b.kind)), here = list.find(({ ip }) => ip === route) ?? list[0];
    const now = JSON.stringify([status, broken, port, phone.code, phone.page, here, list.length]);
    if (now === drawn) return;
    drawn = now;
    const why = __WEB__ && (status === 'none' || broken) ? '配對服務沒有回應。請檢查網路，稍後會自動再試。'
      : __WEB__ && !here ? '正在準備 QR 碼…'
      : status === 'none' ? '連不上配對程式。請用 npm run preview 開啟遊戲，而且只開一個遊戲分頁。'
      : broken ? `電腦的 ${port} 連接埠打不開（${broken}），請關掉占用它的程式再試。`
        : !here ? '電腦還沒有連上網路。連上 Wi-Fi 後，這裡會出現 QR 碼。' : '';
    fault.textContent = why;
    fault.hidden = !why;
    card.hidden = !!why;
    lines.replaceChildren();
    if (why) return;
    const address = phone.address(here.ip);
    drawQr(canvas, address);
    code.textContent = __WEB__ ? '用手機掃描加入' : `配對碼 ${phone.code}`;
    url.textContent = __WEB__ ? '' : `https://${here.ip}:${port}`;
    if (list.length > 1) {
      lines.append(choice('線路', list.map(({ ip, kind }) => [ip, ROUTES[kind] ?? ROUTES.other]), () => here.ip, (ip) => { route = ip; drawPair(); }));
      on.changed();
    }
  }

  // ---- The seats
  const row = el('section', 'pt-seats');
  const cards = seats.list.map((seat) => {
    const node = el('article', 'pt-seat');
    node.style.setProperty('--mine', COLORS[seat.index]);
    const tag = el('b', 'pt-tag'), name = el('h2'), car = el('p', 'pt-car'), kanji = el('i'), swatch = el('span', 'pt-swatch'), paint = el('em'), state = el('strong'), bars = el('div', 'hd-spec-bars');
    const fills = ['極速', '加速', '過彎', '煞車'].map((label) => {
      const wrap = el('div'), rail = el('i'), fill = el('em');
      rail.append(fill);
      wrap.append(el('span', '', label), rail);
      bars.append(wrap);
      return fill;
    });
    const line = el('p', 'pt-paint');
    line.append(swatch, paint);
    node.append(tag, name, car, kanji, line, bars, state);
    const say = Object.fromEntries(Object.entries({ tag, name, car, kanji, paint, state }).map(([k, n]) => [k, slot(n)]));
    return { seat, node, say, swatch, fills, shown: '' };
  });
  row.append(...cards.map((c) => c.node));

  function drawSeats() {
    const { host } = seats;
    for (const c of cards) {
      const { seat, node, say } = c, about = CARS[seat.car].about, away = seat.taken && !seat.desk && !seat.live;
      const mode = !seat.taken ? 'is-free' : away ? 'is-away' : seat.ready ? 'is-ready' : 'is-choosing';
      const now = [mode, seat.name, seat.car, seat.paint, seat === host, seat.points, seat.races].join('|');
      if (now === c.shown) continue;
      c.shown = now;
      node.className = `pt-seat ${mode}`;
      say.tag(seat.taken ? seats.label(seat) + (seat === host ? '　房主' : '') : `${seat.index + 1}P`);
      say.name(seat.taken ? seat.name : '空位');
      say.car(seat.taken ? about.name : '');
      say.kanji(seat.taken ? about.kanji : '');
      say.paint(seat.taken ? PAINTS.find((p) => p.color === seat.paint)?.name ?? '' : '');
      c.swatch.style.background = seat.paint ?? 'none';
      c.fills.forEach((fill, i) => { fill.style.transform = `scaleX(${seat.taken ? about.bars[i] / 10 : 0})`; });
      const points = seat.races ? `　${seat.points} 分` : '';
      say.state((!seat.taken ? '等待加入' : away ? '手機離線' : seat.ready ? '準備好了' : '選車中') + points);
    }
  }

  // ---- The rules and the way out
  const list = el('section', 'hd-list pt-rules'), foot = el('footer', 'pt-foot');
  const go = button('開始比賽', on.start, 'is-large'), why = el('span');
  go.append(why);
  const leave = button('離開', on.leave);
  leave.append(el('span', '', '回到開始畫面'));
  foot.append(go, leave);
  const save = (name) => (value) => { rules[name] = value; on.ruled(); };
  const split = choice('分割畫面', [[false, '左右'], [true, '上下']], () => rules.stacked, save('stacked'));
  const lapRow = choice('比賽圈數', LAPS.map((n) => [n, String(n)]), () => rules.laps, save('laps'));
  const desk = choice('鍵盤玩家', [[false, '不參加'], [true, '加入']], () => seats.list[DESK].desk, (join) => {
    if (join !== seats.list[DESK].desk) on.desk(join);
  });
  list.append(lapRow, choice('車輛碰撞', [[true, '開啟'], [false, '關閉']], () => rules.contact, save('contact')), desk, split);

  function drawDesk() {
    const seat = seats.list[DESK];
    if (seat.desk === !!deskRows) return;
    for (const node of deskRows ?? []) node.remove();
    deskRows = null;
    if (seat.desk) {
      deskRows = [
        choice('鍵盤車款', CARLIST, () => seat.car, (id) => { seats.setCar(seat, id); on.changed(); }),
        choice('鍵盤車漆', PAINTS.map((p) => [p.color, p.name]), () => seat.paint, (color) => { seats.setPaint(seat, color); on.changed(); }, { swatches: true }),
      ];
      for (const node of deskRows) node.classList.add('is-wide');
      list.append(...deskRows);
    }
  }

  const right = el('div', 'pt-side'), split2 = el('div', 'pt-body');
  // Three or four pictures at once are a lot of work; see docs/ARCHITECTURE.md for numbers.
  const tip = el('p', 'pt-tip', '三人以上想更順暢：先離開，到「設定」把畫質改成「低」再進來。');
  right.append(row, list, tip, foot);
  split2.append(pair, right);
  page.append(head, split2);

  const say = slot(why);
  return {
    node: page,
    first: go,
    // Everything that can have changed; costs nothing when nothing has.
    draw(waiting) {
      drawPair();
      drawSeats();
      drawDesk();
      split.hidden = seats.present().length !== 2;
      for (const node of list.children) node.hdSync?.();
      const { length } = seats.present();
      tip.hidden = length < 3 || ctx.quality.detail < 2;
      go.disabled = length < 2;
      say(length < 2 ? '至少要兩位玩家，鍵盤也可以算一位' : waiting !== null ? `${waiting} 秒後自動開始` : `${length} 位玩家，全員準備好會自動開始`);
    },
  };
}
