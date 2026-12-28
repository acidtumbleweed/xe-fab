// The library as a person browses it: shelves of things to pick, each with a picture (public/img/library/<id>.webp,
// made by bin/library-pictures.mjs), what it's made with, and where it usually goes. An asset with many styles is
// many things here ("Top hat", "Long coat"). Names only: what they are is in the packs.

import { HAIR, BEARDS } from './hair.js';
import { assetOf } from './index.js';

const title = (s) => s[0].toUpperCase() + s.slice(1), slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const SKIN = '#d9ad90', GOLD = '#d8ab3c', LEATHER = '#6b4528', STEEL = '#aab2bd', WOOD = '#8a5e38', STONE = '#8d929b', LINEN = '#ece6d8';

// One thing: {id, name, asset, set, color, about?, on? (which anchors it usually goes to), hold? (what the arm and the
// hand that hold it do), tall? (how tall it is beside a figure, in shares of its height: [setting, share]), person?}
const thing = (asset, name, set = {}, more = {}) => ({ id: slug(`${asset.split('/')[1]} ${name}`), name, asset, set, ...more });

// People come dressed: [garments worn together, colour] for each colour.
const PLAIN = [['shirt', '#ece6d8'], ['trousers', '#4e4a45'], ['boots', '#5b3b22']];
const person = (name, body, head, dressed = PLAIN, more = {}) => thing('people/body', name, body, { person: head, dressed, color: SKIN, scale: 1, ...more });
const wear = (name, color, about, more = {}) => thing('people/clothes', name, { wear: [name.toLowerCase()] }, { color, about, ...more });
const hats = (color, ...names) => names.map((n) => thing('people/headwear', title(n), { style: n }, { color }));
const jewel = (name, about, more = {}) => thing('people/jewellery', name, { wear: [name.toLowerCase()] }, { color: GOLD, about, ...more });
const held = (id, name, arm, hand, color, set = {}, more = {}) => thing('props/' + id, name, set, { color, hold: { arm, hand }, on: 'right hand', ...more });
const stands = (id, name, color, tall, set = {}, more = {}) => thing('props/' + id, name, set, { color, tall, ...more });
const part = (id, name, set = {}, more = {}) => thing('hardware/' + id, name, set, { color: STEEL, ...more });

export const SHELVES = [
  { group: 'Characters', name: 'People', items: [
    person('Woman', { figure: 'feminine' }, { figure: 'feminine' }, [['shirt', '#7fa3b8'], ['trousers', '#3f434d'], ['shoes', '#3a2618']], { hair: ['wavy', '#5a3620'] }), person('Man', { figure: 'masculine' }, { figure: 'masculine' }, [['shirt', '#b9543f'], ['trousers', '#4e4a45'], ['boots', '#4a2f1c']], { hair: ['short', '#3a2618'] }),
    person('Girl', { figure: 'feminine', age: 'child' }, { figure: 'feminine', years: 9 }, [['t-shirt', '#e0a53c'], ['dungarees', '#3c5a80'], ['shoes', '#8c2f39']], { hair: ['pigtails', '#a8642e'], scale: 0.75 }), person('Boy', { figure: 'masculine', age: 'child' }, { figure: 'masculine', years: 9 }, [['t-shirt', '#5c9a6a'], ['trousers', '#6a5a48'], ['shoes', '#3a3d44']], { hair: ['tousled', '#5a3620'], scale: 0.75 }),
    person('Old woman', { figure: 'feminine', age: 'old' }, { figure: 'feminine', years: 75 }, [['shirt', '#ece6d8'], ['long skirt', '#5a4a6a'], ['shoes', '#3a2618']], { hair: ['bun', '#c9ccd1'], scale: 0.95 }), person('Old man', { figure: 'masculine', age: 'old' }, { figure: 'masculine', years: 75 }, [['shirt', '#ece6d8'], ['trousers,vest', '#5a5348'], ['shoes', '#3a2618']], { hair: ['balding', '#c9ccd1'], scale: 0.97 }),
    person('Elf', { folk: 'elf', figure: 'feminine' }, { figure: 'feminine', ears: 'elf', years: 25 }, [['tunic', '#5c7a4c'], ['trousers', '#6a5a40'], ['tall boots,belt', '#5b3b22']], { hair: ['long', '#e3d3a2'], scale: 1.03 }), person('Dwarf', { folk: 'dwarf', figure: 'masculine' }, { figure: 'masculine', years: 50 }, [['tunic', '#8c3f2f'], ['trousers', '#4e4a45'], ['boots,belt', '#4a2f1c']], { hair: ['long', '#8a4422'], scale: 0.75 }),
    person('Halfling', { folk: 'halfling' }, { ears: 'half-elf' }, [['shirt', '#ece6d8'], ['trousers', '#6b4528'], ['vest', '#b98a35']], { hair: ['curly', '#6a3c1e'], scale: 0.6 }), person('Gnome', { folk: 'gnome', figure: 'masculine' }, { figure: 'masculine', years: 65, ears: 'half-elf' }, [['tunic', '#4b5f8a'], ['trousers', '#6a5a48'], ['boots,belt', '#5b3b22']], { hair: ['tousled', '#dfe1e4'], scale: 0.55 }),
    person('Goblin', { folk: 'goblin' }, { ears: 'goblin' }, [['tunic', '#6a5a40'], ['trousers,belt', '#4b301d']], { scale: 0.65, color: '#6f9a5c' }), person('Orc', { folk: 'orc', figure: 'masculine' }, { figure: 'masculine', ears: 'half-elf' }, [['trousers', '#4e4a45'], ['leather armour,boots,bracers', '#5b3b22']], { hair: ['topknot', '#26221f'], scale: 1.08, color: '#6a9566' }),
    person('Ogre', { folk: 'ogre', figure: 'masculine' }, { figure: 'masculine', face: 'round', jaw: 'jutting 0.6 + strong 0.4', nose: 'broad 0.5 + big 0.5', eyebrows: 'bushy', ears: 'large', weight: 0.6 }, [['tunic', '#6a4a35'], ['trousers,belt', '#4b3a2a']], { scale: 1.4, color: '#b9a583' }), person('Giant', { folk: 'giant', figure: 'masculine' }, { figure: 'masculine' }, [['tunic', '#7a7f88'], ['trousers', '#4e4a45'], ['fur collar,boots,belt', '#5b3b22']], { hair: ['swept back', '#4a2f1c'], scale: 2 }),
  ] },
  { group: 'Characters', name: 'Hair and beards', items: [
    ...Object.keys(HAIR).filter((n) => n !== 'none').map((n) => thing('people/hair', /tail|bun|knot|braid|afro|mohawk|bob|curl/.test(n) ? title(n === 'curly' ? 'curls' : n) : `${title(n)} hair`, { style: n }, { color: '#4a2f1c' })),
    ...Object.keys(BEARDS).filter((n) => n !== 'none').map((n) => thing('people/beard', `${title(n)}${/beard|goatee|moustache|stubble/.test(n) ? '' : ' beard'}`, { style: n }, { color: '#4a2f1c' })),
  ] },
  { group: 'Characters', name: 'Heads, hands and feet', items: [thing('people/head', 'Head', {}, { color: SKIN, on: 'neck' }), thing('people/hand', 'Hand', { pose: 'open' }, { color: SKIN }), thing('people/foot', 'Foot', {}, { color: SKIN })] },
  { group: 'Clothes', name: 'Shirts and dresses', items: [
    wear('T-shirt', '#6f93ad'), wear('Shirt', LINEN), wear('Tunic', '#5c7a4c', 'to mid thigh'), wear('Vest', '#7d3b34'), wear('Bodice', '#5d3a2a', 'laced in front, over a dress or a shirt'), wear('Dress', '#58a0a0', 'to the knee, short sleeves'), wear('Robe', '#4b3f78', 'to the ground'),
    wear('Wide sleeves', '#4b3f78', 'open, hanging from the elbow: over a robe, a dress or a tunic'), wear('Puffed sleeves', '#d9c9a4', 'at the shoulders'), wear('Necktie', '#2f4b7d'), wear('Bow tie', '#2b2b30'),
  ] },
  { group: 'Clothes', name: 'Trousers and skirts', items: [wear('Trousers', '#4e4a45'), wear('Shorts', '#7a6a50'), wear('Dungarees', '#3c5a80', 'with a bib and straps'), wear('Braces', '#7d2f2f', 'two straps over the shoulders'), wear('Skirt', '#7a5a8a'), wear('Long skirt', '#7a6a50'), wear('Apron', LINEN, 'with a bib'), wear('Waist apron', LINEN, 'no bib'), wear('Tabard', '#8c2f39', 'a panel before and behind'), wear('Socks', LINEN, 'to the knee'), wear('Leg wraps', '#b7a789', 'cloth wound up the shins')] },
  { group: 'Clothes', name: 'Coats and cloaks', items: [wear('Jacket', LEATHER, 'worn open'), wear('Long coat', '#39443a', 'to the knee, worn open'), wear('Cloak', '#3f5a3a', 'long, open in front'), wear('Cape', '#8c2f39', 'to the thigh'), wear('Mantle', '#6a5a48', 'over the shoulders'), wear('Fur collar', '#7a5232'), wear('Hood', '#3f5a3a', 'lying on the back (up: see Hats)'), wear('Scarf', '#b05a3a')] },
  { group: 'Clothes', name: 'Shoes, gloves and belts', items: [wear('Boots', '#5b3b22'), wear('Tall boots', '#4a2f1c'), wear('Shoes', '#3a2618'), wear('Sandals', LEATHER, 'on bare feet'), wear('Gloves', LEATHER), wear('Cuffs', LEATHER), wear('Bracers', LEATHER, 'leather round the forearms'), wear('Belt', '#4b301d'), wear('Pouch', LEATHER, 'on a belt'), wear('Sash', '#b98a35', 'round the waist'), wear('Strap', LEATHER, 'across the chest: for a bag or a pack')] },
  { group: 'Clothes', name: 'Armour', items: [wear('Padded jacket', '#a08c6a'), wear('Leather armour', LEATHER), wear('Mail shirt', STEEL), wear('Scale shirt', STEEL), wear('Breastplate', STEEL), wear('Shoulder pads', STEEL), wear('Neck guard', STEEL), wear('Hip plates', STEEL), wear('Forearm guards', STEEL), wear('Shin guards', STEEL), ...hats(STEEL, 'open helmet', 'nose helmet', 'full helmet', 'horned helmet')] },
  { group: 'Clothes', name: 'Hats and glasses', items: [...hats('#5a4632', 'wide hat', 'feathered cap'), ...hats('#4b3f78', 'wizard hat'), ...hats('#2b2b30', 'top hat', 'bowler'), ...hats('#8c2f39', 'beret', 'knit cap', 'headscarf', 'headband'), ...hats('#3f5a3a', 'hood'), ...hats(STEEL, 'glasses'), ...hats(LEATHER, 'goggles'), ...hats('#2b2b30', 'eye patch')] },
  { group: 'Clothes', name: 'Jewellery and crowns', items: [
    jewel('Amulet', 'a pendant on a cord'), jewel('Beads', 'round the neck'), jewel('Long beads', 'to the waist'), jewel('Chain', 'heavy, with a badge'), jewel('Torc', 'a stiff ring open in front'), jewel('Choker', 'close on the neck'), jewel('Brooch', 'on the left of the chest'), jewel('Armbands'), jewel('Bangles'), jewel('Rings'), jewel('Key ring', 'on the hip, from a belt'),
    ...['studs', 'hoops', 'drops', 'long drops'].map((n) => thing('people/earrings', n === 'studs' ? 'Ear studs' : n === 'hoops' ? 'Hoop earrings' : n === 'drops' ? 'Drop earrings' : 'Long earrings', { style: n }, { color: GOLD })),
    ...hats(GOLD, 'crown', 'circlet', 'tiara', 'laurel'), ...hats('#e08aa0', 'flower crown'),
  ] },
  { group: 'Things', name: 'To hold', items: [
    ...['plain', 'gnarled', 'crook', 'crystal', 'orb', 'lantern', 'rings'].map((n) => held('staff', n === 'crook' ? 'Shepherd’s crook' : n === 'plain' || n === 'gnarled' ? `${title(n)} staff` : `Staff with ${{ crystal: 'a crystal', orb: 'an orb', lantern: 'a lantern', rings: 'rings' }[n]}`, 'hold up', 'grip', WOOD, { style: n })),
    held('wand', 'Wand', 'forward', 'grip', WOOD), held('orb', 'Orb', 'offer', 'open', '#7fc4e8'), held('torch', 'Torch', 'hold up', 'grip', WOOD), held('lantern', 'Lantern', 'forward', 'grip', '#b98a35'),
    held('book', 'Closed book', 'bent', 'grip', '#7d2f2f'), held('book', 'Open book', 'offer', 'flat', LINEN, { open: true }), held('scroll', 'Scroll', 'bent', 'grip', '#e0cfa4'), held('scroll', 'Open scroll', 'bent', 'grip', '#e0cfa4', { open: true }), held('map', 'Map', 'bent', 'grip', '#e0cfa4'),
    ...['round', 'tall', 'flask', 'square'].map((n) => held('potion', n === 'flask' ? 'Potion flask' : `${title(n)} potion`, 'bent', 'grip', '#58b07a', { style: n })), held('mug', 'Mug', 'bent', 'grip', WOOD), held('tray', 'Tray of food', 'offer', 'flat', WOOD), held('banner', 'Banner', 'hold up', 'grip', '#8c2f39'),
    held('lute', 'Lute', null, 'grip', '#a8703a', {}, { on: 'left hand', pose: 'play' }),
  ] },
  { group: 'Things', name: 'To carry', items: [thing('props/backpack', 'Backpack', {}, { color: LEATHER, on: 'back' }), thing('props/satchel', 'Satchel', {}, { color: LEATHER, on: 'hips' }), thing('props/rope', 'Coil of rope', {}, { color: '#c0a070', on: 'hips' })] },
  { group: 'Things', name: 'Wings and tails', items: [
    ...['feathered', 'bat', 'insect'].map((n) => thing('props/wings', `${title(n)} wings`, { style: n }, { color: { feathered: '#e6e6ea', bat: '#7a2630', insect: '#a8d4dc' }[n], on: 'back' })),
    ...['smooth', 'spade', 'furry', 'lizard'].map((n) => thing('props/tail', `${title(n)} tail`, { style: n }, { color: { smooth: SKIN, spade: '#8c2f39', furry: '#8a5e38', lizard: '#5f9a4c' }[n], on: 'hips' })),
  ] },
  { group: 'Things', name: 'Bases', items: ['smooth', 'earth', 'cobbles', 'flagstones', 'planks', 'grass', 'rock', 'snow'].map((n) => stands('base', `${title(n)} base`, { smooth: '#3a3d44', earth: '#5f4a38', cobbles: STONE, flagstones: STONE, planks: WOOD, grass: '#5c7a4c', rock: '#74787f', snow: '#e8edf2' }[n], ['size', 0.8], { ground: n }, { under: true })) },
  { group: 'Things', name: 'Scenery', items: [
    stands('table', 'Table', WOOD, ['height', 0.42]), stands('stool', 'Stool', WOOD, ['height', 0.27]), stands('barrel', 'Barrel', WOOD, ['height', 0.5]), stands('crate', 'Crate', WOOD, ['size', 0.35]), stands('chest', 'Chest', WOOD, ['width', 0.5]), stands('sack', 'Sack', '#c9b07a', ['height', 0.33]), stands('books', 'Pile of books', '#7d2f2f', ['size', 0.15]), stands('candles', 'Candles', LINEN, ['height', 0.13]),
    stands('campfire', 'Campfire', '#6a4a30', ['size', 0.5]), stands('stump', 'Tree stump', WOOD, ['height', 0.27]), stands('rock', 'Rock', STONE, ['size', 0.35]), stands('mushrooms', 'Mushrooms', '#c8402f', ['height', 0.18]), stands('signpost', 'Signpost', WOOD, ['height', 1.05]), stands('column', 'Broken column', '#b4b9c0', ['height', 0.8], { broken: true }),
  ] },
  { group: 'Hardware', name: 'Bolts, nuts and holes', items: [
    ...['hex', 'socket', 'button', 'countersunk', 'pan', 'thumb'].map((n) => part('bolt', `${title(n)} bolt`, { head: n })), part('wood-screw', 'Wood screw'), ...['hex', 'lock', 'square', 'wing', 'knurled', 'cap', 'flange'].map((n) => part('nut', `${title(n)} nut`, { kind: n })), part('washer', 'Washer'),
    part('hole', 'Screw hole', {}, { cuts: true, about: 'cut into a part' }), part('magnet-hole', 'Magnet pocket', {}, { cuts: true, about: 'cut into a part' }),
  ] },
  { group: 'Hardware', name: 'Mounts, gears and handles', items: [part('standoff', 'Standoff'), part('bracket', 'Bracket'), part('eyelet', 'Eyelet'), part('hook', 'Hook'), part('gear', 'Gear'), part('bearing', 'Bearing'), part('spring', 'Spring'), ...['fluted', 'star', 'round', 'pointer'].map((n) => part('knob', `${title(n)} knob`, { style: n }))] },
];
export const THINGS = SHELVES.flatMap((s) => s.items.map((t) => ({ ...t, shelf: s.name, group: s.group })));
export const pictureOf = (t) => `/img/library/${t.id}.webp`;
// The thing on the shelves nearest to a piece in a recipe, for its picture and name.
export function thingLike(key, set = {}) {
  const same = THINGS.filter((t) => t.asset === key), says = (v) => JSON.stringify(v ?? null).toLowerCase(), fits = (t) => Object.entries(t.set).filter(([k, v]) => (Array.isArray(v) ? (set[k] || []).includes(v[0]) : says(set[k] ?? assetOf(key)?.settings[k]?.default) === says(v))).length;
  return same.length ? same.reduce((a, b) => (fits(b) > fits(a) ? b : a)) : null;
}
// Found by what it's called, what it is and where it lies.
export function found(text) {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  return THINGS.filter((t) => { const all = `${t.name} ${t.shelf} ${t.group} ${t.about || ''} ${assetOf(t.asset).name}`.toLowerCase(); return words.every((w) => all.includes(w)); });
}
