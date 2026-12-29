// The start: large numerals on 'countdown', and the keys worth knowing while the
// lights run. The numerals stand to the left of the road, clear of the car and of
// the lights over the grid. Race owns the timing; this only shows it, so a paused
// game simply leaves the current number standing until the next one.
import { el } from './dom.js';

const SEEN = 'harbor-drive.seenKeys2'; // a new number shows the keys again after they change
const KEYS = [
  [['W', '↑'], ['RT'], '油門'], [['S', '↓'], ['LT'], '煞車'], [['A', 'D'], ['左搖桿'], '轉向'],
  [['空白鍵'], ['A'], '手煞車'], [['R'], ['Y'], '倒帶'], [['C'], ['X'], '視角'], [['Esc'], ['Start'], '暫停'],
];

export function createCountdown(root) {
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  const number = el('div', 'hd-count');
  number.setAttribute('role', 'status');
  number.hidden = true;

  const tips = el('div', 'hd-tips');
  const rev = el('p', '', '可以先踩油門');
  const strip = el('ul');
  for (const [kb, pad, name] of KEYS) {
    const item = el('li');
    for (const [device, list] of [['is-kb', kb], ['is-pad', pad]]) {
      const group = el('span', device);
      group.append(...list.map((key) => el('kbd', '', key)));
      item.append(group);
    }
    item.append(name);
    strip.append(item);
  }
  tips.append(rev, strip);
  tips.hidden = true;
  root.append(number, tips);

  let motion = null, revShown = false, tipsTimer = 0, seen = false;
  try {
    seen = !!localStorage.getItem(SEEN);
  } catch { /* no storage: the keys are shown once per visit */ }

  function animate(go) {
    motion?.cancel();
    motion = null;
    if (still?.matches) {
      if (go) motion = number.animate([{ opacity: 1 }, { opacity: 1 }], { duration: 700 });
    } else if (go) {
      motion = number.animate([
        { opacity: 0, transform: 'translate(-50%, -50%) skewX(-9deg) scale(1.5)' },
        { opacity: 1, transform: 'translate(-50%, -50%) skewX(-9deg) scale(1)', offset: 0.16 },
        { opacity: 1, transform: 'translate(-50%, -50%) skewX(-9deg) scale(1.04)', offset: 0.7 },
        { opacity: 0, transform: 'translate(-20%, -50%) skewX(-9deg) scale(1.1)' },
      ], { duration: 750, easing: 'ease-out' });
    } else {
      motion = number.animate([
        { opacity: 0, transform: 'translate(-50%, -50%) skewX(-9deg) scale(1.6)' },
        { opacity: 1, transform: 'translate(-50%, -50%) skewX(-9deg) scale(1)' },
      ], { duration: 110, easing: 'cubic-bezier(.3, .9, .4, 1)' });
    }
    if (go && motion) motion.onfinish = () => { number.hidden = true; };
  }

  // Once per machine, on the first drive; they leave a few seconds after green.
  function showTips(counting) {
    if (seen) return;
    tips.hidden = false;
    rev.hidden = !counting || revShown;
    clearTimeout(tipsTimer);
    if (!counting) tipsTimer = setTimeout(done, 6000);
  }

  function done() {
    clearTimeout(tipsTimer);
    if (tips.hidden) return;
    tips.hidden = true;
    revShown = seen = true;
    try {
      localStorage.setItem(SEEN, '1');
    } catch { /* as above */ }
  }

  return {
    showTips,
    // step 3, 2, 1, then 0 for green; -1 calls it off.
    step(step) {
      if (step < 0) {
        animate(false);
        motion?.cancel();
        number.hidden = true;
        clearTimeout(tipsTimer);
        tips.hidden = true;
        return;
      }
      const go = step === 0;
      number.hidden = false;
      number.textContent = go ? '出發' : String(step);
      number.classList.toggle('is-go', go);
      animate(go);
      if (go) {
        if (!tips.hidden) {
          rev.hidden = true;
          tipsTimer = setTimeout(done, 4000);
        }
        revShown = true;
      } else showTips(true);
    },
    dispose() {
      clearTimeout(tipsTimer);
      motion?.cancel();
    },
  };
}
