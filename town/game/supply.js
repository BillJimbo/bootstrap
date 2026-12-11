// Supplies: every business that sells something has a stockroom. Each sale uses up stock; an empty
// stockroom means the business is closed. Owners restock by buying locally (Finch's sells groceries and
// merchandise) and carrying it in (stock unloads it), or by phone (order), which costs more and takes a few hours.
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
  lumber:      { unit: 'board', value: 25, local: 6, phone: 8, what: 'boards' },
  // A sawmill worker turns 5 logs an hour into $80 of exports ($16 a log). A logging camp worker cuts 12 an hour, about $48 at $4:
  // enough to pay a townsperson's wage, with one camp worker keeping two or three mill workers busy.
  logs:        { unit: 'log', value: 16, local: 3, phone: 5, what: 'logs to mill' },
  trout:       { unit: 'fish', value: 30, local: 0, phone: 9, what: 'fish to can' },
};
const SHIP_KEEP = 100; // a logging camp or farm keeps this many on its pile on its pile for town buyers before shipping the rest out of state
const DELIVERY = 2 * 3600, LOCAL_DELIVERY = 1800, START_STOCK = 30, MAX_ORDER = 1000, MAX_OUTPUT = 600;
const H = () => require('./people');
const supplyOf = l => l && l.building && D.BLUEPRINTS[l.building.bp].supply || null;
const nm = D.itemName; // lumber is "boards" to players
const qty = (n, s) => s === 'trout' ? `${Math.floor(n)} trout` : s === 'logs' ? plural(Math.floor(n), 'log') : s === 'lumber' ? plural(Math.floor(n), 'board') : `${plural(Math.floor(n), SUPPLY[s].unit, SUPPLY[s].many)} of ${s}`;
const pending = b => (b.orders || []).reduce((a, o) => a + o.n, 0);

// ---------- producers: farms, workshops, breweries ----------
const isProducer = l => !!(l && l.building && D.BLUEPRINTS[l.building.bp].cat === 'producer');
// Anything with a pile of goods to sell at a wholesale price: the producers, and the sawmill's board yard.
const isSeller = l => !!(l && l.building && D.BLUEPRINTS[l.building.bp].makes);
const priceOf = l => l.building.sell || D.BLUEPRINTS[l.building.bp].price;
const producersOf = s => H().allBuildings().filter(l => isSeller(l) && D.BLUEPRINTS[l.building.bp].makes === s);
// Where an order of n units of s should come from: the cheapest producers in town first, as much as each has
// ready (if it beats the phone price), and the phone for the rest. Never buys from yourself.
// Returns { parts: [[lot, n], ...], phone: n, cost }.
function sources(s, n, buyer) {
  const opts = producersOf(s).filter(l => l.building.owner !== buyer && Math.floor(l.building.out || 0) >= 1 && priceOf(l) < SUPPLY[s].phone).sort((a, b) => priceOf(a) - priceOf(b));
  const parts = []; let left = n, cost = 0;
  for (const l of opts) { if (left <= 0) break; const k = Math.min(left, Math.floor(l.building.out || 0)); parts.push([l, k]); left -= k; cost += k * priceOf(l); }
  return { parts, phone: left, cost: cost + left * SUPPLY[s].phone };
}
// Buy n units from a producer: money to its owner, goods leave its storeroom. Returns the cost.
function buyFrom(src, n, buyerName) {
  const cost = n * priceOf(src), b = H().bdata(src), owner = G.players.get(b.owner);
  b.out -= n; b.day.rev += cost;
  if (owner) { owner.st.cash += cost; owner.dirty = true; owner.st.stats.sales = (owner.st.stats.sales || 0) + cost; }
  b.sold = (b.sold || 0) + n;
  void buyerName;
  return cost;
}
// Once a game minute: producers' staff turn inputs into goods.
function produce(dt) {
  for (const l of H().allBuildings().filter(isProducer)) {
    const b = H().bdata(l), bp = D.BLUEPRINTS[b.bp], crew = H().staffWeight(l) / bp.weight;
    const ships = bp.ship && b.shipOut; // the owner chose to truck the surplus out of state (ship on)
    if (crew <= 0 || (!ships && (b.out || 0) >= MAX_OUTPUT)) continue; // (a pile that ships never fills up)
    let made = ships ? crew * bp.rate * dt / 3600 : Math.min(crew * bp.rate * dt / 3600, MAX_OUTPUT - (b.out || 0));
    if (bp.supply) { made = Math.min(made, b.stock / bp.per); b.stock -= made * bp.per; if (b.stock <= 1e-6) { b.stock = 0; if (!b.outNote && made <= 0) { b.outNote = true; H().notice(b.owner, `${C('R', esc(b.name) + ' is out of ' + nm(bp.supply) + '.')} It can't make ${nm(bp.makes)} until you restock.`); } } }
    if (ships) { // out-of-state buyers: what the crew makes past SHIP_KEEP on the pile goes on a truck at bp.ship each
      const keep = Math.max(0, Math.min(made, SHIP_KEEP - (b.out || 0))), ship = made - keep;
      b.out = (b.out || 0) + keep;
      if (ship > 0) { const rev = ship * bp.ship, o = G.players.get(b.owner); b.day.rev += rev; b.shipped = (b.shipped || 0) + ship; if (o) { o.st.cash += rev; o.st.stats.sales = (o.st.stats.sales || 0) + rev; o.dirty = true; } }
      continue;
    }
    b.out = (b.out || 0) + made;
  }
}

// The sawmill, each game minute (people.js): its crew saws logs into boards at the pace their exports call for.
// Boards pile up in the yard for local buyers up to MILL_KEEP; past that, trucks haul them out of state at what
// the log was worth ($25 a log, so about $8.33 a board). While the yard is filling, a third of what's sawn stacks
// and the rest still ships, so an owner's export money never stops. Returns the export dollars.
const MILL_KEEP = 100, MILL_STACK = 1 / 3;
function millStep(l, sw, hours) {
  const b = H().bdata(l), bp = D.BLUEPRINTS[b.bp], logs = consume(l, sw * bp.export * hours) / SUPPLY.logs.value;
  const made = logs / bp.per, stack = Math.max(0, Math.min(made * MILL_STACK, MILL_KEEP - (b.out || 0))), ship = made - stack;
  b.out = (b.out || 0) + stack;
  return ship * SUPPLY.logs.value * bp.per;
}
// buy <n> [logs|boards|...] standing in a logging camp, sawmill or other producer: straight off the pile at the
// owner's wholesale price, money to the owner. Returns false if this isn't such a place (so other buys run).
const ALIAS = { board: 'lumber', boards: 'lumber', plank: 'lumber', planks: 'lumber', log: 'logs', crate: 'groceries', crates: 'groceries', keg: 'beer', kegs: 'beer', box: 'merchandise', boxes: 'merchandise' };
function cmdYardBuy(p, args) {
  const l = M.lot(p.st.room); if (!isSeller(l)) return false;
  const b = H().bdata(l), bp = D.BLUEPRINTS[b.bp], s = bp.makes, words = String(args).toLowerCase().trim().split(/\s+/).filter(Boolean);
  let n = 1, all = false;
  if (/^\d+$/.test(words[0] || '')) n = parseInt(words.shift(), 10); else if (/^\d+$/.test(words[words.length - 1] || '')) n = parseInt(words.pop(), 10); else if (/^(all|max)$/.test(words[0] || '')) { all = true; words.shift(); }
  const w = words.join(' '), item = ALIAS[w] || w;
  if (w && item !== s && !s.startsWith(item.replace(/s$/, ''))) { out(p, `${esc(b.name)} only sells ${nm(s)}. ${C('d', `(buy <n> ${nm(s)})`.replace(/</g, '&lt;').replace(/>/g, '&gt;'))}`); return true; }
  if (b.owner === p.name) { out(p, `It's your ${bp.n.toLowerCase()}: carry goods out with ${C('w', 'take <n>'.replace('<n>', '&lt;n&gt;'))}. ${C('d', `(${qty(b.out || 0, s)} ready)`)}`); return true; }
  const have = Math.floor(b.out || 0), each = priceOf(l);
  if (all) n = Math.min(have, Math.floor(p.st.cash / each));
  if (have < 1) { out(p, C('y', `${esc(b.name)} has no ${nm(s)} ready right now.`) + C('d', bp.cat === 'industry' ? ' (the crew saws more while they\'re on duty)' : ' (it makes more while the crew works)')); return true; }
  if (n > have) { out(p, C('y', `${esc(b.name)} only has ${qty(have, s)} ready.`)); return true; }
  if (n > MAX_ORDER) { out(p, `That's more than you can haul at once (${MAX_ORDER}).`); return true; }
  const cost = Math.round(n * each * 100) / 100;
  if (n < 1 || p.st.cash < cost) { out(p, C('y', `${qty(Math.max(1, n), s)} costs ${money(Math.max(1, n) * each)} here (${money(each)} each). You have ${money(p.st.cash)}.`)); return true; }
  buyFrom(l, n, p.name); p.st.cash -= cost; p.st.inv[s] = (p.st.inv[s] || 0) + n; p.dirty = true;
  H().notice(b.owner, `${esc(p.display)} bought ${qty(n, s)} at ${esc(b.name)}: ${money(cost)}.`);
  out(p, `You load ${qty(n, s)} from ${C('w', esc(b.name))} at ${money(each)} each. ${$$(cost)} ${C('d', `(you have ${qty(p.st.inv[s], s)})`)}`);
  return true;
}

// Use up stock for a sale of this many dollars (at normal prices). Returns the dollars actually covered.
function consume(l, dollars) {
  const s = supplyOf(l); if (!s) return dollars;
  const b = H().bdata(l), need = dollars / SUPPLY[s].value;
  const used = Math.min(need, b.stock);
  b.stock -= used;
  // recent pace in units per hour (smoothed over about six hours), for "how long will it last"
  const t = now(), dtc = b.paceAt != null ? t - b.paceAt : 0;
  if (dtc > 0) { const inst = used / dtc * 3600; b.pace = b.pace == null ? inst : b.pace + (inst - b.pace) * Math.min(1, dtc / (6 * 3600)); }
  b.paceAt = t;
  if (b.stock <= 1e-6) {
    b.stock = 0;
    if (!b.outNote) { b.outNote = true; H().notice(b.owner, `${C('R', esc(b.name) + ' is out of ' + nm(s) + '!')} It's closed, and staff are sent home unpaid, until you restock. ${C('d', `(order <n> ${s} there${SUPPLY[s].local ? `, or buy ${s} at Finch's and type stock there` : ''})`.replace(/</g, '&lt;').replace(/>/g, '&gt;'))}`); }
  } else if (!b.lowNote && (b.stock < 10 || (b.pace > 0 && b.stock / b.pace < 12))) { b.lowNote = true; H().notice(b.owner, `${C('y', esc(b.name) + ' is running low on ' + s)}: ${qty(b.stock, s)} left${b.pace > 0 ? `, about ${fmtT(b.stock / b.pace * 3600)} at the current pace` : ''}. ${C('d', '(order more there; staff are sent home if it runs out)')}`); }
  return used * SUPPLY[s].value;
}
function addStock(l, n) { const b = H().bdata(l); b.stock += n; b.outNote = false; if (b.stock >= 10 && !(b.pace > 0 && b.stock / b.pace < 12)) b.lowNote = false; }

// Phone orders arrive after a couple of hours; townsperson managers reorder by the owner's rule.
function step(dt = 60) {
  produce(dt);
  for (const l of H().allBuildings()) {
    const s = supplyOf(l); if (!s) continue;
    const b = H().bdata(l);
    if (b.orders && b.orders.length) {
      const here = b.orders.filter(o => o.at <= now());
      if (here.length) { const n = here.reduce((a, o) => a + o.n, 0); b.orders = b.orders.filter(o => o.at > now()); addStock(l, n); if (!here.every(o => o.quiet)) H().notice(b.owner, `A delivery truck dropped off ${qty(n, s)} at ${esc(b.name)}.`); }
    }
    const o = G.players.get(b.owner), rule = o && o.st.rules && o.st.rules.restock;
    if (rule && o.st.mgr && o.st.mgr.res && G.world.residents[o.st.mgr.res] && b.stock + pending(b) < rule) {
      const n = Math.ceil(rule * 2 - b.stock - pending(b)), src = sources(s, n, o.name), cost = src.cost;
      if (o.st.cash >= cost) {
        o.st.cash -= cost; o.dirty = true; b.day.cogs += cost;
        b.orders = b.orders || [];
        for (const [l2, k] of src.parts) { buyFrom(l2, k, o.name); b.orders.push({ n: k, at: now() + LOCAL_DELIVERY, quiet: true }); H().notice(l2.building.owner, `${esc(b.name)}'s manager bought ${qty(k, s)} from ${esc(l2.building.name)}: ${money(k * priceOf(l2))}.`); }
        if (src.phone > 0) b.orders.push({ n: src.phone, at: now() + DELIVERY, quiet: true });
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
function producerLine(l) {
  const b = H().bdata(l), bp = D.BLUEPRINTS[b.bp];
  const uses = !bp.supply ? '' : bp.per < 1 ? `one ${SUPPLY[bp.supply].unit} makes ${Math.round(1 / bp.per)} ${SUPPLY[bp.makes].unit}s` : `uses ${bp.per === 1 ? 'one' : bp.per} ${SUPPLY[bp.supply].unit} of ${nm(bp.supply)} per ${SUPPLY[bp.makes].unit}`;
  return `${C('w', esc(b.name))} ${bp.cat === 'industry' ? 'saws' : 'makes'} ${nm(bp.makes)}: ${C((b.out || 0) >= 1 ? 'G' : 'y', qty(b.out || 0, bp.makes))} ready to sell at ${C('Y', money(priceOf(l)))} each${bp.supply ? C('d', `; ${uses} (${qty(b.stock, bp.supply)} on hand)`) : ''}${bp.cat === 'industry' ? C('d', `; past ${MILL_KEEP} in the yard, boards ship out of state`) : ''}${bp.ship ? C('d', b.shipOut ? `; past ${SHIP_KEEP} on the pile, the rest ships out of state at ${money(bp.ship)} each (ship off to stop)` : `; shipping out of state is off (ship on: past ${SHIP_KEEP} on the pile, the rest sells out of state at ${money(bp.ship)} each)`) : ''}`;
}
function cmdStock(p) {
  const pl = M.lot(p.st.room);
  if (isSeller(pl) && pl.building.owner === p.name && Math.floor(p.st.inv[D.BLUEPRINTS[pl.building.bp].makes] || 0) >= 1) cmdDeposit(p, D.BLUEPRINTS[pl.building.bp].makes); // carrying what it sells? onto the pile
  if (isProducer(pl) && pl.building.owner === p.name && !D.BLUEPRINTS[pl.building.bp].supply) { out(p, producerLine(pl)); out(p, C('d', '  wholesale <price> sets your price. Other owners buy with order <n>, and their managers buy from the cheapest source.'.replace(/</g, '&lt;').replace(/>/g, '&gt;'))); return; }
  const l = hereBiz(p);
  if (l && Math.floor(p.st.inv[supplyOf(l)] || 0) >= 1) unload(p, l); // carrying supplies in? they go straight into the stockroom
  if (!l) { const mine = H().allBuildings().filter(x => x.building.owner === p.name && supplyOf(x)); if (!mine.length) { out(p, 'You don\'t own a business that needs supplies.'); return; } out(p, C('C', 'Your stockrooms')); for (const x of mine) out(p, '  ' + stockLine(x)); return; }
  if (isSeller(l)) out(p, producerLine(l));
  out(p, stockLine(l));
  const s = supplyOf(l), S = SUPPLY[s];
  out(p, C('d', `  Each ${S.unit} covers about ${money(S.value)} of sales. ${S.local ? `Finch's sells ${nm(s)} at ${money(require('./finch').price(s))} (${require('./finch').left(s)} left today); buy it there and bring it here, then type stock. ` : ''}${producersOf(s).length ? `Made in town by ${producersOf(s).map(x => esc(x.building.name) + ' (' + money(priceOf(x)) + ')').join(', ')}. ` : S.local ? '' : `Nobody in town makes ${s} yet. `}By phone: ${money(S.phone)} each, delivered in about ${fmtT(DELIVERY)} (order <n>).`.replace(/</g, '&lt;').replace(/>/g, '&gt;')));
}
function stockLine(l) {
  const b = H().bdata(l), s = supplyOf(l), p = pending(b), y = b.yday || {};
  const usedDay = y.rev ? y.rev / SUPPLY[s].value : 0, perHr = b.pace > 0 ? b.pace : usedDay / 24, lasts = perHr > 0 ? fmtT(b.stock / perHr * 3600) : null;
  return `${C('w', esc(b.name))}: ${b.stock < 1 ? C('R', 'out of ' + nm(s)) : C(b.stock < 10 || (perHr > 0 && b.stock / perHr < 12) ? 'y' : 'G', qty(b.stock, s))}${lasts && b.stock >= 1 ? C('d', ` (about ${lasts} at the current pace)`) : ''}${p ? C('d', `, ${qty(p, s)} on the way`) : ''}`;
}
// order <n> [from <producer> | phone]: restock the business you're standing in. By default it buys from the
// cheapest producer in town that has enough (delivered in half an hour), or by phone (two hours) if nobody does.
function cmdOrder(p, args) {
  const l = hereBiz(p);
  if (!l) { out(p, 'Stand in a business you own (or manage) to order its supplies.'); return; }
  const s = supplyOf(l), S = SUPPLY[s], a = String(args), n = parseInt((a.match(/\d+/) || [])[0], 10);
  if (!(n > 0)) { out(p, lt(`Order how many? (order <n>: ${s === 'lumber' ? 'boards' : `${S.unit}s of ${s}`}; from the cheapest seller in town, or by phone at ${money(S.phone)})`)); return; }
  if (n > MAX_ORDER) { out(p, `Nobody will take an order over ${MAX_ORDER} at once.`); return; }
  const b = l.building, payer = G.players.get(b.owner);
  const fromM = a.match(/\bfrom\s+(.+)$/i), phone = /\bphone\b/i.test(a);
  let src = null;
  if (fromM && !/^phone$/i.test(fromM[1].trim())) {
    const id = M.findRoom(fromM[1]); src = id && M.lot(id);
    if (!isProducer(src) || D.BLUEPRINTS[src.building.bp].makes !== s) { out(p, `${esc(fromM[1])} doesn't sell ${nm(s)}. (suppliers)`); return; }
    if (src.building.owner === b.owner) { out(p, `That's your own ${D.BLUEPRINTS[src.building.bp].n.toLowerCase()}. Move goods yourself: go there, take <n>, come back and type stock.`.replace(/</g, '&lt;').replace(/>/g, '&gt;')); return; }
    if ((src.building.out || 0) < n) { out(p, `${esc(src.building.name)} only has ${qty(src.building.out || 0, s)} ready.`); return; }
  }
  // from <producer> or phone: one source. Otherwise the cheapest in town first, and the phone for the rest.
  const plan = src ? { parts: [[src, n]], phone: 0, cost: n * priceOf(src) } : phone ? { parts: [], phone: n, cost: n * S.phone } : sources(s, n, b.owner), cost = plan.cost;
  if (!payer || payer.st.cash < cost) { out(p, C('y', `${qty(n, s)} costs ${money(cost)}${plan.parts.length ? '' : ' by phone'}.${payer === p ? ` You have ${money(p.st.cash)}.` : ` ${esc(payer ? payer.display : 'The owner')} can't cover it.`}`)); return; }
  payer.st.cash -= cost; payer.dirty = true; b.day.cogs += cost;
  b.orders = b.orders || [];
  for (const [l2, k] of plan.parts) {
    buyFrom(l2, k, payer.name); H().notice(l2.building.owner, `${esc(b.name)} bought ${qty(k, s)} from ${esc(l2.building.name)}: ${money(k * priceOf(l2))}.`);
    b.orders.push({ n: k, at: now() + LOCAL_DELIVERY });
    out(p, `You order ${qty(k, s)} from ${C('w', esc(l2.building.name))} at ${money(priceOf(l2))} each. ${$$(k * priceOf(l2))} ${C('d', `They'll bring it over in about ${fmtT(LOCAL_DELIVERY)}.`)}`);
  }
  if (plan.phone > 0) {
    b.orders.push({ n: plan.phone, at: now() + DELIVERY });
    out(p, `You pick up the phone at ${esc(b.name)} and order ${plan.parts.length ? 'the other ' : ''}${qty(plan.phone, s)}. ${$$(plan.phone * S.phone)} ${C('d', `Delivery in about ${fmtT(DELIVERY)}.${!plan.parts.length && !phone && producersOf(s).length ? ' (Nobody in town had any ready at a better price.)' : ''}`)}`);
  }
  if (payer !== p) H().notice(payer.name, `${esc(p.display)} ordered ${qty(n, s)} for ${esc(b.name)}: ${money(cost)}.`);
}
// suppliers: everyone in town who makes supplies, their price and what's ready
function cmdSuppliers(p) {
  const list = H().allBuildings().filter(isSeller);
  out(p, C('C', 'Suppliers in town') + C('d', '   (order <n> buys from the cheapest; order <n> from <name> picks one)'.replace(/</g, '&lt;').replace(/>/g, '&gt;')));
  if (!list.length) out(p, C('d', '  Nobody makes anything yet. A farm makes groceries; a workshop, merchandise; a brewery, beer. (blueprints)'));
  for (const l of list) { const b = H().bdata(l), bp = D.BLUEPRINTS[b.bp]; out(p, `  ${C('w', esc(b.name).padEnd(24))} ${nm(bp.makes).padEnd(12)} ${C('Y', (money(priceOf(l)) + ' each').padEnd(12))} ${qty(b.out || 0, bp.makes)} ready   ${C('d', 'owner ' + esc(require('./state').displayOf(b.owner)))}`); }
  out(p, C('d', `  By phone, from out of town: ${Object.entries(SUPPLY).map(([k, v]) => `${nm(k)} ${money(v.phone)}`).join(', ')}.`));
  const l = hereBiz(p), s = l && supplyOf(l);
  if (s) require('./threed').panel(p, 'suppliers', `Order ${nm(s)}`, `For ${l.building.name}`, [
    ...producersOf(s).filter(x => x.building.owner !== l.building.owner).map(x => [`From ${x.building.name}: ${money(priceOf(x))} each, ${Math.floor(x.building.out || 0)} ready`, `order {} from ${x.building.name}`, `How many from ${x.building.name}?`]),
    [`By phone: ${money(SUPPLY[s].phone)} each`, 'order {} phone', 'How many by phone?'], ['Cheapest in town…', 'order {}', 'How many?']]);
}
// wholesale <price>: what your producer charges
function cmdWholesale(p, args) {
  const l = M.lot(p.st.room);
  if (!isSeller(l) || l.building.owner !== p.name) { out(p, 'Stand in a farm, workshop, brewery, logging camp or sawmill you own.'); return; }
  const bp = D.BLUEPRINTS[l.building.bp], n = parseFloat(String(args).replace(/[$,]/g, ''));
  if (!(n > 0 && n <= 100)) { out(p, `${esc(l.building.name)} sells ${nm(bp.makes)} at ${money(priceOf(l))}. ${C('d', `(wholesale <price>; the phone charges ${money(SUPPLY[bp.makes].phone)}, so beat that to get orders${SUPPLY[bp.makes].local ? `, and Finch's sells it for ${money(SUPPLY[bp.makes].local)}` : ''})`.replace(/</g, '&lt;').replace(/>/g, '&gt;'))}`); return; }
  l.building.sell = n; p.dirty = true;
  out(p, `${esc(l.building.name)} now sells ${nm(bp.makes)} at ${C('Y', money(n))} each.${n >= SUPPLY[bp.makes].phone ? C('y', ' That\'s no cheaper than the phone, so nobody will pick you automatically.') : ''}`);
}
// ship on|off: a farm or logging camp you own trucks what the crew makes past SHIP_KEEP out of state at the
// blueprint's ship price, or keeps it all on the pile (up to MAX_OUTPUT) for town buyers. Off until the owner turns it on.
function cmdShip(p, args) {
  const l = M.lot(p.st.room), bp = l && l.building && D.BLUEPRINTS[l.building.bp];
  if (!bp || !bp.ship || l.building.owner !== p.name) { out(p, 'Stand in a farm or logging camp you own to choose whether it ships its surplus out of state.'); return; }
  const b = H().bdata(l), w = String(args || '').trim().toLowerCase(), unit = SUPPLY[bp.makes].unit;
  if (w !== 'on' && w !== 'off') { out(p, `${esc(b.name)} ${b.shipOut ? `ships what the crew makes past ${SHIP_KEEP} on the pile out of state, at ${money(bp.ship)} a ${unit}.` : `keeps everything on the pile for town buyers (up to ${MAX_OUTPUT}); nothing ships out of state.`} ${C('d', '(ship on / ship off)')}`); return; }
  b.shipOut = w === 'on'; p.dirty = true;
  out(p, b.shipOut ? `${esc(b.name)} will keep ${SHIP_KEEP} on the pile for town buyers and truck the rest of what the crew makes out of state at ${C('Y', money(bp.ship))} a ${unit}.`
    : `${esc(b.name)} stops shipping. Everything the crew makes stays on the pile for town buyers, up to ${MAX_OUTPUT}; when it's full the crew has nothing to do.`);
}
// take <n>: carry your own goods out of your producer (to restock your own businesses)
function cmdTake(p, args) {
  const l = M.lot(p.st.room);
  if (!isSeller(l) || l.building.owner !== p.name) { out(p, 'Stand in a farm, workshop, brewery, logging camp or sawmill you own.'); return; }
  const bp = D.BLUEPRINTS[l.building.bp], b = H().bdata(l), have = Math.floor(b.out || 0), n = Math.min(have, parseInt(String(args).replace(/[^\d]/g, ''), 10) || have);
  if (n < 1) { out(p, `There's no ${nm(bp.makes)} ready yet.`); return; }
  b.out -= n; p.st.inv[bp.makes] = (p.st.inv[bp.makes] || 0) + n; p.dirty = true;
  out(p, `You load up ${qty(n, bp.makes)}. ${C('d', 'Carry it to your business and type stock there.')}`);
}
// deposit [<n>] [<item>]: put what you're carrying into a business here. The goods it sells (a logging camp's logs,
// a sawmill's boards, a farm's groceries...) go on its pile, for buy and order, if you own it; the supplies it runs on
// (a sawmill's logs, a cannery's trout, a workshop's lumber) go in its stockroom, if you own or manage it. With no
// item, both. Goods on the pile stay there to sell; they never ship out of state. Returns false if there's no such
// business here (so deposit at the bank still works).
function cmdDeposit(p, args) {
  const l = M.lot(p.st.room); if (!l || !l.building || !D.BLUEPRINTS[l.building.bp].kind || D.BLUEPRINTS[l.building.bp].kind !== 'business') return false;
  const b = H().bdata(l), bp = D.BLUEPRINTS[b.bp], mine = b.owner === p.name, mgr = !!hereBiz(p);
  if (!bp.makes && !bp.supply) return false;
  const words = String(args || '').toLowerCase().trim().split(/\s+/).filter(Boolean);
  let n = Infinity; if (/^\d+$/.test(words[0] || '')) n = parseInt(words.shift(), 10); else if (/^\d+$/.test(words[words.length - 1] || '')) n = parseInt(words.pop(), 10); else if (/^(all|everything)$/.test(words[0] || '')) words.shift();
  const w = words.join(' '), item = w ? (ALIAS[w] || (D.GOODS[w] ? w : D.GOODS[w.replace(/s$/, '')] ? w.replace(/s$/, '') : w)) : null;
  if (!mine && !mgr) { out(p, `${esc(b.name)} isn't yours.`); return true; }
  const name = k => k === 'lumber' ? 'boards' : k;
  const goods = [bp.makes, bp.supply].filter(Boolean), want = item ? goods.filter(k => k === item) : goods;
  if (item && !want.length) { out(p, `${esc(b.name)} takes ${goods.map(name).join(' and ')}, not ${esc(w)}.`); return true; }
  let did = false;
  for (const k of want) {
    const have = Math.floor(p.st.inv[k] || 0); if (have < 1) continue;
    const take = Math.min(have, n);
    if (k === bp.supply) { // the stockroom
      p.st.inv[k] -= take; if (p.st.inv[k] <= 0) delete p.st.inv[k]; addStock(l, take); p.dirty = true; did = true;
      if (SUPPLY[k].local) b.day.cogs += take * SUPPLY[k].local; // what it cost at the store, for the books
      out(p, `You haul ${qty(take, k)} into the stockroom at ${esc(b.name)}. ${C('d', `(${qty(b.stock, k)} there now)`)}`);
    } else { // the pile it sells from
      if (!mine) { out(p, C('y', `Only ${esc(require('./state').displayOf(b.owner))} can stock ${esc(b.name)}'s ${name(k)} for sale.`)); continue; }
      const room = Math.max(0, Math.floor(MAX_OUTPUT - (b.out || 0))), put = Math.min(take, room);
      if (put < 1) { out(p, C('y', `${esc(b.name)}'s pile is full (${MAX_OUTPUT}).`)); continue; }
      p.st.inv[k] -= put; if (p.st.inv[k] <= 0) delete p.st.inv[k]; b.out = (b.out || 0) + put; p.dirty = true; did = true;
      out(p, `You stack ${qty(put, k)} on the pile at ${esc(b.name)}, for sale at ${money(priceOf(l))} each. ${C('d', `(${qty(b.out, k)} ready${put < take ? `; the pile is full, so you keep ${take - put}` : ''})`)}`);
    }
  }
  if (!did && !want.some(k => (p.st.inv[k] || 0) >= 1)) out(p, `You aren't carrying any ${(item ? [item] : goods).map(name).join(' or ')}.`);
  return true;
}
// Carry the supplies you're holding into the stockroom (part of stock).
function unload(p, l) {
  const s = supplyOf(l), have = Math.floor(p.st.inv[s] || 0), S = SUPPLY[s];
  delete p.st.inv[s]; addStock(l, have); p.dirty = true;
  if (S.local) l.building.day.cogs += have * S.local; // what it cost at the store, for the books
  out(p, `You haul ${qty(have, s)} into the back of ${esc(l.building.name)}.`);
}
// restock is just another name for stock now.
const cmdRestock = p => cmdStock(p);

module.exports = { cmdShip, SHIP_KEEP, MILL_KEEP, millStep, cmdYardBuy, cmdDeposit, isSeller, SUPPLY, START_STOCK, supplyOf, isProducer, producerLine, consume, step, stockLine, cmdStock, cmdOrder, cmdRestock, cmdSuppliers, cmdWholesale, cmdTake, qty };
