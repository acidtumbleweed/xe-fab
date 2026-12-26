// A case design: plain JSON, saved in projects and .xefab files (and, later, what an assistant reads and writes).
// normalize() turns anything into a design the generator can build: unknown keys go, numbers are clamped, and every
// change it had to make is reported as a problem.

import { BOARDS, EDGES, boardCopy } from './boards.js';

export const FORMAT = 1;

export const CASE_DEFAULTS = {
  wall: 2,          // side walls, mm
  floor: 2,         // the base's floor
  top: 2,           // the lid's plate
  corner: 3,        // radius of the vertical edges outside
  clearance: 1,     // gap between the board's edges and the walls
  standoff: 5,      // height of the posts under the board
  standoffDiameter: 6,
  headroom: 3,      // room above the board's tallest part
  portMargin: 0.6,  // extra room around every port opening
  lid: 'lip',       // lip (pushes in) | screws (four M3 screws through the lid into corner posts)
  fit: 0.25,        // gap between lid lip and walls (per side)
  vents: 'none',    // none | top | sides
  ventSlots: 6,
  ventWidth: 2,
  ears: false,      // tabs with screw holes on the left and right, to screw the case to something
};

export const FACES = ['front', 'back', 'left', 'right', 'top', 'bottom'];
export const LIDS = ['lip', 'screws'];
export const VENTS = ['none', 'top', 'sides'];

const RANGES = {
  wall: [1.2, 6], floor: [1.2, 6], top: [1.2, 6], corner: [0, 15], clearance: [0.3, 20], standoff: [1, 30],
  standoffDiameter: [3, 12], headroom: [0, 60], portMargin: [0, 5], fit: [0.05, 1], ventSlots: [1, 30], ventWidth: [1, 6],
};

export function newDesign(boardKey = 'esp32-devkitc') {
  return { format: FORMAT, board: boardCopy(boardKey), case: { ...CASE_DEFAULTS }, cutouts: [] };
}

const num = (v, fallback) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : fallback);
const round = (v) => Math.round(v * 100) / 100;

function clamp(value, [lo, hi], fallback, what, problems) {
  const v = num(value, NaN);
  if (!Number.isFinite(v)) {
    if (value !== undefined) problems.push(`${what}: not a number, so ${fallback}.`);
    return fallback;
  }
  if (v < lo || v > hi) {
    const c = Math.min(hi, Math.max(lo, v));
    problems.push(`${what}: ${v} is outside ${lo}–${hi}, so ${c}.`);
    return round(c);
  }
  return round(v);
}

const text = (v, fallback = '', max = 60) => (typeof v === 'string' ? v.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, max) : fallback) || fallback;

// → {design, problems}
export function normalize(input) {
  const problems = [];
  const src = input && typeof input === 'object' ? input : {};
  const key = typeof src.board?.key === 'string' && BOARDS[src.board.key] ? src.board.key : 'custom';
  const base = boardCopy(key);
  const b = src.board && typeof src.board === 'object' ? src.board : base;

  const board = {
    key,
    name: text(b.name, base.name),
    width: clamp(b.width ?? base.width, [5, 400], base.width, 'Board width', problems),
    depth: clamp(b.depth ?? base.depth, [5, 400], base.depth, 'Board depth', problems),
    thickness: clamp(b.thickness ?? base.thickness, [0.4, 5], base.thickness, 'Board thickness', problems),
    tall: clamp(b.tall ?? base.tall, [0, 100], base.tall, 'Tallest part', problems),
    holes: [],
    ports: [],
  };
  for (const [i, h] of (Array.isArray(b.holes) ? b.holes : []).slice(0, 12).entries()) {
    if (!h || typeof h !== 'object') continue;
    board.holes.push({
      x: clamp(h.x, [0, board.width], board.width / 2, `Hole ${i + 1} x`, problems),
      y: clamp(h.y, [0, board.depth], board.depth / 2, `Hole ${i + 1} y`, problems),
      d: clamp(h.d, [1, 8], 3, `Hole ${i + 1} diameter`, problems),
    });
  }
  for (const [i, p] of (Array.isArray(b.ports) ? b.ports : []).slice(0, 24).entries()) {
    if (!p || typeof p !== 'object') continue;
    const edge = EDGES.includes(p.edge) ? p.edge : 'front';
    if (p.edge !== edge) problems.push(`Port ${i + 1}: edge must be one of ${EDGES.join(', ')}, so front.`);
    const along = edge === 'front' || edge === 'back' ? board.width : board.depth;
    board.ports.push({
      name: text(p.name, `Port ${i + 1}`),
      edge,
      at: clamp(p.at, [0, along], along / 2, `Port ${i + 1} position`, problems),
      width: clamp(p.width, [1, 120], 10, `Port ${i + 1} width`, problems),
      height: clamp(p.height, [1, 80], 5, `Port ${i + 1} height`, problems),
      z: clamp(p.z ?? 0, [-20, 80], 0, `Port ${i + 1} height above the board`, problems),
      ...(p.off ? { off: true } : {}),
    });
  }

  const c = src.case && typeof src.case === 'object' ? src.case : {};
  const kase = {};
  for (const [k, def] of Object.entries(CASE_DEFAULTS)) {
    if (RANGES[k]) kase[k] = clamp(c[k] ?? def, RANGES[k], def, k, problems);
  }
  kase.ventSlots = Math.round(kase.ventSlots);
  kase.lid = LIDS.includes(c.lid) ? c.lid : CASE_DEFAULTS.lid;
  if (c.lid !== undefined && c.lid !== kase.lid) problems.push(`lid must be ${LIDS.join(' or ')}.`);
  kase.vents = VENTS.includes(c.vents) ? c.vents : CASE_DEFAULTS.vents;
  if (c.vents !== undefined && c.vents !== kase.vents) problems.push(`vents must be ${VENTS.join(', ')}.`);
  kase.ears = Boolean(c.ears);
  if (kase.standoffDiameter < Math.max(0, ...board.holes.map((h) => h.d)) + 1.6) {
    const d = round(Math.max(...board.holes.map((h) => h.d)) + 1.6);
    problems.push(`Standoffs are too thin for the board's holes, so ${d} mm.`);
    kase.standoffDiameter = d;
  }

  const cutouts = [];
  for (const [i, cut] of (Array.isArray(src.cutouts) ? src.cutouts : []).slice(0, 40).entries()) {
    if (!cut || typeof cut !== 'object') continue;
    const face = FACES.includes(cut.face) ? cut.face : 'top';
    if (cut.face !== face) problems.push(`Cutout ${i + 1}: face must be one of ${FACES.join(', ')}, so top.`);
    const shape = cut.shape === 'circle' ? 'circle' : 'rect';
    cutouts.push({
      name: text(cut.name, `Cutout ${i + 1}`),
      face,
      shape,
      u: clamp(cut.u ?? 0, [-300, 300], 0, `Cutout ${i + 1} u`, problems),
      v: clamp(cut.v ?? 0, [-300, 300], 0, `Cutout ${i + 1} v`, problems),
      width: clamp(cut.width ?? 10, [0.5, 300], 10, `Cutout ${i + 1} width`, problems),
      height: clamp(cut.height ?? cut.width ?? 10, [0.5, 300], 10, `Cutout ${i + 1} height`, problems),
    });
  }
  return { design: { format: FORMAT, board, case: kase, cutouts }, problems };
}

// The case's size and the heights everything sits at (mm). The base's floor starts at z = 0, centred on x = y = 0.
export function measure(design) {
  const { board: b, case: c } = design;
  const post = c.lid === 'screws' ? 7 : 0; // corner screw posts get room of their own at both ends
  const innerW = b.width + 2 * c.clearance + 2 * post;
  const innerD = b.depth + 2 * c.clearance;
  const boardBottom = c.floor + c.standoff;
  const boardTop = boardBottom + b.thickness;
  const innerTop = boardTop + b.tall + c.headroom;
  return {
    post,
    innerW, innerD,
    outerW: innerW + 2 * c.wall,
    outerD: innerD + 2 * c.wall,
    boardBottom, boardTop, innerTop,
    height: innerTop + c.top,
    boardX: -b.width / 2, // the board's left-front corner
    boardY: -b.depth / 2,
  };
}
