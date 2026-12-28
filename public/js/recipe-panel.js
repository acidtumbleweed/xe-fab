// The recipe of a part made here (sculpt.js): its parts and their shapes listed, how fine the mesh is, what checking
// it changed, and the recipe itself as JSON to copy or edit (the same JSON the assistant reads and writes).

import { el } from './dom.js';
import { assetOf } from './library/index.js';

const OPS = { cut: 'cut away', intersect: 'kept only where it overlaps' };

export function recipePanel({ onChange }) {
  const root = el('section', { class: 'edits recipe' });
  const state = el('span', { class: 'muted small', 'aria-live': 'polite' });
  let build = null;

  // A piece of the library: what it is, and what was chosen for it ("Hat: wide hat", "Clothes: shirt, belt").
  function ofLibrary(n) {
    const asset = assetOf(n.asset), said = Object.entries(n.set || {}).filter(([k]) => ['style', 'pose', 'wear', 'ground'].includes(k)).map(([, v]) => (Array.isArray(v) ? v.join(', ') : typeof v === 'string' ? v : Object.keys(v || {}).join(' and ')));
    return (asset?.name || n.asset) + (said.length ? ': ' + said.join('; ') : '');
  }

  function line(n) {
    const bits = [n.shape === 'asset' ? ofLibrary(n) : n.shape];
    if (n.op) bits.push(OPS[n.op]);
    if (n.blend) bits.push(`blended ${n.blend} mm`);
    if (n.mirror) bits.push(`mirrored in ${n.mirror}`);
    if (n.repeat) bits.push(Array.isArray(n.repeat.count) ? `× ${n.repeat.count.join(' × ')}` : `× ${n.repeat.count} round ${n.repeat.around}`);
    return el('li', {}, el('span', {}, n.name), ' ', el('span', { class: 'muted small' }, bits.join(', ')),
      n.shape === 'group' ? el('ul', { class: 'recipe-shapes' }, ...n.shapes.map(line)) : null);
  }

  function draw(problems) {
    const detail = el('select', { class: 'select small', 'aria-label': 'How fine the mesh is', title: 'How fine the mesh is when exported (the view shows a coarse first look before it). Finer keeps small details: text, faces, thin parts.',
      onchange: (e) => onChange({ ...build, detail: e.target.value }) },
      ...[['draft', 'Draft mesh'], ['normal', 'Normal mesh'], ['fine', 'Fine mesh']].map(([v, t]) => el('option', { value: v, selected: build.detail === v }, t)));
    const area = el('textarea', { class: 'input mono small', rows: '14', spellcheck: 'false', 'aria-label': 'The recipe as JSON' });
    area.value = JSON.stringify(build, null, 2);
    const msg = el('p', { class: 'muted small' });
    root.replaceChildren(
      el('h3', {}, 'Made from shapes'),
      el('div', { class: 'row' }, detail, el('span', { class: 'spacer' }), state),
      ...problems.map((p) => el('p', { class: 'note small' }, p)),
      ...build.parts.map((p) => el('div', { class: 'recipe-part' }, el('strong', {}, p.name), el('ul', { class: 'recipe-shapes' }, ...p.shapes.map(line)))),
      el('details', {}, el('summary', { class: 'small' }, 'Recipe as JSON'),
        area,
        el('div', { class: 'row' }, msg, el('span', { class: 'spacer' }), el('button', { type: 'button', class: 'button small primary', onclick: () => {
          let parsed;
          try { parsed = JSON.parse(area.value); } catch (err) { msg.textContent = 'Not valid JSON: ' + err.message; return; }
          msg.textContent = '';
          onChange(parsed);
        } }, 'Apply'))));
  }

  return {
    root,
    set(next, problems = []) { build = next; draw(problems); },
    busy(text) { state.textContent = text || ''; },
  };
}
