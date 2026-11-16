// Friendship with the town's NPCs (Rosie, Sal, ...). Kept in st.rel[id] = { f: 0-100, last: talk time }.
const { out } = require('./state');
const { C } = require('./util');
const D = require('./data');

function relOf(st, id) { return st.rel[id] || (st.rel[id] = { f: 0, last: -1e12 }); }
function relTier(st, id) { const f = st.rel[id] ? st.rel[id].f : 0; return f >= D.REL_AT[2] ? 3 : f >= D.REL_AT[1] ? 2 : f >= D.REL_AT[0] ? 1 : 0; }
function relTag(st, id) { const t = relTier(st, id); return t ? C('d', ` (${D.REL_LABEL[t]})`) : ''; }
function addF(p, id, n) {
  const st = p.st, old = relTier(st, id), r = relOf(st, id);
  r.f = Math.max(0, Math.min(100, r.f + n)); const t = relTier(st, id);
  if (t > old) out(p, C('G', `You and ${D.NPCS[id].n} are now ${['', 'acquaintances', 'friends', 'close friends'][t]}.`));
  if (t < old) out(p, C('R', `You and ${D.NPCS[id].n} aren't as close as you were.`));
  p.dirty = true;
}
module.exports = { relOf, relTier, relTag, addF };
