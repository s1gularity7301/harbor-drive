// What the drive is worth while it happens: the skill chain below the lap time, the
// challenge at the top centre, and the rewind. All three stay away until needed.
import { el, slot } from './dom.js';
import { KINDS, UNITS } from '../stunts/list.js';

const number = new Intl.NumberFormat('zh-TW');
const shown = (stunt, value) => (stunt.kind === 'drift' ? number.format(Math.round(value)) : String(Math.round(value)));

// Three stars; the ones won are filled.
export function starRow(count, className = 'hd-stars') {
  const row = el('span', className);
  row.setAttribute('role', 'img');
  const stars = [0, 1, 2].map(() => {
    const star = el('i', '', '★');
    row.append(star);
    return star;
  });
  let now = -1;
  row.set = (n) => {
    if (n === now) return;
    now = n;
    row.setAttribute('aria-label', `${n} 顆星`);
    stars.forEach((star, i) => star.classList.toggle('is-won', i < n));
  };
  row.set(count);
  return row;
}

export function createFlow(ctx, root, hud) {
  const text = (parent, className) => {
    const node = el('span', className);
    parent.append(node);
    return node;
  };

  // ---- Skill chain
  const skill = el('section', 'hd-skill');
  skill.setAttribute('aria-label', '技巧連鎖');
  const skillName = slot(text(skill, 'hd-skill-name'));
  const row = el('div', 'hd-skill-row');
  const points = slot(text(row, 'hd-skill-points'));
  const times = slot(text(row, 'hd-skill-times'));
  const fuse = el('div', 'hd-skill-fuse'), burn = el('i');
  fuse.append(burn);
  skill.append(row, fuse);

  // ---- Challenge
  const stunt = el('section', 'hd-stunt');
  stunt.setAttribute('role', 'status');
  const title = slot(text(stunt, 'hd-stunt-title'));
  const middle = el('div', 'hd-stunt-row');
  const value = slot(text(middle, 'hd-stunt-value')), unit = slot(text(middle, 'hd-stunt-unit'));
  const stars = starRow(0);
  const way = el('div', 'hd-stunt-way'), gone = el('i');
  way.append(gone);
  stunt.append(middle, stars, way);
  const note = slot(text(stunt, 'hd-stunt-note'));

  // ---- Rewind
  const back = el('div', 'hd-rewind');
  back.append(el('i', 'hd-rewind-mark'), el('b', '', '倒帶'));
  const left = slot(text(back, 'hd-rewind-left'));
  back.hidden = true;
  const offer = el('div', 'hd-offer');
  offer.append(el('kbd', 'is-kb', 'R'), el('kbd', 'is-pad', 'Y'), el('b', 'is-phone', '手機'), el('span', '', '倒帶'));

  hud.append(skill, stunt, offer);
  root.append(back);

  let skillUntil = 0, stuntUntil = 0, offerUntil = 0, shownPoints = 0, lit = '', phase = '', burnt = -1, went = -1, near = null, nearSince = 0;
  const showSkill = (mode) => {
    if (mode === lit) return;
    lit = mode;
    skill.className = `hd-skill${mode ? ` is-on ${mode}` : ''}`;
  };
  const showStunt = (mode) => {
    if (mode === phase) return;
    phase = mode;
    stunt.className = `hd-stunt${mode ? ` is-on is-${mode}` : ''}`;
  };
  const target = (one, best) => {
    const next = one.stars.find((least) => best < least);
    return next ? `下一顆星 ${shown(one, next)} ${UNITS[one.kind]}` : '三星達成';
  };

  const off = [
    ctx.bus.on('chain', ({ points: sum, lost, best }) => {
      points(number.format(sum));
      times('');
      skillName(lost ? '連鎖中斷' : best && sum >= 1000 ? '最佳連鎖' : '技巧入帳');
      showSkill(lost ? 'is-lost' : 'is-paid');
      skillUntil = performance.now() + (lost ? 1300 : 1900);
      shownPoints = 0;
    }),
    ctx.bus.on('stunt', ({ stunt: one, value: got, stars: won, record, before }) => {
      title(`${KINDS[one.kind]}　${one.name}`);
      value(shown(one, got));
      unit(UNITS[one.kind]);
      stars.set(won);
      note(record && before ? `刷新紀錄　${target(one, got)}` : record ? target(one, got) : `最佳 ${shown(one, one.best)} ${UNITS[one.kind]}`);
      showStunt('done');
      stuntUntil = performance.now() + 4200;
    }),
    ctx.bus.on('impact', ({ impulse, kind }) => {
      if (impulse > 7000 && kind !== 'prop' && kind !== 'ground') offerUntil = performance.now() + 3500;
    }),
    ctx.bus.on('rewind', ({ on }) => {
      back.hidden = !on;
      offerUntil = 0;
    }),
    ctx.bus.on('start', () => {
      skillUntil = stuntUntil = offerUntil = 0;
      showSkill('');
      showStunt('');
    }),
  ];

  return {
    // True while the top centre is taken.
    get busy() { return phase !== ''; },
    update(state, live) {
      const now = performance.now();
      const chain = ctx.modules?.skills?.chain;
      if (chain?.on && live) {
        skillUntil = 0;
        showSkill('is-live');
        skillName(chain.name);
        // The digits run up to the sum instead of jumping.
        shownPoints += Math.max(1, (chain.points - shownPoints) * 0.25);
        if (shownPoints > chain.points) shownPoints = chain.points;
        points(number.format(Math.round(shownPoints / 5) * 5));
        times(chain.times > 1 ? `×${chain.times}` : '');
        const step = Math.round((chain.left / 3.2) * 40);
        if (step !== burnt) burn.style.transform = `scaleX(${(burnt = step) / 40})`;
      } else if (lit && now > skillUntil) showSkill('');

      const stunts = ctx.modules?.stunts?.live;
      if (stunts?.phase === 'run' && live) {
        const one = stunts.stunt;
        stuntUntil = 0;
        title(`${KINDS[one.kind]}　${one.name}`);
        value(shown(one, stunts.value));
        unit(one.kind === 'drift' ? '分' : '平均 km/h');
        stars.set(stunts.stars);
        note('');
        const step = Math.round(stunts.share * 50);
        if (step !== went) gone.style.transform = `scaleX(${(went = step) / 50})`;
        showStunt('run');
      } else if (stuntUntil) {
        if (now > stuntUntil || !live) {
          stuntUntil = 0;
          showStunt('');
        }
      } else if (stunts?.phase === 'near' && live) {
        const one = stunts.stunt;
        if (one !== near) {
          near = one;
          nearSince = now;
          title(`${KINDS[one.kind]}　${one.name}`);
          value('');
          unit('');
          stars.set(one.won);
          note(one.best ? `最佳 ${shown(one, one.best)}　${target(one, one.best)}` : `三星 ${shown(one, one.stars[2])} ${UNITS[one.kind]}`);
        }
        showStunt(now - nearSince < 3600 ? 'near' : '');
      } else {
        near = null;
        showStunt('');
      }

      offer.classList.toggle('is-on', live && now < offerUntil && !state.rewinding);
      if (state.rewinding) left(`${Math.max(0, ctx.modules.vehicle.rewindLeft).toFixed(0)} 秒`);
    },
    dispose() {
      off.forEach((stop) => stop());
      back.remove();
    },
  };
}
