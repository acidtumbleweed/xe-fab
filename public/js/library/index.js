// The library: packs of assets (faces, bodies, hands, bolts, gears...) that recipes use by name, each made for the
// settings it's given, so one asset is every size and style of its kind.
//
// In a recipe:  {name, shape: "asset", asset: "people/head", set: {...its settings}, scale?, on?: "Body/neck",
//                of?: "Body", at?, turn?, op?, blend?, mirror?, repeat?}
//   on: an anchor another asset gives (its node's name / the anchor): the asset, or any other shape, sits in the
//       anchor's own frame, at and turn counting from there, and takes its size from it when none is set.
//   of: an asset that follows another (clothes of a body): made from that one's settings, in its place.
//
// A pack:       {id, name, about, assets: [asset, ...], one?: what's put on its assets is one thing with them, printed as one
//                 (a figure in a part for each colour), so its parts may run into each other}
// An asset:     {id, name, group, about, settings: {key: setting}, make(set, ctx) → {shapes, anchors?, notes?}, joins?, op?}
//   make gives plain shapes (sculpt.js) in millimetres in the asset's own frame, and anchors {name: {m | at, turn, size}}.
//   joins: its shapes go into the list one by one (an eye's socket cuts the face it's put on); without it they're made
//   first and go in as one (a nut keeps its hole to itself). op: what it does unless the recipe says ("cut": a hole).
//   ctx: {of: the asset it follows {asset, set, size, others: the settings of the others of its kind that follow it}, size: the anchor's}.
// A setting:    {about, choice: {name: anything}, default, mix?: true} (mix: styles are sets of numbers, so
//                 "round 0.6 + square 0.4" is one too), {about, number: [least, most], default, unit?}, {about, flag: true, default},
//                 {about, amounts: {name: ...}} (numbers from -1 to 1 by name)
//                 or {about, list: [names], default: []}. A default may be null: the asset (or its anchor) decides.

import { hardware } from './hardware.js';
import { people } from './people.js';
import { props } from './props.js';

export const PACKS = [people, props, hardware];

const byId = new Map();
for (const p of PACKS) for (const a of p.assets) { a.key = `${p.id}/${a.id}`; a.pack = p; byId.set(a.key, a); }

export const assetOf = (key) => byId.get(String(key || '')) || null;
export const assets = () => [...byId.values()];

// ---- Settings ------------------------------------------------------------------------------------------------------

const r3 = (n) => Math.round(n * 1000) / 1000;
const list = (o) => Object.keys(o).join(', ');

// "round 0.6 + square 0.4", "round + square" or {round: 0.6, square: 0.4} → [[name, share], ...], shares adding up to 1.
export function mixOf(value, choice) {
  const pairs = value && typeof value === 'object' && !Array.isArray(value) ? Object.entries(value) : String(value ?? '').split('+').map((t) => { const m = t.trim().match(/^(.*?)[\s:]*([\d.]+)?%?$/); return [m[1].trim(), m[2] === undefined ? 1 : Number(m[2])]; });
  const good = pairs.map(([k, v]) => [k.toLowerCase(), Number(v)]).filter(([k, v]) => Object.hasOwn(choice, k) && v > 0);
  const all = good.reduce((n, [, v]) => n + v, 0);
  return all ? good.map(([k, v]) => [k, r3(v / all)]) : [];
}
// The numbers of a mix: each the shares' average (what isn't a number: the biggest share's).
export function mixed(mix, choice) {
  const top = mix.reduce((a, b) => (b[1] > a[1] ? b : a)), out = { ...choice[top[0]] };
  for (const [name] of mix) for (const [k, v] of Object.entries(choice[name])) if (typeof v === 'number') out[k] ??= 0; // (features name only what they change)
  for (const k of Object.keys(out)) if (typeof out[k] === 'number') out[k] = mix.reduce((n, [name, v]) => n + v * (choice[name][k] ?? 0), 0);
  return out;
}

// Settings as given → the ones that can be used, saying what was changed. Only what differs from the asset's own is kept.
export function checkSettings(asset, raw, name, problems) {
  const out = {}, src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  for (const [key, value] of Object.entries(src)) {
    const s = asset.settings[key];
    if (!s) { problems.push(`${name}: ${asset.key} has no setting "${String(key).slice(0, 40)}" (${list(asset.settings)}): left out.`); continue; }
    if (value === null || value === undefined) continue;
    if (s.choice && s.mix) {
      const mix = mixOf(value, s.choice);
      if (!mix.length) { problems.push(`${name}: ${key} is one of ${list(s.choice)}, or a mix ("a 0.6 + b 0.4"): ${s.default ?? 'the usual'} used.`); continue; }
      out[key] = mix.length === 1 ? mix[0][0] : mix.map(([k, v]) => `${k} ${v}`).join(' + ');
    } else if (s.choice) {
      const v = String(value).toLowerCase(), k = Object.keys(s.choice).find((c) => c.toLowerCase() === v);
      if (!k) { problems.push(`${name}: ${key} is one of ${list(s.choice)}: ${s.default ?? 'the usual'} used.`); continue; }
      out[key] = k;
    } else if (s.number) {
      const v = Number(value), [lo, hi] = s.number;
      if (!Number.isFinite(v)) { problems.push(`${name}: ${key} is a number from ${lo} to ${hi}.`); continue; }
      if (v < lo || v > hi) problems.push(`${name}: ${key} goes from ${lo} to ${hi}.`);
      out[key] = r3(Math.min(hi, Math.max(lo, v)));
    } else if (s.amounts) {
      const got = {};
      for (const [k, v] of Object.entries(value && typeof value === 'object' ? value : {})) { const n = Object.keys(s.amounts).find((c) => c === k.toLowerCase().trim()); if (!n || !Number.isFinite(Number(v))) problems.push(`${name}: ${key} takes numbers from -1 to 1 for ${list(s.amounts)}; not "${k.slice(0, 40)}".`); else if (Number(v)) got[n] = r3(Math.min(1.4, Math.max(-1.4, Number(v)))); }
      if (Object.keys(got).length) out[key] = got;
    } else if (s.flag) out[key] = value === true || value === 'true' || value === 'yes';
    else if (s.list) {
      const all = (Array.isArray(value) ? value : String(value).split(/[,+]/)).map((v) => String(v).trim().toLowerCase()).filter(Boolean);
      const bad = all.filter((v) => !s.list.includes(v));
      if (bad.length) problems.push(`${name}: ${key} takes ${s.list.join(', ')}; not ${bad.join(', ').slice(0, 80)}.`);
      out[key] = s.list.filter((v) => all.includes(v));
    }
  }
  return out;
}

// An asset's whole settings for make: what's set over its own; a mix as {mix, ...its numbers}.
export function fullSettings(asset, set = {}) {
  const out = {};
  for (const [k, s] of Object.entries(asset.settings)) {
    const v = set[k] ?? s.default ?? null;
    out[k] = s.mix && v !== null ? mixed(mixOf(v, s.choice), s.choice) : v;
  }
  return out;
}

// ---- What the assistant reads: every asset with its settings and anchors ---------------------------------------------

export function libraryGuide() {
  const setting = ([k, s]) => {
    const usual = s.default === null || s.default === undefined || (s.list && !s.default.length) ? '' : ` = ${s.default}`;
    const kind = s.choice ? Object.keys(s.choice).join('|') + (s.mix ? ' (mixable)' : '') : s.number ? `${s.number[0]}..${s.number[1]}${s.unit ? ' ' + s.unit : ''}` : s.flag ? 'true|false' : s.amounts ? `{name: -1..1} of ${Object.keys(s.amounts).join(', ')}` : `any of [${s.list.join(', ')}]`;
    return `    ${k}: ${kind}${usual}${s.about ? ` - ${s.about}` : ''}`;
  };
  return PACKS.map((p) => [`PACK ${p.id} (${p.name}): ${p.about}`, ...p.assets.map((a) => [
    `- ${a.key}: ${a.about}${a.of ? ` Give "of".` : ''}${a.op ? ` op is "${a.op}" unless you say.` : ''}${a.anchors ? ` Anchors: ${a.anchors.join(', ')}.` : ''}`,
    ...Object.entries(a.settings).map(setting)].join('\n'))].join('\n')).join('\n\n');
}
