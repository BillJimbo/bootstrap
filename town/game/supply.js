// Supplies: every business that sells something has a stockroom. Each sale uses up stock; an empty
// stockroom means the business is closed. Owners restock by buying locally (Finch's sells groceries and
// merchandise) and carrying it in (restock), or by phone (order), which costs more and takes a few hours.
// A townsperson manager can keep the stockroom topped up by phone (rules restock <n>).
// Later, player-run producers (a brewery, a farm) can sell supplies to other owners: that's the closed loop.
const { G, now, out } = require('./state');
const { esc, C, lt, money, $$, fmtT, plural } = require('./util');
const D = require('./data');
const M = require('./map');

// value = dollars of sales one unit covers. local = price at Finch's (0: not sold in town). phone = price by phone.
const SUPPLY = {
  groceries:   { unit: 'crate', value: 50, local: 12, phone: 16, what: 'food' },
  merchandise: { unit: 'box', many: 'boxes', value: 50, local: 12, phone: 16, what: 'goods to sell' },
  beer:        { unit: 'keg', value: 50, local: 0, phone: 15, what: 'beer' },
  film:        { unit: 'reel', value: 50, local: 0, phone: 15, what: 'films to show' },
  lumber:      { unit: 'board', value: 25, local: 6, phone: 8, what: 'logs to mill' },
  trout:       { unit: 'fish', value: 30, local: 0, phone: 9, what: 'fish to can' },
};
const DELIVERY = 2 * 3600, START_STOCK = 30, MAX_ORDER = 1000;
const H = () => require('./people');
const supplyOf = l => l && l.building && D.BLUEPRINTS[l.building.bp].supply || null;
const qty = (n, s) => s === 'trout' ? `${Math.floor(n)} trout` : `${plural(Math.floor(n), SUPPLY[s].unit, SUPPLY[s].many)} of ${s}`;
const pending = b => (b.orders || []).reduce((a, o) => a + o.n, 0);

// Use up stock for a sale of this many dollars (at normal prices). Returns the dollars actually covered.
function consume(l, dollars) {
  const s = supplyOf(l); if (!s) return dollars;
  const b = H().bdata(l), need = dollars / SUPPLY[s].value;
  const used = Math.min(need, b.stock);
  b.stock -= used;
  if (b.stock <= 1e-6) {
    b.stock = 0;
    if (!b.outNote) { b.outNote = true; H().notice(b.owner, `${C('R', esc(b.name) + ' is out of ' + s + '!')} It's closed until you restock. ${C('d', `(order <n> ${s} there${SUPPLY[s].local ? `, or buy ${s} at Finch's and restock` : ''})`.replace(/</g, '&lt;').replace(/>/g, '&gt;'))}`); }
  } else if (b.stock < 10 && !b.lowNote) { b.lowNote = true; H().notice(b.owner, `${esc(b.name)} is running low on ${s}: ${qty(b.stock, s)} left.`); }
  return used * SUPPLY[s].value;
}
function addStock(l, n) { const b = H().bdata(l); b.stock += n; b.outNote = false; if (b.stock >= 10) b.lowNote = false; }

// Phone orders arrive after a couple of hours; townsperson managers reorder by the owner's rule.
function step() {
  for (const l of H().allBuildings()) {
    const s = supplyOf(l); if (!s) continue;
    const b = H().bdata(l);
    if (b.orders && b.orders.length) {
      const here = b.orders.filter(o => o.at <= now());
      if (here.length) { const n = here.reduce((a, o) => a + o.n, 0); b.orders = b.orders.filter(o => o.at > now()); addStock(l, n); if (!here.every(o => o.quiet)) H().notice(b.owner, `A delivery truck dropped off ${qty(n, s)} at ${esc(b.name)}.`); }
    }
    const o = G.players.get(b.owner), rule = o && o.st.rules && o.st.rules.restock;
    if (rule && o.st.mgr && o.st.mgr.res && G.world.residents[o.st.mgr.res] && b.stock + pending(b) < rule) {
      const n = Math.ceil(rule * 2 - b.stock - pending(b)), cost = n * SUPPLY[s].phone;
      if (o.st.cash >= cost) {
        o.st.cash -= cost; o.dirty = true; b.day.cogs += cost;
        b.orders = b.orders || []; b.orders.push({ n, at: now() + DELIVERY, quiet: true });
        const log = o.st.mgrLog = o.st.mgrLog || { yes: [], no: {} }; log.orders = (log.orders || 0) + cost;
      }
    }
  }
}

// ---------- commands ----------
// The business you can manage supplies for here: one you own, or one whose owner made you manager.
function hereBiz(p) {
  const l = M.lot(p.st.room); if (!l || !l.building || !supplyOf(l)) return null;
  const o = G.players.get(l.building.owner);
  return l.building.owner === p.name || (o && o.st.mgr && o.st.mgr.player === p.name) ? (H().bdata(l), l) : null;
}
function cmdStock(p) {
  const l = hereBiz(p);
  if (!l) { const mine = H().allBuildings().filter(x => x.building.owner === p.name && supplyOf(x)); if (!mine.length) { out(p, 'You don\'t own a business that needs supplies.'); return; } out(p, C('C', 'Your stockrooms')); for (const x of mine) out(p, '  ' + stockLine(x)); return; }
  out(p, stockLine(l));
  const s = supplyOf(l), S = SUPPLY[s];
  out(p, C('d', `  Each ${S.unit} covers about ${money(S.value)} of sales. ${S.local ? `Finch's sells ${s} at ${money(S.local)}; buy it there and restock here. ` : `Nobody in town sells ${s} yet. `}By phone: ${money(S.phone)} each, delivered in about ${fmtT(DELIVERY)} (order <n>).`.replace(/</g, '&lt;').replace(/>/g, '&gt;')));
}
function stockLine(l) {
  const b = H().bdata(l), s = supplyOf(l), p = pending(b), y = b.yday || {};
  const usedDay = y.rev ? y.rev / SUPPLY[s].value : 0, lasts = usedDay > 0 ? fmtT(b.stock / usedDay * 86400) : null;
  return `${C('w', esc(b.name))}: ${b.stock < 1 ? C('R', 'out of ' + s) : C(b.stock < 10 ? 'y' : 'G', qty(b.stock, s))}${lasts && b.stock >= 1 ? C('d', ` (about ${lasts} at yesterday's pace)`) : ''}${p ? C('d', `, ${qty(p, s)} on the way`) : ''}`;
}
// order <n> [supply]: phone in an order for the business you're standing in
function cmdOrder(p, args) {
  const l = hereBiz(p);
  if (!l) { out(p, 'Stand in a business you own (or manage) to use its phone.'); return; }
  const s = supplyOf(l), S = SUPPLY[s], n = parseInt(String(args).replace(/[^\d]/g, ''), 10);
  if (!(n > 0)) { out(p, lt(`Order how many? (order <n>: ${S.unit}s of ${s} at ${money(S.phone)} each, here in about ${fmtT(DELIVERY)})`)); return; }
  if (n > MAX_ORDER) { out(p, `The supplier won't take an order over ${MAX_ORDER} at once.`); return; }
  const b = l.building, payer = G.players.get(b.owner), cost = n * S.phone;
  if (!payer || payer.st.cash < cost) { out(p, C('y', `${qty(n, s)} costs ${money(cost)}.${payer === p ? ` You have ${money(p.st.cash)}.` : ` ${esc(payer ? payer.display : 'The owner')} can't cover it.`}`)); return; }
  payer.st.cash -= cost; payer.dirty = true; b.day.cogs += cost;
  b.orders = b.orders || []; b.orders.push({ n, at: now() + DELIVERY });
  out(p, `You pick up the phone at ${esc(b.name)} and order ${qty(n, s)}. ${$$(cost)} ${C('d', `Delivery in about ${fmtT(DELIVERY)}.`)}`);
  if (payer !== p) H().notice(payer.name, `${esc(p.display)} ordered ${qty(n, s)} for ${esc(b.name)}: ${money(cost)}.`);
}
// restock: carry supplies from your backpack into the stockroom
function cmdRestock(p) {
  const l = hereBiz(p);
  if (!l) { out(p, 'Stand in a business you own (or manage) to restock it.'); return; }
  const s = supplyOf(l), have = Math.floor(p.st.inv[s] || 0), S = SUPPLY[s];
  if (have < 1) { out(p, `You aren't carrying any ${s}. ${C('d', S.local ? `(buy ${s} at Finch's, or order <n> here)` : `(order <n> here by phone${s === 'trout' ? ', or bring trout you caught' : ''})`).replace(/</g, '&lt;').replace(/>/g, '&gt;')}`); return; }
  delete p.st.inv[s]; addStock(l, have); p.dirty = true;
  if (S.local) l.building.day.cogs += have * S.local; // what it cost at the store, for the books
  out(p, `You haul ${qty(have, s)} into the back of ${esc(l.building.name)}. ${C('d', 'Stockroom: ' + qty(l.building.stock, s) + '.')}`);
}

module.exports = { SUPPLY, START_STOCK, supplyOf, consume, step, stockLine, cmdStock, cmdOrder, cmdRestock, qty };
