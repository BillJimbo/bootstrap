// How a player looks: hair length, skin color, hair color and the color of their shirt.
// Picked when the character is made (server.js asks, one question at a time, before you arrive),
// and changed later in front of the mirror at the motel or in a home you own (appearance).
// Kept in st.look = { hair, skin, hairc, cloth } as option names; the 3D view gets the colors (look3d).
const { out } = require('./state');
const { C, esc } = require('./util');
const D = require('./data');

const HAIR = ['bald', 'buzzed', 'short', 'medium', 'long'];
const SKIN = { porcelain: 0xf3d9c6, fair: 0xeac4a4, light: 0xe0b894, tan: 0xc99a6c, olive: 0xb08757, brown: 0x8e5b37, 'dark brown': 0x6a4127, deep: 0x4a2c1b };
const HAIRC = { black: 0x1b1b1d, 'dark brown': 0x3a2416, brown: 0x6b4423, auburn: 0x8a3b1e, red: 0xb5421d, blonde: 0xd8b45c, platinum: 0xe9e1c8, gray: 0x9a9a9a, white: 0xf2f2f2, blue: 0x2f5fd6, pink: 0xe262a4, green: 0x3b9b4b };
const CLOTH = { red: 0xc0392b, orange: 0xe67e22, yellow: 0xe8c547, green: 0x3f8f4f, teal: 0x2a9d8f, blue: 0x3a6fc4, navy: 0x2c3e66, purple: 0x7d4fa8, pink: 0xe48fb4, black: 0x2a2a2a, gray: 0x8fa0ae, white: 0xeeeeee, brown: 0x7a5236 };
const DEFAULT = { hair: 'short', skin: 'light', hairc: 'dark brown', cloth: 'gray' };

// The four questions, in order: [key, question, options]
const PARTS = [
  ['hair', 'Hair length', HAIR],
  ['skin', 'Skin color', Object.keys(SKIN)],
  ['hairc', 'Hair color', Object.keys(HAIRC)],
  ['cloth', 'Clothing color', Object.keys(CLOTH)],
];
const lookOf = st => Object.assign({}, DEFAULT, st.look || {});
// For the 3D view: hair length and the colors to draw.
function look3d(st) { const l = lookOf(st); return { hair: l.hair, skin: SKIN[l.skin], hc: HAIRC[l.hairc], c: CLOTH[l.cloth] }; }
// "long auburn hair and tan skin", for look and outfit
function describe(st) {
  const l = lookOf(st);
  const hair = l.hair === 'bald' ? 'a bald head' : l.hair === 'buzzed' ? `${/^[aeiou]/.test(l.hairc) ? 'an' : 'a'} ${l.hairc} buzz cut` : `${l.hair} ${l.hairc} hair`;
  return `${hair} and ${l.skin} skin`;
}
// Match what someone typed (a number or a name) to one of the options.
function pick(opts, v) {
  const t = String(v || '').trim().toLowerCase(); if (!t) return null;
  const n = parseInt(t, 10); if (/^\d+$/.test(t) && n >= 1 && n <= opts.length) return opts[n - 1];
  return opts.find(o => o === t) || opts.find(o => o.startsWith(t)) || null;
}
// The question as text, numbered, for character creation.
const question = i => { const [, q, opts] = PARTS[i]; return `${C('w', q)}: ` + opts.map((o, j) => `${C('d', (j + 1) + ')')} ${o}`).join('  '); };

// ---------- the mirror ----------
const canChange = p => { const st = p.st, l = require('./map').lot(st.room); return st.room === 'motel' || !!(l && l.building && l.owner === p.name && D.BLUEPRINTS[l.building.bp].kind === 'home'); };
// appearance: show your look and a menu to change it (at the motel, or in a home you own).
// appearance <part> <choice> changes one thing directly, e.g. appearance hair long.
function cmdAppearance(p, args) {
  const st = p.st, K = require('./careers'), a = String(args || '').trim().toLowerCase();
  if (!canChange(p)) { out(p, `You have ${describe(st)}, and a ${lookOf(st).cloth} shirt. ${C('d', 'To change your look, find a mirror: the Route 9 Motel, or a home you own.')}`); return; }
  if (a) {
    const WORDS = [[/^(hair colou?r|hairc|dye)\s+/, 'hairc'], [/^(hair length|haircut|hair|cut)\s+/, 'hair'], [/^(skin colou?r|skin)\s+/, 'skin'], [/^(clothing colou?r|clothing|clothes|shirt|cloth)\s+/, 'cloth']];
    const hit = WORDS.find(([re]) => re.test(a)), part = hit && PARTS.find(x => x[0] === hit[1]);
    if (part) {
      const rest = a.replace(hit[0], ''), v = pick(part[2], rest);
      if (v) return set(p, part[0], v);
      if (part[0] === 'hair' && pick(Object.keys(HAIRC), rest)) return set(p, 'hairc', pick(Object.keys(HAIRC), rest)); // appearance hair red: they mean the color
      out(p, `${part[1]} can be: ${part[2].join(', ')}.`); return;
    }
  }
  out(p, `You look in the mirror: ${describe(st)}, and a ${lookOf(st).cloth} shirt. What do you want to change?`);
  K.menu(p, [...PARTS.map(([k, q, opts]) => [`${q} (${lookOf(st)[k]})`, () => choose(p, k, q, opts)]), ['Leave it.', () => out(p, 'You look good. You leave the mirror alone.')]]);
  p.dlg.who = 'The mirror';
}
function choose(p, k, q, opts) {
  out(p, C('w', q) + C('d', `  (now ${lookOf(p.st)[k]})`));
  require('./careers').menu(p, [...opts.map(o => [o, () => { set(p, k, o); cmdAppearance(p, ''); }]), ['Back', () => cmdAppearance(p, '')]]);
  p.dlg.who = 'The mirror';
}
function set(p, k, v) {
  const st = p.st; st.look = Object.assign({}, lookOf(st), { [k]: v }); p.dirty = true;
  const q = PARTS.find(x => x[0] === k)[1].toLowerCase();
  out(p, C('G', k === 'hair' ? (v === 'bald' ? 'You shave it all off.' : `You get your hair cut ${v}.`) : k === 'hairc' ? `You dye your hair ${v}.` : k === 'cloth' ? `You change into a ${v} shirt.` : `Your ${q} is ${v} now.`) + C('d', ` (${describe(st)}, ${lookOf(st).cloth} shirt)`));
}

module.exports = { HAIR, SKIN, HAIRC, CLOTH, PARTS, DEFAULT, lookOf, look3d, describe, pick, question, canChange, cmdAppearance };
