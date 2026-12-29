// What menus are made of: a tile that does something, and a row that chooses one of a few.
// Both carry their behaviour as hd... functions, so that keyboard, gamepad and phone can
// work them as well as the mouse; see step() and confirm() in menus.js.
import { t } from '../core/lang.js';
import { el } from './dom.js';

// cue(kind): the sound of it. focus(node), describe(node): the page's own.
export function createControls({ cue, focus, describe = () => {} }) {
  function button(label, run, className = '') {
    const node = el('button', `hd-tile ${className}`);
    node.type = 'button';
    node.append(el('b', '', label));
    // Called straight from the key or click, which full screen depends on.
    const act = () => { cue('select'); run(); };
    node.addEventListener('click', () => { focus(node); act(); });
    node.hdRun = act;
    return node;
  }

  // One focus stop per setting: left and right change it, the mouse hits the parts.
  function choice(label, options, get, set, { swatches = false, help } = {}) {
    const node = el('div', 'hd-row');
    node.tabIndex = 0;
    node.setAttribute('role', 'group');
    const group = el('div', swatches ? 'hd-swatches' : options.length > 3 ? 'hd-seg is-many' : 'hd-seg');
    const value = el('span', 'hd-value');
    const parts = options.map(([id, name]) => {
      const part = el('button', '');
      part.type = 'button';
      part.tabIndex = -1;
      part.setAttribute('aria-label', name);
      if (swatches) part.style.background = id;
      else part.append(el('span', '', name));
      part.addEventListener('click', () => { cue('select'); set(id); paint(); focus(node); describe(node); });
      group.append(part);
      return part;
    });
    const current = () => options.find(([id]) => id === get()) ?? options[0];
    const paint = () => {
      const [now, chosen] = current();
      options.forEach(([id], i) => parts[i].setAttribute('aria-pressed', String(id === now)));
      if (swatches) value.textContent = chosen;
      node.setAttribute('aria-label', label + t('：', ': ') + chosen);
    };
    node.hdStep = (dir, wrap) => {
      let i = options.indexOf(current());
      i = wrap ? (i + dir + options.length) % options.length : Math.min(Math.max(i + dir, 0), options.length - 1);
      if (options[i][0] !== get()) cue('move');
      set(options[i][0]);
      paint();
      describe(node);
    };
    node.hdRun = () => node.hdStep(1, true);
    node.hdHelp = () => {
      const [id, name] = current();
      return [label + t('：', ': ') + name, help?.(id) ?? ''];
    };
    node.append(el('span', 'hd-label', label), group);
    node.hdSync = () => { paint(); if (node === document.activeElement) describe(node); };
    if (swatches) node.append(value);
    paint();
    return node;
  }

  return { button, choice };
}
