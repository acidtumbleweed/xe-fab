// The parts of a model project (an STL's bodies, a 3MF's objects, an OBJ's groups, a zip's files, a STEP's shapes):
// each with its colour, name, size and volume; shown or hidden, "only this", renamed, and exported on its own.
// What the person changes is kept with the project as `parts` ([{name?, color?, hidden?}] by place in the file).

import { el } from './dom.js';

// Colours for parts the file gives none: distinct, and readable on the dark background.
const PALETTE = ['#5a9bdc', '#e8964a', '#6cc070', '#d06aa8', '#e3c44f', '#59c3c3', '#a98be0', '#e06b6b', '#9bb06b', '#c89670'];
export const paletteColor = (i) => PALETTE[i % PALETTE.length];

// footer: an element shown under the list (the model's edits). onSelect(i | -1): a part picked in the list (the view
// selects it); onHighlight(i | -1): the pointer over a part's row.
export function partsPanel(root, { onChange, onHighlight, onSelect, onExport, footer }) {
  let parts = [];    // [{name, color (from the file or null), size: [x, y, z], volume, triangles}]
  let settings = []; // [{name?, color?, hidden?}]
  let selected = -1;

  const setting = (i) => (settings[i] = settings[i] || {});
  const nameOf = (i) => settings[i]?.name || parts[i].name;
  const colorOf = (i) => settings[i]?.color || parts[i].color || paletteColor(i);
  const hidden = (i) => Boolean(settings[i]?.hidden);

  function changed() {
    onChange(settings.map((s) => ({ ...s })));
  }

  function draw() {
    root.replaceChildren();
    if (!parts.length) return;
    const shown = parts.filter((_, i) => !hidden(i)).length;
    root.append(el('div', { class: 'row parts-head' },
      el('span', { class: 'muted' }, `${parts.length} ${parts.length === 1 ? 'part' : 'parts'}${shown < parts.length ? `, ${shown} shown` : ''}`),
      el('span', { class: 'spacer' }),
      el('button', { type: 'button', class: 'button small', onclick: () => { parts.forEach((_, i) => delete setting(i).hidden); changed(); draw(); } }, 'Show all'),
      el('button', { type: 'button', class: 'button small', onclick: () => { parts.forEach((_, i) => { setting(i).hidden = true; }); changed(); draw(); } }, 'Hide all')));

    const list = el('ul', { class: 'parts' });
    parts.forEach((part, i) => {
      const color = el('input', { type: 'color', class: 'swatch', value: colorOf(i), title: 'Colour in the view (and in 3MF exports)', 'aria-label': 'Colour of ' + nameOf(i),
        oninput: (e) => { setting(i).color = e.target.value; changed(); } });
      const name = el('input', { class: 'input part-name', value: nameOf(i), maxlength: '120', 'aria-label': 'Name of part ' + (i + 1),
        onfocus: () => select(i),
        onchange: (e) => {
          const v = e.target.value.trim();
          if (v && v !== part.name) setting(i).name = v; else delete setting(i).name;
          e.target.value = nameOf(i);
          changed();
        } });
      const show = el('input', { type: 'checkbox', checked: !hidden(i), title: 'Show this part', 'aria-label': 'Show ' + nameOf(i),
        onchange: (e) => { if (e.target.checked) delete setting(i).hidden; else setting(i).hidden = true; changed(); draw(); } });
      list.append(el('li', { class: 'part' + (hidden(i) ? ' off' : '') + (i === selected ? ' on' : ''), onmouseenter: () => onHighlight(i), onmouseleave: () => onHighlight(-1),
        onclick: (e) => { if (e.target === e.currentTarget || e.target.classList.contains('part-info')) select(i === selected ? -1 : i); } },
        el('div', { class: 'row' }, show, color, name,
          el('button', { type: 'button', class: 'button small', title: 'Show only this part', onclick: () => { parts.forEach((_, k) => { if (k === i) delete setting(k).hidden; else setting(k).hidden = true; }); changed(); draw(); } }, 'Only')),
        el('div', { class: 'row part-info muted small' },
          `${part.size.map((n) => n.toFixed(1)).join(' × ')} mm · ${(part.volume / 1000).toFixed(2)} cm³`,
          el('span', { class: 'spacer' }),
          el('button', { type: 'button', class: 'button small', title: 'Save this part alone as STL', onclick: () => onExport(i, 'stl') }, 'STL'),
          el('button', { type: 'button', class: 'button small', title: 'Save this part alone as 3MF', onclick: () => onExport(i, '3mf') }, '3MF'))));
    });
    root.append(list);
    if (footer) root.append(footer);
  }

  function select(i, quiet = false) {
    if (selected === i) return;
    selected = i;
    for (const [k, li] of [...root.querySelectorAll('.part')].entries()) {
      li.classList.toggle('on', k === i);
      if (k === i && quiet) li.scrollIntoView({ block: 'nearest' });
    }
    if (!quiet) onSelect(i);
  }

  return {
    set(list, saved) {
      parts = list;
      settings = list.map((_, i) => ({ ...((saved || [])[i] || {}) }));
      if (selected >= list.length) selected = -1;
      draw();
    },
    // The view picked a part (or none): shown in the list.
    select: (i) => select(i, true),
    selected: () => selected,
    clear() { parts = []; settings = []; selected = -1; root.replaceChildren(); },
    nameOf, colorOf, hidden,
    count: () => parts.length,
  };
}
