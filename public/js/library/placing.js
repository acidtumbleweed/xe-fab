// Adding, changing and taking away a recipe's library pieces, as a person does it by hand: the piece goes where it
// belongs (clothes on the body, a hat on the head, a staff in a hand that then closes), in a part of its own with its
// colour. Every function takes a recipe and gives a new one; the page checks it like any other (normalizeBuild).

import { assetOf, fullSettings } from './index.js';

const copy = (v) => JSON.parse(JSON.stringify(v)), KIND = { body: 'people/body', head: 'people/head' };
const walk = (list, f, part) => { for (const n of list) { f(n, list, part); if (n.shapes) walk(n.shapes, f, part); } };

// Every library piece in a recipe: [{name, asset, set, part (its part's name), index, on, of}]
export function piecesIn(build) {
  const out = [];
  build.parts.forEach((p, index) => walk(p.shapes, (n) => { if (n.shape === 'asset') out.push({ name: n.name, asset: n.asset, set: n.set || {}, part: p.name, index, on: n.on || null, of: n.of || null, at: n.at || null, turn: n.turn || null }); }));
  return out;
}
// What a name says of another piece: "Body/left hand" → "Body".
const hostOf = (n) => n.of || (n.on ? n.on.split('/')[0] : null);
const free = (taken, name) => { let out = name, i = 2; while (taken.has(out.toLowerCase())) out = `${name} ${i++}`; taken.add(out.toLowerCase()); return out; };
const named = (build) => { const out = new Set(); for (const p of build.parts) { out.add(p.name.toLowerCase()); walk(p.shapes, (n) => out.add(String(n.name).toLowerCase())); } return out; };
const find = (build, name) => { let got = null; for (const p of build.parts) walk(p.shapes, (n, list, part) => { if (!got && n.shape === 'asset' && n.name.toLowerCase() === String(name).toLowerCase()) got = { n, list, part }; }, p); return got; };

// Where a thing can go in this recipe: [{value: '' | 'Body/left hand' | 'Body', text}], the usual one first.
export function placesFor(build, thing) {
  const a = assetOf(thing.asset), all = piecesIn(build);
  if (a.of) return all.filter((q) => q.asset === KIND[a.of]).reverse().map((q) => ({ value: q.name, text: q.part }));
  if (thing.person) return [];
  if (thing.cuts || (a.op === 'cut')) return build.parts.map((p, i) => ({ value: String(i), text: p.name }));
  const out = [];
  for (const q of all) for (const s of assetOf(q.asset)?.anchors || []) { const anchor = s.replace(/ \(.*$/, ''); if (/neck|ground|wrist|ear|eye|nose|mouth|chin/.test(anchor) && anchor !== thing.on) continue; out.push({ value: `${q.name}/${anchor}`, text: `${q.part}: ${anchor}`, usual: anchor === thing.on && !all.some((o) => o.on === `${q.name}/${anchor}`) }); }
  // (that hand full: the other one)
  if (/hand$/.test(thing.on || '') && !out.some((o) => o.usual)) { const other = thing.on.startsWith('left') ? 'right hand' : 'left hand', o = out.filter((q) => q.value.endsWith('/' + other) && !all.some((x) => x.on === q.value)).pop(); if (o) o.usual = true; }
  const usual = out.filter((o) => o.usual).pop(), rest = out.filter((o) => o !== usual), alone = { value: '', text: 'By itself, on the ground' };
  return (usual ? [usual, alone, ...rest] : [alone, ...out]).map(({ value, text }) => ({ value, text }));
}
// How tall the figures here are: the tallest body's height; or null.
export function figureHeight(build) {
  const all = piecesIn(build).filter((q) => q.asset === KIND.body).map((q) => fullSettings(assetOf(q.asset), q.set));
  return all.length ? all.reduce((h, s) => Math.max(h, s.height), 0) : null;
}
// Somebody to wear a thing, and what they have on besides it.
const usualBody = (height) => ({ body: { height, pose: 'relaxed' }, head: {} }), SHIRT = [['shirt', '#ece6d8']], TROUSERS = [['trousers', '#4e4a45']];
const besides = (wear) => [...(/^(t-)?shirt$/.test(wear) ? [] : SHIRT), ...(/^(trousers|shorts|dungarees)$/.test(wear) ? [] : TROUSERS)];

// Clothes that go in the same place, right on the skin: one takes the other's.
const SAME = [['t-shirt', 'shirt'], ['trousers', 'shorts', 'dungarees']];
function takeOff(build, body, wear) {
  const off = SAME.filter((g) => wear.some((w) => g.includes(w))).flat(), gone = [];
  for (const q of piecesIn(build)) {
    if (q.asset !== 'people/clothes' || (hostOf(q) || '').toLowerCase() !== body.toLowerCase()) continue;
    const got = find(build, q.name), list = got.n.set?.wear, keep = Array.isArray(list) ? list.filter((w) => !off.includes(w)) : null;
    if (!keep || keep.length === list.length) continue;
    gone.push(...list.filter((w) => off.includes(w)));
    if (keep.length) got.n.set = { ...got.n.set, wear: keep }; else got.list.splice(got.list.indexOf(got.n), 1);
  }
  build.parts = build.parts.filter((p) => p.shapes.length);
  return gone;
}

// place: one of placesFor's values; set: settings on top of the thing's own; color. → {build, name, also: what else was
// done, in words}
export function addThing(from, thing, { place = null, set = {}, color = null, height = 75 } = {}) {
  const build = copy(from), taken = named(build), a = assetOf(thing.asset), also = [], H = figureHeight(build);
  const part = (name, shapes, more = {}) => { const p = { name: free(new Set(build.parts.map((q) => q.name.toLowerCase())), name), color: color || thing.color, shapes, ...more }; build.parts.push(p); return p; };
  const beside = () => { const n = build.parts.filter((p) => p.at && !p.at[2]).length + (build.parts.length ? 1 : 0); return n ? { at: [Math.round((H || 40) * (n % 2 ? 0.62 : -0.62) * Math.ceil(n / 2)), 0, 0] } : {}; };
  const addPerson = (body, head, { dressed, hair }, name, tint, where = {}) => {
    const b = free(taken, 'Body'), h = free(taken, 'Head');
    part(name, [{ name: b, shape: 'asset', asset: KIND.body, set: body }, { name: h, shape: 'asset', asset: KIND.head, on: `${b}/neck`, set: head }], { color: tint, ...where });
    if (hair) { const called = free(taken, 'Hair'); part(called, [{ name: called, shape: 'asset', asset: 'people/hair', of: h, set: { style: hair[0] } }], { color: hair[1], ...where }); }
    for (const [worn, tone] of dressed) { const list = worn.split(','), called = free(taken, list.map((q, i) => (i ? q : q[0].toUpperCase() + q.slice(1))).join(' and ')); part(called, [{ name: called, shape: 'asset', asset: 'people/clothes', of: b, set: { wear: list } }], { color: tone, ...where }); }
    return { body: b, head: h };
  };
  if (thing.person) {
    const tall = set.height || Math.round((H || height) * (thing.scale || 1)), it = addPerson({ height: tall, pose: 'relaxed', ...thing.set, ...set }, thing.person, thing, thing.name, color || thing.color, beside());
    return { build, name: it.body, also };
  }
  const settings = { ...thing.set, ...set }, name = free(taken, thing.name), n = { name, shape: 'asset', asset: thing.asset, set: settings };
  if (a.of) {
    let host = place && find(build, place)?.n.name;
    if (!host) host = piecesIn(build).filter((q) => q.asset === KIND[a.of]).pop()?.name;
    if (!host) { const u = usualBody(height), it = addPerson(u.body, u.head, { dressed: besides(thing.set.wear?.[0]) }, 'Person', '#d9ad90'); host = it[a.of]; also.push('a person to wear it'); }
    const gone = thing.asset === 'people/clothes' ? takeOff(build, host, settings.wear || []) : [];
    if (gone.length) also.push(`the ${gone.join(' and ')} taken off`);
    part(name, [{ ...n, of: host }]);
    return { build, name, also };
  }
  if (thing.cuts || a.op === 'cut') {
    const into = build.parts[Number(place) || 0];
    if (!into) return { build, name: null, also: ['nothing: it cuts into a part, and there is none yet'] };
    into.shapes.push(n);
    return { build, name, also };
  }
  const where = place ?? placesFor(build, thing)[0]?.value ?? '';
  if (where) {
    n.on = where;
    const [host, anchor] = [where.slice(0, where.indexOf('/')), where.slice(where.indexOf('/') + 1)], side = /^(left|right) hand$/.exec(anchor)?.[1], got = find(build, host);
    if (side && thing.hold && got?.n.asset === KIND.body) { // the hand closes round it
      const b = (got.n.set ||= {}); b[`${side}_hand`] = thing.hold.hand;
      if (thing.pose) { b.pose = thing.pose; delete b.left_arm; delete b.right_arm; also.push(`the pose "${thing.pose}"`); } else if (thing.hold.arm) { b[`${side}_arm`] = thing.hold.arm; also.push(`the ${side} arm set to hold it`); }
    }
    part(name, [n]);
    return { build, name, also };
  }
  if (thing.tall && H && settings[thing.tall[0]] === undefined) settings[thing.tall[0]] = Math.round(H * thing.tall[1] * 10) / 10;
  if (thing.under) {
    // A base goes under who's there: they stand on it.
    const alone = []; for (const p of build.parts) walk(p.shapes, (q) => { if (q.asset === KIND.body && !q.on) alone.push([q, p]); });
    build.parts.push({ name: free(new Set(build.parts.map((q) => q.name.toLowerCase())), name), color: color || thing.color, shapes: [n] });
    if (alone.length) { const [q, p] = alone[0]; q.on = `${name}/top`; delete p.at; also.push(`${q.name} set on it`); }
    return { build, name, also };
  }
  part(name, [n], beside());
  return { build, name, also };
}

// Other settings for a piece, or another place, or a nudge. A setting of null goes back to the usual.
export function changePiece(from, name, { set = {}, on, of, at, turn } = {}) {
  const build = copy(from), got = find(build, name);
  if (!got) return build;
  const { n } = got; n.set = { ...(n.set || {}) };
  for (const [k, v] of Object.entries(set)) if (v === null || v === undefined) delete n.set[k]; else n.set[k] = v;
  if (on !== undefined) { if (on) n.on = on; else delete n.on; }
  if (of) n.of = of;
  for (const [k, v] of Object.entries({ at, turn })) if (v !== undefined) { if (v && v.some((c) => c)) n[k] = v; else delete n[k]; }
  return build;
}
// All that goes with a piece: what's on it or worn on it, and on those.
export function goesWith(build, name) {
  const out = [], look = (host) => { for (const q of piecesIn(build)) if ((hostOf(q) || '').toLowerCase() === host.toLowerCase() && !out.includes(q.name)) { out.push(q.name); look(q.name); } };
  look(name);
  return out;
}
export function removePiece(from, name) {
  const build = copy(from), base = find(build, name);
  if (!base) return build;
  // Who stood on it stands on the ground again; what's worn or held goes too.
  if (base.n.asset !== KIND.body && base.n.asset !== KIND.head) for (const q of piecesIn(build)) if (hostOf(q)?.toLowerCase() === name.toLowerCase()) delete find(build, q.name).n.on;
  for (const q of [...goesWith(build, name), name]) { const got = find(build, q); if (got) got.list.splice(got.list.indexOf(got.n), 1); }
  build.parts = build.parts.filter((p) => p.shapes.length);
  return build;
}
