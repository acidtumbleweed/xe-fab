// A model's edits under its parts (Parts tab): each one described, switched off or on, removed; all of them as JSON
// to change by hand. The assistant writes them (model-edits.js has the format); this is where a person sees them.

import { ask, el } from './dom.js';

const AXIS = { '+x': 'right (+x)', '-x': 'left (−x)', '+y': 'back (+y)', '-y': 'front (−y)', '+z': 'top (+z)', '-z': 'bottom (−z)' };

export function editsPanel({ onChange }) {
  const root = el('section', { class: 'edits' });
  let edits = [], notes = [], busy = false, partName = (i) => `part ${i}`;

  function describe(e) {
    if (e.op === 'move') {
      const bits = [];
      if (e.turn) bits.push(`turned ${e.turn.angle}° about ${e.turn.axis}${e.turn.about ? ` through (${e.turn.about.join(', ')})` : ''}`);
      if (e.by.some((n) => n)) bits.push(`moved by (${e.by.map((n) => +n.toFixed(2)).join(', ')})`);
      return 'the whole part ' + bits.join(', then ');
    }
    if (e.op === 'stretch') return e.by > 0 ? `${e.by} mm put in at ${e.axis} = ${e.at}: everything beyond moves on` : `${-e.by} mm taken out from ${e.axis} = ${e.at} to ${+(e.at - e.by).toFixed(3)}: everything beyond moves back`;
    if (e.op === 'square') {
      const [a, b] = { x: ['y', 'z'], y: ['x', 'z'], z: ['x', 'y'] }[e.axis];
      return `the rounded corner along ${e.axis} where ${a} = ${e.at[0]} and ${b} = ${e.at[1]} meet, filled out sharp (${e.from} to ${e.to})`;
    }
    if (e.face) return `${e.op === 'round' ? `radius ${e.size}` : `${e.size} wide`}, all round the rim of the ${AXIS[e.face]} face at ${e.face[1]} = ${e.at}`;
    if (e.op === 'round' || e.op === 'chamfer') {
      const [a, b] = { x: ['y', 'z'], y: ['x', 'z'], z: ['x', 'y'] }[e.axis];
      return `${e.op === 'round' ? `radius ${e.size}` : `${e.size} wide`}, the ${e.corner} edge along ${e.axis} at ${a} = ${e.at[0]}, ${b} = ${e.at[1]} (${e.from} to ${e.to}), open toward ${e.toward}`;
    }
    const size = e.shape === 'text' ? `"${e.text}" ${e.height} mm` : e.shape === 'circle' ? `⌀${e.width}` : `${e.width} × ${e.height}`;
    const where = `(${e.at.map((n) => +n.toFixed(2)).join(', ')})`;
    const what = e.op === 'cut' ? `cut ${e.depth} deep into the ${AXIS[e.facing]} side` : e.go === 'in' ? `filled ${e.depth} in from the ${AXIS[e.facing]} side` : `added ${e.depth} out of the ${AXIS[e.facing]} side`;
    return `${e.shape} ${size}, ${what} at ${where}`;
  }

  function draw() {
    const json = el('textarea', { class: 'input mono small', rows: '8', spellcheck: 'false', 'aria-label': 'Edits as JSON' }, JSON.stringify(edits, null, 1));
    const apply = el('button', { type: 'button', class: 'button small', onclick: () => {
      try {
        const list = JSON.parse(json.value || '[]');
        if (!Array.isArray(list)) throw new Error('The edits are a list: [ … ].');
        onChange(list);
      } catch (err) {
        fold.querySelector('.note')?.remove();
        fold.append(el('p', { class: 'note small' }, err.message));
      }
    } }, 'Apply');
    const fold = el('details', {}, el('summary', { class: 'small' }, 'Edits as JSON'), json, el('div', { class: 'row' }, apply));
    root.replaceChildren(
      el('h3', {}, 'Changes'),
      el('p', { class: 'muted small' }, edits.length
        ? 'Shapes added to or cut from the parts, edges rounded, corners squared, parts stretched and moved, in this order. The file stays as it came; exports carry the changes.'
        : 'None. Ask the assistant to change the model (move a mount, fill a hole, add a boss, move a part, engrave a name), or write edits as JSON.'),
      ...(busy ? [el('p', { class: 'muted small' }, el('span', { class: 'spinner', 'aria-hidden': 'true' }), ' Making the changes…')] : []),
      el('ul', { class: 'edit-list' }, ...edits.map((e, i) => el('li', { class: 'edit' + (e.off ? ' off' : '') },
        el('input', { type: 'checkbox', checked: !e.off, title: 'Make this change (untick to see the part without it)', 'aria-label': 'Make ' + e.name,
          onchange: (ev) => { const list = edits.map((x) => ({ ...x })); if (ev.target.checked) delete list[i].off; else list[i].off = true; onChange(list); } }),
        el('div', { class: 'edit-text' },
          el('strong', {}, e.name), ' ', el('span', { class: 'badge' }, e.op),
          el('div', { class: 'muted small' }, (partName.count > 1 ? partName(e.part) + ': ' : '') + describe(e))),
        el('button', { type: 'button', class: 'button small icon', title: 'Remove this change', 'aria-label': 'Remove ' + e.name, onclick: () => onChange(edits.filter((_, k) => k !== i)) }, '×')))),
      ...notes.map((n) => el('p', { class: 'note small' }, n)),
      el('div', { class: 'row' },
        edits.length ? el('button', { type: 'button', class: 'button small', onclick: async () => { if (await ask('Remove all the changes? The model goes back to the file as it came.', 'Remove all', { danger: true })) onChange([]); } }, 'Remove all') : '',
        el('span', { class: 'spacer' })),
      fold);
  }

  return {
    root,
    // edits: normalized; notes: what normalizing and making them noticed; names: (i) → a part's name, count.
    set(list, found, names, count) {
      edits = list; notes = found;
      if (names) { partName = (i) => names(i); partName.count = count; }
      draw();
    },
    busy(on) { busy = on; draw(); },
  };
}
