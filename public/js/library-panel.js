// The Library tab: what the packs hold, on shelves with pictures, put into a part made from shapes with a click; and
// the pieces already in it, to change or take away. What goes where is placing.js; the shelves are shelf.js.

import { el, store } from './dom.js';
import { assetOf, fullSettings } from './library/index.js';
import { addThing, changePiece, figureHeight, goesWith, piecesIn, placesFor, removePiece } from './library/placing.js';
import { SHELVES, THINGS, found, pictureOf, thingLike } from './library/shelf.js';

const title = (s) => { const t = s.replace(/_/g, ' '); return t[0].toUpperCase() + t.slice(1); };
// The settings a person reaches for first; the others wait under "More".
const FIRST = {
  'people/body': ['pose', 'height', 'figure', 'build', 'folk', 'age', 'left_arm', 'right_arm'],
  'people/head': ['expression', 'years', 'figure', 'eyes', 'nose', 'mouth', 'ears', 'jaw'],
  'people/clothes': ['wear', 'folds'], 'people/headwear': ['style', 'room'], 'people/hair': ['style', 'length', 'volume', 'parting'],
};
const picture = (t, size) => el('img', { src: t ? pictureOf(t) : '', alt: '', width: size, height: size, loading: 'lazy', onerror: (e) => { e.target.style.visibility = 'hidden'; } });

// build(): the open recipe, or null; apply(recipe): put it in its place; start(): make a new project to build in;
// ask(question, yes): a promise of true or false; tell(text): a passing message.
export function libraryPanel(root, { build, apply, start, ask, tell, picked }) {
  let view = { name: 'shelves' }, shelf = store.get('xefab.shelf', SHELVES[0].name), search = '', timer = 0;

  const body = el('div', { class: 'lib-body' });
  const tabs = el('div', { class: 'seg lib-tabs', role: 'group', 'aria-label': 'Library' });
  root.append(tabs, body);

  function go(next) { view = next; draw(); root.scrollTop = 0; }
  function draw() {
    const now = build(), pieces = now ? piecesIn(now) : [];
    tabs.replaceChildren(
      el('button', { type: 'button', 'aria-pressed': String(view.name === 'shelves' || view.name === 'thing'), onclick: () => go({ name: 'shelves' }) }, 'Shelves'),
      el('button', { type: 'button', 'aria-pressed': String(view.name === 'pieces' || view.name === 'piece'), onclick: () => go({ name: 'pieces' }) }, `In this build${pieces.length ? ` (${pieces.length})` : ''}`));
    if (view.name === 'piece' && !pieces.some((q) => q.name === view.piece)) view = { name: 'pieces' };
    body.replaceChildren(...{ shelves: shelves, thing: thingPage, pieces: () => piecesPage(pieces), piece: () => piecePage(pieces.find((q) => q.name === view.piece)) }[view.name]());
  }
  const back = (text, to) => el('button', { type: 'button', class: 'lib-back', onclick: () => go(to) }, '‹ ' + text);
  const noBuild = () => el('div', { class: 'lib-none' }, el('p', { class: 'muted' }, 'Library pieces go into a part made from shapes. This project isn’t one.'), el('button', { type: 'button', class: 'button primary', onclick: start }, 'New part made from shapes…'));

  // ---- The shelves ----
  function shelves() {
    const grid = el('div', { class: 'lib-grid' }), count = el('p', { class: 'muted small', 'aria-live': 'polite' });
    const fill = () => {
      const list = search ? found(search) : THINGS.filter((t) => t.shelf === shelf);
      grid.replaceChildren(...list.map((t) => el('div', { class: 'lib-card' },
        el('button', { type: 'button', class: 'lib-open', title: t.about ? `${t.name}: ${t.about}` : t.name, onclick: () => go({ name: 'thing', thing: t }) }, picture(t, 160), el('span', {}, t.name)),
        build() ? el('button', { type: 'button', class: 'lib-quick', title: `Add: ${t.name}`, 'aria-label': `Add ${t.name}`, onclick: () => add(t) }, '+') : null)));
      count.textContent = search ? (list.length ? `${list.length} found` : 'Nothing on the shelves by that name. The assistant can make it from shapes.') : '';
      count.hidden = !count.textContent;
      pick.disabled = !!search;
    };
    const pick = el('select', { class: 'select', 'aria-label': 'Shelf', onchange: (e) => { shelf = e.target.value; store.set('xefab.shelf', shelf); fill(); } },
      ...[...new Set(SHELVES.map((s) => s.group))].map((g) => el('optgroup', { label: g }, ...SHELVES.filter((s) => s.group === g).map((s) => el('option', { value: s.name, selected: s.name === shelf }, s.name)))));
    if (!SHELVES.some((s) => s.name === shelf)) shelf = SHELVES[0].name;
    const box = el('input', { type: 'search', class: 'input', placeholder: `Search ${THINGS.length} things`, 'aria-label': 'Search the library', value: search, oninput: (e) => { search = e.target.value.trim(); fill(); } });
    fill();
    return [build() ? null : noBuild(), el('div', { class: 'lib-find' }, box, pick), count, grid].filter(Boolean);
  }

  // ---- One thing, before it's added ----
  function thingPage() {
    const t = view.thing, a = assetOf(t.asset), now = build(), set = {}; let color = t.color, place = null;
    const places = now ? placesFor(now, t) : [], out = [back(search ? 'Search' : t.shelf, { name: 'shelves' }), el('div', { class: 'lib-hero' }, picture(t, 320)), el('h2', {}, t.name)];
    if (t.about) out.push(el('p', { class: 'muted' }, title(t.about) + '.'));
    if (!now) return [...out, noBuild()];
    if (a.of && !places.length) out.push(el('p', { class: 'note small' }, `There is nobody here to wear it yet: a person is added with it.`));
    if (t.cuts && !places.length) return [...out, el('p', { class: 'note small' }, 'It cuts into a part, and there is none here yet.')];
    if (places.length > 1 || (places.length && !a.of && !t.under)) { place = places[0].value; out.push(field(a.of ? 'Worn by' : t.cuts ? 'Cut into' : 'Goes', el('select', { class: 'select', onchange: (e) => { place = e.target.value; } }, ...places.map((p) => el('option', { value: p.value }, p.text))))); }
    if (!t.cuts) out.push(field(t.person ? 'Skin colour' : 'Colour', el('input', { type: 'color', class: 'swatch wide', value: color, oninput: (e) => { color = e.target.value; } })));
    const shown = settingsForm(a, { ...t.set }, (k, v) => { if (v === null) delete set[k]; else set[k] = v; }, Object.keys(t.set).filter((k) => k !== 'pose'), figureHeight(now));
    out.push(el('button', { type: 'button', class: 'button primary lib-add', onclick: () => add(t, { place, set, color }) }, 'Add'), ...shown);
    return out;
  }
  function add(t, options = {}) {
    const now = build(); if (!now) return;
    const made = addThing(now, t, options);
    if (!made.name) { tell(`Not added: ${made.also[0]}.`); return; }
    apply(made.build); // (the recipe has it at once; the view follows when it's drawn)
    tell(`${t.name} added${made.also.length ? ` (${made.also.join(', ')})` : ''}.`);
    draw();
  }

  // ---- What's in the recipe ----
  function piecesPage(pieces) {
    const now = build();
    if (!now) return [noBuild()];
    if (!pieces.length) return [el('p', { class: 'muted' }, 'No library pieces in it yet: pick some from the shelves.')];
    return now.parts.map((p, i) => [p, pieces.filter((q) => q.index === i)]).filter(([, list]) => list.length).map(([p, list]) => el('div', { class: 'lib-part' },
      ...list.map((q) => {
        const like = thingLike(q.asset, q.set);
        return el('div', { class: 'lib-piece' }, el('button', { type: 'button', class: 'lib-open row', title: 'Change it', onclick: () => { picked?.(q.index); go({ name: 'piece', piece: q.name }); } }, picture(like, 40),
          el('span', {}, el('strong', {}, list.length > 1 || p.name !== q.name ? `${p.name}: ${q.name}` : p.name), el('span', { class: 'muted small' }, assetOf(q.asset)?.name || q.asset, whereIs(q)))),
        el('button', { type: 'button', class: 'button small', 'aria-label': `Remove ${q.name}`, title: 'Take it out', onclick: () => drop(q) }, 'Remove'));
      })));
  }
  // Whose it is, by the name of the part they're in: "Elf", not "Body 2".
  const whose = (name) => { const now = build(), q = now && piecesIn(now).find((x) => x.name.toLowerCase() === name.toLowerCase()); return q ? q.part : name; };
  const whereIs = (q) => (q.of ? `, on ${whose(q.of)}` : q.on ? `, ${q.on.split('/')[1]} of ${whose(q.on.split('/')[0])}` : '');
  async function drop(q) {
    const now = build(), too = ['people/body', 'people/head'].includes(q.asset) ? goesWith(now, q.name) : [];
    if (too.length && !await ask(`Remove “${q.name}”? What's on it goes too: ${too.join(', ')}.`, 'Remove')) return;
    apply(removePiece(now, q.name));
    go({ name: 'pieces' });
  }
  // One piece that's in it: every setting, changed as it's touched.
  function piecePage(q) {
    const now = build(), a = assetOf(q.asset), like = thingLike(q.asset, q.set), later = (change) => { clearTimeout(timer); timer = setTimeout(async () => { const b = build(); if (b && piecesIn(b).some((x) => x.name === q.name)) await apply(changePiece(b, q.name, change()), `piece ${q.name}`); }, 350); };
    const changed = {}; let moved = {};
    const places = a.of || q.asset === 'people/head' ? [] : placesFor(now, like || { asset: q.asset }).filter((p) => !p.value.startsWith(q.name + '/'));
    const at = q.at || [0, 0, 0], turn = q.turn || [0, 0, 0], three = (label, list, unit, on) => el('div', { class: 'lib-three' }, el('span', { class: 'label' }, `${label} (${unit})`), ...['x', 'y', 'z'].map((axis, i) => el('input', { type: 'number', class: 'input', step: unit === 'mm' ? 0.5 : 5, value: String(list[i]), 'aria-label': `${label}, ${axis}`, title: axis, oninput: (e) => { const v = Number(e.target.value); if (Number.isFinite(v)) { list[i] = v; on([...list]); } } })));
    return [back('In this build', { name: 'pieces' }), el('div', { class: 'row lib-head' }, picture(like, 72), el('div', {}, el('h2', {}, q.part === q.name ? q.name : `${q.part}: ${q.name}`), el('span', { class: 'muted small' }, ((a.name === q.name ? '' : a.name) + whereIs(q)).replace(/^, /, ''))), el('span', { class: 'spacer' }), el('button', { type: 'button', class: 'button small', onclick: () => drop(q) }, 'Remove')),
      places.length > 1 ? field('Goes', el('select', { class: 'select', onchange: (e) => later(() => ({ set: changed, ...moved, on: e.target.value })) }, ...places.map((p) => el('option', { value: p.value, selected: p.value === (q.on || '') }, p.text)))) : null,
      ...settingsForm(a, q.set, (k, v) => { changed[k] = v; later(() => ({ set: changed, ...moved })); }, [], null),
      a.of ? null : el('details', { class: 'lib-more' }, el('summary', {}, 'Move and turn it'), three('Moved', [...at], 'mm', (v) => { moved = { ...moved, at: v }; later(() => ({ set: changed, ...moved })); }), three('Turned', [...turn], '°', (v) => { moved = { ...moved, turn: v }; later(() => ({ set: changed, ...moved })); }))].filter(Boolean);
  }

  // ---- Settings, from what an asset says of its own ----
  const field = (label, input, hint = '') => el('label', { class: 'field' }, el('span', { class: 'label', title: hint }, label), input);
  // said: what it's set to; change(key, value | null for the usual); without: settings not shown; tall: a new person's usual height.
  function settingsForm(a, said, change, without = [], tall = null) {
    const full = fullSettings(a, said), first = FIRST[a.key] || Object.keys(a.settings).slice(0, 5), one = ([k, s]) => {
      const hint = s.about || '', now = said[k];
      if (s.choice) {
        const names = Object.keys(s.choice), mix = typeof now === 'string' && !names.some((n) => n.toLowerCase() === now.toLowerCase());
        return field(title(k), el('select', { class: 'select', onchange: (e) => change(k, e.target.value === '' ? null : e.target.value) },
          s.default === null || !names.includes(s.default) ? el('option', { value: '' }, s.default === null ? 'As usual' : 'Mixed') : null, mix ? el('option', { value: now, selected: true }, now) : null,
          ...names.map((n) => el('option', { value: n, selected: !mix && (now ?? s.default) !== null && n.toLowerCase() === String(now ?? s.default).toLowerCase() }, title(n)))), hint);
      }
      if (s.flag) return el('label', { class: 'check lib-check', title: hint }, el('input', { type: 'checkbox', checked: !!full[k], onchange: (e) => change(k, e.target.checked) }), ' ' + title(k));
      if (s.list) return el('fieldset', { class: 'lib-list' }, el('legend', { class: 'label' }, title(k)), ...s.list.map((n) => el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: (full[k] || []).includes(n), onchange: (e) => { const all = [...e.target.closest('fieldset').querySelectorAll('input:checked')].map((x) => x.value); change(k, all); }, value: n }), ' ' + title(n))));
      if (s.number) {
        const [lo, hi] = s.number, value = now ?? s.default ?? (k === 'height' ? tall : null), step = hi - lo <= 3 ? 0.05 : hi - lo <= 12 ? 0.1 : 1, slide = hi - lo <= 120 && value !== null;
        const box = el('input', { type: 'number', class: 'input', min: lo, max: hi, step, value: value === null ? '' : String(value), placeholder: 'usual', 'aria-label': title(k), onchange: (e) => { const v = e.target.value === '' ? null : Math.min(hi, Math.max(lo, Number(e.target.value))); if (v !== null) e.target.value = v; if (bar && v !== null) bar.value = v; change(k, v); } });
        const bar = slide ? el('input', { type: 'range', min: lo, max: hi, step, value: String(value), tabindex: '-1', 'aria-hidden': 'true', oninput: (e) => { box.value = e.target.value; }, onchange: (e) => change(k, Number(e.target.value)) }) : null;
        return field(title(k) + (s.unit ? ` (${s.unit})` : ''), el('span', { class: 'lib-number' }, bar, box), hint);
      }
      if (s.amounts) return el('details', { class: 'lib-more' }, el('summary', { title: hint }, title(k)), ...Object.keys(s.amounts).map((n) => { const all = { ...(now || {}) }; return field(title(n), el('input', { type: 'range', min: -1, max: 1, step: 0.05, value: String(all[n] || 0), onchange: (e) => { const v = { ...(changedAmounts[k] ||= { ...all }), [n]: Number(e.target.value) }; if (!v[n]) delete v[n]; changedAmounts[k] = v; change(k, Object.keys(v).length ? v : null); } })); }));
      return null;
    };
    const changedAmounts = {}, list = Object.entries(a.settings).filter(([k]) => !without.includes(k)), sort = first.map((k) => list.find(([q]) => q === k)).filter(Boolean), rest = list.filter(([k]) => !first.includes(k));
    return [el('div', { class: 'lib-settings' }, ...sort.map(one).filter(Boolean)), rest.length ? el('details', { class: 'lib-more' }, el('summary', {}, 'More settings'), el('div', { class: 'lib-settings' }, ...rest.map(one).filter(Boolean))) : null].filter(Boolean);
  }

  draw();
  return {
    // The recipe changed elsewhere (or another project is open). A piece being changed here keeps its page as it is.
    refresh(other = false) { if (other) { view = { name: 'shelves' }; draw(); } else if (view.name === 'pieces' || view.name === 'shelves') draw(); else if (view.name === 'piece' && !(build() && piecesIn(build()).some((q) => q.name === view.piece))) go({ name: 'pieces' }); },
    // Show the piece with this name.
    show(name) { go({ name: 'piece', piece: name }); },
  };
}
