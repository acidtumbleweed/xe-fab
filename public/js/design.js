// A case design: plain JSON, saved in projects and .xefab files (and, later, what an assistant reads and writes).
// normalize() turns anything into a design the generator can build: unknown keys go, numbers are clamped, and every
// change it had to make is reported as a problem.

import { BOARDS, EDGES, boardCopy } from './boards.js';
import { MARK_MODES, MARK_SHAPES, TEXT_CHARS } from './marks.js';

export const FORMAT = 2; // 2 added marks, ventPattern, vents "both" and feet; a format 1 design reads as it is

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
  vents: 'none',    // none | top | sides | both
  ventPattern: 'slots', // slots | hex | round | diamond
  ventSlots: 6,     // slots: how many; other patterns: columns at most
  ventWidth: 2,     // a slot's width, or a hole's size
  feet: false,      // four shallow round pockets under the base, for stick-on rubber feet (10 mm)
  ears: false,      // tabs with screw holes on the left and right, to screw the case to something
};

export const FACES = ['front', 'back', 'left', 'right', 'top', 'bottom'];
export const LIDS = ['lip', 'screws'];
export const VENTS = ['none', 'top', 'sides', 'both'];
export const VENT_PATTERNS = ['slots', 'hex', 'round', 'diamond'];

// The smallest detail a filament printer makes well (a 0.4 mm nozzle draws lines 0.4–0.5 mm wide).
export const MIN_FEATURE = 0.8;
// Engraving leaves at least this much of the face behind it.
const MIN_SKIN = 0.8;

const RANGES = {
  wall: [1.2, 6], floor: [1.2, 6], top: [1.2, 6], corner: [0, 15], clearance: [0.3, 20], standoff: [1, 30],
  standoffDiameter: [3, 12], headroom: [0, 60], portMargin: [0, 5], fit: [0.05, 1], ventSlots: [1, 30], ventWidth: [1, 6],
};

export function newDesign(boardKey = 'esp32-devkitc') {
  return { format: FORMAT, board: boardCopy(boardKey), case: { ...CASE_DEFAULTS }, cutouts: [], marks: [] };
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
  // Left out = the library board's own (an empty list means none).
  for (const [i, h] of (Array.isArray(b.holes) ? b.holes : base.holes).slice(0, 12).entries()) {
    if (!h || typeof h !== 'object') continue;
    board.holes.push({
      x: clamp(h.x, [0, board.width], board.width / 2, `Hole ${i + 1} x`, problems),
      y: clamp(h.y, [0, board.depth], board.depth / 2, `Hole ${i + 1} y`, problems),
      d: clamp(h.d, [1, 8], 3, `Hole ${i + 1} diameter`, problems),
    });
  }
  for (const [i, p] of (Array.isArray(b.ports) ? b.ports : base.ports).slice(0, 24).entries()) {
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
  kase.ventPattern = VENT_PATTERNS.includes(c.ventPattern) ? c.ventPattern : CASE_DEFAULTS.ventPattern;
  if (c.ventPattern !== undefined && c.ventPattern !== kase.ventPattern) problems.push(`ventPattern must be ${VENT_PATTERNS.join(', ')}.`);
  if (kase.ventPattern !== 'slots' && kase.ventWidth < 1.6) {
    problems.push(`Vent holes under 1.6 mm close up when printed, so 1.6 mm.`);
    kase.ventWidth = 1.6;
  }
  kase.ears = Boolean(c.ears);
  kase.feet = Boolean(c.feet);
  if (kase.feet && kase.floor < 2) {
    problems.push('Pockets for feet need a floor of at least 2 mm, so 2 mm.');
    kase.floor = 2;
  }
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
  const marks = normalizeMarks(src.marks, kase, problems);
  return { design: { format: FORMAT, board, case: kase, cutouts, marks }, problems };
}

// Marks: shapes engraved into, raised from or cut through a face (marks.js draws them). Limits are what prints well.
function normalizeMarks(list, kase, problems) {
  const marks = [];
  let instances = 0, letters = 0;
  for (const [i, mk] of (Array.isArray(list) ? list : []).slice(0, 40).entries()) {
    if (!mk || typeof mk !== 'object') continue;
    const label = `Mark ${i + 1}${typeof mk.name === 'string' && mk.name.trim() ? ` (${text(mk.name, '', 40)})` : ''}`;
    const face = FACES.includes(mk.face) ? mk.face : 'top';
    if (mk.face !== face) problems.push(`${label}: face must be one of ${FACES.join(', ')}, so top.`);
    const shape = MARK_SHAPES.includes(mk.shape) ? mk.shape : 'rect';
    if (mk.shape !== undefined && mk.shape !== shape) problems.push(`${label}: shape must be one of ${MARK_SHAPES.join(', ')}, so rect.`);
    let mode = MARK_MODES.includes(mk.mode) ? mk.mode : 'engrave';
    if (mk.mode !== undefined && mk.mode !== mode) problems.push(`${label}: mode must be one of ${MARK_MODES.join(', ')}, so engrave.`);
    // The lid prints upside down and the base on its floor: anything standing out of those faces would hang in the air.
    if (mode === 'raise' && (face === 'top' || face === 'bottom')) {
      problems.push(`${label}: the ${face} lies on the print bed, so it is engraved instead of raised.`);
      mode = 'engrave';
    }
    if (mode === 'cut' && shape === 'text') {
      problems.push(`${label}: text cut through would lose the middles of its letters, so it is engraved.`);
      mode = 'engrave';
    }
    const thick = face === 'top' ? kase.top : face === 'bottom' ? kase.floor : kase.wall;
    const mark = {
      name: text(mk.name, `Mark ${i + 1}`),
      face, mode, shape,
      u: clamp(mk.u ?? 0, [-300, 300], 0, `${label} u`, problems),
      v: clamp(mk.v ?? 0, [-300, 300], 0, `${label} v`, problems),
    };
    if (shape === 'text') {
      let t = text(mk.text, '', 40);
      const dropped = [...t.toUpperCase()].filter((ch) => !TEXT_CHARS.includes(ch));
      if (dropped.length) {
        problems.push(`${label}: the font has no ${[...new Set(dropped)].join(' ')}, so they are left out.`);
        t = [...t].filter((ch) => TEXT_CHARS.includes(ch.toUpperCase())).join('');
      }
      if (!t.trim()) { problems.push(`${label}: no text, so it is left out.`); continue; }
      if (letters + t.length > 80) { problems.push(`${label}: more than 80 letters in all, so it is left out.`); continue; }
      letters += t.length;
      mark.text = t;
      mark.height = clamp(mk.height ?? 6, [3, 60], 6, `${label} letter height`, problems);
      mark.stroke = clamp(mk.stroke ?? Math.max(MIN_FEATURE, mark.height / 7), [MIN_FEATURE, mark.height / 3], Math.max(MIN_FEATURE, round(mark.height / 7)), `${label} stroke`, problems);
      mark.width = round(([...t].length * 6 - 2) * (mark.height / 6));
    } else {
      mark.width = clamp(mk.width ?? 10, [MIN_FEATURE, 300], 10, `${label} width`, problems);
      mark.height = clamp(mk.height ?? mk.width ?? 10, [MIN_FEATURE, 300], mark.width, `${label} height`, problems);
      if (shape === 'ring') mark.stroke = clamp(mk.stroke ?? 1.2, [MIN_FEATURE, 50], 1.2, `${label} ring width`, problems);
      if (shape === 'polygon') {
        const pts = (Array.isArray(mk.points) ? mk.points : [])
          .filter((p) => Array.isArray(p) && p.length >= 2 && Number.isFinite(num(p[0], NaN)) && Number.isFinite(num(p[1], NaN)))
          .slice(0, 64).map((p) => [round(Math.max(-300, Math.min(300, num(p[0])))), round(Math.max(-300, Math.min(300, num(p[1]))))]);
        if (pts.length < 3) { problems.push(`${label}: a polygon needs at least 3 points [u, v], so it is left out.`); continue; }
        mark.points = pts;
        const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
        mark.width = round(Math.max(...xs) - Math.min(...xs));
        mark.height = round(Math.max(...ys) - Math.min(...ys));
      }
    }
    mark.angle = clamp(mk.angle ?? 0, [-360, 360], 0, `${label} angle`, problems);
    if (mode === 'engrave') {
      const most = Math.max(0.2, round(thick - MIN_SKIN));
      mark.depth = clamp(mk.depth ?? Math.min(0.6, most), [0.2, most], Math.min(0.6, most), `${label} depth (the ${face} is ${thick} mm)`, problems);
    } else if (mode === 'raise') {
      mark.depth = clamp(mk.depth ?? 0.8, [0.2, 3], 0.8, `${label} height (raised)`, problems);
    } else mark.depth = 0;
    const r = mk.repeat && typeof mk.repeat === 'object' ? mk.repeat : null;
    if (r) {
      const cols = Math.round(clamp(r.cols ?? 1, [1, 40], 1, `${label} repeat cols`, problems));
      const rows = Math.round(clamp(r.rows ?? 1, [1, 40], 1, `${label} repeat rows`, problems));
      if (cols * rows > 1) {
        mark.repeat = {
          cols, rows,
          du: clamp(r.du ?? mark.width * 1.5, [0, 300], mark.width * 1.5, `${label} repeat du`, problems),
          dv: clamp(r.dv ?? mark.height * 1.5, [0, 300], mark.height * 1.5, `${label} repeat dv`, problems),
          ...(r.stagger ? { stagger: true } : {}),
        };
      }
    }
    const count = mark.repeat ? mark.repeat.cols * mark.repeat.rows : 1;
    if (instances + count > 300) { problems.push(`${label}: more than 300 shapes in all, so it is left out.`); continue; }
    instances += count;
    marks.push(mark);
  }
  return marks;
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
