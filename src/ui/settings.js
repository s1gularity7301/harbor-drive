// Persistence and the calls into other departments. A feature that has not been
// delivered reports itself unavailable, and its controls are not built.
import { CARS } from '../car/garage.js';
import { CAR } from '../core/carSpec.js';
import { DAYTIMES } from '../core/daytime.js';

const KEY = 'harbor-drive.settings';

export const VOLUMES = [
  ['master', '主音量'], ['engine', '引擎'], ['tyres', '輪胎'], ['ambience', '環境'], ['effects', '音效'],
];
export const TIERS = [['auto', '自動'], ['lite', '極速'], ['low', '低'], ['medium', '中'], ['high', '高']];
export const TIMES = Object.entries(DAYTIMES).map(([id, { label }]) => [id, label]);
export const CARLIST = Object.entries(CARS).map(([id, { about }]) => [id, about.name]);
export const ASSISTS = [['arcade', '街機'], ['sport', '運動'], ['sim', '擬真']];
// How fast a held steering key builds up; the same names as in physics.
export const KEYFEELS = [['soft', '柔和'], ['normal', '標準'], ['quick', '靈敏']];
export const BLURS = [['off', '關'], ['short', '短'], ['long', '長']];
export const GEARBOXES = [['auto', '自排'], ['manual', '手排']];
export const LINES = [['full', '全程'], ['brake', '只顯示煞車'], ['off', '關閉']];
// One line about the focused choice.
export const HELP = {
  assist: {
    arcade: '轉向、牽引力與甩尾都有大幅輔助，按鍵也能輕鬆過彎。',
    sport: '保留部分穩定與牽引力控制，車尾比較活，需要自己收一點。',
    sim: '關閉穩定與牽引力控制，油門和方向全靠自己拿捏。',
  },
  keyFeel: {
    soft: '按住方向鍵時轉得比較慢，高速微調最穩。',
    normal: '輕點小幅修正，按住逐漸加深。',
    quick: '方向鍵反應更快，連續左右彎比較跟手。',
  },
  gearbox: { auto: '自動換檔，專心踩油門和煞車就好。', manual: '用 E / Q（手把 RB / LB）升降檔。' },
  line: {
    full: '整圈顯示建議路線：綠色可直接過彎，黃色收油，紅色重踩煞車。',
    brake: '只在需要收油或煞車的路段出現黃色與紅色。',
    off: '不顯示行車線，彎道建議速度也一併隱藏。',
  },
  tier: {
    auto: '讓遊戲依這台電腦自己決定。',
    lite: '給沒有顯示卡的電腦：畫面最簡單，換取順暢。',
    low: '給內建顯示晶片的電腦。',
    medium: '給一般的獨立顯示卡。',
    high: '給效能好的顯示卡，畫面全開。',
  },
  daytime: {
    afternoon: '斜陽下的漁港，視線最清楚。',
    sunset: '太陽貼近海面，整座小鎮染成橘紅色。',
    night: '路燈、招牌與窗戶亮起，靠車燈照路。',
    dawn: '清冷的晨光，山腰和海面帶著薄霧。',
  },
  volume: {
    master: '所有聲音的總音量。', engine: '引擎、渦輪與排氣聲。', tyres: '胎噪與打滑聲。',
    ambience: '海浪、風聲與小鎮環境音。', effects: '撞擊、喇叭等音效。',
  },
};
const PAINTS = [
  ['#b3121b', '鳥居紅'], ['#e9e7e0', '珍珠白'], ['#14304f', '深海藍'],
  ['#e0a100', '浮標黃'], ['#2f4a3c', '松葉綠'], ['#16181b', '墨黑'],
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
    } catch { /* private mode: settings last for this visit */ }
  };

  const audio = () => ctx.modules?.audio;
  const vehicle = () => ctx.modules?.vehicle;
  const guide = () => ctx.modules?.guide;
  const paintTarget = () => {
    const car = ctx.modules?.car;
    return [car?.exterior, car].find((t) => typeof t?.setPaint === 'function');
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
      return ctx.quality?.auto && name ? `目前自動選了「${name}」。` : '';
    },
    daytime: () => ctx.daytime?.id ?? 'afternoon',
    // quality.js reads the address first and the saved choice second.
    // The sky is painted while loading, so another time of day loads the page again too.
    applyLook(tier, daytime) {
      const url = new URL(location.href);
      data.daytime = daytime;
      url.searchParams.delete('time');
      if (tier === api.tier()) {
        // only the time of day changes
      } else if (tier === 'auto') {
        delete data.quality;
        url.searchParams.delete('quality');
      } else {
        data.quality = tier;
        url.searchParams.set('quality', tier);
      }
      save();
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
