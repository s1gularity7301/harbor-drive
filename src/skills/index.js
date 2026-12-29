// Skill chains: driving well or boldly earns points, each skill that follows within a few
// seconds raises what the whole chain is worth, and a hard crash loses it.
// Contract: docs/ARCHITECTURE.md, "Skills, challenges and the rewind".
import { mod } from '../core/math.js';
import { t } from '../core/lang.js';

const KEY = 'harbor-drive.skills';
const HOLD = 3.2; // s without a skill, after which the chain is paid out
const MOST = 5; // times
const PER_STEP = 2; // finished skills for one more
const CRASH = 5500; // N s
const DEG = Math.PI / 180;

// Skills that last: points a second while they do, then a name for how far they went.
// ranks: [points, name], the highest one reached counts.
const LASTING = {
  drift: { ranks: [[0, t('甩尾', 'Drift')], [500, t('精彩甩尾', 'Great Drift')], [1200, t('極限甩尾', 'Ultimate Drift')]] },
  speed: { ranks: [[0, t('高速', 'Speed')], [260, t('超高速', 'High Speed')], [700, t('極速狂飆', 'Flat Out')]] },
  wall: { ranks: [[0, t('貼牆疾駛', 'Close Shave')], [220, t('驚險貼牆', 'Daring Shave')]] },
  smoke: { ranks: [[0, t('燒胎', 'Burnout')]] },
};

export function createSkills(ctx) {
  const { bus, track } = ctx;
  let kept = {};
  try {
    kept = JSON.parse(localStorage.getItem(KEY)) ?? {};
  } catch { /* no storage: the points last for this visit */ }
  const record = { total: kept.total || 0, best: kept.best || 0 };

  // What the display shows. points: of the whole chain, before it is multiplied.
  const chain = { on: false, points: 0, times: 1, skills: 0, name: '', gain: 0, left: 0 };
  const lasting = {};
  for (const id in LASTING) lasting[id] = { points: 0, quiet: 0, on: false };

  function touch(name, gain) {
    if (!chain.on) {
      chain.on = true;
      chain.points = chain.skills = 0;
      chain.times = 1;
    }
    chain.name = name;
    chain.gain = gain;
    chain.left = HOLD;
  }
  function finish(name, gain) {
    touch(name, gain);
    chain.skills++;
    chain.times = Math.min(MOST, 1 + Math.floor(chain.skills / PER_STEP));
    bus.emit('skill', { name, points: Math.round(gain) });
  }
  function award(name, points) {
    chain.points = (chain.on ? chain.points : 0) + points;
    const { points: sum } = chain;
    finish(name, points);
    chain.points = sum;
  }
  const rankOf = (id, points) => LASTING[id].ranks.findLast(([from]) => points >= from)[1];

  // `worth`: points a second right now, 0 when it is not happening.
  function last(id, worth, dt, least) {
    const one = lasting[id];
    if (worth > 0) {
      one.quiet = 0;
      one.points += worth * dt;
      if (!one.on && one.points < least) return; // too little yet to be called a skill
      const more = one.on ? worth * dt : one.points;
      one.on = true;
      touch(rankOf(id, one.points), one.points);
      chain.points += more;
    } else if ((one.quiet += dt) > 0.45) {
      if (one.on) finish(rankOf(id, one.points), one.points);
      one.on = false;
      one.points = 0;
    }
  }

  function drop() {
    chain.on = false;
    chain.points = chain.left = 0;
    for (const id in lasting) Object.assign(lasting[id], { on: false, points: 0, quiet: 0 });
  }
  function lose() {
    if (chain.on && chain.points >= 50) bus.emit('chain', { points: Math.round(chain.points) * chain.times, lost: true });
    drop();
  }
  function pay() {
    const points = Math.round(chain.points) * chain.times, best = points > record.best;
    record.total += points;
    if (best) record.best = points;
    try {
      localStorage.setItem(KEY, JSON.stringify(record));
    } catch { /* as above */ }
    bus.emit('chain', { points, skills: chain.skills, times: chain.times, best });
    drop();
  }

  // ---- Bends: where the driving line is slowest, and how fast the line says they may be.
  let bends = [];
  function survey() {
    const { guide } = ctx.modules;
    bends = [];
    if (!guide?.speedAt || !track) return;
    const STEP = 5, n = Math.floor(track.length / STEP), v = Array.from({ length: n }, (_, i) => guide.speedAt(i * STEP));
    for (let i = 0; i < n; i++) {
      if (v[i] > 52 || v[i] > v[mod(i - 1, n)] || v[i] >= v[mod(i + 1, n)]) continue;
      // A real bend: the road is faster by a good bit on both sides of it.
      let before = v[i], after = v[i];
      for (let k = 1; k <= 24; k++) {
        before = Math.max(before, v[mod(i - k, n)]);
        after = Math.max(after, v[mod(i + k, n)]);
      }
      if (Math.min(before, after) > v[i] * 1.07) bends.push({ s: i * STEP, v: v[i] });
    }
  }

  // ---- Distance from the car's flanks to the nearest wall or pole.
  const near = [];
  const REACH = 3.4, HALF = 0.99, LONG = [2.2, 0.8, -0.8, -2.2];
  function gap(state) {
    const colliders = ctx.world?.colliders;
    if (!colliders?.query) return Infinity;
    const { position: p, quaternion: q } = state;
    const fx = 2 * (q.x * q.z + q.w * q.y), fz = 1 - 2 * (q.x * q.x + q.y * q.y);
    colliders.query(p.x, p.z, REACH, near);
    let least = Infinity;
    for (const box of near) {
      if (box.kind === 'person' || box.kind === 'prop' || Math.abs(box.cy - p.y - 0.6) > box.hy + 0.3) continue;
      const c = Math.cos(box.yaw), s = Math.sin(box.yaw);
      for (const along of LONG) {
        for (let side = -1; side <= 1; side += 2) {
          const x = p.x + fx * along + fz * HALF * side - box.cx, z = p.z + fz * along - fx * HALF * side - box.cz;
          const ox = Math.max(0, Math.abs(x * c - z * s) - box.hx), oz = Math.max(0, Math.abs(x * s + z * c) - box.hz);
          least = Math.min(least, Math.hypot(ox, oz));
        }
      }
    }
    return least;
  }

  let was = null, sinceHit = 9, air = 0, close = Infinity, look = 0, section = null, clean = false, hand = 0, scattered = 0;
  const sections = ctx.world?.sections ?? track?.sections ?? [];
  const off = [
    bus.on('ready', survey),
    bus.on('assist', survey),
    bus.on('start', drop),
    bus.on('reset', lose),
    bus.on('rewind', ({ on }) => {
      if (on) drop();
      was = null;
      clean = false;
    }),
    bus.on('impact', ({ impulse, kind, first, speed }) => {
      if (kind === 'prop' || kind === 'cone') {
        if (first && speed > 4) scattered++;
        return;
      }
      if (kind === 'ground') return;
      if (first || impulse > 700) {
        sinceHit = 0;
        clean = false;
      }
      if (impulse > CRASH) lose();
    }),
  ];

  return {
    chain,
    record,
    get bends() { return bends; },
    update(dt, state) {
      if (!state || dt <= 0 || state.rewinding || ctx.modules.race?.counting) return;
      const v = state.speed, fast = Math.abs(v), slide = Math.abs(state.slip);
      sinceHit += dt;

      hand = state.handbrake > 0.3 ? 1.5 : Math.max(0, hand - dt);
      const sliding = !state.airborne && !state.offRoad && v > 7 && slide > 9 * DEG && slide < 100 * DEG;
      last('drift', sliding ? Math.min(45, slide / DEG) * Math.min(45, v) * 0.32 : 0, dt, 60);
      last('speed', v > 55.5 && !state.offRoad ? 40 + (v - 55.5) * 7 : 0, dt, 70);

      if ((look -= dt) <= 0) {
        look = 0.06;
        close = v > 30 && !state.scrape?.level ? gap(state) : Infinity;
      }
      last('wall', close > 0.02 && close < 0.75 && sinceHit > 0.5 ? 60 + (0.75 - close) * 180 : 0, dt, 40);

      const spin = Math.max(state.wheels[2].slipSpeed, state.wheels[3].slipSpeed);
      last('smoke', fast < 5 && spin > 6 && state.throttle > 0.4 ? 70 : 0, dt, 60);

      if (state.airborne) air += dt;
      else {
        if (air > 0.38 && fast > 8) award(air > 0.8 ? t('飛躍', 'Big Air') : t('騰空', 'Airborne'), Math.round(air * 250));
        air = 0;
      }
      if (scattered) {
        award(t('撞飛雜物', 'Wreckage'), 40 * scattered);
        scattered = 0;
      }

      if (track) {
        const s = state.trackS || 0;
        if (was !== null) {
          const move = mod(s - was + track.length / 2, track.length) - track.length / 2;
          if (move > 0 && move < 40 && !state.wrongWay) {
            for (const bend of bends) {
              const into = mod(bend.s - was, track.length);
              if (into >= move || state.offRoad || sinceHit < 2.5) continue;
              const share = v / bend.v;
              if (share >= 1.12) award(t('極限過彎', 'Extreme Corner'), 300);
              else if (share >= 0.98) award(t('完美過彎', 'Perfect Corner'), 200);
              else if (share >= 0.88) award(t('漂亮過彎', 'Clean Corner'), 100);
            }
          }
        }
        was = s;
        const name = sections.find((one) => s >= one.s0 && s < one.s1)?.name ?? section;
        if (name !== section) {
          if (section && clean && fast > 15) award(t('零碰撞路段', 'Clean Section'), 150);
          section = name;
          clean = true;
        }
        if (state.offRoad) clean = false;
      }

      if (chain.on && (chain.left -= dt) <= 0) {
        // What is still going on when time is up has been keeping it alive, so nothing is.
        pay();
      }
    },
    dispose() { off.forEach((stop) => stop()); },
  };
}
