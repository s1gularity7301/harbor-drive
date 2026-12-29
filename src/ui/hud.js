// Driving display: large slanted type and thin graphics straight on the picture.
// Lap information sits along the top, the map bottom left, the instrument bottom
// right; everything else appears only when needed.
import { CAR } from '../core/carSpec.js';
import { clamp } from '../core/math.js';
import { el, slot } from './dom.js';
import { gap, lapClock } from './format.js';
import { createMinimap } from './minimap.js';
import { createGauge } from './gauge.js';
import { createLapTrace } from './trace.js';
import { createCornerWatch } from './corner.js';
import { createFlow } from './flow.js';
import { t } from '../core/lang.js';

const SECTIONS = {
  harbour: t('漁港直線', 'Harbour Straight'), village: t('漁村街道', 'Village Street'), hairpin1: t('一號髮夾彎', 'First Hairpin'), terrace: t('梯田坡道', 'Terrace Climb'), hairpin2: t('二號髮夾彎', 'Second Hairpin'),
  upper: t('山腰道路', 'Hillside Road'), tunnel: t('隧道', 'Tunnel'), cliff: t('海崖公路', 'Cliff Road'), bridge: t('跨海大橋', 'Sea Bridge'), harbour_entry: t('返港彎道', 'Harbour Bend'),
};

export function createHud(ctx, root, settings) {
  const hud = el('div', 'hd-hud');

  const text = (parent, className, value = '') => {
    const node = el('span', className, value);
    parent.append(node);
    return node;
  };

  // Top left: which lap, and the times to beat.
  const laps = el('section', 'hd-laps');
  laps.setAttribute('aria-label', t('圈速紀錄', 'Lap times'));
  const lapNumber = slot(text(laps, 'hd-lapno', t('起跑前', 'On the grid')));
  const others = el('dl', 'hd-others');
  const pair = (label) => {
    const value = el('dd', '', lapClock(0, 3));
    others.append(el('dt', '', label), value);
    return slot(value);
  };
  const best = pair(t('最佳', 'Best'));
  const last = pair(t('上圈', 'Last'));
  laps.append(others);

  // Top right: the running lap.
  const timer = el('section', 'hd-timer');
  timer.setAttribute('aria-label', t('本圈時間', 'Current lap time'));
  text(timer, 'hd-kicker', t('本圈', 'This lap'));
  const current = slot(text(timer, 'hd-time', lapClock(0, 1)));
  const deltaRow = el('div', 'hd-delta');
  const deltaWord = slot(text(deltaRow, 'hd-delta-word'));
  const deltaValue = slot(text(deltaRow, 'hd-delta-value'));
  deltaRow.hidden = true;
  timer.append(deltaRow);

  // Speed, gear and revs; boost, battery and pedals are thin marks of the same instrument.
  const cluster = el('section', 'hd-cluster');
  cluster.setAttribute('aria-label', t('儀表', 'Instruments'));
  let gauge = createGauge(CAR.engine), size = null;
  cluster.append(gauge.canvas);
  const speed = slot(text(cluster, 'hd-speed', '0'));
  text(cluster, 'hd-unit', 'KM/H');
  text(cluster, 'hd-gear-slot');
  const gear = slot(text(cluster, 'hd-gear', 'N'));

  // Bars move by transform only, in steps of 2 %, so most frames write nothing.
  const bar = (label, className, axis) => {
    const wrap = el('div', `hd-bar ${className}`);
    const rail = el('i');
    const fill = el('em');
    rail.append(fill);
    wrap.append(el('span', '', label), rail);
    cluster.append(wrap);
    let shown = -1;
    fill.style.transform = `${axis}(0)`;
    return (value) => {
      const step = Math.round(clamp(value || 0, 0, 1) * 50);
      if (step === shown) return;
      shown = step;
      fill.style.transform = `${axis}(${step / 50})`;
    };
  };
  const boost = bar(t('增壓', 'Boost'), 'is-flat is-boost', 'scaleX');
  const battery = bar(t('電量', 'Charge'), 'is-flat is-battery', 'scaleX');
  // Only what the car has.
  function equip() {
    const { turbo, electric } = ctx.modules?.vehicle?.state ?? {};
    cluster.classList.toggle('has-turbo', turbo !== false);
    cluster.classList.toggle('has-motor', electric !== false);
  }
  equip();
  const brake = bar(t('煞', 'B'), 'is-tall is-brake', 'scaleY');
  const throttle = bar(t('油', 'T'), 'is-tall is-throttle', 'scaleY');

  // Suggested speed for the corner ahead.
  const advice = el('section', 'hd-advice');
  advice.setAttribute('aria-label', t('彎道建議速度', 'Suggested corner speed'));
  text(advice, 'hd-kicker', t('彎道建議', 'Corner speed'));
  const adviceNode = text(advice, 'hd-advice-speed');
  const adviceSpeed = slot(adviceNode);
  const adviceRange = slot(text(advice, 'hd-advice-range'));
  advice.hidden = true;
  const watch = createCornerWatch();
  let adviceShown = false, adviceShade = -1;

  const minimap = createMinimap(ctx);

  // Passing notices: course section and lap result.
  const section = el('div', 'hd-section');
  const sectionName = text(section, 'hd-section-name');
  const result = el('div', 'hd-result');
  result.setAttribute('role', 'status');
  const resultTitle = text(result, 'hd-result-title');
  const resultTime = text(result, 'hd-result-time');
  const resultGap = text(result, 'hd-result-gap');

  const wrong = el('div', 'hd-wrong');
  wrong.setAttribute('role', 'alert');
  wrong.append(el('b', '', t('逆向行駛', 'Wrong way')), el('span', '', t('請迴轉', 'Turn around')));
  wrong.hidden = true;

  hud.append(laps, timer, minimap.node, advice, cluster, section, result, wrong);
  root.append(hud);
  const flow = createFlow(ctx, root, hud);

  const trace = createLapTrace();
  let wrongShown = false, frame = 0, knownBest = 0, lastSection = null;
  let sectionTimer = 0, resultTimer = 0, resultUntil = 0, warmTimer = 0;

  // Text is built only when the number behind it changes, so a steady frame makes no strings.
  const onChange = (write, format) => {
    let shown;
    return (n) => { if (n !== shown) write(format(shown = n)); };
  };

  function announce(name) {
    sectionName.textContent = name;
    section.classList.add('is-on');
    clearTimeout(sectionTimer);
    sectionTimer = setTimeout(() => section.classList.remove('is-on'), 2600);
  }

  // A lap driven with the rewind counts, but sets no record.
  function lap({ time, rewound }) {
    const record = !rewound && (!knownBest || time < knownBest - 1e-4);
    if (record) trace.keep(time);
    resultTitle.textContent = record ? (knownBest ? t('刷新最佳圈速', 'New best lap') : t('首圈紀錄', 'First lap set')) : t('單圈完成', 'Lap complete');
    resultTime.textContent = lapClock(time, 3);
    resultGap.textContent = rewound ? t('用過倒帶，不列入最佳紀錄', 'Rewind used: does not count as a record')
      : knownBest ? t(`${record ? '比原紀錄' : '距最佳'} ${gap(time - knownBest, 3)} 秒`, `${record ? 'Old record' : 'To best'} ${gap(time - knownBest, 3)} s`) : '';
    result.classList.toggle('is-record', record);
    result.classList.add('is-on');
    section.classList.remove('is-on');
    resultUntil = performance.now() + 5000;
    clearTimeout(resultTimer);
    resultTimer = setTimeout(() => result.classList.remove('is-on'), 5000);
  }

  function findSection(s) {
    const list = ctx.world?.sections ?? ctx.track?.sections;
    if (!list) return null;
    for (let i = 0; i < list.length; i++) if (s >= list[i].s0 && s < list[i].s1) return list[i].name;
    return null;
  }

  function corner(state, speedNow) {
    const guide = ctx.modules?.guide;
    const found = guide?.speedAt && settings.line() !== 'off' && !state.wrongWay
      ? watch.find(guide, state.trackS || 0, speedNow, adviceShown) : null;
    if (!!found !== adviceShown) {
      adviceShown = !!found;
      advice.hidden = !adviceShown;
    }
    if (!found) return;
    adviceSpeed(String(Math.round((found.speed * 3.6) / 5) * 5));
    adviceRange(t(`前方 ${Math.round(found.distance / 10) * 10} 公尺`, `in ${Math.round(found.distance / 10) * 10} m`));
    const shade = watch.shade(found.over);
    if (shade !== adviceShade) adviceNode.style.color = watch.colour(adviceShade = shade);
  }

  const showCurrent = onChange(current, (tenths) => lapClock(tenths / 10, 1));
  const showLast = onChange(last, (time) => lapClock(time, 3));
  const showBest = onChange(best, (time) => lapClock(time, 3));
  const showGear = onChange(gear, (n) => (n < 0 ? 'R' : n ? String(n) : 'N'));
  const showSpeed = onChange(speed, String);

  return {
    node: hud,
    lap,
    resize(u, dpr) {
      size = [u * 0.74, dpr]; // the dial's own scale, as .hd-cluster in ui.css
      gauge.resize(...size);
      minimap.resize(u, dpr);
    },
    // The notices that come and go are painted once, all but invisible, before the drive: the
    // first soft shade a browser paints stops the picture for up to a fifth of a second.
    warm() {
      const texts = [[adviceNode, '120'], [sectionName, t('漁村街道', 'Village Street')], [resultTitle, t('首圈紀錄', 'First lap set')], [resultTime, lapClock(0, 3)]];
      for (const [node, words] of texts) if (!node.textContent) node.textContent = words;
      hud.classList.add('is-warming');
      warmTimer = setTimeout(() => hud.classList.remove('is-warming'), 700);
    },
    // Holds back section names for a while.
    quiet(ms) {
      resultUntil = performance.now() + ms;
      if (ms) section.classList.remove('is-on');
    },
    // Another car: its own dial, bars and best lap.
    wear() {
      const old = gauge.canvas;
      gauge = createGauge(CAR.engine);
      old.replaceWith(gauge.canvas);
      if (size) gauge.resize(...size);
      trace.wear();
      equip();
    },
    // Back to the grid: lap count and notices start over.
    reset() {
      lastSection = null;
      section.classList.remove('is-on');
      result.classList.remove('is-on');
      resultUntil = 0;
    },
    // live: the player is driving, so passing notices may show. draw: canvases may redraw.
    update(state, live, draw = true) {
      if (draw) minimap.update(state);
      if (!state) return;
      frame++;
      const s = state.trackS || 0, lapTime = state.lapTime || 0, speedNow = Math.abs(state.speed || 0);
      showCurrent(Math.floor(lapTime * 10));
      showLast(state.lastLap || 0);
      showBest(state.bestLap || 0);
      knownBest = state.bestLap || 0;
      flow.update(state, live);
      if (ctx.track?.length && !state.rewinding) trace.record(ctx.track.length, s, lapTime);
      if (frame % 6 === 0) {
        lapNumber(lapTime > 0 ? t(`第 ${(state.lap || 0) + 1} 圈`, `Lap ${(state.lap || 0) + 1}`) : t('起跑前', 'On the grid'));
        const d = ctx.track?.length ? trace.delta(s, lapTime, knownBest) : null;
        deltaRow.hidden = d === null;
        if (d !== null) {
          deltaValue(gap(d));
          deltaWord(d < 0 ? t('領先', 'Ahead') : t('落後', 'Behind'));
        }
        const name = findSection(s);
        if (name !== lastSection) {
          if (live && lastSection && SECTIONS[name] && speedNow > 3 && performance.now() > resultUntil) announce(SECTIONS[name]);
          lastSection = name;
        }
      }
      if (!!state.wrongWay !== wrongShown) {
        wrongShown = !!state.wrongWay;
        wrong.hidden = !wrongShown;
      }
      if (frame % 3 === 0) corner(state, speedNow);
      if (root.dataset.view === 'cockpit') return;
      if (draw) gauge.update(state.rpm || 0);
      showGear(state.gear || 0);
      showSpeed(Math.round(speedNow * 3.6));
      throttle(state.throttle);
      brake(state.brake);
      boost(state.boost);
      battery(state.battery > 1 ? state.battery / 100 : state.battery);
    },
    dispose() {
      flow.dispose();
      clearTimeout(sectionTimer);
      clearTimeout(resultTimer);
      clearTimeout(warmTimer);
    },
  };
}
