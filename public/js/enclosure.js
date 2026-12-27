// A design → the solids of its case: the base (floor, walls, standoffs, port openings) and the lid, plus a stand-in
// for the board to show where it sits. Everything is built with csg.js, in millimetres, the base's floor at z = 0.

import { Solid, box, cylinder, roundedBox, unionAll } from './csg.js';
import { measure } from './design.js';
import { markSolids, ventMarks } from './marks.js';

const CUT = 0.01; // cuts reach this far past a surface, so no paper-thin skins are left

// → {base, lid, board, size: {width, depth, height}, notes: [...]}
// Marks can overlap each other and the case's own openings in ways that leave a few edges open (the booleans meet
// coincident edges); every design with marks is checked, and built again with the marks nudged differently if needed.
export function build(design) {
  const tries = (design.marks || []).length ? 5 : 1;
  let made;
  for (let seed = 0; seed < tries; seed++) {
    made = buildOnce(design, seed);
    if (tries === 1 || (!made.base.openEdges() && !made.lid.openEdges())) return made;
  }
  made.notes.push('Some marks overlap so that the mesh has a few tiny gaps: move them apart, or make them smaller, before ordering.');
  return made;
}

function buildOnce(design, seed) {
  const { board: b, case: c, cutouts } = design;
  const marks = design.marks || [];
  const m = measure(design);
  const notes = [];
  const innerR = Math.max(0, c.corner - c.wall);

  // ---- The base: a rounded block hollowed out down to the floor.
  let base = roundedBox(0, 0, m.outerW, m.outerD, c.corner, 0, m.innerTop)
    .subtract(roundedBox(0, 0, m.innerW, m.innerD, innerR, c.floor, m.innerTop + CUT));

  // Standoffs under the board's holes, or corner posts and pads where it has none.
  const supports = [];
  const pilots = [];
  if (b.holes.length) {
    for (const h of b.holes) {
      const x = m.boardX + h.x, y = m.boardY + h.y;
      const r = c.standoffDiameter / 2;
      supports.push(cylinder(x, y, r, c.floor - CUT, m.boardBottom, 20));
      // A standoff at (or nearly at) a wall would touch it along a knife edge: join the two with a web instead.
      const webH = Math.min(r * 1.2, 3);
      if (m.innerW / 2 - (Math.abs(x) + r) < 0.5) {
        const s = Math.sign(x) || 1;
        supports.push(box(Math.min(x, s * (m.innerW / 2 + 0.5)), y - webH / 2, c.floor - CUT, Math.max(x, s * (m.innerW / 2 + 0.5)), y + webH / 2, m.boardBottom));
      }
      if (m.innerD / 2 - (Math.abs(y) + r) < 0.5) {
        const s = Math.sign(y) || 1;
        supports.push(box(x - webH / 2, Math.min(y, s * (m.innerD / 2 + 0.5)), c.floor - CUT, x + webH / 2, Math.max(y, s * (m.innerD / 2 + 0.5)), m.boardBottom));
      }
      // A pilot hole for a self-tapping screw: a little under the board's hole.
      pilots.push(cylinder(x, y, Math.max(0.6, (h.d - 0.5) / 2), c.floor + 0.6, m.boardBottom + CUT, 16));
    }
  } else {
    notes.push('The board has no mounting holes: it sits on four pads and is held by corner posts.');
    const pad = 4, gap = 0.3, post = 2.4;
    const x0 = m.boardX, y0 = m.boardY, x1 = m.boardX + b.width, y1 = m.boardY + b.depth;
    const limX = m.innerW / 2 + CUT, limY = m.innerD / 2 + CUT;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      const cx = sx < 0 ? x0 : x1, cy = sy < 0 ? y0 : y1;
      // A pad under the corner.
      supports.push(box(Math.min(cx, cx - sx * pad), Math.min(cy, cy - sy * pad), c.floor - CUT,
        Math.max(cx, cx - sx * pad), Math.max(cy, cy - sy * pad), m.boardBottom));
      // An L-shaped post outside the corner, up past the board's top: it stops the board sliding. Never past the walls.
      const ox = Math.max(-limX, Math.min(limX, cx + sx * (gap + post))), oy = Math.max(-limY, Math.min(limY, cy + sy * (gap + post)));
      const ix = cx + sx * gap, iy = cy + sy * gap;
      const top = m.boardTop + 1.5;
      supports.push(box(Math.min(ix, ox), Math.min(cy - sy * 6, oy), c.floor - CUT, Math.max(ix, ox), Math.max(cy - sy * 6, oy), top));
      supports.push(box(Math.min(cx - sx * 6, ox), Math.min(iy, oy), c.floor - CUT, Math.max(cx - sx * 6, ox), Math.max(iy, oy), top));
    }
  }

  // Corner posts for lid screws (M3: 2.5 mm pilot in the post, 3.4 mm clearance in the lid).
  const screwSpots = [];
  if (c.lid === 'screws') {
    const px = m.innerW / 2 - m.post / 2, py = m.innerD / 2 - m.post / 2;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      screwSpots.push([sx * px, sy * py]);
      supports.push(cylinder(sx * px, sy * py, m.post / 2, c.floor - CUT, m.innerTop, 20));
      // Fill the corner behind the post so it joins the walls.
      supports.push(box(Math.min(sx * px, sx * (m.innerW / 2 + CUT)), Math.min(sy * py, sy * (m.innerD / 2 + CUT)), c.floor - CUT,
        Math.max(sx * px, sx * (m.innerW / 2 + CUT)), Math.max(sy * py, sy * (m.innerD / 2 + CUT)), m.innerTop));
      pilots.push(cylinder(sx * px, sy * py, 1.25, m.innerTop - 10, m.innerTop + CUT, 16));
    }
  }

  // Ears: tabs at the left and right, each with a 4 mm hole.
  if (c.ears) {
    for (const s of [-1, 1]) {
      const x0 = s * (m.outerW / 2 - CUT), x1 = s * (m.outerW / 2 + 10);
      supports.push(box(Math.min(x0, x1), -8, 0, Math.max(x0, x1), 8, c.floor));
      pilots.push(cylinder(s * (m.outerW / 2 + 5), 0, 2, -CUT, c.floor + CUT, 20));
    }
  }

  base = base.union(unionAll(supports));

  // ---- Openings: the board's ports, the design's own cutouts and vents. Each is a block through the wall.
  const cuts = [];
  for (const p of b.ports) {
    if (p.off) continue;
    const z0 = m.boardTop + p.z - c.portMargin, z1 = m.boardTop + p.z + p.height + c.portMargin;
    const half = p.width / 2 + c.portMargin;
    if (z0 < c.floor) notes.push(`${p.name}: its opening reaches into the floor.`);
    cuts.push(sideCut(p.edge, alongToFace(p.edge, p.at, m), half, z0, z1, m, c));
  }
  const lidCuts = [];
  for (const cut of cutouts) {
    const solid = cutoutSolid(cut, m, c);
    if (cut.face === 'top') lidCuts.push(solid); else cuts.push(solid);
  }
  // Vents and the design's marks: engraved and cut ones come out of the base or the lid, raised ones are added.
  const made = markSolids([...ventMarks(c, m), ...marks], m, c, seed);
  notes.push(...made.notes);
  // Pockets for stick-on feet, 10 mm across and 0.8 mm deep, in from the corners.
  if (c.feet) {
    const fx = m.outerW / 2 - Math.max(8, c.corner + 5), fy = m.outerD / 2 - Math.max(8, c.corner + 5);
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) pilots.push(cylinder(sx * fx, sy * fy, 5, -CUT, 0.8, 32));
  }

  if (made.base.add.length) base = base.union(unionAll(made.base.add));
  base = base.subtract(unionAll([...cuts, ...pilots]));
  // Each mark on its own: one huge union of every cutter is where coincident edges go wrong.
  for (const cut of made.base.cut) base = base.subtract(cut);

  // ---- The lid: a plate on top of the walls, either with a lip that fits inside them or with four screw holes.
  let lid = roundedBox(0, 0, m.outerW, m.outerD, c.corner, m.innerTop, m.height);
  if (c.lid === 'lip') {
    const lipW = m.innerW - 2 * c.fit, lipD = m.innerD - 2 * c.fit, lip = 1.6, depth = Math.min(4, m.innerTop - m.boardTop - 0.5);
    if (depth > 1) {
      const ring = roundedBox(0, 0, lipW, lipD, Math.max(0, innerR - c.fit), m.innerTop - depth, m.innerTop + CUT)
        .subtract(roundedBox(0, 0, lipW - 2 * lip, lipD - 2 * lip, Math.max(0, innerR - c.fit - lip), m.innerTop - depth - CUT, m.innerTop + 2 * CUT));
      lid = lid.union(ring).subtract(unionAll([...cuts, ...made.base.cut]));
    } else {
      notes.push('There is no room for a lid lip above the board: add headroom, or use screws.');
    }
  } else {
    lidCuts.push(...screwSpots.map(([x, y]) => cylinder(x, y, 1.7, m.innerTop - CUT, m.height + CUT, 16)));
  }
  if (lidCuts.length) lid = lid.subtract(unionAll(lidCuts));
  for (const cut of made.lid.cut) lid = lid.subtract(cut);

  // ---- The board, for show: the PCB and its ports.
  const shown = [box(m.boardX, m.boardY, m.boardBottom, m.boardX + b.width, m.boardY + b.depth, m.boardTop)];
  for (const p of b.ports) {
    if (p.off) continue;
    shown.push(portBlock(p, m));
  }

  if (m.innerTop - m.boardTop < b.tall) notes.push('The lid sits lower than the board\'s tallest part.');
  return {
    base,
    lid,
    board: unionAll(shown),
    size: { width: m.outerW + (c.ears ? 20 : 0), depth: m.outerD, height: m.height },
    notes,
  };
}

// The lid turned over, so its flat top lies on the print bed at z = 0, beside the base.
export function lidForPrinting(lid, size, gap = 10) {
  const bb = lid.bounds();
  return lid.rotateX(180).translate(0, 0, bb.max[2]).translate(0, size.depth + gap, 0);
}

// A port's place along a board edge → its centre's x (front/back) or y (left/right) in case coordinates.
function alongToFace(edge, at, m) {
  return edge === 'front' || edge === 'back' ? m.boardX + at : m.boardY + at;
}

// A block through the wall on `edge`, centred at `c0` along it, `half` wide each way, from z0 to z1.
function sideCut(edge, c0, half, z0, z1, m, c) {
  const inX = m.innerW / 2 - c.clearance - 2, outX = m.outerW / 2 + 1;
  const inY = m.innerD / 2 - c.clearance - 2, outY = m.outerD / 2 + 1;
  switch (edge) {
    case 'front': return box(c0 - half, -outY, z0, c0 + half, -inY, z1);
    case 'back': return box(c0 - half, inY, z0, c0 + half, outY, z1);
    case 'left': return box(-outX, c0 - half, z0, -inX, c0 + half, z1);
    default: return box(inX, c0 - half, z0, outX, c0 + half, z1);
  }
}

// A design cutout: on a side, u runs left to right as you face that side from outside and v is the centre's height
// above the inside of the floor; on the top and bottom, u and v are x and y from the centre.
function cutoutSolid(cut, m, c) {
  const hw = cut.width / 2, hh = cut.height / 2;
  if (cut.face === 'top' || cut.face === 'bottom') {
    const [z0, z1] = cut.face === 'top' ? [m.innerTop - 5, m.height + 1] : [-1, c.floor + CUT];
    return cut.shape === 'circle' ? cylinder(cut.u, cut.v, hw, z0, z1, 32) : box(cut.u - hw, cut.v - hh, z0, cut.u + hw, cut.v + hh, z1);
  }
  const z = c.floor + cut.v;
  const along = { front: cut.u, back: -cut.u, left: -cut.u, right: cut.u }[cut.face];
  if (cut.shape !== 'circle') return sideCut(cut.face, along, hw, z - hh, z + hh, m, { clearance: 0 });
  // A round hole: a cylinder laid along the wall's normal.
  const len = (cut.face === 'front' || cut.face === 'back' ? m.outerD : m.outerW) / 2 + 1;
  const depth = c.wall + 3;
  const cyl = cylinder(0, 0, hw, len - depth, len, 32).rotateX(-90); // now along +y, from y = len - depth to len
  switch (cut.face) {
    case 'back': return cyl.translate(along, 0, z);
    case 'front': return cyl.rotateZ(180).translate(along, 0, z);
    case 'right': return cyl.rotateZ(-90).translate(0, along, z);
    default: return cyl.rotateZ(90).translate(0, along, z);
  }
}

// A port as a block on the board, sticking out past its edge a little, for show.
function portBlock(p, m) {
  const z0 = m.boardTop + p.z, z1 = z0 + p.height, h = p.width / 2, depth = Math.min(12, p.width);
  const x0 = m.boardX, y0 = m.boardY, x1 = -m.boardX, y1 = -m.boardY;
  const c0 = alongToFace(p.edge, p.at, m);
  switch (p.edge) {
    case 'front': return box(c0 - h, y0 - 1, z0, c0 + h, y0 + depth, z1);
    case 'back': return box(c0 - h, y1 - depth, z0, c0 + h, y1 + 1, z1);
    case 'left': return box(x0 - 1, c0 - h, z0, x0 + depth, c0 + h, z1);
    default: return box(x1 - depth, c0 - h, z0, x1 + 1, c0 + h, z1);
  }
}

export { Solid };
