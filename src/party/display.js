// What is written over the split screen: for every player place, lap, times and speed, the
// names of the others over their cars, one map for all, and at the end the result.
import * as THREE from 'three';
import { CARS } from '../car/garage.js';
import { el, slot } from '../ui/dom.js';
import { gap, lapClock } from '../ui/format.js';
import { partsFor } from './views.js';
import { laps, place, t } from '../core/lang.js';

const NAMES = 160; // m, how far names over cars are shown
const STEP = 9; // m between points of the map

// The course from above, once drawn, with a dot for everybody.
function createMap(track) {
  const node = el('div', 'pt-map'), canvas = el('canvas'), g = canvas.getContext('2d'), still = el('canvas');
  node.append(canvas);
  const count = Math.ceil(track.length / STEP), points = [], at = {};
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, k = 1, size = 0;
  for (let i = 0; i < count; i++) {
    const { pos } = track.sample((i / count) * track.length, at);
    points.push([pos.x, pos.z]);
    x0 = Math.min(x0, pos.x); x1 = Math.max(x1, pos.x); z0 = Math.min(z0, pos.z); z1 = Math.max(z1, pos.z);
  }
  // The long side of the course lies across.
  const wide = x1 - x0, deep = z1 - z0, shape = deep / wide;
  const toX = (x) => (0.06 + (0.88 * (x - x0)) / wide) * canvas.width, toY = (z) => canvas.height * 0.08 + (0.84 * canvas.height * (z - z0)) / deep;
  function resize(width) {
    const next = Math.round(width * Math.min(devicePixelRatio, 2));
    if (next === size || next < 8) return;
    size = next;
    k = size / 400;
    for (const c of [canvas, still]) { c.width = size; c.height = Math.round(size * shape + 40 * k); }
    const s = still.getContext('2d');
    s.lineJoin = s.lineCap = 'round';
    for (const [w, color] of [[15 * k, 'rgba(7,11,15,0.82)'], [6.5 * k, '#f7f4ee']]) {
      s.beginPath();
      points.forEach(([x, z], i) => (i ? s.lineTo(toX(x), toY(z)) : s.moveTo(toX(x), toY(z))));
      s.closePath();
      s.lineWidth = w;
      s.strokeStyle = color;
      s.stroke();
    }
    const [a, b] = points, along = Math.atan2(b[1] - a[1], b[0] - a[0]);
    s.translate(toX(a[0]), toY(a[1]));
    s.rotate(along);
    s.fillStyle = '#ff7a3c';
    s.fillRect(-2.5 * k, -13 * k, 5 * k, 26 * k);
  }
  return {
    node, resize,
    draw(racers) {
      if (!size) return;
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.drawImage(still, 0, 0);
      for (const r of [...racers].sort((a, b) => b.place - a.place)) {
        const { x, z } = r.state.position;
        g.beginPath();
        g.arc(toX(x), toY(z), 11 * k, 0, Math.PI * 2);
        g.fillStyle = r.seat.color;
        g.fill();
        g.lineWidth = 4 * k;
        g.strokeStyle = '#0b1116';
        g.stroke();
      }
    },
  };
}

export function createDisplay(ctx, stage, seats, rules) {
  const { racers } = stage, n = racers.length, root = el('div', 'pt-race');
  root.classList.add(n === 2 ? (rules.stacked ? 'is-rows' : 'is-columns') : 'is-quarters');
  const spot = new THREE.Vector3(), map = createMap(ctx.track);
  const text = (parent, className, tag = 'span') => { const node = el(tag, className); parent.append(node); return slot(node); };

  const huds = racers.map((r, i) => {
    const node = el('div', 'pt-view'), [x, y] = partsFor(n, rules.stacked)[i];
    node.style.setProperty('--mine', r.seat.color);
    node.classList.toggle('is-right', x > 0);
    node.classList.toggle('is-low', y > 0);
    const who = el('div', 'pt-who'), place = el('div', 'pt-place'), lap = el('div', 'pt-lap'), speed = el('div', 'pt-speed'), news = el('div', 'pt-news'), count = el('div', 'pt-count');
    const h = {
      r, node, news, count, tags: [],
      who: text(who, '', 'b'), place: text(place, '', 'b'), of: text(place, '', 'i'),
      lap: text(lap, 'pt-laps', 'b'), time: text(lap, 'pt-time'), gap: text(lap, 'pt-gap'),
      speed: text(speed, '', 'b'), gear: text(speed, 'pt-gear', 'i'), unit: text(speed, 'pt-unit'),
      title: text(news, '', 'b'), line: text(news, ''), until: 0, urgent: '',
    };
    h.unit('KM/H');
    node.append(who, place, lap, speed, news, count);
    for (const other of racers) {
      if (other === r) continue;
      const tag = el('div', 'pt-name');
      tag.style.setProperty('--mine', other.seat.color);
      node.append(tag);
      h.tags.push({ other, tag, say: slot(tag) });
    }
    root.append(node);
    return h;
  });
  if (n > 2) root.append(el('i', 'pt-line is-across'));
  root.append(el('i', `pt-line ${n === 2 && rules.stacked ? 'is-across' : 'is-down'}`));
  // The fourth quarter of three: a large map and who is where.
  const corner = n === 3 ? el('aside', 'pt-corner') : null, ranks = el('ol');
  if (corner) corner.append(map.node, ranks);
  root.append(corner ?? map.node);
  const rows = racers.map(() => {
    const li = el('li');
    ranks.append(li);
    return { li, who: text(li, '', 'b'), gap: text(li, '') };
  });

  // A message in one view; the later one goes before the earlier.
  function tell(r, title, line = '', seconds = 2.2) {
    const h = huds.find((one) => one.r === r);
    h.title(title);
    h.line(line);
    h.until = performance.now() + seconds * 1000;
  }

  // The nearest car has its name right above it; one behind it moves up out of the way.
  const boxes = [];
  function names(h, rect) {
    const { camera } = h.r, v = Math.min(rect.w / 960, rect.h / 540);
    for (const t of h.tags) t.far = t.other.state.position.distanceTo(camera.position);
    h.tags.sort((a, b) => a.far - b.far);
    boxes.length = 0;
    for (const { other, tag, say, far: d } of h.tags) {
      spot.copy(other.state.position);
      spot.y += 1.95;
      spot.project(camera);
      const seen = d < NAMES && spot.z < 1 && Math.abs(spot.x) < 1 && Math.abs(spot.y) < 1;
      tag.hidden = !seen;
      if (!seen) continue;
      say(other.seat.name);
      const size = Math.max(0.62, 1 - d / 260), tall = Math.max(18, 30 * v) * size, half = Math.max(12, 20 * v) * size * (other.seat.name.length + 1.4) * 0.5;
      const x = ((spot.x + 1) / 2) * rect.w;
      let y = ((1 - spot.y) / 2) * rect.h;
      for (const b of boxes) if (Math.abs(x - b.x) < half + b.half && Math.abs(y - b.y) < tall) y = b.y - tall - 2;
      boxes.push({ x, y, half });
      tag.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) scale(${size.toFixed(2)})`;
    }
  }

  const { field } = stage;
  let drawn = 0;
  return {
    node: root, tell,
    count(step) {
      for (const { count } of huds) {
        count.textContent = step > 0 ? String(step) : step === 0 ? t('出發', 'GO') : '';
        count.classList.toggle('is-go', step === 0);
        count.classList.remove('is-on');
        void count.offsetWidth; // begins the movement anew
        if (step >= 0) count.classList.add('is-on');
      }
    },
    resize() {
      stage.views.rects.forEach((rect, i) => {
        const { style } = huds[i].node;
        Object.assign(style, { left: `${rect.x}px`, top: `${innerHeight - rect.y - rect.h}px`, width: `${rect.w}px`, height: `${rect.h}px` });
        style.setProperty('--v', `${Math.min(1.3, Math.max(0.42, Math.min(rect.w / 960, rect.h / 540)))}px`);
      });
      root.style.setProperty('--v', huds[0].node.style.getPropertyValue('--v'));
      map.resize(map.node.clientWidth);
    },
    draw(now) {
      if (now - drawn < (ctx.quality.tier === 'lite' ? 64 : 15)) return;
      drawn = now;
      const { left } = field;
      huds.forEach((h, i) => {
        const { r } = h, { state } = r, ahead = field.order[r.place - 2], behind = field.order[r.place];
        h.who(seats.title(r.seat));
        h.place(String(r.place));
        h.of(`/${n}`);
        h.lap(r.finished ? t('完賽', 'Finished') : t(`第 ${Math.min(rules.laps, Math.max(1, r.laps + 1))}/${rules.laps} 圈`, `Lap ${Math.min(rules.laps, Math.max(1, r.laps + 1))}/${rules.laps}`));
        h.time(lapClock(r.finished ? r.finished.time : field.clock, r.finished ? 3 : 1));
        h.gap(field.phase === 'grid' ? '' : ahead ? t(`前車 ${gap(field.behind(r, ahead))}`, `Ahead ${gap(field.behind(r, ahead))}`) : behind ? t(`領先 ${field.behind(behind, r).toFixed(2)}`, `Lead ${field.behind(behind, r).toFixed(2)}`) : '');
        h.speed(String(Math.round(Math.abs(state.speed) * 3.6)));
        h.gear(state.gear < 0 ? 'R' : state.gear === 0 ? 'N' : String(state.gear));
        // What has to be put right stays; the rest leaves by itself.
        const lost = !r.seat.desk && !r.seat.live && field.phase !== 'done';
        const urgent = lost ? t('手機離線', 'Phone offline') : state.wrongWay && !r.finished ? t('逆向行駛', 'Wrong way') : '';
        if (urgent) { h.title(urgent); h.line(lost ? t('重新打開手機上的頁面就能繼續', 'Open the page on the phone again to go on') : t('請迴轉', 'Turn around')); }
        const last = !urgent && r.finished && left !== null && now > h.until;
        if (last) { h.title(place(r.place)); h.line(t(`等其他人完賽，還有 ${Math.ceil(left)} 秒`, `Waiting for the others, ${Math.ceil(left)} s left`)); }
        h.news.classList.toggle('is-on', !!urgent || last || now < h.until);
        h.news.classList.toggle('is-urgent', !!urgent);
        names(h, stage.views.rects[i]);
      });
      map.draw(racers);
      if (corner) field.order.forEach((r, i) => {
        rows[i].li.style.setProperty('--mine', r.seat.color);
        rows[i].who(`${i + 1}　${r.seat.name}`);
        rows[i].gap(r.finished ? lapClock(r.finished.time, 3) : i ? gap(field.behind(r, field.order[0])) : t(`第 ${Math.min(rules.laps, r.laps + 1)}/${rules.laps} 圈`, `Lap ${Math.min(rules.laps, r.laps + 1)}/${rules.laps}`));
      });
    },
  };
}

// Who came in how: this race, and the points of all races so far.
export function createResult(stage, seats, rules, tiles) {
  const { field } = stage, node = el('div', 'pt-result'), box = el('section', 'pt-box'), table = el('table');
  const first = field.order[0], quickest = Math.min(...field.order.map((r) => r.best)), several = field.order.some((r) => r.seat.races > 1);
  const head = el('header');
  head.append(el('h1', '', first.finished ? t(`${first.seat.name} 獲勝`, `${first.seat.name} wins`) : t('比賽結束', 'Race over')), el('p', '', t(`${rules.laps} 圈　${field.order.length} 位玩家`, `${laps(rules.laps)}　${field.order.length} players`)));
  const top = el('tr');
  for (const name of ['', t('玩家', 'Player'), t('車款', 'Car'), t('總時間', 'Time'), t('差距', 'Gap'), t('最快圈', 'Best lap'), t('得分', 'Points'), ...(several ? [t('總分', 'Total')] : [])]) top.append(el('th', '', name));
  table.append(top);
  field.order.forEach((r, i) => {
    const row = el('tr'), who = el('td', 'pt-winner', r.seat.name);
    row.style.setProperty('--mine', r.seat.color);
    row.style.animationDelay = `${0.12 + i * 0.09}s`;
    const cell = (value, className = '') => row.append(el('td', className, value));
    cell(r.finished ? String(i + 1) : '–', 'pt-rank');
    row.append(who);
    cell(CARS[r.car].about.name, 'pt-model');
    cell(r.finished ? lapClock(r.finished.time, 3) : t('未完賽', 'Did not finish'));
    cell(!r.finished || !i ? '' : gap(r.finished.time - first.finished.time, 3));
    cell(Number.isFinite(r.best) ? lapClock(r.best, 3) : lapClock(0, 3), r.best === quickest && Number.isFinite(quickest) ? 'is-quickest' : '');
    cell(`+${r.points}`);
    if (several) cell(String(r.seat.points), 'pt-total');
    table.append(row);
  });
  const foot = el('footer', 'pt-foot');
  foot.append(...tiles);
  box.append(head, table, foot);
  node.append(box);
  return { node, first: tiles[0] };
}
