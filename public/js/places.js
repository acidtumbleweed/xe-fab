// Places: rotations, mirrors and moves as matrices, for shapes, parts and the library's anchors.

// 3 × 4 matrices [r00 r01 r02 t0, r10 ...]: local → world.
export const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
export function mul(a, b) {
  const o = new Array(12);
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) o[r * 4 + c] = a[r * 4] * b[c] + a[r * 4 + 1] * b[4 + c] + a[r * 4 + 2] * b[8 + c];
    o[r * 4 + 3] = a[r * 4] * b[3] + a[r * 4 + 1] * b[7] + a[r * 4 + 2] * b[11] + a[r * 4 + 3];
  }
  return o;
}
export const move = ([x, y, z]) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];
export function rot(axis, deg) {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  if (axis === 'x') return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0];
  if (axis === 'y') return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0];
  return [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0];
}
export const mirrorOf = (axis) => (axis === 'x' ? [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0] : axis === 'y' ? [1, 0, 0, 0, 0, -1, 0, 0, 0, 0, 1, 0] : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0]);
// The inverse of a rotation (or mirror) and move: Rᵀ, -Rᵀt.
export function invert(m) {
  const o = [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0];
  for (let r = 0; r < 3; r++) o[r * 4 + 3] = -(o[r * 4] * m[3] + o[r * 4 + 1] * m[7] + o[r * 4 + 2] * m[11]);
  return o;
}
export const apply = (m, x, y, z) => [m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11]];

export function own(n) {
  if (n.m) return n.m; // placed by resolveBuild
  let m = n.at ? move(n.at) : I;
  if (n.turn) m = mul(m, mul(rot('z', n.turn[2]), mul(rot('y', n.turn[1]), rot('x', n.turn[0]))));
  return m;
}

// For the page's move and turn tools: a part's place as a 3 × 4 matrix (row by row), its parts, and a matrix's turn
// back as [rx, ry, rz] in degrees (own()'s order: x, then y, then z).
export const placing = {
  own, mul, invert, rot, apply,
  turnOf(m) {
    const deg = (a) => Math.round(((a * 180) / Math.PI) * 100) / 100;
    const sy = Math.max(-1, Math.min(1, -m[8]));
    if (Math.abs(sy) > 0.99999) return [0, deg(Math.asin(sy)), deg(Math.atan2(-m[1], m[5]))];
    return [deg(Math.atan2(m[9], m[10])), deg(Math.asin(sy)), deg(Math.atan2(m[4], m[0]))];
  },
};
