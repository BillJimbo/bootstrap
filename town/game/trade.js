// Trading between players, face to face (you both have to be in the same place).
//  give <n> <item> to <player>                 hands it over, no strings attached
//  sell <n> <item> to <player> for <price>      offers a trade; they type accept (or decline). The goods and the
//                                               cash swap at the same moment, so nobody can get cheated.
// Offers live in memory for 10 minutes; one open offer per buyer at a time.
const { G, now, out, online } = require('./state');
const { esc, C, money, $$, norm, plural, lt } = require('./util');
const D = require('./data');

const OFFER_FOR = 600;
const offers = new Map(); // buyer name -> { from, item, n, price, at }
const unitOf = k => (D.GOODS[k] && D.GOODS[k].unit) || 'unit';
const qty = (n, k) => D.qtyOf(n, k); void plural; void unitOf;
// A player standing here, by (part of) their name.
function playerHere(p, w) { const t = norm(w); if (!t) return null; return online().find(x => x !== p && x.st.room === p.st.room && (x.name === t || x.name.startsWith(t))) || null; }
// Parse "<n> <item>" (n optional, defaults to 1), using the same item names as the shop and gifts.
function parseGoods(text) {
  const words = norm(text).split(' ').filter(Boolean);
  let n = 1; if (/^\d+$/.test(words[0] || '')) n = Math.max(1, parseInt(words.shift(), 10)); else if (words[0] === 'all') { words.shift(); n = Infinity; }
  const w = D.itemKey(words.join(' '));
  const item = /^(beers?|six ?packs?|sixpacks?)$/.test(w) ? 'six-pack' : Object.keys(D.GOODS).find(k => k === w || norm(k) === w || norm(k) === w.replace(/s$/, '')) || Object.keys(D.GOODS).find(k => w && norm(k).startsWith(w));
  return { n, item };
}
const tradable = k => k && D.GOODS[k] && !D.GOODS[k].task;

// give <n> <item> to <player>. Returns false if this isn't about a player here (so other gives can run).
function give(p, args) {
  const m = String(args).match(/^(.*?)\s+to\s+(\S+)\s*$/i); if (!m) return false;
  const t = playerHere(p, m[2]); if (!t) return false;
  const { n: want, item } = parseGoods(m[1]);
  if (!item) { if (/^\$?\d/.test(m[1].trim())) return false; out(p, `Give ${esc(t.display)} what? ${C('d', '(give <n> <item> to <player>; for cash, send <player> <amount>)'.replace(/</g, '&lt;').replace(/>/g, '&gt;'))}`); return true; }
  if (!tradable(item)) { out(p, `That ${item} isn't yours to give away.`); return true; }
  const have = Math.floor(p.st.inv[item] || 0), n = Math.min(have, want);
  if (n < 1) { out(p, `You don't have any ${D.itemName(item)}.`); return true; }
  p.st.inv[item] -= n; if (!p.st.inv[item]) delete p.st.inv[item];
  t.st.inv[item] = (t.st.inv[item] || 0) + n; p.dirty = t.dirty = true;
  out(p, `You hand ${esc(t.display)} ${qty(n, item)}.`);
  out(t, `${C('G', esc(p.display))} hands you ${qty(n, item)}. ${C('d', `(${t.st.inv[item]} total)`)}`);
  return true;
}
// sell <n> <item> to <player> for <price>. Returns false if it isn't a player trade (so selling to Mabel still works).
function sell(p, args) {
  const m0 = String(args).match(/^(.*?)\s+for\s+\$?([\d,.]+)\s+to\s+(\S+)\s*$/i);
  const m = m0 ? [m0[0], m0[1], m0[3], m0[2]] : String(args).match(/^(.*?)\s+to\s+(\S+)\s+for\s+\$?([\d,.]+)\s*$/i);
  if (!m) { if (/\sto\s/i.test(String(args))) { out(p, lt('Sell to a player like this: sell <n> <item> to <player> for <total price>')); return true; } return false; }
  const t = playerHere(p, m[2]);
  if (!t) { out(p, `${esc(m[2])} isn't here. You trade face to face.`); return true; }
  const { n, item } = parseGoods(m[1]), price = Math.round(parseFloat(m[3].replace(/,/g, '')) * 100) / 100;
  if (!tradable(item)) { out(p, item ? `You can't sell ${item}.` : 'Sell what?'); return true; }
  if (!(price >= 0) || price > 1e7) { out(p, 'For what price?'); return true; }
  const have = Math.floor(p.st.inv[item] || 0), count = n === Infinity ? have : n;
  if (have < count || count < 1) { out(p, `You only have ${qty(have, item)}.`); return true; }
  offers.set(t.name, { from: p.name, item, n: count, price, at: now() });
  out(p, `You offer ${esc(t.display)} ${qty(count, item)} for ${$$(price)}. ${C('d', 'They type accept or decline.')}`);
  out(t, `${C('G', esc(p.display))} offers you ${C('w', qty(count, item))} for ${$$(price)}${count > 1 ? C('d', ` (${money(price / count)} each)`) : ''}. Type ${C('w', 'accept')} or ${C('w', 'decline')}. ${C('d', '(good for 10 minutes)')}`);
  return true;
}
const pending = p => { const o = offers.get(p.name); if (o && now() - o.at > OFFER_FOR) { offers.delete(p.name); return null; } return o || null; };
// accept: take the offer someone made you. Both the goods and the money move at once, or nothing does.
function accept(p) {
  const o = pending(p); if (!o) return false;
  const s = G.players.get(o.from);
  offers.delete(p.name);
  if (!s || !s.conn || s.st.room !== p.st.room) { out(p, `${esc(s ? s.display : 'They')} left. The deal's off.`); return true; }
  if ((s.st.inv[o.item] || 0) < o.n) { out(p, `${esc(s.display)} doesn't have the ${o.item} anymore. The deal's off.`); out(s, `You don't have the ${o.item} you offered ${esc(p.display)}. The deal's off.`); return true; }
  if (p.st.cash < o.price) { out(p, C('y', `You need ${money(o.price)} and you have ${money(p.st.cash)}. The deal's off.`)); out(s, `${esc(p.display)} couldn't afford it. The deal's off.`); return true; }
  s.st.inv[o.item] -= o.n; if (!s.st.inv[o.item]) delete s.st.inv[o.item];
  p.st.inv[o.item] = (p.st.inv[o.item] || 0) + o.n;
  p.st.cash -= o.price; s.st.cash += o.price; s.st.stats.earned += o.price; p.dirty = s.dirty = true;
  out(p, C('G', `Deal. You buy ${qty(o.n, o.item)} from ${esc(s.display)} for ${money(o.price)}.`));
  out(s, C('G', `Deal. ${esc(p.display)} buys ${qty(o.n, o.item)} for ${money(o.price)}.`));
  return true;
}
function decline(p) {
  const o = pending(p); if (!o) return false;
  offers.delete(p.name);
  const s = G.players.get(o.from);
  out(p, 'You turn the offer down.');
  if (s) out(s, `${esc(p.display)} turned down your offer of ${qty(o.n, o.item)}.`);
  return true;
}

module.exports = { give, sell, accept, decline, pending };
