// The Order tab: where a project stands (draft → ready → ordered → received) and what was ordered from whom.
// The estimate is the parts' solid volume and its weight in each material; services price by volume or weight,
// and a print with infill weighs less.

import { el } from './dom.js';

export const STATUSES = [['draft', 'Draft'], ['ready', 'Ready to order'], ['ordered', 'Ordered'], ['received', 'Received'], ['archived', 'Archived']];

// g/cm³ of the solid material.
export const MATERIALS = [
  ['PLA', 1.24], ['PETG', 1.27], ['ABS', 1.04], ['ASA', 1.07], ['TPU', 1.21],
  ['Resin (SLA)', 1.15], ['Nylon PA12 (MJF/SLS)', 1.01], ['Aluminium (CNC)', 2.7],
];

// Print services people often use for small parts (suggestions only: type any).
export const SERVICES = ['JLC3DP', 'PCBWay', 'Craftcloud', 'Xometry', 'Shapeways', 'Treatstock', 'A local print shop', 'My own printer'];

export function orderForm(root, { onChange, onCopy }) {
  let project = null;
  let volume = 0;

  function changed(part) {
    onChange(part);
  }

  function input(key, props = {}) {
    return el('input', { class: 'input', value: project.order[key] ?? '', ...props, oninput: (e) => {
      project.order[key] = props.type === 'number' ? (e.target.value === '' ? null : e.target.valueAsNumber) : e.target.value;
      changed({ order: { [key]: project.order[key] } });
    } });
  }

  function draw() {
    root.replaceChildren();
    if (!project) return;
    const o = project.order;
    const status = el('select', { class: 'select', 'aria-label': 'Status', onchange: (e) => { project.status = e.target.value; changed({ status: project.status }); } },
      STATUSES.map(([v, t]) => el('option', { value: v }, t)));
    status.value = project.status;

    const material = el('select', { class: 'select', 'aria-label': 'Material', onchange: (e) => { o.material = e.target.value; changed({ order: { material: o.material } }); drawEstimate(); } },
      el('option', { value: '' }, 'Choose…'), MATERIALS.map(([m]) => el('option', { value: m }, m)));
    material.value = o.material;

    const services = el('datalist', { id: 'services' }, SERVICES.map((s) => el('option', { value: s })));
    root.append(
      el('section', { class: 'group' }, el('h3', {}, 'Status'), status),
      el('section', { class: 'group' }, el('h3', {}, 'Print'),
        el('div', { class: 'grid2' },
          lab('Service', input('service', { list: 'services', maxlength: '80', placeholder: 'Who prints it' })),
          lab('Material', material),
          lab('Colour', input('color', { maxlength: '40', placeholder: 'Black' })),
          lab('Quantity', input('quantity', { type: 'number', min: '1', max: '1000', step: '1' }))),
        services,
        el('div', { class: 'estimate', id: 'estimate' })),
      el('section', { class: 'group' }, el('h3', {}, 'Order'),
        el('div', { class: 'grid2' },
          lab('Price', input('price', { type: 'number', min: '0', step: '0.01', placeholder: '0.00' })),
          lab('Currency', input('currency', { maxlength: '8', placeholder: 'USD' })),
          lab('Ordered on', input('orderedAt', { type: 'date' })),
          lab('Tracking', input('tracking', { maxlength: '120' }))),
        lab('Order page', el('div', { class: 'row' }, input('link', { type: 'url', maxlength: '300', placeholder: 'https://…' }),
          el('button', { type: 'button', class: 'button small', title: 'Open the order page in the browser', onclick: () => openLink(o.link) }, 'Open')))),
      el('section', { class: 'group' },
        el('button', { type: 'button', class: 'button', onclick: () => onCopy(summary()) }, 'Copy an order summary'),
        el('p', { class: 'muted small' }, 'The part sizes, volume, material, colour and quantity as text, to paste into a quote request.')),
    );
    drawEstimate();
  }

  function drawEstimate() {
    const box = root.querySelector('#estimate');
    if (!box) return;
    const cm3 = volume / 1000;
    const density = (MATERIALS.find(([m]) => m === project.order.material) || [])[1];
    const qty = project.order.quantity || 1;
    box.replaceChildren(
      el('div', {}, el('span', { class: 'muted' }, 'Volume '), `${cm3.toFixed(1)} cm³`),
      density
        ? el('div', {}, el('span', { class: 'muted' }, 'Weight if solid '), `${(cm3 * density).toFixed(0)} g` + (qty > 1 ? ` each, ${(cm3 * density * qty).toFixed(0)} g for ${qty}` : ''))
        : el('div', { class: 'muted' }, 'Choose a material for its weight'),
    );
  }

  function summary() {
    const p = project, o = p.order;
    const lines = [`${p.name}`];
    for (const part of parts) lines.push(`- ${part.name}: ${part.size.map((n) => n.toFixed(1)).join(' × ')} mm, ${(part.volume / 1000).toFixed(1)} cm³`);
    if (o.material) lines.push(`Material: ${o.material}`);
    if (o.color) lines.push(`Colour: ${o.color}`);
    lines.push(`Quantity: ${o.quantity || 1}`);
    lines.push('Files: millimetres (STL or 3MF).');
    return lines.join('\n');
  }

  let parts = [];
  return {
    set(p) { project = p; draw(); },
    // parts: [{name, size: [x, y, z], volume}]
    measure(list) { parts = list; volume = list.reduce((n, part) => n + part.volume, 0); drawEstimate(); },
  };
}

function lab(label, input) {
  return el('label', { class: 'field' }, el('span', { class: 'label' }, label), input);
}

function openLink(url) {
  if (!/^https?:\/\//i.test(url || '')) return;
  if (window.phpxe) window.phpxe.shell.open(url);
  else window.open(url, '_blank', 'noopener');
}
