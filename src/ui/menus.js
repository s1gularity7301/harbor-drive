// Title screen and the tabbed full-screen menu behind pause, with their own
// focus order so that keyboard, mouse and gamepad behave the same way.
import { createControls } from './controls.js';
import { el } from './dom.js';
import { lapClock } from './format.js';
import { drawQr } from './qr.js';
import { starRow } from './flow.js';
import { KINDS, UNITS } from '../stunts/list.js';
import { ASSISTS, BLURS, CARLIST, KEYFEELS, GEARBOXES, HELP, LINES, TIERS, TIMES, VOLUMES } from './settings.js';

const TABS = { drive: '駕駛', stunts: '挑戰', car: '車輛', settings: '設定', phone: '手機操控', help: '操作說明' };

const ROUTES = { usb: '傳輸線', hotspot: '手機熱點', wifi: 'Wi-Fi', lan: '網路線', other: '其他' };
// On a public site the phone page has a real certificate and finds the game by itself.
const PAIRING = __WEB__ ? [
  ['連網', '手機和電腦連同一個 Wi-Fi，延遲最小，也最容易連上。'],
  ['掃碼', '用手機相機掃描 QR 碼，點出現的連結。'],
  ['開始', '照手機上的說明打開直向鎖定，按「開始」。'],
] : [
  ['接線', '用傳輸線把 iPhone 接上電腦，打開「設定 → 個人熱點 → 允許其他人加入」。'],
  ['掃碼', '用 iPhone 相機掃描 QR 碼，點出現的連結。'],
  ['放行', 'Safari 顯示連線警告時，按「顯示詳細資訊」，再按「參觀此網站」。這是電腦自己的頁面。'],
  ['開始', '照手機上的說明打開直向鎖定，按「開始」。'],
];

// [what, keyboard, gamepad]
const CONTROLS = [
  ['駕駛', [
    ['油門', ['W', '↑'], ['RT']], ['煞車 / 倒車', ['S', '↓'], ['LT']], ['轉向', ['A', 'D'], ['左搖桿']],
    ['手煞車', ['空白鍵'], ['A']], ['升檔 / 降檔', ['E', 'Q'], ['RB', 'LB']], ['自排 / 手排', ['M'], []],
  ]],
  ['視角', [
    ['切換視角', ['C'], ['X']], ['回頭看', ['B'], ['按下右搖桿']], ['環顧', [], ['右搖桿']], ['拍照模式', ['P'], []],
  ]],
  ['其他', [
    ['倒帶（按住倒更遠）', ['R'], ['Y']], ['回到賽道', ['Backspace'], ['Back']], ['暫停', ['Esc'], ['Start']], ['行車線', ['G'], []],
    ['喇叭', ['H'], ['按下左搖桿']], ['車燈', ['L'], []], ['靜音', ['N'], []], ['全螢幕', ['F', 'F11'], []],
  ]],
];

const PROMPTS = {
  title: [[['↑', '↓', '←', '→'], ['十字鍵'], '選擇'], [['Enter'], ['A'], '確認']],
  menu: [
    [['↑', '↓'], ['十字鍵'], '選擇'], [['←', '→'], ['←', '→'], '調整'], [['Enter'], ['A'], '確認'],
    [['Q', 'E'], ['LB', 'RB'], '切換分頁'], [['Esc'], ['B'], '返回'],
  ],
};

// Four corner brackets: pointing out to enter full screen, in to leave it.
const CORNERS = {
  out: 'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6',
  in: 'M9 3v6H3M21 9h-6V3M15 21v-6h6M3 15h6v6',
};
function cornersIcon() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('hd-icon');
  svg.append(document.createElementNS(ns, 'path'));
  return svg;
}

const keys = (list) => list.map((key) => el('kbd', '', key));

function prompts(kind) {
  const bar = el('div', 'hd-prompts');
  for (const [kb, pad, name] of PROMPTS[kind]) {
    for (const [device, list] of [['is-kb', kb], ['is-pad', pad]]) {
      const item = el('span', device);
      item.append(...keys(list), name);
      bar.append(item);
    }
  }
  return bar;
}

// The mark: three slanted strokes, a wave running under a road.
function wordmark(label = '午後') {
  const mark = el('div', 'hd-wordmark');
  const strokes = el('i');
  strokes.append(el('b'), el('b'), el('b'));
  const words = el('h1');
  words.append(el('span', '', 'HARBOR'), el('span', '', 'DRIVE'));
  mark.append(strokes, words, el('p', '', `海邊漁港小鎮　${label}試駕`));
  return mark;
}

export function createMenus(ctx, root, settings, actions) {
  const layer = el('div', 'hd-menu');
  layer.hidden = true;
  root.append(layer);
  const { phone } = ctx.input;
  let route = null, paired = ''; // the address chosen for the phone, what the pairing page last showed
  let screen = null, tab = null, from = null, items = [], body = null, helpName = null, helpText = null, titleIndex = 0;

  function describe(node) {
    if (!helpText) return;
    const [name, text] = node.hdHelp?.() ?? ['', ''];
    helpName.textContent = name;
    helpText.textContent = text;
  }

  const { button, choice } = createControls({
    cue: (kind) => actions.cue(kind), focus: (node) => focus(node, false), describe: (node) => describe(node),
  });

  function slider(label, get, set, help) {
    const node = el('div', 'hd-row');
    const input = el('input');
    Object.assign(input, { type: 'range', min: 0, max: 100, step: 5, tabIndex: -1 });
    input.setAttribute('aria-label', label);
    const value = el('span', 'hd-value');
    node.tabIndex = 0;
    node.setAttribute('role', 'slider');
    node.setAttribute('aria-label', label);
    node.setAttribute('aria-valuemin', '0');
    node.setAttribute('aria-valuemax', '100');
    const paint = (v) => {
      input.value = v;
      input.style.setProperty('--fill', `${v}%`);
      value.textContent = `${v}`;
      node.setAttribute('aria-valuenow', v);
    };
    input.addEventListener('input', () => { paint(+input.value); set(input.value / 100); });
    node.hdStep = (dir) => {
      actions.cue('move');
      const v = Math.min(100, Math.max(0, +input.value + dir * 5));
      paint(v);
      set(v / 100);
    };
    node.hdHelp = () => [label, help];
    node.append(el('span', 'hd-label', label), input, value);
    paint(Math.round(get() * 100));
    return node;
  }

  const paintRow = () => choice('車漆', settings.paints(), settings.paint, settings.setPaint,
    { swatches: true, help: () => '選了立即套用，下次開啟時保留。' });
  const carRow = () => choice('車款', CARLIST, settings.car, (id) => {
    settings.setCar(id).then((done) => { if (!done) { actions.say('這台車載入失敗'); api.sync(); } });
    layer.querySelector('.hd-spec')?.hdSync();
  }, { help: () => settings.about().text });

  // The chosen car in figures: name, layout and four bars out of ten.
  function specPanel() {
    const node = el('section', 'hd-spec');
    const name = el('h2'), kanji = el('i'), layout = el('p'), facts = el('dl'), bars = el('div', 'hd-spec-bars');
    const fills = ['極速', '加速', '過彎', '煞車'].map((label) => {
      const wrap = el('div'), rail = el('i'), fill = el('em'), value = el('b');
      rail.append(fill);
      wrap.append(el('span', '', label), rail, value);
      bars.append(wrap);
      return [fill, value];
    });
    node.append(name, layout, bars, facts);
    node.hdSync = () => {
      const about = settings.about();
      name.replaceChildren(about.name, kanji);
      kanji.textContent = about.kanji;
      layout.textContent = about.layout;
      fills.forEach(([fill, value], i) => {
        fill.style.transform = `scaleX(${about.bars[i] / 10})`;
        value.textContent = about.bars[i].toFixed(1);
      });
      facts.replaceChildren(...[['馬力', about.power, 'PS'], ['重量', about.weight, 'kg'], ['0–100', about.dash.toFixed(1), '秒'], ['極速', about.top, 'km/h']]
        .map(([label, value, unit]) => {
          const one = el('div'), number = el('dd', '', String(value));
          number.append(el('small', '', unit));
          one.append(el('dt', '', label), number);
          return one;
        }));
    };
    node.hdSync();
    return node;
  }
  const assistRow = () => choice('駕駛輔助', ASSISTS, settings.assist, settings.setAssist, { help: (id) => HELP.assist[id] });
  const keyRow = () => choice('鍵盤轉向', KEYFEELS, settings.keyFeel, settings.setKeyFeel, { help: (id) => HELP.keyFeel[id] });
  const gearRow = () => choice('變速箱', GEARBOXES, settings.gearbox, settings.setGearbox, { help: (id) => HELP.gearbox[id] });
  const lineRow = () => choice('行車線', LINES, settings.line, settings.setLine, { help: (id) => HELP.line[id] });

  const screenState = () => !!ctx.fullscreen?.active;

  // toggle() has to run inside the click or key press itself, so it is called directly.
  function fullscreenTile() {
    const node = button('全螢幕', () => ctx.fullscreen.toggle(), 'is-screen');
    const label = node.firstChild, icon = cornersIcon();
    node.prepend(icon);
    node.append(el('span', '', '也可以按 F 鍵'));
    node.hdSync = () => {
      const on = screenState();
      label.textContent = on ? '離開全螢幕' : '全螢幕';
      icon.firstChild.setAttribute('d', on ? CORNERS.in : CORNERS.out);
    };
    node.hdSync();
    return node;
  }

  const fullscreenRow = () => choice('全螢幕', [['off', '關閉'], ['on', '開啟']], () => (screenState() ? 'on' : 'off'),
    (id) => { if ((id === 'on') !== screenState()) ctx.fullscreen.toggle(); },
    { help: () => '按 F 或 F11 也能切換；全螢幕時按住 Esc 可以離開。' });

  function helpPanel() {
    const panel = el('aside', 'hd-help');
    helpName = el('h3');
    helpText = el('p');
    panel.append(helpName, helpText);
    return panel;
  }

  const pages = {
    drive() {
      const page = el('div', 'hd-tiles');
      const state = ctx.modules?.vehicle?.state;
      const go = button('繼續駕駛', actions.resume, 'is-large');
      go.append(el('span', '', `本圈 ${lapClock(state?.lapTime, 1)}　最佳 ${lapClock(state?.bestLap, 3)}`));
      const back = button('回到賽道', actions.reset);
      back.append(el('span', '', '卡住或衝出路面時用'));
      page.append(go);
      if (ctx.modules?.race?.start) {
        const again = button('重新起跑', actions.restart);
        again.append(el('span', '', '回到起點，再倒數一次'));
        page.append(again);
      }
      page.append(back);
      if (ctx.fullscreen?.supported) page.append(fullscreenTile());
      if (settings.has.line()) {
        const names = () => `目前：${LINES.find(([id]) => id === settings.line())?.[1]}`;
        const note = el('span', '', names());
        const line = button('行車線', () => {
          const i = LINES.findIndex(([id]) => id === settings.line());
          settings.setLine(LINES[(i + 1) % LINES.length][0]);
          note.textContent = names();
        });
        line.append(note);
        page.append(line);
      }
      return page;
    },
    car() {
      const page = el('div', 'hd-split');
      const list = el('div', 'hd-list');
      if (settings.has.cars()) {
        page.append(specPanel());
        list.append(carRow());
      }
      if (settings.has.paint()) list.append(paintRow());
      if (settings.has.assist()) list.append(assistRow());
      if (settings.has.keyFeel()) list.append(keyRow());
      if (settings.has.gearbox()) list.append(gearRow());
      page.append(list, helpPanel());
      return page;
    },
    settings() {
      const page = el('div', 'hd-split');
      const list = el('div', 'hd-list');
      const group = (title) => list.append(el('h2', '', title));

      group('畫面');
      let tier = settings.tier(), time = settings.daytime();
      const apply = button('套用並重新載入', () => settings.applyLook(tier, time), 'is-apply');
      const changed = () => {
        apply.hidden = tier === settings.tier() && time === settings.daytime();
        items = focusables();
      };
      apply.hidden = true;
      list.append(choice('時段', TIMES, () => time, (id) => {
        time = id;
        changed();
      }, { help: (id) => `${HELP.daytime[id]}更改時段會重新載入頁面。` }));
      list.append(choice('畫質', TIERS, () => tier, (id) => {
        tier = id;
        changed();
      }, { help: (id) => `${HELP.tier[id]}${id === 'auto' ? settings.autoNote() : ''}更改畫質會重新載入頁面。` }), apply);
      if (ctx.fullscreen?.supported) list.append(fullscreenRow());
      if (settings.has.blur()) {
        list.append(choice('動態模糊', BLURS, settings.blur, settings.setBlur,
          { help: () => '高速行駛時路邊景物的拖影。關閉畫面最清楚。' }));
      }
      list.append(choice('顯示幀數', [['off', '關閉'], ['on', '開啟']], () => (settings.fps() ? 'on' : 'off'),
        (id) => settings.setFps(id === 'on'), { help: () => '在左下角顯示每秒幀數和目前的解析度比例。' }));

      if (settings.has.assist() || settings.has.gearbox() || settings.has.line()) {
        group('駕駛');
        if (settings.has.assist()) list.append(assistRow());
        if (settings.has.keyFeel()) list.append(keyRow());
        if (settings.has.gearbox()) list.append(gearRow());
        if (settings.has.line()) list.append(lineRow());
      }
      if (settings.has.audio()) {
        group('音量');
        for (const [name, label] of VOLUMES) {
          list.append(slider(label, () => settings.volume(name), (v) => settings.setVolume(name, v), HELP.volume[name]));
        }
      }
      page.append(list, helpPanel());
      return page;
    },
    // Every challenge with its stars, and what the skill chains have brought in.
    stunts() {
      const page = el('div', 'hd-board');
      const { list, stars } = ctx.modules.stunts, skills = ctx.modules.skills?.record;
      const whole = new Intl.NumberFormat('zh-TW');
      const head = el('div', 'hd-board-head');
      const fact = (label, value) => {
        const one = el('div');
        one.append(el('span', '', label), el('b', '', value));
        head.append(one);
      };
      fact('星星', `${stars} / ${list.length * 3}`);
      if (skills) {
        fact('技巧總分', whole.format(skills.total));
        fact('最佳連鎖', whole.format(skills.best));
      }
      const rows = el('div', 'hd-board-list');
      for (const one of list) {
        const row = el('div', 'hd-row'), unit = UNITS[one.kind];
        row.tabIndex = 0;
        const next = one.stars.find((least) => one.best < least);
        row.append(el('span', 'hd-board-kind', KINDS[one.kind]), el('span', 'hd-label', one.name), starRow(one.won),
          el('span', 'hd-board-best', one.best ? `${whole.format(Math.round(one.best))} ${unit}` : '尚無紀錄'),
          el('span', 'hd-board-next', next ? `下一顆星 ${whole.format(next)} ${unit}` : '三星達成'));
        rows.append(row);
      }
      page.append(head, rows, el('p', '', '甩尾、高速、貼牆與漂亮過彎會累積技巧分數，連續做到倍率更高，重撞就會歸零。'));
      return page;
    },
    // The phone as a steering wheel. Opening the page switches the link on.
    phone() {
      const page = el('div', 'hd-split hd-phone');
      if (phone.status === 'off' && paired !== 'off') phone.open();
      paired = pairing();
      const { status, addresses, fault } = phone;
      const here = addresses.find(({ ip }) => ip === route) ?? addresses[0];
      const card = el('div', 'hd-qr'), text = el('div', 'hd-pair');
      const say = (title, line) => text.append(el('h3', '', title), el('p', '', line));
      const off = button('停用手機操控', () => {
        paired = 'off';
        phone.close();
        show('phone');
      }, 'is-apply');

      if (status === 'linked') {
        say('手機方向盤已連線', '轉動手機就是轉向，右手拇指油門，左手拇指煞車。撞擊時手機會震動。');
        text.append(from === 'pause' ? button('繼續駕駛', actions.resume, 'is-apply') : button('開始駕駛', actions.start, 'is-apply'), off);
      } else if (status === 'off') {
        say('手機操控已停用', '開啟後，電腦會等待你的手機連線。');
        text.append(button('開啟手機操控', () => {
          paired = '';
          show('phone');
        }, 'is-apply'));
      } else if (status === 'none') {
        say('目前無法使用', __WEB__ ? '配對服務沒有回應。請檢查網路，稍後會自動再試。' : '沒有連上配對程式：請用 npm run preview 開啟遊戲，而且只開一個遊戲分頁。');
      } else if (fault && __WEB__) {
        say('配對服務暫時中斷', '正在重新連線，請稍等。');
      } else if (fault) {
        say('目前無法使用', `電腦的 ${phone.port} 連接埠打不開（${fault}），請關掉占用它的程式再試。`);
      } else if (!here) {
        say('還沒有連線可用', PAIRING[0][1]);
      } else {
        const canvas = el('canvas');
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', '給手機掃描的 QR 碼');
        drawQr(canvas, phone.address(here.ip));
        card.append(canvas, ...(__WEB__ ? [el('b', '', '用手機掃描')] : [el('b', '', `配對碼 ${phone.code}`), el('span', '', `https://${here.ip}:${phone.port}`)]));
        page.append(card);
        const cable = here.kind === 'usb';
        const now = el('p', 'hd-route', __WEB__ ? '掃描後手機會直接和這台電腦連線。' : cable ? '目前走傳輸線，延遲最小。'
          : `目前走${ROUTES[here.kind]}。接上傳輸線並打開個人熱點後，會自動換成傳輸線。`);
        now.classList.toggle('is-cable', cable);
        const steps = el('ol');
        for (const [name, line] of PAIRING) {
          const step = el('li');
          step.append(el('b', '', name), el('span', '', line));
          steps.append(step);
        }
        text.tabIndex = 0; // the first stop, so that Enter does not switch the link off
        text.append(el('h3', '', '等待手機連線'), now, steps);
        if (addresses.length > 1) {
          text.append(choice('線路', addresses.map(({ ip, kind }) => [ip, ROUTES[kind]]), () => here.ip, (ip) => {
            route = ip === addresses[0].ip ? null : ip;
            show('phone');
          }));
        }
        text.append(off);
      }
      page.append(text);
      return page;
    },
    help() {
      const page = el('div', 'hd-controls');
      for (const [title, rows] of CONTROLS) {
        const column = el('section');
        column.tabIndex = 0;
        column.append(el('h2', '', title));
        for (const [name, kb, pad] of rows) {
          const row = el('div');
          const left = el('span', 'is-kb'), right = el('span', 'is-pad');
          left.append(...keys(kb));
          right.append(...keys(pad));
          row.append(el('span', '', name), left, right);
          column.append(row);
        }
        page.append(column);
      }
      if (settings.has.line()) page.append(el('p', '', '行車線：綠色可直接過彎，黃色收油，紅色重踩煞車'));
      return page;
    },
  };

  const pairing = () => (paired === 'off' && phone.status === 'off' ? 'off'
    : JSON.stringify([phone.status, phone.fault, phone.code, phone.port, phone.page, phone.addresses]));

  const focusables = () => [...layer.querySelectorAll('.hd-page .hd-tile, .hd-page [tabindex="0"]')]
    .filter((node) => !node.hidden && !node.disabled);
  const tabList = () => Object.keys(TABS).filter((id) => (id === 'drive' ? from === 'pause' : id === 'stunts' ? !!ctx.modules?.stunts : true));

  const focus = (node, sound = true) => {
    if (!node) return;
    if (sound && node !== document.activeElement) actions.cue('move');
    node.focus({ preventScroll: true });
    node.scrollIntoView({ block: 'nearest' });
  };

  function mount(name, label, ...children) {
    screen = name;
    layer.dataset.screen = name;
    layer.dataset.tab = tab ?? '';
    layer.hidden = false;
    layer.setAttribute('role', 'dialog');
    layer.setAttribute('aria-label', label);
    layer.replaceChildren(...children);
  }

  function title(focusIndex = titleIndex) {
    phone.rest();
    helpText = null;
    from = tab = null;
    const page = el('div', 'hd-page hd-home');
    const go = button('開始駕駛', actions.start, 'is-large');
    go.disabled = !actions.ready();
    const handheld = __WEB__ && matchMedia('(hover: none) and (pointer: coarse)').matches;
    go.append(el('span', '', !actions.ready() ? '載入中' : handheld ? '需要鍵盤或手把，請改用電腦開啟' : '出發，跑一圈看看'));
    const entry = (name, note, open) => {
      const node = button(name, () => {
        titleIndex = items.indexOf(node);
        show(open, 'title');
      });
      node.append(el('span', '', note));
      return node;
    };
    const party = button('多人同樂', () => {
      titleIndex = items.indexOf(party);
      actions.party();
    });
    party.append(el('span', '', '手機掃碼一起玩'));
    page.append(go, party, entry('車輛', settings.has.cars() ? `${settings.about().name}　共 ${CARLIST.length} 台可選` : '塗裝、駕駛輔助', 'car'), entry('設定', '時段、畫質與音量', 'settings'),
      entry('手機操控', '手機當方向盤', 'phone'), entry('操作說明', '鍵盤與手把', 'help'));
    if (ctx.fullscreen?.supported) page.append(fullscreenTile());
    mount('title', '開始畫面', wordmark(ctx.daytime?.label), page, prompts('title'));
    actions.showcase(true);
    follow(page);
    items = focusables();
    focus(items[focusIndex] ?? items[0], false);
  }

  // Opens a tab of the menu; origin is 'pause' or 'title'.
  function show(name, origin = from, direction = 0) {
    if (name !== 'phone') phone.rest();
    from = origin;
    tab = name;
    helpText = null;
    const bar = el('nav', 'hd-tabs');
    const list = tabList();
    bar.append(...keys(['Q']).map((k) => ((k.className = 'is-kb'), k)), el('kbd', 'is-pad', 'LB'));
    for (const id of list) {
      const node = el('button', '');
      node.type = 'button';
      node.tabIndex = -1;
      node.append(el('span', '', TABS[id]));
      node.setAttribute('aria-current', String(id === name));
      node.addEventListener('click', () => { actions.cue('tab'); show(id); });
      bar.append(node);
    }
    bar.append(el('kbd', 'is-kb', 'E'), el('kbd', 'is-pad', 'RB'));
    const page = el('div', 'hd-page');
    if (direction) page.classList.add(direction > 0 ? 'from-right' : 'from-left');
    body = pages[name]();
    page.append(body);
    const heading = el('header', 'hd-heading', from === 'pause' ? '暫停' : 'HARBOR DRIVE');
    mount('menu', TABS[name], heading, bar, page, prompts('menu'));
    // The paint is chosen with the car in view; the rest of the pause menu keeps the paused scene.
    actions.showcase(from === 'title' || name === 'car');
    page.addEventListener('focusin', (e) => describe(e.target));
    follow(page);
    items = focusables();
    focus(items[0], false);
  }

  // The pointer carries the focus with it, so there is only ever one highlight.
  function follow(page) {
    page.addEventListener('pointerover', (e) => {
      const node = e.target.closest?.('.hd-row, .hd-tile');
      if (node && !node.disabled && node !== document.activeElement) focus(node);
    });
  }

  function hide() {
    phone.rest();
    document.activeElement?.blur?.();
    layer.hidden = true;
    layer.replaceChildren();
    screen = tab = from = null;
    items = [];
  }

  function move(dir) {
    if (!items.length) return;
    const i = items.indexOf(document.activeElement);
    focus(items[i < 0 ? 0 : (i + dir + items.length) % items.length]);
  }

  const api = {
    get screen() { return screen; },
    title,
    pause: () => show('drive', 'pause'),
    hide,
    move,
    // Controls that show a state the browser can change by itself.
    sync() {
      if (tab === 'phone' && pairing() !== paired) show('phone');
      for (const node of layer.querySelectorAll('.hd-tile, .hd-row, .hd-spec')) node.hdSync?.();
    },
    back() {
      if (screen !== 'menu') return;
      actions.cue('back');
      if (from === 'pause') actions.resume();
      else title();
    },
    switchTab(dir) {
      if (screen !== 'menu') return;
      const list = tabList();
      actions.cue('tab');
      show(list[(list.indexOf(tab) + dir + list.length) % list.length], from, dir);
    },
    // Left and right change a setting, or move along a row of tiles.
    step(dir) {
      const node = document.activeElement;
      if (node?.hdStep) node.hdStep(dir);
      else move(dir);
    },
    confirm() {
      const node = items.includes(document.activeElement) ? document.activeElement : items[0];
      node?.hdRun?.();
    },
  };
  return api;
}
