// Friendship with the town's NPCs (Rosie, Sal, ...). Kept in st.rel[id] = { f: 0-100, last: talk time }.
const { out } = require('./state');
const { C } = require('./util');
const D = require('./data');

function relOf(st, id) { return st.rel[id] || (st.rel[id] = { f: 0, last: -1e12 }); }
function relTier(st, id) { const f = st.rel[id] ? st.rel[id].f : 0; return f >= D.REL_AT[2] ? 3 : f >= D.REL_AT[1] ? 2 : f >= D.REL_AT[0] ? 1 : 0; }
function relTag(st, id) { const t = relTier(st, id); return t ? C('d', ` (${D.REL_LABEL[t]})`) : ''; }
// What being friends (45+) or close friends (75+) with each NPC gets you.
const PERKS = {
  mabel:  ['10% off everything at Finch\'s', 'Mabel buys your lumber for $4 a board instead of $3'],
  dale:   ['motel rooms $8 a day, showers $2', 'motel rooms $6 a day, showers free'],
  rosie:  ['10% more pay at Rosie\'s (she slips you extra tips)', 'Rosie tells you about every newcomer: who they are and what they need'],
  sal:    ['Sal shows you tricks: 25% more mechanics XP', 'Sal lends you his tools: you build 10% faster'],
  hattie: ['lots cost you 5% less', 'property tax 10% lower'],
  pete:   ['Pete\'s tips get sharper: what the town is missing', 'Pete teaches you carpentry: construction XP every time you talk'],
};
const FRIEND = 2, CLOSE = 3;
const perk = (st, id, lvl) => relTier(st, id) >= lvl; // 2 = friend, 3 = close friend
function perkLines(st, id) {
  const P = PERKS[id]; if (!P) return [];
  return [[FRIEND, P[0]], [CLOSE, P[1]]].map(([l, t]) => ({ on: perk(st, id, l), lvl: l, t }));
}
function addF(p, id, n) {
  const st = p.st, old = relTier(st, id), r = relOf(st, id);
  r.f = Math.max(0, Math.min(100, r.f + n)); const t = relTier(st, id);
  if (t > old) out(p, C('G', `You and ${D.NPCS[id].n} are now ${['', 'acquaintances', 'friends', 'close friends'][t]}.`) + (t >= FRIEND && PERKS[id] ? C('Y', ` New perk: ${PERKS[id][t - FRIEND]}.`) : ''));
  if (t < old) out(p, C('R', `You and ${D.NPCS[id].n} aren't as close as you were.`));
  p.dirty = true;
}
// Prices and bonuses that friendship changes.
const motelRate = st => perk(st, 'dale', CLOSE) ? 6 : perk(st, 'dale', FRIEND) ? 8 : D.MOTEL_DAY;
const showerCost = st => perk(st, 'dale', CLOSE) ? 0 : perk(st, 'dale', FRIEND) ? 2 : D.SHOWER;
// Mabel's friends get 10% off, and so does anyone who's done odd jobs for her in the last day (they stack).
const shopMult = st => (perk(st, 'mabel', FRIEND) ? .9 : 1) * (st.lastOdd && require('./state').now() - st.lastOdd < 86400 ? .9 : 1);
const lumberSell = st => perk(st, 'mabel', CLOSE) ? 4 : D.GOODS.lumber.sell;
const lotMult = st => perk(st, 'hattie', FRIEND) ? .95 : 1;
const maxLots = () => Infinity; // no limit on how many lots a player can own
const taxMult = st => perk(st, 'hattie', CLOSE) ? .9 : 1;
module.exports = { relOf, relTier, relTag, addF, PERKS, perk, perkLines, FRIEND, CLOSE, motelRate, showerCost, shopMult, lumberSell, lotMult, maxLots, taxMult };
