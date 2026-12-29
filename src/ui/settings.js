// Persistence and the calls into other departments. A feature that has not been
// delivered reports itself unavailable, and its controls are not built.
import { CARS } from '../car/garage.js';
import { CAR } from '../core/carSpec.js';
import { DAYTIMES } from '../core/daytime.js';
import { english, t } from '../core/lang.js';

const KEY = 'harbor-drive.settings';

export const VOLUMES = [
  ['master', t('主音量', 'Master')], ['engine', t('引擎', 'Engine')], ['tyres', t('輪胎', 'Tyres')], ['ambience', t('環境', 'Surroundings')], ['effects', t('音效', 'Effects')],
];
export const TIERS = [['auto', t('自動', 'Auto')], ['lite', t('極速', 'Lite')], ['low', t('低', 'Low')], ['medium', t('中', 'Medium')], ['high', t('高', 'High')]];
export const TIMES = Object.entries(DAYTIMES).map(([id, { label }]) => [id, label]);
export const CARLIST = Object.entries(CARS).map(([id, { about }]) => [id, about.name]);
export const ASSISTS = [['arcade', t('街機', 'Arcade')], ['sport', t('運動', 'Sport')], ['sim', t('擬真', 'Simulation')]];
// How fast a held steering key builds up; the same names as in physics.
export const KEYFEELS = [['soft', t('柔和', 'Soft')], ['normal', t('標準', 'Standard')], ['quick', t('靈敏', 'Quick')]];
// Each under its own name, whichever is spoken now.
export const LANGUAGES = [['zh', '中文'], ['en', 'English']];
export const BLURS = [['off', t('關', 'Off')], ['short', t('短', 'Short')], ['long', t('長', 'Long')]];
export const GEARBOXES = [['auto', t('自排', 'Automatic')], ['manual', t('手排', 'Manual')]];
export const LINES = [['full', t('全程', 'Full')], ['brake', t('只顯示煞車', 'Braking only')], ['off', t('關閉', 'Off')]];
// One line about the focused choice.
export const HELP = {
  assist: {
    arcade: t('轉向、牽引力與甩尾都有大幅輔助，按鍵也能輕鬆過彎。', 'Strong help with steering, traction and drifts. Corners are easy even with keys.'),
    sport: t('保留部分穩定與牽引力控制，車尾比較活，需要自己收一點。', 'Some stability and traction control stays. The tail is livelier and needs catching.'),
    sim: t('關閉穩定與牽引力控制，油門和方向全靠自己拿捏。', 'No stability or traction control. Throttle and steering are all yours.'),
  },
  keyFeel: {
    soft: t('按住方向鍵時轉得比較慢，高速微調最穩。', 'Held keys turn the wheel more slowly: the calmest at high speed.'),
    normal: t('輕點小幅修正，按住逐漸加深。', 'Tap for small corrections, hold to turn further.'),
    quick: t('方向鍵反應更快，連續左右彎比較跟手。', 'Keys react faster, for quick left-right bends.'),
  },
  gearbox: { auto: t('自動換檔，專心踩油門和煞車就好。', 'Shifts by itself, so you can mind throttle and brake.'), manual: t('用 E / Q（手把 RB / LB）升降檔。', 'Shift with E / Q (RB / LB on a gamepad).') },
  line: {
    full: t('整圈顯示建議路線：綠色可直接過彎，黃色收油，紅色重踩煞車。', 'Shows the line all the way round: green means go, yellow means lift, red means brake hard.'),
    brake: t('只在需要收油或煞車的路段出現黃色與紅色。', 'Appears in yellow and red only where you should lift or brake.'),
    off: t('不顯示行車線，彎道建議速度也一併隱藏。', 'No driving line and no suggested corner speeds.'),
  },
  tier: {
    auto: t('讓遊戲依這台電腦自己決定。', 'The game picks what suits this computer.'),
    lite: t('給沒有顯示卡的電腦：畫面最簡單，換取順暢。', 'For computers without a graphics card: the simplest picture, kept smooth.'),
    low: t('給內建顯示晶片的電腦。', 'For computers with integrated graphics.'),
    medium: t('給一般的獨立顯示卡。', 'For an ordinary graphics card.'),
    high: t('給效能好的顯示卡，畫面全開。', 'For a strong graphics card, everything on.'),
  },
  daytime: {
    afternoon: t('斜陽下的漁港，視線最清楚。', 'The port in low sunshine, with the clearest view.'),
    sunset: t('太陽貼近海面，整座小鎮染成橘紅色。', 'The sun touches the sea and paints the town orange.'),
    night: t('路燈、招牌與窗戶亮起，靠車燈照路。', 'Street lamps, signs and windows glow. Your headlights show the way.'),
    dawn: t('清冷的晨光，山腰和海面帶著薄霧。', 'Cool first light, with mist over the hills and the sea.'),
  },
  volume: {
    master: t('所有聲音的總音量。', 'The level of everything.'), engine: t('引擎、渦輪與排氣聲。', 'Engine, turbo and exhaust.'), tyres: t('胎噪與打滑聲。', 'Road noise and squeal.'),
    ambience: t('海浪、風聲與小鎮環境音。', 'Waves, wind and the sounds of the town.'), effects: t('撞擊、喇叭等音效。', 'Impacts, horn and the like.'),
  },
};
const PAINTS = [
  ['#b3121b', t('鳥居紅', 'Torii Red')], ['#e9e7e0', t('珍珠白', 'Pearl White')], ['#14304f', t('深海藍', 'Deep Sea Blue')],
  ['#e0a100', t('浮標黃', 'Buoy Yellow')], ['#2f4a3c', t('松葉綠', 'Pine Needle Green')], ['#16181b', t('墨黑', 'Ink Black')],
];

export function createSettings(ctx) {
  let data = {};
  try {
    data = JSON.parse(localStorage.getItem(KEY)) ?? {};
  } catch { /* unreadable or blocked storage: run with defaults */ }
  data.volumes ??= {};

  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(data));
      return true;
    } catch { return false; /* private mode: settings last for this visit */ }
  };

  const audio = () => ctx.modules?.audio;
  const vehicle = () => ctx.modules?.vehicle;
  const guide = () => ctx.modules?.guide;
  const paintTarget = () => {
    const car = ctx.modules?.car;
    return [car?.exterior, car].find((part) => typeof part?.setPaint === 'function');
  };

  const api = {
    data,
    has: {
      audio: () => typeof audio()?.setVolume === 'function',
      assist: () => typeof vehicle()?.setAssist === 'function',
      keyFeel: () => typeof vehicle()?.setKeyFeel === 'function',
      paint: () => !!paintTarget(),
      cars: () => typeof ctx.modules?.car?.choose === 'function' && CARLIST.length > 1,
      gearbox: () => typeof vehicle()?.setGearbox === 'function',
      line: () => typeof guide()?.setMode === 'function',
      blur: () => typeof ctx.modules?.post?.setBlur === 'function' && !ctx.modules.post.plain,
    },
    paints() {
      const own = paintTarget()?.paints;
      return own?.length ? own.map((p) => [p.color ?? p[0], p.name ?? p[1]]) : PAINTS;
    },
    volume: (name) => data.volumes[name] ?? audio()?.getVolume?.(name) ?? (name === 'master' ? 0.9 : 1),
    setVolume(name, value) {
      data.volumes[name] = value;
      audio()?.setVolume?.(name, value);
      save();
    },
    assist: () => vehicle()?.assist ?? data.assist ?? 'arcade',
    setAssist(name) {
      data.assist = name;
      vehicle()?.setAssist?.(name);
      save();
    },
    keyFeel: () => vehicle()?.keyFeel ?? data.keyFeel ?? 'normal',
    setKeyFeel(name) {
      data.keyFeel = name;
      vehicle()?.setKeyFeel?.(name);
      save();
    },
    gearbox: () => vehicle()?.gearbox ?? data.gearbox ?? 'auto',
    setGearbox(name) {
      data.gearbox = name;
      vehicle()?.setGearbox?.(name);
      save();
    },
    line: () => guide()?.mode ?? data.line ?? 'full',
    setLine(mode) {
      data.line = mode;
      guide()?.setMode?.(mode);
      save();
    },
    // The M key changes the gearbox inside physics; remember it if physics says what it is.
    noteGearbox() {
      const now = vehicle()?.gearbox ?? (api.gearbox() === 'auto' ? 'manual' : 'auto');
      data.gearbox = now;
      save();
      return now;
    },
    // The car last asked for; it is the one on the road as soon as it is loaded.
    car: () => data.car ?? CAR.id,
    about: () => CARS[api.car()].about,
    async setCar(id) {
      const before = api.car();
      data.car = id;
      // Building a car holds the picture up for a moment: first let the menu show the choice,
      // and wait in case the hand is still moving along the row.
      await new Promise((resolve) => setTimeout(resolve, 140));
      if (data.car !== id) return true;
      try {
        if (await ctx.modules.car.choose(id)) save();
        return true;
      } catch (error) {
        console.error(`[ui] the car ${id} could not be loaded`, error);
        data.car = before;
        return false;
      }
    },
    // Another car is there: in its own colour.
    wear() { paintTarget()?.setPaint(api.paint()); },
    // Every car keeps its own paint. `data.paint` is from when there was only the GT-H.
    paint() {
      const list = api.paints(), own = CARS[CAR.id].about.paint;
      const chosen = data.paints?.[CAR.id] ?? (CAR.id === 'gth' ? data.paint : null) ?? own;
      return (list.find(([color]) => color === chosen) ?? list[0])[0];
    },
    setPaint(color) {
      data.paints = { ...data.paints, [CAR.id]: color };
      paintTarget()?.setPaint(color);
      save();
    },
    // Speed blur lives in the post chain, which lite and low do not have. The chain
    // is built after the interface, so the choice is applied once everything is ready.
    blur: () => data.blur ?? ctx.modules?.post?.blur ?? 'short',
    setBlur(name) {
      data.blur = name;
      ctx.modules?.post?.setBlur?.(name);
      save();
    },
    applyBlur() {
      if (data.blur) ctx.modules?.post?.setBlur?.(data.blur);
    },
    fps: () => !!data.fps,
    setFps(on) {
      data.fps = on;
      save();
    },
    tier: () => (ctx.quality?.auto ? 'auto' : ctx.quality?.tier ?? 'high'),
    autoNote() {
      const name = TIERS.find(([id]) => id === ctx.quality?.tier)?.[1];
      return ctx.quality?.auto && name ? t(`目前自動選了「${name}」。`, ` Right now that is “${name}”.`) : '';
    },
    daytime: () => ctx.daytime?.id ?? 'afternoon',
    // quality.js reads the address first and the saved choice second.
    // The sky is painted while loading, so another time of day loads the page again too.
    // So does the language, which index.html settles.
    language: () => (english ? 'en' : 'zh'),
    applyLook(tier, daytime, language = api.language()) {
      const url = new URL(location.href);
      data.daytime = daytime;
      url.searchParams.delete('time');
      // Only a language somebody asked for is kept. "language" was written with every other
      // choice in older versions, so it says nothing.
      delete data.language;
      if (language !== api.language()) {
        data.chosenLanguage = language;
        url.searchParams.delete('lang');
      }
      if (tier === api.tier()) {
        // only the time of day changes
      } else if (tier === 'auto') {
        delete data.quality;
        url.searchParams.delete('quality');
      } else {
        data.quality = tier;
        url.searchParams.set('quality', tier);
      }
      if (!save()) url.searchParams.set('lang', language);
      location.assign(url);
    },
    restore() {
      for (const [name, value] of Object.entries(data.volumes)) audio()?.setVolume?.(name, value);
      if (data.assist) vehicle()?.setAssist?.(data.assist);
      if (data.keyFeel) vehicle()?.setKeyFeel?.(data.keyFeel);
      if (data.gearbox) vehicle()?.setGearbox?.(data.gearbox);
      if (data.line) guide()?.setMode?.(data.line);
      data.car = CAR.id;
      api.wear();
    },
  };
  return api;
}
