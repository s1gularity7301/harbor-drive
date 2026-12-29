// The page where a party gathers: the code to scan, a card for every seat, the rules.
import { CARS } from '../car/garage.js';
import { PAINTS } from '../car/materials.js';
import { el, slot } from '../ui/dom.js';
import { drawQr } from '../ui/qr.js';
import { COLORS, DESK } from './seats.js';
import { t } from '../core/lang.js';

const CARLIST = Object.entries(CARS).map(([id, { about }]) => [id, about.name]);
export const LAPS = [1, 2, 3, 5, 10];
const ROUTES = { wifi: 'Wi-Fi', lan: t('網路線', 'Network cable'), hotspot: t('手機熱點', 'Phone hotspot'), usb: t('傳輸線', 'USB cable'), other: t('其他', 'Other') };
const BEST = Object.keys(ROUTES); // a cable only helps the one phone that hangs on it

// `on`: what the page can do; see index.js.
export function createLobby(ctx, { button, choice }, seats, rules, on) {
  const { phone } = ctx.input;
  const page = el('div', 'pt-lobby');
  let route = null, drawn = '', deskRows = null;

  const head = el('header', 'pt-head');
  head.append(el('h1', '', t('多人同樂', 'Multiplayer')), el('p', '', t('一人一支手機，掃描就能加入，最多四個人同場比賽', 'Everyone brings a phone. Scan to join, up to four players on one screen.')));

  // ---- The code
  const pair = el('section', 'pt-pair'), canvas = el('canvas'), code = el('b'), url = el('span'), fault = el('p', 'pt-fault'), lines = el('div', 'pt-routes');
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', t('給手機掃描的 QR 碼', 'QR code for the phone to scan'));
  const card = el('div', 'hd-qr'), steps = el('ol');
  card.append(canvas, code, url);
  const warned = [t('放行', 'Allow'), t('看到連線警告時按「顯示詳細資訊」，再按「參觀此網站」。', 'If the phone warns about the connection, tap “Show Details”, then “visit this website”.')]; // of the computer's own certificate
  for (const [name, text] of [[t('掃碼', 'Scan'), t('手機和電腦連同一個 Wi-Fi，用相機掃描。', 'Same Wi-Fi as the computer, then scan with the camera.')], ...(__WEB__ ? [] : [warned]), [t('開始', 'Start'), t('按「開始」，再用手機選車、換色、按準備。', 'Tap “Start”, then pick a car and colour on the phone and tap Ready.')]]) {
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
    const why = __WEB__ && (status === 'none' || broken) ? t('配對服務沒有回應。請檢查網路，稍後會自動再試。', 'The pairing service is not answering. Check the internet connection; the game keeps trying.')
      : __WEB__ && !here ? t('正在準備 QR 碼…', 'Preparing the QR code…')
      : status === 'none' ? t('連不上配對程式。請用 npm run preview 開啟遊戲，而且只開一個遊戲分頁。', 'No pairing program found. Open the game with npm run preview, in one tab only.')
      : broken ? t(`電腦的 ${port} 連接埠打不開（${broken}），請關掉占用它的程式再試。`, `Port ${port} of this computer cannot be opened (${broken}). Close the program that uses it and try again.`)
        : !here ? t('電腦還沒有連上網路。連上 Wi-Fi 後，這裡會出現 QR 碼。', 'This computer is not on a network. The QR code appears here once it has joined the Wi-Fi.') : '';
    fault.textContent = why;
    fault.hidden = !why;
    card.hidden = !!why;
    lines.replaceChildren();
    if (why) return;
    const address = phone.address(here.ip);
    drawQr(canvas, address);
    code.textContent = __WEB__ ? t('用手機掃描加入', 'Scan to join') : t(`配對碼 ${phone.code}`, `Code ${phone.code}`);
    url.textContent = __WEB__ ? '' : `https://${here.ip}:${port}`;
    if (list.length > 1) {
      lines.append(choice(t('線路', 'Connection'), list.map(({ ip, kind }) => [ip, ROUTES[kind] ?? ROUTES.other]), () => here.ip, (ip) => { route = ip; drawPair(); }));
      on.changed();
    }
  }

  // ---- The seats
  const row = el('section', 'pt-seats');
  const cards = seats.list.map((seat) => {
    const node = el('article', 'pt-seat');
    node.style.setProperty('--mine', COLORS[seat.index]);
    const tag = el('b', 'pt-tag'), name = el('h2'), car = el('p', 'pt-car'), kanji = el('i'), swatch = el('span', 'pt-swatch'), paint = el('em'), state = el('strong'), bars = el('div', 'hd-spec-bars');
    const fills = [t('極速', 'Speed'), t('加速', 'Launch'), t('過彎', 'Grip'), t('煞車', 'Brakes')].map((label) => {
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
      say.tag(seat.taken ? seats.label(seat) + (seat === host ? t('　房主', '　Host') : '') : `${seat.index + 1}P`);
      say.name(seat.taken ? seat.name : t('空位', 'Free seat'));
      say.car(seat.taken ? about.name : '');
      say.kanji(seat.taken ? about.kanji : '');
      say.paint(seat.taken ? PAINTS.find((p) => p.color === seat.paint)?.name ?? '' : '');
      c.swatch.style.background = seat.paint ?? 'none';
      c.fills.forEach((fill, i) => { fill.style.transform = `scaleX(${seat.taken ? about.bars[i] / 10 : 0})`; });
      const points = seat.races ? t(`　${seat.points} 分`, `　${seat.points} pts`) : '';
      say.state((!seat.taken ? t('等待加入', 'Waiting for a player') : away ? t('手機離線', 'Phone offline') : seat.ready ? t('準備好了', 'Ready') : t('選車中', 'Choosing a car')) + points);
    }
  }

  // ---- The rules and the way out
  const list = el('section', 'hd-list pt-rules'), foot = el('footer', 'pt-foot');
  const go = button(t('開始比賽', 'Start race'), on.start, 'is-large'), why = el('span');
  go.append(why);
  const leave = button(t('離開', 'Leave'), on.leave);
  leave.append(el('span', '', t('回到開始畫面', 'Back to the title')));
  foot.append(go, leave);
  const save = (name) => (value) => { rules[name] = value; on.ruled(); };
  const split = choice(t('分割畫面', 'Split screen'), [[false, t('左右', 'Side by side')], [true, t('上下', 'Stacked')]], () => rules.stacked, save('stacked'));
  const lapRow = choice(t('比賽圈數', 'Laps'), LAPS.map((n) => [n, String(n)]), () => rules.laps, save('laps'));
  const desk = choice(t('鍵盤玩家', 'Keyboard'), [[false, t('不參加', 'Not playing')], [true, t('加入', 'Joins')]], () => seats.list[DESK].desk, (join) => {
    if (join !== seats.list[DESK].desk) on.desk(join);
  });
  list.append(lapRow, choice(t('車輛碰撞', 'Collisions'), [[true, t('開啟', 'On')], [false, t('關閉', 'Off')]], () => rules.contact, save('contact')), desk, split);

  function drawDesk() {
    const seat = seats.list[DESK];
    if (seat.desk === !!deskRows) return;
    for (const node of deskRows ?? []) node.remove();
    deskRows = null;
    if (seat.desk) {
      deskRows = [
        choice(t('鍵盤車款', 'Its car'), CARLIST, () => seat.car, (id) => { seats.setCar(seat, id); on.changed(); }),
        choice(t('鍵盤車漆', 'Its paint'), PAINTS.map((p) => [p.color, p.name]), () => seat.paint, (color) => { seats.setPaint(seat, color); on.changed(); }, { swatches: true }),
      ];
      for (const node of deskRows) node.classList.add('is-wide');
      list.append(...deskRows);
    }
  }

  const right = el('div', 'pt-side'), split2 = el('div', 'pt-body');
  // Three or four pictures at once are a lot of work; see docs/ARCHITECTURE.md for numbers.
  const tip = el('p', 'pt-tip', t('三人以上想更順暢：先離開，到「設定」把畫質改成「低」再進來。', 'Smoother with three or more: leave, set the quality to “Low” in the settings, and come back.'));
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
      say(length < 2 ? t('至少要兩位玩家，鍵盤也可以算一位', 'Two players needed; the keyboard counts as one') : waiting !== null ? t(`${waiting} 秒後自動開始`, `Starting in ${waiting} s`) : t(`${length} 位玩家，全員準備好會自動開始`, `${length} players. Starts when everyone is ready`));
    },
  };
}
