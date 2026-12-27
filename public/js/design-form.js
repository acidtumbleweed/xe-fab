// The Design tab: a form over a design (design.js). Typing changes the design in place and calls onChange; adding or
// removing rows and changing the board draw the form again. The JSON fold shows the design itself, to copy or edit
// (and it is the same JSON an assistant will read and write).

import { BOARDS, EDGES, boardCopy } from './boards.js';
import { FACES, LIDS, VENTS, VENT_PATTERNS, normalize } from './design.js';
import { MARK_MODES, MARK_SHAPES } from './marks.js';
import { el } from './dom.js';

const CASE_FIELDS = [
  ['wall', 'Walls', 'mm', 0.2, 'Thickness of the side walls'],
  ['floor', 'Floor', 'mm', 0.2, 'Thickness of the base\'s floor'],
  ['top', 'Lid', 'mm', 0.2, 'Thickness of the lid\'s plate'],
  ['corner', 'Corners', 'mm', 0.5, 'Radius of the outside corners'],
  ['clearance', 'Gap round the board', 'mm', 0.1, 'Room between the board\'s edges and the walls'],
  ['standoff', 'Standoffs', 'mm', 0.5, 'Height of the posts the board sits on'],
  ['standoffDiameter', 'Standoff width', 'mm', 0.5, 'Diameter of those posts'],
  ['headroom', 'Headroom', 'mm', 0.5, 'Room above the board\'s tallest part'],
  ['portMargin', 'Port margin', 'mm', 0.1, 'Extra room around every port opening'],
];

export function designForm(root, { onChange }) {
  let design = null;

  function changed(redraw = false) {
    if (redraw) draw();
    onChange(design);
  }

  function number(obj, key, opts = {}) {
    return el('input', {
      class: 'input num', type: 'number', step: String(opts.step || 0.1), value: String(obj[key] ?? ''), 'aria-label': opts.label || key,
      title: opts.title, oninput: (e) => {
        const v = e.target.valueAsNumber;
        if (Number.isFinite(v)) { obj[key] = v; changed(); }
      },
    });
  }
  function textInput(obj, key, label) {
    return el('input', { class: 'input', value: obj[key] || '', 'aria-label': label, maxlength: '60', oninput: (e) => { obj[key] = e.target.value; changed(); } });
  }
  function select(obj, key, options, label, redraw = false) {
    const s = el('select', { class: 'select', 'aria-label': label, onchange: (e) => { obj[key] = e.target.value; changed(redraw); } },
      options.map(([value, text]) => el('option', { value }, text)));
    s.value = obj[key];
    return s;
  }
  const remove = (list, i, what) => el('button', { type: 'button', class: 'button small icon', title: 'Remove this ' + what, 'aria-label': 'Remove this ' + what, onclick: () => { list.splice(i, 1); changed(true); } }, '×');
  const section = (title, about, ...body) => el('section', { class: 'group' }, el('h3', {}, title), about ? el('p', { class: 'muted small' }, about) : null, ...body);

  function draw() {
    root.replaceChildren();
    if (!design) return;
    const b = design.board, c = design.case;

    // ---- Board
    const boardSelect = el('select', { class: 'select', 'aria-label': 'Board', onchange: (e) => {
      design.board = boardCopy(e.target.value);
      changed(true);
    } }, Object.entries(BOARDS).map(([key, info]) => el('option', { value: key }, info.name)));
    boardSelect.value = b.key;
    root.append(section('Board', 'Sizes from the maker\'s drawings: measure your own board before you order.',
      el('div', { class: 'row' }, boardSelect),
      el('div', { class: 'grid4' },
        field('Width', number(b, 'width', { label: 'Board width' }), 'mm'),
        field('Depth', number(b, 'depth', { label: 'Board depth' }), 'mm'),
        field('PCB', number(b, 'thickness', { label: 'Board thickness' }), 'mm'),
        field('Tallest part', number(b, 'tall', { label: 'Tallest part', step: 0.5 }), 'mm')),
    ));

    // ---- Ports
    const ports = el('div', { class: 'rows' });
    if (!b.ports.length) ports.append(el('p', { class: 'muted small' }, 'No ports: the walls are closed.'));
    b.ports.forEach((p, i) => {
      ports.append(el('div', { class: 'item' + (p.off ? ' off' : '') },
        el('div', { class: 'row' },
          el('input', { type: 'checkbox', checked: !p.off, title: 'Cut an opening for this port', 'aria-label': 'Opening for ' + p.name, onchange: (e) => { if (e.target.checked) delete p.off; else p.off = true; changed(true); } }),
          textInput(p, 'name', 'Port name'),
          select(p, 'edge', EDGES.map((e) => [e, e]), 'Edge'),
          remove(b.ports, i, 'port')),
        el('div', { class: 'grid4' },
          field('Along', number(p, 'at', { label: 'Position along the edge' }), 'mm', 'From the left end of the front and back edges, from the front end of the left and right edges, to the port\'s centre'),
          field('Width', number(p, 'width', { label: 'Port width' }), 'mm'),
          field('Height', number(p, 'height', { label: 'Port height' }), 'mm'),
          field('Above board', number(p, 'z', { label: 'Port bottom above the board' }), 'mm', 'Negative for parts under the board, such as a microSD slot'))));
    });
    root.append(section('Ports', 'Openings in the walls for the board\'s connectors.', ports,
      el('button', { type: 'button', class: 'button small', onclick: () => { b.ports.push({ name: 'Port ' + (b.ports.length + 1), edge: 'front', at: b.width / 2, width: 10, height: 5, z: 0 }); changed(true); } }, 'Add a port')));

    // ---- Holes
    const holes = el('div', { class: 'rows' });
    if (!b.holes.length) holes.append(el('p', { class: 'muted small' }, 'No mounting holes: the board sits on pads between corner posts.'));
    b.holes.forEach((h, i) => holes.append(el('div', { class: 'row' },
      field('x', number(h, 'x', { label: 'Hole x' }), 'mm'), field('y', number(h, 'y', { label: 'Hole y' }), 'mm'), field('⌀', number(h, 'd', { label: 'Hole diameter' }), 'mm'),
      remove(b.holes, i, 'hole'))));
    root.append(section('Mounting holes', 'Measured from the board\'s left-front corner. Standoffs get pilot holes for self-tapping screws.', holes,
      el('button', { type: 'button', class: 'button small', onclick: () => { b.holes.push({ x: 3.5, y: 3.5, d: 3 }); changed(true); } }, 'Add a hole')));

    // ---- Case
    root.append(section('Case', null,
      el('div', { class: 'grid3' }, CASE_FIELDS.map(([key, label, unit, step, title]) => field(label, number(c, key, { label, step, title }), unit, title))),
      el('div', { class: 'grid3' },
        field('Lid', select(c, 'lid', LIDS.map((l) => [l, l === 'lip' ? 'Push-fit lip' : '4 × M3 screws']), 'Lid', true)),
        c.lid === 'lip' ? field('Lip fit', number(c, 'fit', { label: 'Lip fit', step: 0.05, title: 'Gap per side between the lip and the walls: more for a looser lid' }), 'mm') : null,
        field('Vents', select(c, 'vents', VENTS.map((v) => [v, { none: 'None', top: 'In the lid', sides: 'In the sides', both: 'Lid and sides' }[v]]), 'Vents', true)),
        c.vents !== 'none' ? field('Pattern', select(c, 'ventPattern', VENT_PATTERNS.map((v) => [v, { slots: 'Slots', hex: 'Honeycomb', round: 'Round holes', diamond: 'Diamonds' }[v]]), 'Vent pattern', true)) : null,
        c.vents !== 'none' ? field(c.ventPattern === 'slots' ? 'Slots' : 'Columns', number(c, 'ventSlots', { label: 'Vent count', step: 1 })) : null,
        c.vents !== 'none' ? field(c.ventPattern === 'slots' ? 'Slot width' : 'Hole size', number(c, 'ventWidth', { label: 'Vent size', step: 0.5 }), 'mm') : null),
      el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: c.ears, onchange: (e) => { c.ears = e.target.checked; changed(); } }), ' Mounting ears (screw the case to a wall or a panel)'),
      el('label', { class: 'check' }, el('input', { type: 'checkbox', checked: c.feet, onchange: (e) => { c.feet = e.target.checked; changed(); } }), ' Pockets for stick-on rubber feet (10 mm)')));

    // ---- Cutouts
    const cuts = el('div', { class: 'rows' });
    design.cutouts.forEach((cut, i) => cuts.append(el('div', { class: 'item' },
      el('div', { class: 'row' }, textInput(cut, 'name', 'Opening name'), select(cut, 'face', FACES.map((f) => [f, f]), 'Face'),
        select(cut, 'shape', [['rect', 'Rectangle'], ['circle', 'Round']], 'Shape', true), remove(design.cutouts, i, 'opening')),
      el('div', { class: 'grid4' },
        field('Across', number(cut, 'u', { label: 'Across' }), 'mm', 'From the face\'s centre: to the right as you look at that side (on the top and bottom: along x)'),
        field(cut.face === 'top' || cut.face === 'bottom' ? 'Along y' : 'Height', number(cut, 'v', { label: 'Height' }), 'mm', 'On a side: the centre\'s height above the inside of the floor. On the top and bottom: along y from the centre'),
        field(cut.shape === 'circle' ? '⌀' : 'Width', number(cut, 'width', { label: 'Width' }), 'mm'),
        cut.shape === 'circle' ? null : field('Height', number(cut, 'height', { label: 'Opening height' }), 'mm')))));
    const add = (name, extra) => el('button', { type: 'button', class: 'button small', onclick: () => { design.cutouts.push({ name, u: 0, v: 0, ...extra }); changed(true); } }, name);
    root.append(section('Extra openings', 'Holes for LEDs, buttons, displays, cables and sensors.', cuts,
      el('div', { class: 'row wrap' },
        add('LED', { face: 'top', shape: 'circle', width: 5.2 }),
        add('Button', { face: 'top', shape: 'circle', width: 7 }),
        add('Display window', { face: 'top', shape: 'rect', width: 26, height: 15 }),
        add('Cable', { face: 'back', shape: 'circle', width: 6, v: 6 }),
        add('Opening', { face: 'front', shape: 'rect', width: 10, height: 6, v: 6 }))));

    // ---- Marks
    if (!design.marks) design.marks = [];
    const marks = el('div', { class: 'rows' });
    design.marks.forEach((mk, i) => marks.append(el('div', { class: 'item' },
      el('div', { class: 'row' }, textInput(mk, 'name', 'Mark name'), select(mk, 'face', FACES.map((f) => [f, f]), 'Face'), remove(design.marks, i, 'mark')),
      el('div', { class: 'row' },
        select(mk, 'mode', MARK_MODES.map((m) => [m, { engrave: 'Engraved', raise: 'Raised', cut: 'Cut through' }[m]]), 'Mode'),
        select(mk, 'shape', MARK_SHAPES.map((m) => [m, m === 'text' ? 'Text' : m === 'polygon' ? 'Outline' : m[0].toUpperCase() + m.slice(1)]), 'Shape', true),
        mk.shape === 'text' ? el('input', { class: 'input', value: mk.text || '', maxlength: '40', 'aria-label': 'Text', placeholder: 'Text', oninput: (e) => { mk.text = e.target.value; changed(); } }) : null),
      el('div', { class: 'grid4' },
        field('Across', number(mk, 'u', { label: 'Across' }), 'mm', 'From the face\'s centre, to the right as you look at it'),
        field(mk.face === 'top' || mk.face === 'bottom' ? 'Along y' : 'Height', number(mk, 'v', { label: 'Up' }), 'mm', 'On a side: the centre\'s height above the inside of the floor; on the top and bottom: along y'),
        mk.shape === 'text' ? field('Letters', number(mk, 'height', { label: 'Letter height', step: 0.5 }), 'mm') : field('Width', number(mk, 'width', { label: 'Width' }), 'mm'),
        mk.shape === 'text' ? null : field('Height', number(mk, 'height', { label: 'Mark height' }), 'mm'),
        mk.mode === 'cut' ? null : field(mk.mode === 'raise' ? 'Stands out' : 'Depth', number(mk, 'depth', { label: 'Depth', step: 0.1 }), 'mm'),
        field('Turn', number(mk, 'angle', { label: 'Angle', step: 5 }), '°')),
      mk.repeat ? el('p', { class: 'muted small' }, `Repeated ${mk.repeat.cols} × ${mk.repeat.rows}${mk.repeat.stagger ? ', staggered' : ''} (change it in the JSON below).`) : null)));
    const addMark = (label, extra) => el('button', { type: 'button', class: 'button small', onclick: () => { design.marks.push({ name: label, u: 0, v: 0, angle: 0, ...extra }); changed(true); } }, label);
    root.append(section('Marks', 'Shapes engraved into, raised from or cut through a face: labels, logos, patterns, grilles. The assistant can draw any outline here.', marks,
      el('div', { class: 'row wrap' },
        addMark('Label', { face: 'top', mode: 'engrave', shape: 'text', text: design.board.name.split(' ')[0].toUpperCase(), height: 6, depth: 0.6 }),
        addMark('Star', { face: 'top', mode: 'engrave', shape: 'star', width: 12, height: 12, depth: 0.6 }),
        addMark('Honeycomb grille', { face: 'top', mode: 'cut', shape: 'hex', width: 4, height: 4, angle: 90, repeat: { cols: 6, rows: 4, du: 5, dv: 4.4, stagger: true } }),
        addMark('Badge', { face: 'front', mode: 'raise', shape: 'circle', width: 10, height: 10, v: 8, depth: 0.8 }))));

    // ---- JSON
    const area = el('textarea', { class: 'input code', rows: '14', spellcheck: 'false', 'aria-label': 'The design as JSON' });
    area.value = JSON.stringify(design, null, 2);
    const msg = el('p', { class: 'muted small' });
    root.append(el('details', { class: 'group' }, el('summary', {}, 'Design as JSON'),
      area, msg,
      el('button', { type: 'button', class: 'button small', onclick: () => {
        let parsed;
        try { parsed = JSON.parse(area.value); } catch (err) { msg.textContent = 'Not valid JSON: ' + err.message; return; }
        const { design: d, problems } = normalize(parsed);
        set(d);
        changed();
        msg.textContent = problems.length ? 'Applied, with changes: ' + problems.join(' ') : 'Applied.';
      } }, 'Apply')));
  }

  function set(d) {
    design = d;
    draw();
  }

  return { set, get: () => design };
}

function field(label, input, unit = '', title = '') {
  return el('label', { class: 'field', title: title || undefined }, el('span', { class: 'label' }, label),
    el('span', { class: 'with-unit' }, input, unit ? el('span', { class: 'unit' }, unit) : null));
}
