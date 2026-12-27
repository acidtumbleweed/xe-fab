// The window around the 3D view: the projects pane and the inspector shown or hidden ([ and ], Tab for both) and
// resized by dragging their edges (both remembered), the keyboard sheet (?), and the status bar's hint.

import { $, el, store } from './dom.js';
import { iconize } from './icons.js';

const LIMITS = { lib: [180, 460, 248], pan: [300, 720, 380] };

export const KEYS = [
  ['Tools'],
  ['Q', 'Select: click a part (Esc: none)'],
  ['W', 'Move the selected part: drag an arrow (one axis), a square (two) or the middle (in the view’s plane)'],
  ['E', 'Turn the selected part: drag a ring'],
  ['B', 'Clay brush: paint material onto a part made from shapes (hold Ctrl to carve)'],
  ['C', 'Carve brush: cut grooves into it'],
  ['M', 'Measure: click two points'],
  ['[ / ]', 'Make the brush smaller / bigger'],
  ['Ctrl while dragging', 'Snap: 1 mm and 15°'],
  ['View'],
  ['Drag', 'Orbit (Alt+drag always orbits, over a part too)'],
  ['Right or middle drag, Shift+drag', 'Pan'],
  ['Wheel', 'Zoom toward the pointer'],
  ['F, double-click', 'Frame the selected part, or everything'],
  ['1 / 3 / 7', 'Front, right, top (Ctrl: back, left, bottom); 0: three-quarter view'],
  ['5 or O', 'Orthographic on or off'],
  ['Z', 'Shaded, wireframe, x-ray'],
  ['G', 'Grid on or off'],
  ['Window'],
  ['Ctrl+[ / Ctrl+]', 'Projects pane, inspector'],
  ['Tab', 'Hide both panes for the most room (again: back)'],
  ['Ctrl+Z, Ctrl+Shift+Z', 'Undo, redo'],
  ['Ctrl+N, Ctrl+O, Ctrl+S, Ctrl+E', 'New, open, save now, export 3MF'],
  ['?', 'This sheet'],
];

export function workspace() {
  const root = $('#workspace');
  iconize();

  const width = (key) => {
    const [lo, hi, usual] = LIMITS[key];
    return Math.max(lo, Math.min(hi, Number(store.get('xefab.' + key, usual)) || usual));
  };
  root.style.setProperty('--lib', width('lib') + 'px');
  root.style.setProperty('--pan', width('pan') + 'px');

  const shown = { library: store.get('xefab.library', '1') === '1', panel: store.get('xefab.panel', '1') === '1' };
  function apply() {
    root.classList.toggle('no-library', !shown.library);
    root.classList.toggle('no-panel', !shown.panel);
    $('#toggle-library').setAttribute('aria-pressed', String(shown.library));
    $('#toggle-panel').setAttribute('aria-pressed', String(shown.panel));
  }
  function toggle(which, on = !shown[which]) {
    shown[which] = on;
    store.set('xefab.' + which, on ? '1' : '0');
    apply();
  }
  let before = null; // the panes as they were before Tab hid both
  function focusMode() {
    if (shown.library || shown.panel) { before = { ...shown }; toggle('library', false); toggle('panel', false); }
    else { toggle('library', before ? before.library : true); toggle('panel', before ? before.panel : true); }
  }
  $('#toggle-library').addEventListener('click', () => toggle('library'));
  $('#toggle-panel').addEventListener('click', () => toggle('panel'));
  apply();

  // Dragging a pane's edge.
  for (const [id, key, side] of [['#resize-library', 'lib', 1], ['#resize-panel', 'pan', -1]]) {
    const bar = $(id);
    const set = (w) => {
      const [lo, hi] = LIMITS[key];
      w = Math.round(Math.max(lo, Math.min(hi, w)));
      root.style.setProperty('--' + key, w + 'px');
      store.set('xefab.' + key, w);
    };
    bar.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      bar.setPointerCapture(e.pointerId);
      bar.classList.add('dragging');
      const x0 = e.clientX, w0 = parseFloat(getComputedStyle(root).getPropertyValue('--' + key));
      const move = (m) => set(w0 + (m.clientX - x0) * side);
      const up = () => { bar.classList.remove('dragging'); bar.removeEventListener('pointermove', move); bar.removeEventListener('pointerup', up); };
      bar.addEventListener('pointermove', move);
      bar.addEventListener('pointerup', up);
    });
    bar.addEventListener('dblclick', () => set(LIMITS[key][2]));
    bar.addEventListener('keydown', (e) => {
      const w = parseFloat(getComputedStyle(root).getPropertyValue('--' + key));
      if (e.key === 'ArrowLeft') set(w - 16 * side);
      if (e.key === 'ArrowRight') set(w + 16 * side);
    });
  }

  // The keyboard sheet.
  const keys = $('#help-keys');
  for (const [k, what] of KEYS) {
    if (what === undefined) keys.append(el('h4', {}, k));
    else keys.append(el('span', { class: 'k' }, ...k.split(', ').flatMap((part, i) => [i ? ', ' : '', ...part.split(' / ').flatMap((x, j) => [j ? ' / ' : '', el('kbd', {}, x)])])), el('span', {}, what));
  }
  const help = (on) => { $('#help-sheet').hidden = !on; if (on) $('#help-close').focus(); };
  $('#help').addEventListener('click', () => help(true));
  $('#help-close').addEventListener('click', () => help(false));
  $('#help-sheet').addEventListener('click', (e) => { if (e.target.id === 'help-sheet') help(false); });
  $('#help-sheet').addEventListener('keydown', (e) => { if (e.key === 'Escape') help(false); });

  return {
    toggle, focusMode, help,
    hint(text) { $('#status-hint').textContent = text || ''; },
    status(id, text) { const n = $('#status-' + id); if (n) n.textContent = text || ''; },
  };
}
