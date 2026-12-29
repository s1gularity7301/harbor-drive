// Title screen and the tabbed full-screen menu behind pause, with their own
// focus order so that keyboard, mouse and gamepad behave the same way.
import { createControls } from './controls.js';
import { el } from './dom.js';
import { lapClock } from './format.js';
import { drawQr } from './qr.js';
import { starRow } from './flow.js';
import { KINDS, UNITS } from '../stunts/list.js';
import { ASSISTS, BLURS, CARLIST, KEYFEELS, GEARBOXES, HELP, LANGUAGES, LINES, TIERS, TIMES, VOLUMES } from './settings.js';
import { t } from '../core/lang.js';

const TABS = { drive: t('駕駛', 'Drive'), stunts: t('挑戰', 'Challenges'), car: t('車輛', 'Car'), settings: t('設定', 'Settings'), phone: t('手機操控', 'Phone'), help: t('操作說明', 'Controls') };

const ROUTES = { usb: t('傳輸線', 'USB cable'), hotspot: t('手機熱點', 'Phone hotspot'), wifi: 'Wi-Fi', lan: t('網路線', 'Network cable'), other: t('其他', 'Other') };
// On a public site the phone page has a real certificate and finds the game by itself.
const PAIRING = __WEB__ ? [
  [t('連網', 'Connect'), t('手機和電腦連同一個 Wi-Fi，延遲最小，也最容易連上。', 'Put the phone and the computer on the same Wi-Fi. That is the fastest and most reliable way.')],
  [t('掃碼', 'Scan'), t('用手機相機掃描 QR 碼，點出現的連結。', 'Scan the QR code with the phone’s camera and open the link.')],
  [t('開始', 'Start'), t('照手機上的說明打開直向鎖定，按「開始」。', 'Turn on portrait lock as shown on the phone, then tap “Start”.')],
] : [
  [t('接線', 'Cable'), t('用傳輸線把 iPhone 接上電腦，打開「設定 → 個人熱點 → 允許其他人加入」。', 'Connect the iPhone to the computer with its cable and turn on Settings → Personal Hotspot → Allow Others to Join.')],
  [t('掃碼', 'Scan'), t('用 iPhone 相機掃描 QR 碼，點出現的連結。', 'Scan the QR code with the iPhone’s camera and open the link.')],
  [t('放行', 'Allow'), t('Safari 顯示連線警告時，按「顯示詳細資訊」，再按「參觀此網站」。這是電腦自己的頁面。', 'When Safari warns about the connection, tap “Show Details”, then “visit this website”. The page comes from your own computer.')],
  [t('開始', 'Start'), t('照手機上的說明打開直向鎖定，按「開始」。', 'Turn on portrait lock as shown on the phone, then tap “Start”.')],
];

// [what, keyboard, gamepad]
const CONTROLS = [
  [t('駕駛', 'Drive'), [
    [t('油門', 'Throttle'), ['W', '↑'], ['RT']], [t('煞車 / 倒車', 'Brake / reverse'), ['S', '↓'], ['LT']], [t('轉向', 'Steer'), ['A', 'D'], [t('左搖桿', 'Left stick')]],
    [t('手煞車', 'Handbrake'), [t('空白鍵', 'Space')], ['A']], [t('升檔 / 降檔', 'Shift up / down'), ['E', 'Q'], ['RB', 'LB']], [t('自排 / 手排', 'Automatic / manual'), ['M'], []],
  ]],
  [t('視角', 'Camera'), [
    [t('切換視角', 'Change camera'), ['C'], ['X']], [t('回頭看', 'Look back'), ['B'], [t('按下右搖桿', 'Press right stick')]], [t('環顧', 'Look around'), [], [t('右搖桿', 'Right stick')]], [t('拍照模式', 'Photo mode'), ['P'], []],
  ]],
  [t('其他', 'Other'), [
    [t('倒帶（按住倒更遠）', 'Rewind (hold for more)'), ['R'], ['Y']], [t('回到賽道', 'Back to track'), ['Backspace'], ['Back']], [t('暫停', 'Pause'), ['Esc'], ['Start']], [t('行車線', 'Driving line'), ['G'], []],
    [t('喇叭', 'Horn'), ['H'], [t('按下左搖桿', 'Press left stick')]], [t('車燈', 'Headlights'), ['L'], []], [t('靜音', 'Mute'), ['N'], []], [t('全螢幕', 'Full screen'), ['F', 'F11'], []],
  ]],
];

const PROMPTS = {
  title: [[['↑', '↓', '←', '→'], [t('十字鍵', 'D-pad')], t('選擇', 'Select')], [['Enter'], ['A'], t('確認', 'Confirm')]],
  menu: [
    [['↑', '↓'], [t('十字鍵', 'D-pad')], t('選擇', 'Select')], [['←', '→'], ['←', '→'], t('調整', 'Adjust')], [['Enter'], ['A'], t('確認', 'Confirm')],
    [['Q', 'E'], ['LB', 'RB'], t('切換分頁', 'Switch tab')], [['Esc'], ['B'], t('返回', 'Back')],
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
function wordmark(label = t('午後', 'Afternoon')) {
  const mark = el('div', 'hd-wordmark');
  const strokes = el('i');
  strokes.append(el('b'), el('b'), el('b'));
  const words = el('h1');
  words.append(el('span', '', 'HARBOR'), el('span', '', 'DRIVE'));
  mark.append(strokes, words, el('p', '', t(`海邊漁港小鎮　${label}試駕`, `A Japanese fishing port　${label}`)));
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

  const paintRow = () => choice(t('車漆', 'Paint'), settings.paints(), settings.paint, settings.setPaint,
    { swatches: true, help: () => t('選了立即套用，下次開啟時保留。', 'Applied at once and kept for next time.') });
  const carRow = () => choice(t('車款', 'Car'), CARLIST, settings.car, (id) => {
    settings.setCar(id).then((done) => { if (!done) { actions.say(t('這台車載入失敗', 'This car could not be loaded')); api.sync(); } });
    layer.querySelector('.hd-spec')?.hdSync();
  }, { help: () => settings.about().text });

  // The chosen car in figures: name, layout and four bars out of ten.
  function specPanel() {
    const node = el('section', 'hd-spec');
    const name = el('h2'), kanji = el('i'), layout = el('p'), facts = el('dl'), bars = el('div', 'hd-spec-bars');
    const fills = [t('極速', 'Speed'), t('加速', 'Launch'), t('過彎', 'Grip'), t('煞車', 'Brakes')].map((label) => {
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
      facts.replaceChildren(...[[t('馬力', 'Power'), about.power, 'PS'], [t('重量', 'Weight'), about.weight, 'kg'], ['0–100', about.dash.toFixed(1), t('秒', 's')], [t('極速', 'Top speed'), about.top, 'km/h']]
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
  const assistRow = () => choice(t('駕駛輔助', 'Driving assists'), ASSISTS, settings.assist, settings.setAssist, { help: (id) => HELP.assist[id] });
  const keyRow = () => choice(t('鍵盤轉向', 'Keyboard steering'), KEYFEELS, settings.keyFeel, settings.setKeyFeel, { help: (id) => HELP.keyFeel[id] });
  const gearRow = () => choice(t('變速箱', 'Gearbox'), GEARBOXES, settings.gearbox, settings.setGearbox, { help: (id) => HELP.gearbox[id] });
  const lineRow = () => choice(t('行車線', 'Driving line'), LINES, settings.line, settings.setLine, { help: (id) => HELP.line[id] });

  const screenState = () => !!ctx.fullscreen?.active;

  // toggle() has to run inside the click or key press itself, so it is called directly.
  function fullscreenTile() {
    const node = button(t('全螢幕', 'Full screen'), () => ctx.fullscreen.toggle(), 'is-screen');
    const label = node.firstChild, icon = cornersIcon();
    node.prepend(icon);
    node.append(el('span', '', t('也可以按 F 鍵', 'Or press F')));
    node.hdSync = () => {
      const on = screenState();
      label.textContent = on ? t('離開全螢幕', 'Exit full screen') : t('全螢幕', 'Full screen');
      icon.firstChild.setAttribute('d', on ? CORNERS.in : CORNERS.out);
    };
    node.hdSync();
    return node;
  }

  const fullscreenRow = () => choice(t('全螢幕', 'Full screen'), [['off', t('關閉', 'Off')], ['on', t('開啟', 'On')]], () => (screenState() ? 'on' : 'off'),
    (id) => { if ((id === 'on') !== screenState()) ctx.fullscreen.toggle(); },
    { help: () => t('按 F 或 F11 也能切換；全螢幕時按住 Esc 可以離開。', 'F or F11 switch it as well. Hold Esc to leave full screen.') });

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
      const go = button(t('繼續駕駛', 'Continue'), actions.resume, 'is-large');
      go.append(el('span', '', t(`本圈 ${lapClock(state?.lapTime, 1)}　最佳 ${lapClock(state?.bestLap, 3)}`, `This lap ${lapClock(state?.lapTime, 1)}　Best ${lapClock(state?.bestLap, 3)}`)));
      const back = button(t('回到賽道', 'Back to track'), actions.reset);
      back.append(el('span', '', t('卡住或衝出路面時用', 'When stuck or off the road')));
      page.append(go);
      if (ctx.modules?.race?.start) {
        const again = button(t('重新起跑', 'Restart'), actions.restart);
        again.append(el('span', '', t('回到起點，再倒數一次', 'Back to the line, new countdown')));
        page.append(again);
      }
      page.append(back);
      if (ctx.fullscreen?.supported) page.append(fullscreenTile());
      if (settings.has.line()) {
        const names = () => t(`目前：${LINES.find(([id]) => id === settings.line())?.[1]}`, `Now: ${LINES.find(([id]) => id === settings.line())?.[1]}`);
        const note = el('span', '', names());
        const line = button(t('行車線', 'Driving line'), () => {
          const i = LINES.findIndex(([id]) => id === settings.line());
          settings.setLine(LINES[(i + 1) % LINES.length][0]);
          note.textContent = names();
        });
        line.append(note);
        page.append(line);
      }
      const home = button(t('回首頁', 'Title screen'), actions.home);
      home.append(el('span', '', t('可以改玩多人', 'For multiplayer, too')));
      page.append(home);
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

      group(t('畫面', 'Graphics'));
      let tier = settings.tier(), time = settings.daytime(), language = settings.language();
      const apply = button(t('套用並重新載入', 'Apply and reload'), () => settings.applyLook(tier, time, language), 'is-apply');
      const changed = () => {
        apply.hidden = tier === settings.tier() && time === settings.daytime() && language === settings.language();
        items = focusables();
      };
      apply.hidden = true;
      list.append(choice(t('時段', 'Time of day'), TIMES, () => time, (id) => {
        time = id;
        changed();
      }, { help: (id) => t(`${HELP.daytime[id]}更改時段會重新載入頁面。`, `${HELP.daytime[id]} Changing it reloads the page.`) }));
      list.append(choice(t('畫質', 'Quality'), TIERS, () => tier, (id) => {
        tier = id;
        changed();
      }, { help: (id) => t(`${HELP.tier[id]}${id === 'auto' ? settings.autoNote() : ''}更改畫質會重新載入頁面。`, `${HELP.tier[id]}${id === 'auto' ? settings.autoNote() : ''} Changing it reloads the page.`) }));
      list.append(choice(t('語言', 'Language'), LANGUAGES, () => language, (id) => {
        language = id;
        changed();
      }, { help: () => t('遊戲和手機頁面都會換成這個語言。更改語言會重新載入頁面。', 'For the game and the page on the phone. Changing it reloads the page.') }), apply);
      if (ctx.fullscreen?.supported) list.append(fullscreenRow());
      if (settings.has.blur()) {
        list.append(choice(t('動態模糊', 'Motion blur'), BLURS, settings.blur, settings.setBlur,
          { help: () => t('高速行駛時路邊景物的拖影。關閉畫面最清楚。', 'Streaks the roadside at speed. Off is the sharpest.') }));
      }
      list.append(choice(t('顯示幀數', 'Show frame rate'), [['off', t('關閉', 'Off')], ['on', t('開啟', 'On')]], () => (settings.fps() ? 'on' : 'off'),
        (id) => settings.setFps(id === 'on'), { help: () => t('在左下角顯示每秒幀數和目前的解析度比例。', 'Shows frames per second and the resolution share at the bottom left.') }));

      if (settings.has.assist() || settings.has.gearbox() || settings.has.line()) {
        group(t('駕駛', 'Drive'));
        if (settings.has.assist()) list.append(assistRow());
        if (settings.has.keyFeel()) list.append(keyRow());
        if (settings.has.gearbox()) list.append(gearRow());
        if (settings.has.line()) list.append(lineRow());
      }
      if (settings.has.audio()) {
        group(t('音量', 'Volume'));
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
      fact(t('星星', 'Stars'), `${stars} / ${list.length * 3}`);
      if (skills) {
        fact(t('技巧總分', 'Skill score'), whole.format(skills.total));
        fact(t('最佳連鎖', 'Best chain'), whole.format(skills.best));
      }
      const rows = el('div', 'hd-board-list');
      for (const one of list) {
        const row = el('div', 'hd-row'), unit = UNITS[one.kind];
        row.tabIndex = 0;
        const next = one.stars.find((least) => one.best < least);
        row.append(el('span', 'hd-board-kind', KINDS[one.kind]), el('span', 'hd-label', one.name), starRow(one.won),
          el('span', 'hd-board-best', one.best ? `${whole.format(Math.round(one.best))} ${unit}` : t('尚無紀錄', 'No record yet')),
          el('span', 'hd-board-next', next ? t(`下一顆星 ${whole.format(next)} ${unit}`, `Next star ${whole.format(next)} ${unit}`) : t('三星達成', 'All stars won')));
        rows.append(row);
      }
      page.append(head, rows, el('p', '', t('甩尾、高速、貼牆與漂亮過彎會累積技巧分數，連續做到倍率更高，重撞就會歸零。', 'Drifts, high speed, near misses and clean corners earn skill points. Chain them for a higher multiplier; a hard crash loses the chain.')));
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
      const off = button(t('停用手機操控', 'Turn phone controller off'), () => {
        paired = 'off';
        phone.close();
        show('phone');
      }, 'is-apply');

      if (status === 'linked') {
        say(t('手機方向盤已連線', 'Phone wheel connected'), t('轉動手機就是轉向，右手拇指油門，左手拇指煞車。撞擊時手機會震動。', 'Turn the phone to steer. Right thumb for the throttle, left thumb for the brake. The phone shakes when you hit something.'));
        text.append(from === 'pause' ? button(t('繼續駕駛', 'Continue'), actions.resume, 'is-apply') : button(t('開始駕駛', 'Start driving'), actions.start, 'is-apply'), off);
      } else if (status === 'off') {
        say(t('手機操控已停用', 'Phone controller is off'), t('開啟後，電腦會等待你的手機連線。', 'Turn it on and the computer waits for your phone.'));
        text.append(button(t('開啟手機操控', 'Turn phone controller on'), () => {
          paired = '';
          show('phone');
        }, 'is-apply'));
      } else if (status === 'none') {
        say(t('目前無法使用', 'Not available right now'), __WEB__ ? t('配對服務沒有回應。請檢查網路，稍後會自動再試。', 'The pairing service is not answering. Check the internet connection; the game keeps trying.') : t('沒有連上配對程式：請用 npm run preview 開啟遊戲，而且只開一個遊戲分頁。', 'No pairing program found: open the game with npm run preview, in one tab only.'));
      } else if (fault && __WEB__) {
        say(t('配對服務暫時中斷', 'Pairing service interrupted'), t('正在重新連線，請稍等。', 'Reconnecting, one moment.'));
      } else if (fault) {
        say(t('目前無法使用', 'Not available right now'), t(`電腦的 ${phone.port} 連接埠打不開（${fault}），請關掉占用它的程式再試。`, `Port ${phone.port} of this computer cannot be opened (${fault}). Close the program that uses it and try again.`));
      } else if (!here) {
        say(t('還沒有連線可用', 'No connection yet'), PAIRING[0][1]);
      } else {
        const canvas = el('canvas');
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', t('給手機掃描的 QR 碼', 'QR code for the phone to scan'));
        drawQr(canvas, phone.address(here.ip));
        card.append(canvas, ...(__WEB__ ? [el('b', '', t('用手機掃描', 'Scan with your phone'))] : [el('b', '', t(`配對碼 ${phone.code}`, `Code ${phone.code}`)), el('span', '', `https://${here.ip}:${phone.port}`)]));
        page.append(card);
        const cable = here.kind === 'usb';
        const now = el('p', 'hd-route', __WEB__ ? t('掃描後手機會直接和這台電腦連線。', 'The phone then connects straight to this computer.') : cable ? t('目前走傳輸線，延遲最小。', 'Using the USB cable: the lowest delay.')
          : t(`目前走${ROUTES[here.kind]}。接上傳輸線並打開個人熱點後，會自動換成傳輸線。`, `Using: ${ROUTES[here.kind]}. With the cable plugged in and Personal Hotspot on, the cable takes over by itself.`));
        now.classList.toggle('is-cable', cable);
        const steps = el('ol');
        for (const [name, line] of PAIRING) {
          const step = el('li');
          step.append(el('b', '', name), el('span', '', line));
          steps.append(step);
        }
        text.tabIndex = 0; // the first stop, so that Enter does not switch the link off
        text.append(el('h3', '', t('等待手機連線', 'Waiting for your phone')), now, steps);
        if (addresses.length > 1) {
          text.append(choice(t('線路', 'Connection'), addresses.map(({ ip, kind }) => [ip, ROUTES[kind]]), () => here.ip, (ip) => {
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
      if (settings.has.line()) page.append(el('p', '', t('行車線：綠色可直接過彎，黃色收油，紅色重踩煞車', 'Driving line: green means go, yellow means lift, red means brake hard')));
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
    const go = button(t('開始駕駛', 'Start driving'), actions.start, 'is-large');
    go.disabled = !actions.ready();
    const handheld = __WEB__ && matchMedia('(hover: none) and (pointer: coarse)').matches;
    go.append(el('span', '', !actions.ready() ? t('載入中', 'Loading') : handheld ? t('需要鍵盤或手把，請改用電腦開啟', 'Needs a keyboard or gamepad: open it on a computer') : t('出發，跑一圈看看', 'Hit the road')));
    const entry = (name, note, open) => {
      const node = button(name, () => {
        titleIndex = items.indexOf(node);
        show(open, 'title');
      });
      node.append(el('span', '', note));
      return node;
    };
    const party = button(t('多人同樂', 'Multiplayer'), () => {
      titleIndex = items.indexOf(party);
      actions.party();
    });
    party.append(el('span', '', t('手機掃碼一起玩', 'Join by scanning with a phone')));
    page.append(go, party, entry(t('車輛', 'Cars'), settings.has.cars() ? t(`${settings.about().name}　共 ${CARLIST.length} 台可選`, `${settings.about().name}　${CARLIST.length} cars`) : t('塗裝、駕駛輔助', 'Paint and driving assists'), 'car'), entry(t('設定', 'Settings'), t('時段、畫質與音量', 'Time of day, graphics, sound'), 'settings'),
      entry(t('手機操控', 'Phone'), t('手機當方向盤', 'Your phone is the wheel'), 'phone'), entry(t('操作說明', 'Controls'), t('鍵盤與手把', 'Keyboard and gamepad'), 'help'));
    if (ctx.fullscreen?.supported) page.append(fullscreenTile());
    // The other language, in its own words, for whoever can not read this one.
    const [other, name] = LANGUAGES.find(([id]) => id !== settings.language());
    page.append(button(name, () => settings.applyLook(settings.tier(), settings.daytime(), other), 'is-lang'));
    mount('title', t('開始畫面', 'Title screen'), wordmark(ctx.daytime?.label), page, prompts('title'));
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
    const heading = el('header', 'hd-heading', from === 'pause' ? t('暫停', 'Paused') : 'HARBOR DRIVE');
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
