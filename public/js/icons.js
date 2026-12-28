// Line icons for the toolbars (24 × 24, drawn with the current colour). icon('move') → an <svg> element.

const PATHS = {
  logo: 'M4 7l8-4 8 4v10l-8 4-8-4z M4 7l8 4 8-4 M12 11v10',
  new: 'M12 5v14 M5 12h14',
  open: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  save: 'M5 3h11l3 3v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z M8 3v5h8V3 M7 14h10v7H7z',
  export: 'M12 3v12 M7 10l5 5 5-5 M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2',
  undo: 'M9 7L4 12l5 5 M4 12h11a5 5 0 0 1 0 10h-3',
  redo: 'M15 7l5 5-5 5 M20 12H9a5 5 0 0 0 0 10h3',
  select: 'M5 3l14 8-6 2-2 6z',
  move: 'M12 2v20 M2 12h20 M12 2l-3 3 M12 2l3 3 M12 22l-3-3 M12 22l3-3 M2 12l3-3 M2 12l3 3 M22 12l-3-3 M22 12l-3 3',
  turn: 'M20 12a8 8 0 1 1-3-6.2 M20 4v5h-5',
  brush: 'M14 4l6 6-8 8H6v-6z M11 7l6 6 M6 18c-1 2-2 3-3 3',
  carve: 'M4 20l7-7 M10 14l-2-2 8-8 4 4-8 8z M14 6l4 4',
  measure: 'M3 17L17 3l4 4L7 21z M7 13l2 2 M10 10l2 2 M13 7l2 2',
  fit: 'M4 9V4h5 M15 4h5v5 M20 15v5h-5 M9 20H4v-5 M9 9h6v6H9z',
  grid: 'M3 3h18v18H3z M3 9h18 M3 15h18 M9 3v18 M15 3v18',
  shaded: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18z M12 3a9 9 0 0 1 0 18',
  wire: 'M12 3l8 5v8l-8 5-8-5V8z M4 8l8 5 8-5 M12 13v8 M4 16l8-8 M20 16l-8-8',
  xray: 'M12 3l8 5v8l-8 5-8-5V8z M12 3v18 M4 8l16 8 M20 8L4 16',
  ortho: 'M4 6h16v12H4z M8 6v12 M16 6v12',
  perspective: 'M3 5l18 3v8L3 19z M9 6v12 M15 7v10',
  left: 'M3 4h18v16H3z M9 4v16',
  right: 'M3 4h18v16H3z M15 4v16',
  bottom: 'M3 4h18v16H3z M3 15h18',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6z',
  mirror: 'M12 3v18 M8 7L4 12l4 5 M16 7l4 5-4 5',
  sparkle: 'M12 3l2 5 5 2-5 2-2 5-2-5-5-2 5-2z M19 15l1 2 2 1-2 1-1 2-1-2-2-1 2-1z',
  parts: 'M4 4h7v7H4z M13 4h7v7h-7z M4 13h7v7H4z M13 13h7v7h-7z',
  shelf: 'M3 20h18 M3 11h18 M5 11V4h4v7 M9 11V6h3v5 M14 11l2-7 3 1-1.6 6 M5 20v-6h5v6 M14 20v-5h5v5',
  order: 'M6 3h12v18l-3-2-3 2-3-2-3 2z M9 8h6 M9 12h6',
  notes: 'M5 3h14v18H5z M9 8h6 M9 12h6 M9 16h4',
  chevron: 'M9 6l6 6-6 6',
  more: 'M5 12h.01 M12 12h.01 M19 12h.01',
  help: 'M12 21a9 9 0 1 0 0-18a9 9 0 0 0 0 18z M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14 M12 17h.01',
  home: 'M3 11l9-8 9 8 M5 10v10h14V10',
};

export function icon(name, size = 18) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', size);
  svg.setAttribute('height', size);
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.7');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  svg.classList.add('icon');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', PATHS[name] || PATHS.more);
  svg.append(path);
  return svg;
}

// Every element with data-icon="name" gets its icon put in first.
export function iconize(root = document) {
  for (const node of root.querySelectorAll('[data-icon]')) {
    if (!node.querySelector(':scope > svg.icon')) node.prepend(icon(node.dataset.icon, Number(node.dataset.iconSize) || 18));
  }
}
