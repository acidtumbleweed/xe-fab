// Hair and beards for the realistic heads: locks that grow from the scalp, are combed the way the style goes, lie on the
// head and on each other, and fall where nothing holds them. All in shares of the head's height (face.js), then sized.

import { headOf, headDistance } from './face.js';

const { min, max, abs, sqrt, PI } = Math, lerp = (a, b, t) => a + (b - a) * t, clamp = (v, lo, hi) => min(hi, max(lo, v));
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], len = (a) => sqrt(a[0] ** 2 + a[1] ** 2 + a[2] ** 2), unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
// The same "chance" every time.
const chance = (seed) => { let s = seed * 7919 + 13; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; };

// length (from the root, in heads), volume (how far off the scalp), comb: down (from the parting), back, forward, up, tie
// puff: a round mass of it, this deep. (to a place at the back), line how the hairline sits (+ higher), wave and curl, spread of the ends, count.
const H = (o) => ({ length: 0.5, volume: 0.03, down: 1, back: 0, forward: 0, up: 0, tie: 0, tieZ: 0.7, pair: 0, half: 0, tail: 0, braid: 0, bun: 0, wave: 0, curl: 0, r: 0.021, line: 0, strip: 0, fringe: 0, clump: 0.7, puff: 0, ...o });
export const HAIR = {
  cropped: H({ length: 0.12, volume: 0.006, r: 0.018 }), short: H({ length: 0.26, volume: 0.02, back: 0.2, fringe: 0.4 }), 'swept back': H({ length: 0.42, volume: 0.03, back: 1, down: 0.25 }), tousled: H({ length: 0.24, volume: 0.045, wave: 0.6, up: 0.35, forward: 0.3, fringe: 0.6 }), spiky: H({ length: 0.24, volume: 0.02, up: 1.5, down: 0.3, r: 0.03, clump: 0.95 }),
  bob: H({ length: 0.78, volume: 0.045, fringe: 0.8 }), shoulder: H({ length: 1.05, volume: 0.04, back: 0.25, wave: 0.2 }), long: H({ length: 1.75, volume: 0.045, back: 0.45, wave: 0.25 }), wavy: H({ length: 1.45, volume: 0.06, back: 0.35, wave: 1 }), curly: H({ length: 0.6, volume: 0.1, curl: 1, r: 0.03 }), afro: H({ length: 0.2, volume: 0.1, curl: 0.5, up: 2, down: 0, r: 0.026, clump: 0, puff: 0.17 }),
  ponytail: H({ tie: 1, tieZ: 0.74, tail: 0.95, volume: 0.012 }), bun: H({ tie: 1, tieZ: 0.72, bun: 0.15, volume: 0.012 }), topknot: H({ tie: 1, tieZ: 1.02, bun: 0.1, volume: 0.012 }), braid: H({ tie: 1, tieZ: 0.42, braid: 1.15, volume: 0.02 }), pigtails: H({ tie: 1, pair: 1, tieZ: 0.66, tail: 0.6, volume: 0.012 }), 'two braids': H({ tie: 1, pair: 1, tieZ: 0.3, braid: 0.95, volume: 0.02 }), 'half up': H({ tie: 1, half: 1, tieZ: 0.68, tail: 0.5, length: 1.35, volume: 0.035, back: 0.6, wave: 0.2 }), mohawk: H({ length: 0.3, volume: 0.02, up: 2.2, down: 0, strip: 0.07, r: 0.026 }), balding: H({ length: 0.2, volume: 0.012, back: 0.4, line: 0.55 }),
};
export const BEARDS = {
  stubble: { chin: 0.02, cheek: 0.02, lip: 0.02, r: 0.012, braid: 0 }, short: { chin: 0.09, cheek: 0.07, lip: 0.07, r: 0.016, braid: 0 }, full: { chin: 0.24, cheek: 0.13, lip: 0.12, r: 0.019, braid: 0 }, long: { chin: 0.62, cheek: 0.3, lip: 0.16, r: 0.021, braid: 0 }, goatee: { chin: 0.18, cheek: 0, lip: 0.1, r: 0.018, braid: 0 }, moustache: { chin: 0, cheek: 0, lip: 0.15, r: 0.019, braid: 0 }, braided: { chin: 0.5, cheek: 0.16, lip: 0.15, r: 0.02, braid: 1 },
};

const MID = [0, 0.03, 0.6]; // inside the skull
function onHead(D, from, dir) { // the skin, straight out from inside
  let t = 0.2; for (let i = 0; i < 60; i++) { const d = D(...add(from, dir, t)); if (d > -0.0008) break; t += max(0.002, -d * 0.9); if (t > 1) break; } return add(from, dir, t);
}
// The same from outside in (from inside, a closed mouth would be found first).
function onFace(D, from, dir) { let t = 1.1; for (let i = 0; i < 80; i++) { const d = D(...add(from, dir, t)); if (d < 0.0008) break; t -= max(0.002, d * 0.9); if (t < 0) break; } return add(from, dir, t); }
const slope = (D, p) => { const e = 0.004; return unit([D(p[0] + e, p[1], p[2]) - D(p[0] - e, p[1], p[2]), D(p[0], p[1] + e, p[2]) - D(p[0], p[1] - e, p[2]), D(p[0], p[1], p[2] + e) - D(p[0], p[1], p[2] - e)]); };
// How high the hairline is, round the head (0 the face, 1 the nape).
function hairline(p, eye, up) {
  const a = abs(Math.atan2(p[0], -(p[1] - 0.03))) / PI, at = [[0, eye + 0.335], [0.085, eye + 0.362], [0.17, eye + 0.34], [0.27, eye + 0.2], [0.36, eye + 0.12], [0.43, eye + 0.05], [0.52, eye + 0.03], [0.6, eye - 0.1], [0.7, eye - 0.24], [1, eye - 0.27]];
  let i = 0; while (i < at.length - 2 && a > at[i + 1][0]) i++;
  const u = clamp((a - at[i][0]) / (at[i + 1][0] - at[i][0]), 0, 1), z = lerp(at[i][1], at[i + 1][1], u * u * (3 - 2 * u));
  return z + up * clamp(1.15 - a * 1.35, 0, 1) * 0.42;
}

// A lock through its points [x, y, z, r]; every lock of a style goes into one `strands` shape at the end (together).
const lock = (name, pts, s, blend, least) => [{ path: pts.map((p, i) => [p[0] * s, p[1] * s, p[2] * s, max(least * (i === pts.length - 1 ? 0.75 : 1), p[3] * s)].map((v) => Math.round(v * 1000) / 1000)) }];
const together = (name, out, ease) => { const paths = out.filter((o) => o.path).map((o) => o.path), rest = out.filter((o) => !o.path); return [...(paths.length ? [{ name, shape: 'strands', paths, ease, filled: true }] : []), ...rest]; };
// Strands gathered into clumps: each drawn toward the nearest leader, more toward the ends.
function clumped(locks, every, pull) {
  const lead = locks.filter((_, i) => i % every === 0);
  return locks.map((l) => {
    let best = null, near = Infinity; for (const q of lead) { const d = len(add(q[0], l[0], -1)); if (d < near) { near = d; best = q; } }
    if (!best || best === l || near > 0.3) return l;
    return l.map((p, i) => { const u = i / (l.length - 1), j = u * (best.length - 1), a = best[Math.floor(j)], b = best[Math.ceil(j)], t = j % 1, w = pull * u ** 1.25; return [0, 1, 2].map((c) => lerp(p[c], lerp(a[c], b[c], t), w)).concat(p[3]); });
  });
}
// Three strands over each other, down from p.
function plait(name, p, length, r, s, least, ahead = 0) {
  const out = [], n = max(6, Math.round(length / (r * 0.7)));
  for (let k = 0; k < 3; k++) {
    const pts = [];
    for (let i = 0; i <= n; i++) { const u = i / n, w = u * length * 1.9 / r / 2 + (k * 2 * PI) / 3, q = r * (1 - 0.45 * u); pts.push([p[0] + Math.sin(w) * q * 0.72, p[1] + Math.sin(2 * w) * q * 0.36 + ahead * u, p[2] - u * length, q * 0.62]); }
    out.push(...lock(name, pts, s, 0.002, least));
  }
  const e = [p[0], p[1] + ahead, p[2] - length], q = r * 0.55;
  out.push({ name: 'Band', shape: 'sphere', r: max(least, q * 0.9 * s), at: e.map((c) => c * s), blend: 0.003 * s }, ...lock(name, [[...e, q * 0.7], [e[0], e[1] + ahead * 0.1, e[2] - r * 1.1, q * 0.85], [e[0], e[1] + ahead * 0.15, e[2] - r * 2.2, q * 0.2]], s, 0.004, least));
  return out;
}

export function hairShapes(set, style, s, { seed = 1, parting = 0.3, thin = 0.3, cover = null } = {}) {
  const D = headDistance(set), { eyes } = headOf(set), eye = eyes[0].c[2], rnd = chance(seed), out = [], h = cover ? { ...style, volume: min(style.volume, cover.room * 0.5), up: 0, puff: 0, ...(cover.rim < 0.3 ? { bun: 0, tail: 0, braid: 0, length: min(style.length, 0.45) } : {}), tieZ: min(style.tieZ, max(0.3, cover.rim - 0.14)) } : style;
  // Under a hat, pressed to the head: no part of a lock further off it than there is room.
  const pressed = (p, r) => { if (!cover) return p; for (let i = 0; i < 3 && cover.under(p); i++) { const d = D(p[0], p[1], p[2]), most = max(r * 0.4, cover.room - r - 0.012); if (d <= most) break; p = add(p, slope(D, p), most - d); } return cover.under(p) ? cover.inside(p, r) : p; };
  const least = min(thin, 0.05 * s), r0 = max(h.r, least / s), n = Math.round(clamp(1150 * (0.021 / r0) ** 1.6, 110, 1300)), blend = r0 * 0.3, locks = [];
  const tied = (s) => { const d = unit(s ? [s * 0.56, 0.4, h.tieZ - 0.6] : [0, 0.62, h.tieZ - 0.6]); const p = h.tieZ > 0.95 ? onHead(D, MID, unit([0, 0.25, 1])) : onHead(D, MID, d); return add(p, slope(D, p), 0.03); }, ties = h.tie > 0.5 ? (h.pair > 0.5 ? [tied(1), tied(-1)] : [tied(0)]) : [];
  const part = 0.12 * parting;
  // The scalp itself first: rows of hair lying flat on it from the hairline up to the crown, rising out of the skin at
  // the line. So the edge is one clean line, and no skin shows between the locks.
  const COL = 72, skin = (w, t) => onHead(D, MID, [Math.cos(w) * Math.sin(t), Math.sin(w) * Math.sin(t), Math.cos(t)]), edgeAt = [...Array(COL)].map((_, c) => {
    const w = (c / COL) * 2 * PI; let lo = 0.1, hi = 2.6; for (let i = 0; i < 14; i++) { const t = (lo + hi) / 2, p = skin(w, t); if (p[2] > hairline(p, eye, h.line)) lo = t; else hi = t; } return lo;
  });
  const flat = max(h.puff > 0.03 ? 0.055 : 0.026, least / s), ROWS = Math.ceil(1.9 / (flat * 1.5));
  const puffed = (up) => (h.puff ? h.puff * sqrt(1 - (1 - min(1, 0.06 + up / 0.6)) ** 2) : 0); // (how deep it is, this far up from the line)
  for (let j = 0; j < ROWS; j++) {
    let run = []; const end = () => { if (run.length > 1) out.push(...lock('Scalp', run, s, blend, least)); run = []; };
    for (let c = 0; c <= COL; c++) {
      const w = (c / COL) * 2 * PI, u = j / ROWS, p = skin(w, edgeAt[c % COL] * (1 - u)), N = slope(D, p), up = r0 * 0.5 * min(1, 0.25 + (u * edgeAt[c % COL]) / 0.16), full = puffed(u * edgeAt[c % COL]), thick = max(flat, full / 2 + flat / 2), q = add(p, N, up + full - thick);
      if (h.strip && abs(p[0]) > h.strip) { end(); continue; }
      run.push([...q, thick]);
    }
    end();
  }
  // Roots all over the scalp, evenly; and a row of them along the hairline.
  const g = PI * (3 - sqrt(5)), roots = [...Array(n)].map((_, i) => { const z = 1 - (1.72 * (i + 0.5)) / n, q = sqrt(max(0, 1 - z * z)), w = i * g; return onHead(D, MID, [Math.cos(w) * q, Math.sin(w) * q, z]); });
  if (!h.strip && h.up < 1) for (let c = 0, w = 0; w < 2 * PI && c < 400; c++) { const f = (w / (2 * PI)) * COL, a = Math.floor(f), t = lerp(edgeAt[a % COL], edgeAt[(a + 1) % COL], f - a), p = skin(w, t - 0.012 - r0 * 0.9); roots.push([...p, 1]); w += (r0 * 1.35) / max(0.12, Math.hypot(p[0] - MID[0], p[1] - MID[1])); }
  // A round mass is small curls all over: each a short turn lying on it, half sunk.
  if (h.puff > 0.03) {
    const c = max(0.03, 1.15 * least / s), m = Math.round(clamp(2.6 / (c * 1.75) ** 2, 80, 900));
    for (let i = 0; i < m; i++) {
      const t = Math.acos(1 - (1.85 * (i + 0.5)) / m), w = (i * g) % (2 * PI), f = (w / (2 * PI)) * COL, e = lerp(edgeAt[Math.floor(f) % COL], edgeAt[(Math.floor(f) + 1) % COL], f % 1), p = skin(w, t);
      if (t > e - 0.025) continue;
      const N = slope(D, p), X = unit([N[1], -N[0], 0.001]), Y = [N[1] * X[2] - N[2] * X[1], N[2] * X[0] - N[0] * X[2], N[0] * X[1] - N[1] * X[0]], o = add(p, N, puffed(e - t) + r0 * 0.5 - c * 0.3), a0 = rnd() * 2 * PI, q = c * lerp(0.45, 0.85, rnd());
      out.push(...lock('Curl', [0, 1, 2, 3].map((k) => { const a = a0 + k * 1.25; return [...add(add(add(o, X, Math.cos(a) * q), Y, Math.sin(a) * q), N, c * 0.12 * k), c * (k === 3 ? 0.6 : 0.82)]; }), s, blend, least));
    }
  }
  for (const [x, y, z, first] of h.puff > 0.03 ? [] : roots) {
    const root = [x, y, z], line = hairline(root, eye, h.line);
    if ((!first && root[2] < line + r0 * 1.6) || (h.strip && abs(root[0]) > h.strip)) continue;
    const front = clamp((-(root[1]) - 0.1) / 0.35, 0, 1), N = slope(D, root), away = unit([root[0] - part, 0, 0])[0], edge = clamp((root[2] - line) / 0.14, 0, 1);
    // Which of the ties it's drawn to: its own side's; of hair half up only what grows above the ears.
    const tie = ties.length && !(h.half > 0.5 && root[2] < 0.7) ? ties[ties.length > 1 && root[0] < 0 ? 1 : 0] : null;
    let L = h.length * lerp(0.86, 1.08, rnd()), p = add(root, N, -r0 * 0.35), pts = [], stop = null;
    // How far off the head this lock lies: those from higher up lie over the others.
    const high = clamp((root[2] - 0.35) / 0.65, 0, 1), off = r0 * 0.35 + h.volume * lerp(0.15, 1, high) * edge ** 0.5;
    if (!tie && h.length < 1.4) L *= lerp(first ? 0.3 : 0.55, 1, clamp((root[2] - eye + 0.27) / (0.3 + 0.3 * h.length), 0, 1)); // (short at the nape)
    if (first && !tie && front > 0.5 && h.back < 0.5) L = min(L, 0.17); // (and out of the eyes)
    if (tie) { const to = add(tie, p, -1); L = min(len(to) * 1.25, 1.4); stop = tie; }
    if (h.fringe && front > 0.45 && !tie && abs(root[0] - part) < 0.25) L = min(L, lerp(0.16, 0.34, h.fringe) * lerp(0.85, 1.1, rnd()));
    const steps = max(3, Math.ceil(L / 0.075)), ds = L / steps, ph = rnd() * 2 * PI, fr = 9 + rnd() * 4;
    let v = unit(N);
    for (let k = 0; k <= steps; k++) {
      const u = k / steps, taper = tie ? 1 - 0.25 * u : u < 0.55 ? 1 : lerp(1, 0.28, ((u - 0.55) / 0.45) ** 1.4);
      let c = p;
      if (h.wave || h.curl) { const a = (0.02 * h.wave + 0.03 * h.curl) * min(1, u * 2.5), t = ph + u * L * (h.curl ? 30 : fr); c = [p[0] + a * Math.sin(t), p[1] + a * (h.curl ? Math.cos(t) : 0.4 * Math.sin(t + 1)), p[2] + (h.curl ? a * 0.5 * Math.sin(t * 0.7) : 0)]; }
      c = pressed(c, r0);
      pts.push([...c, r0 * taper * lerp(0.55, 1, min(1, (u * L) / 0.12))]);
      if (k === steps) break;
      const M = slope(D, p), d = D(...p), held = clamp(1 - (d - off) / 0.12, 0, 1);
      let go;
      if (stop) go = unit(add(stop, p, -1));
      else {
        const hang = u > 0.2 ? 1 : 0.5;
        go = [away * 0.85 * h.down * held * clamp(p[2] * 2 - 0.9, 0, 1), h.back * (0.4 + 0.9 * held) - h.forward * 0.8 * held - 0.5 * h.fringe * front * held, -hang * (h.down * 0.9 + (1 - held) * 0.8)];
        if (!h.back && p[2] > 0.75 && root[1] > 0) go[1] += 0.6; // (the back's hair runs back over the crown)
        go = add(go, M, h.up * 1.1 * (1 - u * 0.4));
      }
      if (held > 0.02 && !(h.up > 1)) { const k2 = go[0] * M[0] + go[1] * M[1] + go[2] * M[2]; go = add(go, M, -k2 * held); } // along the head
      v = unit(add(unit(go), v, k ? 0.55 : 0.12)); p = add(p, v, ds);
      const now = D(...p), want = stop ? (off * (1 - 0.6 * u) + r0 * 0.2) * min(1, (u * L) / 0.14) - r0 * 0.4 * max(0, 1 - (u * L) / 0.14) : off * min(1, (u * L) / 0.14) - r0 * 0.4 * max(0, 1 - (u * L) / 0.14);
      if (now < want) p = add(p, slope(D, p), want - now);
      else if (h.up < 0.3 && u < 0.35 && now > want + 0.01) p = add(p, M, -(now - want) * 0.6);
      p = pressed(p, r0);
    }
    locks.push(pts);
  }
  out.push(...clumped(locks, 9, ties.length && h.half <= 0.5 ? 0.3 : h.clump * clamp(1.45 - 0.6 * h.length, 0.35, 1)).map((l) => (cover ? l.map((q) => [...pressed([q[0], q[1], q[2]], q[3]), q[3]]) : l)).flatMap((p) => lock('Lock', p, s, blend, least)));
  for (const tie of ties) {
    const at = (p) => p.map((c) => c * s);
    if (h.bun > 0.02) { // coils
      const o = add(tie, slope(D, tie), h.bun * 0.55), N = slope(D, tie), X = unit([1, 0, 0]), Y = unit([N[1] * X[2] - N[2] * X[1], N[2] * X[0] - N[0] * X[2], N[0] * X[1] - N[1] * X[0]]);
      out.push({ name: 'Bun', shape: 'sphere', r: h.bun * 0.78 * s, at: at(o), blend: 0.01 * s });
      for (let k = 0; k < 7; k++) { const pts = []; for (let i = 0; i <= 14; i++) { const u = i / 14, a = u * 2.1 * PI + (k * 2 * PI) / 7, b = lerp(-0.9, 1.35, u), q = Math.cos(b) * h.bun * 0.8; pts.push([...add(add(add(o, X, Math.cos(a) * q), Y, Math.sin(a) * q), N, Math.sin(b) * h.bun * 0.8), h.bun * 0.27 * lerp(1, 0.55, u)]); } out.push(...lock('Coil', pts, s, 0.002, least)); }
    }
    if (h.tail > 0.05) {
      out.push({ name: 'Tie', shape: 'sphere', r: 0.062 * s, at: at(tie), blend: 0.01 * s });
      for (let k = 0; k < 34; k++) { const a = rnd() * 2 * PI, q = sqrt(rnd()) * 0.055, pts = [], L = h.tail * lerp(0.8, 1.05, rnd()); let p = [tie[0] + Math.cos(a) * q * 0.5, tie[1] + 0.01, tie[2] + Math.sin(a) * q * 0.5], v = ties.length > 1 ? [Math.sign(tie[0]) * 0.95, 0.3 + Math.cos(a) * 0.12, 0.2 + 0.2 * Math.sin(a)] : [Math.cos(a) * 0.12, 1, 0.25 + 0.2 * Math.sin(a)]; for (let i = 0; i <= 12; i++) { const u = i / 12; pts.push([p[0] + 0.012 * Math.sin(u * 7 + a), p[1], p[2], 0.024 * (u < 0.6 ? 1 : lerp(1, 0.22, (u - 0.6) / 0.4))]); v = unit(add(v, [0, -0.05, -0.62])); p = add(p, v, L / 12); const d = D(...p); if (d < 0.05) p = add(p, slope(D, p), 0.05 - d); } out.push(...lock('Tail', pts, s, 0.006, least)); }
    }
    if (h.braid > 0.05) out.push(...plait('Braid', add(tie, [0, 0.03, -0.02]), h.braid, 0.072, s, least, 0.02));
  }
  return together('Hair', out, blend * s);
}

export function beardShapes(set, b, s, { seed = 1, thin = 0.3 } = {}) {
  const D = headDistance(set), { eyes } = headOf(set), eye = eyes[0].c[2], rnd = chance(seed + 5), out = [], least = min(thin, 0.04 * s), r0 = max(b.r, least / s), n = Math.round(clamp(1500 * (0.022 / r0) ** 1.6, 160, 1900)), g = PI * (3 - sqrt(5)), mid = [0, -0.12, 0.3];
  const locks = [], mouth = eye - 0.285, wide = abs(eyes[0].c[0]) * 1.05, nose = eye - 0.2;
  const grow = (root, L, comb) => {
    const steps = max(2, Math.ceil(L / 0.05)), pts = []; let p = add(root, slope(D, root), r0 * 0.15), v = comb;
    for (let k = 0; k <= steps; k++) { const u = k / steps; pts.push([p[0] + 0.008 * Math.sin(u * 9 * L * 3 + root[0] * 40) * u, p[1], p[2], r0 * (u < 0.5 ? 1 : lerp(1, 0.3, (u - 0.5) * 2))]); if (k === steps) break; v = unit(add(v, [-root[0] * 0.8 * u, -0.08, -0.7])); p = add(p, v, L / steps); const d = D(...p), want = r0 * 0.4; if (d < want) p = add(p, slope(D, p), want - d); }
    locks.push(pts);
  };
  if (b.chin || b.cheek) for (let i = 0; i < n; i++) {
    const z = 0.75 - (1.6 * (i + 0.5)) / n, q = sqrt(max(0, 1 - z * z)), w = i * g, dir = [Math.cos(w) * q, Math.sin(w) * q, z]; if (dir[1] > 0.35) continue;
    const p = onFace(D, mid, dir), x = abs(p[0]), chin = clamp(1 - (x - 0.06) / 0.14, 0, 1);
    const top = x < wide * 0.95 ? mouth - 0.075 : lerp(mouth + 0.02, eye - 0.04, clamp((x - wide) / 0.16, 0, 1) ** 1.2); // from the lip's corner up to the ear
    if (p[2] > top || p[2] < -0.1 || p[1] > 0.0 || (!b.cheek && x > 0.13)) continue;
    const L = lerp(b.cheek, b.chin, chin) * lerp(0.85, 1.1, rnd()); if (L < 0.012) continue;
    grow(p, L, unit([p[0] * 0.5, -0.25, -1]));
  }
  if (b.lip) for (let k = 0; k < 40; k++) { const t = ((k + 0.5) / 40) * 2 - 1, x = t * wide * 0.72, p = onFace(D, [x * 0.5, -0.1, lerp(nose, mouth, 0.42)], unit([x * 0.55, -0.45, 0])); grow(p, b.lip * lerp(0.75, 1.1, abs(t)), unit([t > 0 ? 1 : -1, -0.15, -0.25 - 0.5 * (1 - abs(t))])); }
  out.push(...clumped(locks, 7, 0.6).flatMap((p) => lock('Beard', p, s, 0, least)));
  if (b.braid > 0.5) { const p = onFace(D, mid, unit([0, -0.75, -0.62])); out.push(...plait('Braid', add(p, [0, -0.02, 0.0]), b.chin * 1.1, 0.055, s, least, -0.02)); }
  return together('Beard', out, r0 * 0.3 * s);
}
