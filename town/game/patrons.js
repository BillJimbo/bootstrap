// Players as customers at each other's businesses: a menu at every food, fun and goods business, perks for eating
// and drinking, buying a round, tipping the staff, and owners writing their own menus.
//
// A menu item is either eaten on the spot ({ n, p, eat: 'fed' | 'relaxed' }), carried out as a good ({ g, p }), or,
// at shops and markets, a piece of clothing for your wardrobe ({ c, p }; the clothes marked shop in data.js).
// Each one uses a little of the business's stock: about price-at-default / $50 of supply (a six-pack is a fifth of a keg).
// The money goes to the owner and counts in the day's sales. An owner helps themself for free (it still uses stock).
const { G, now, out, toRoom, news, displayOf } = require('./state');
const { esc, C, lt, money, $$, fmtT, plural, cap } = require('./util');
const D = require('./data');
const M = require('./map');
const H = () => require('./people');
const W = () => require('./world');

const PERKS = {
  fed: { n: 'well fed', for: 4 * 3600, d: '+10% pay from town jobs' },
  relaxed: { n: 'relaxed', for: 4 * 3600, d: '+10% XP from everything' },
};
const BOOST = .1, EAT_BASE = 8, MAX_ITEMS = 8, MAX_PRICE = 100, MAX_TIP = 100, REGULARS = 3;
// Goods each kind of business may sell to carry out, and what it starts with.
const CARRY = { food: ['coffee', 'donuts', 'pie', 'berry pie'], bar: ['six-pack'], goods: ['flowers', 'tobacco', 'crossword'] };
const DEFAULTS = {
  food: [{ n: 'hot meal', p: 8, eat: 'fed' }, { g: 'coffee', p: 3 }, { g: 'donuts', p: 6 }, { g: 'pie', p: 10 }],
  bar: [{ n: 'cold beer', p: 4, eat: 'relaxed' }, { g: 'six-pack', p: 10 }],
  theater: [{ n: 'movie ticket', p: 8, eat: 'relaxed' }, { n: 'popcorn', p: 3, eat: 'relaxed' }],
  goods: [{ g: 'flowers', p: 8 }, { g: 'tobacco', p: 10 }, { g: 'crossword', p: 3 }, { c: 'hoodie', p: 30 }, { c: 'baseball cap', p: 12 }, { c: 'wool sweater', p: 26 }],
};
// Clothes only player shops sell (and what they cost there to begin with).
const SHOP_CLOTHES = Object.keys(D.CLOTHES).filter(k => D.CLOTHES[k].shop);
const BASE = { 'six-pack': 10, coffee: 2, donuts: 6, pie: 9, 'berry pie': 9, flowers: 8, tobacco: 10, crossword: 3 };

// The kind of menu a building has: food, bar, theater, goods, or null (homes, yards, producers, industry).
function kindOf(l) {
  if (!l || !l.building) return null;
  const B = D.BLUEPRINTS[l.building.bp];
  if (B.kind !== 'business') return null;
  if (B.cat === 'food') return 'food';
  if (B.cat === 'goods') return 'goods';
  if (B.cat === 'fun') return l.building.bp === 'bar' ? 'bar' : 'theater';
  return null;
}
const here = p => { const l = M.lot(p.st.room); return kindOf(l) ? (H().bdata(l), l) : null; };
const perkOf = k => k === 'food' ? 'fed' : k === 'goods' ? null : 'relaxed';
function menuOf(l) {
  const b = l.building; if (!b.menu) { b.menu = DEFAULTS[kindOf(l)].map(x => ({ ...x })); b.clothes = true; }
  if (kindOf(l) === 'goods' && !b.clothes) { // shops from before clothes: put the starter clothes on the shelf if there's room
    b.clothes = true; for (const x of DEFAULTS.goods.filter(x => x.c)) if (b.menu.length < MAX_ITEMS && !b.menu.some(it => it.c === x.c)) b.menu.push({ ...x });
  }
  return b.menu;
}
const itemName = it => it.c || it.g || it.n;
const use = it => (it.c ? D.CLOTHES[it.c].shop : it.g ? (BASE[it.g] || 10) : EAT_BASE) / 50;
const supplied = l => !!D.BLUEPRINTS[l.building.bp].supply;
const stockFor = (l, it, n) => !supplied(l) || l.building.stock >= use(it) * n;

// Is someone serving? Staff or a player on duty, or the owner standing here.
function serving(l, p) {
  const b = l.building;
  if (b.owner === p.name) return true;
  if (H().staffWeight(l) > 0) return true;
  const o = G.players.get(b.owner); return !!(o && o.conn && o.st.room === l.id);
}
const server = l => { const b = l.building, r = (b.staff || []).map(id => G.world.residents[id]).find(Boolean); if (r) return H().fullName(r).split(' ')[0]; const x = [...G.players.values()].find(x => H().onDuty(x, l)); return x ? esc(x.display) : esc(displayOf(b.owner)); };

// ---------- perks ----------
function perkLeft(st, k) { const t = st.perks && st.perks[k]; return t && t > now() ? t - now() : 0; }
function givePerk(st, k) { st.perks = st.perks || {}; st.perks[k] = now() + PERKS[k].for; }
const payMult = st => perkLeft(st, 'fed') ? 1 + BOOST : 1;
const xpMult = st => perkLeft(st, 'relaxed') ? 1 + BOOST : 1;
function perkLines(st) { return Object.keys(PERKS).filter(k => perkLeft(st, k)).map(k => `${C('G', PERKS[k].n)} ${C('d', `(${PERKS[k].d}, ${fmtT(perkLeft(st, k))} left)`)}`); }

// ---------- money ----------
// Charge the customer and pay the owner. Returns false if they can't pay.
function charge(p, l, cost) {
  const b = l.building;
  if (b.owner === p.name) return true; // your own place: on the house
  if (p.st.cash < cost) return false;
  p.st.cash -= cost; p.dirty = true;
  b.day.rev += cost;
  const o = G.players.get(b.owner); if (o) { o.st.cash += cost; o.st.stats.sales = (o.st.stats.sales || 0) + cost; o.dirty = true; }
  return true;
}
function takeStock(l, it, n) { if (supplied(l)) l.building.stock = Math.max(0, l.building.stock - use(it) * n); }

// ---------- commands ----------
function cmdMenu(p, args) {
  const l = here(p);
  if (!l) { out(p, 'There\'s no menu here. Food carts, cafés, restaurants, bars, theaters, shops and markets have one.'); return; }
  const b = l.building, mine = b.owner === p.name, a = String(args || '').trim();
  if (a && mine) return manage(p, l, a);
  if (a && !mine) { out(p, `Only ${esc(displayOf(b.owner))} can change the menu here.`); return; }
  const k = kindOf(l), list = menuOf(l);
  out(p, C('Y', esc(b.name)) + C('d', `   (buy <item>${perkOf(k) ? ', or eat/drink' : ''}${k !== 'goods' ? '; buy a round' : ''}; tip <name> <$>)`.replace(/</g, '&lt;').replace(/>/g, '&gt;')));
  if (!list.length) out(p, C('d', '    Nothing on the menu.'));
  list.forEach((it, i) => {
    const what = it.c ? C('d', `clothes (${D.CLOTHES[it.c].slot})`) : it.g ? C('d', 'to go') : C('d', `here: ${PERKS[it.eat].n}`);
    out(p, `  ${C('w', String(i + 1) + ')')} ${esc(itemName(it)).padEnd(22)} ${C(stockFor(l, it, 1) ? 'Y' : 'R', (stockFor(l, it, 1) ? money(it.p) : 'sold out').padEnd(9))}${what}${it.g && p.st.inv[it.g] ? C('G', `   you have ${p.st.inv[it.g]}`) : ''}${it.c && p.st.wardrobe.includes(it.c) ? C('G', '   you own it') : ''}`);
  });
  if (!serving(l, p)) out(p, C('y', '  Nobody\'s working right now, so nobody can serve you.'));
  const pacts = [];
  list.forEach((it, i) => { const nm = itemName(it), ok = stockFor(l, it, 1);
    if (ok) pacts.push([`Buy ${nm} (${money(it.p)})${it.g && p.st.inv[it.g] ? ` · have ${p.st.inv[it.g]}` : ''}${it.c && p.st.wardrobe.includes(it.c) ? ' · you own it' : ''}`, `buy ${nm}`]);
    else pacts.push([`${nm}: sold out`]);
    if (mine) pacts.push([`   ${nm}: change price…`, `menu price ${i + 1} {}`, `New price for ${nm}? ($1 to $${MAX_PRICE})`], [`   ${nm}: take off the menu`, `menu remove ${i + 1}`]); });
  if (k !== 'goods') pacts.push(['Buy a round for the room', 'buy a round']);
  if (mine) pacts.push(['Add to the menu…', 'menu add {}', 'Name and price, like: apple pie 6'], ['Put the original menu back', 'menu reset']);
  require('./threed').panel(p, 'menu', b.name, serving(l, p) ? '' : 'Nobody\'s working right now, so nobody can serve you.', pacts);
  const pk = perkLines(p.st); if (pk.length) out(p, '  You\'re ' + pk.join('; '));
  if (mine) out(p, C('d', `  Yours to change: menu add <name> <price>, menu price <n> <price>, menu remove <n>, menu reset.${k === 'goods' ? ` A shop sells goods (${CARRY.goods.join(', ')}) and clothes (${SHOP_CLOTHES.join(', ')}).` : ` Anything new you add is ${k === 'food' ? 'eaten' : 'enjoyed'} here (${PERKS[perkOf(k)].n}); ${CARRY[k] ? `to go: ${CARRY[k].join(', ')}` : 'nothing to go'}.`} Each sale uses a little stock; you eat free.`.replace(/</g, '&lt;').replace(/>/g, '&gt;')));
}
const cleanName = s => String(s || '').replace(/[^A-Za-z0-9' &.-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24);
function findItem(l, t) {
  const list = menuOf(l); t = String(t || '').trim().toLowerCase();
  if (!t) return null;
  if (/^\d+$/.test(t)) return list[+t - 1] || null;
  const exact = list.find(it => itemName(it).toLowerCase() === t); if (exact) return exact;
  const pre = list.find(it => itemName(it).toLowerCase().startsWith(t) || itemName(it).toLowerCase().startsWith(t.replace(/s$/, ''))); if (pre) return pre;
  if (t === 'beer' || t === 'a beer') return list.find(it => it.eat && /beer/i.test(itemName(it))) || list.find(it => it.g === 'six-pack') || null;
  if (/^(beers|six-?packs?|sixers?)$/.test(t)) return list.find(it => it.g === 'six-pack') || list.find(it => /beer/i.test(itemName(it))) || null;
  if (/^(drinks?|a drink)$/.test(t)) return list.find(it => it.eat) || null;
  if (/^(food|meal|a meal|lunch|dinner|breakfast|something)$/.test(t)) return list.find(it => it.eat) || null;
  return list.find(it => itemName(it).toLowerCase().includes(t)) || null;
}
function manage(p, l, a) {
  const k = kindOf(l), list = menuOf(l), m = a.match(/^(\w+)\s*(.*)$/), verb = m[1].toLowerCase(), rest = m[2].trim();
  const priceOf = s => { const n = parseFloat(String(s).replace(/[$,]/g, '')); return n >= 1 && n <= MAX_PRICE ? Math.round(n * 100) / 100 : null; };
  if (verb === 'reset') { l.building.menu = null; menuOf(l); p.dirty = true; out(p, 'You put the original menu back up.'); return; }
  if (verb === 'remove' || verb === 'delete') {
    const it = findItem(l, rest); if (!it) { out(p, 'Remove which item? (menu remove <n>)'.replace('<n>', '&lt;n&gt;')); return; }
    list.splice(list.indexOf(it), 1); p.dirty = true; out(p, `You take ${esc(itemName(it))} off the menu.`); return;
  }
  if (verb === 'price') {
    const pm = rest.match(/^(.*\S)\s+\$?([\d.]+)$/); const it = pm && findItem(l, pm[1]), pr = pm && priceOf(pm[2]);
    if (!it || pr == null) { out(p, lt(`Change which price? (menu price <n> <price>, $1 to $${MAX_PRICE})`)); return; }
    it.p = pr; p.dirty = true; out(p, `${esc(itemName(it))} is ${money(pr)} now.`); return;
  }
  if (verb === 'add') {
    const am = rest.match(/^(.*\S)\s+\$?([\d.]+)$/), pr = am && priceOf(am[2]), nm = am && cleanName(am[1]);
    if (!am || pr == null || !nm || nm.length < 3) { out(p, lt(`Add what? (menu add <name> <price>: 3 to 24 letters, $1 to $${MAX_PRICE})`)); return; }
    if (list.length >= MAX_ITEMS) { out(p, `The menu board only fits ${MAX_ITEMS} items. Take one off first.`); return; }
    if (list.some(it => itemName(it).toLowerCase() === nm.toLowerCase())) { out(p, `${esc(nm)} is already on the menu. (menu price)`); return; }
    const g = (CARRY[k] || []).find(x => x === nm.toLowerCase() || x === nm.toLowerCase().replace(/s$/, ''));
    const cl = k === 'goods' && SHOP_CLOTHES.find(x => x === nm.toLowerCase() || x === nm.toLowerCase().replace(/s$/, ''));
    if (cl) { if (list.some(it => it.c === cl)) { out(p, `${cl} is already on the menu. (menu price)`); return; } list.push({ c: cl, p: pr }); p.dirty = true; out(p, `You hang ${C('w', cl)} on the rack at ${money(pr)}. ${C('d', '(clothes)')}`); return; }
    if (g) list.push({ g, p: pr });
    else if (k === 'goods') { out(p, `A shop sells goods people carry out (${CARRY.goods.join(', ')}) and clothes (${SHOP_CLOTHES.join(', ')}).`); return; }
    else if (D.GOODS[nm.toLowerCase()]) { out(p, `You can't sell ${esc(nm.toLowerCase())} to go here.${CARRY[k] ? ` To go: ${CARRY[k].join(', ')}.` : ''} Give it a different name to serve it here.`); return; }
    else list.push({ n: nm, p: pr, eat: perkOf(k) });
    p.dirty = true;
    out(p, `You chalk ${C('w', esc(nm))} onto the menu board at ${money(pr)}.${g ? C('d', ' (to go)') : C('d', ` (${k === 'food' ? 'eaten' : 'enjoyed'} here: ${PERKS[perkOf(k)].n})`)}`); return;
  }
  out(p, lt('menu add <name> <price>, menu price <n> <price>, menu remove <n>, menu reset'));
}

function cmdBuy(p, args) {
  const l = here(p); if (!l) return false;
  const a = String(args || '').trim();
  if (/^(a )?rounds?( of drinks)?( for (everyone|the house|the room))?$/i.test(a)) { cmdRound(p); return true; }
  let q = 1, t = a, qm;
  if ((qm = a.match(/^(\d+)\s+(.+)$/))) { q = +qm[1]; t = qm[2]; }
  else if ((qm = a.match(/^(.+?)\s+(\d+)$/)) && !findItem(l, a)) { t = qm[1]; q = +qm[2]; }
  const it = findItem(l, t);
  if (!it) { out(p, `${esc(l.building.name)} doesn't have that. (menu)`); return true; }
  serve(p, l, it, q); return true;
}
// Eat or drink here: the first on-the-spot item, or a named one.
function cmdEat(p, args, drink) {
  const l = here(p);
  if (!l) { out(p, drink ? 'Find a bar (or a café) to get a drink.' : 'Find a food cart, café or restaurant to get something to eat.'); return; }
  const list = menuOf(l), it = args ? findItem(l, args) : list.find(x => x.eat);
  if (!it || !it.eat) { out(p, `${esc(l.building.name)} doesn't serve anything ${drink ? 'to drink' : 'to eat'} here. (menu)`); return; }
  serve(p, l, it, 1);
}
function serve(p, l, it, q) {
  const b = l.building, st = p.st, mine = b.owner === p.name;
  if (!serving(l, p)) { out(p, C('y', `Nobody's working at ${esc(b.name)} right now, so nobody can serve you.`)); return; }
  const n = it.g ? Math.max(1, Math.min(20, q)) : 1;
  if (!stockFor(l, it, n)) { out(p, C('y', `${esc(b.name)} ${n > 1 && stockFor(l, it, 1) ? `doesn't have enough ${D.BLUEPRINTS[b.bp].supply} for ${n}` : `is out of ${D.BLUEPRINTS[b.bp].supply}`}.`) + (mine ? C('d', ' (stock, or order more)') : '')); return; }
  if (it.c && st.wardrobe.includes(it.c)) { out(p, `You already own ${D.CLOTHES[it.c].slot === 'feet' || /s$/.test(it.c) ? '' : 'a '}${it.c}. ${C('d', `(wear ${it.c})`)}`); return; }
  const cost = Math.round(it.p * n * 100) / 100;
  if (!charge(p, l, cost)) { out(p, C('y', `${n > 1 ? `${n} ${esc(itemName(it))}` : cap(esc(itemName(it)))} cost${n > 1 ? '' : 's'} ${money(cost)}. You have ${money(st.cash)}.`)); return; }
  takeStock(l, it, n);
  const paid = mine ? C('d', '(on the house)') : $$(cost);
  if (it.c) { // clothes: into your wardrobe, and on, if that slot only has what you arrived in
    st.wardrobe.push(it.c); p.dirty = true;
    out(p, `${mine ? 'You take' : `${server(l)} folds up`} ${D.CLOTHES[it.c].slot === 'feet' || /s$/.test(it.c) ? '' : 'a '}${it.c} ${mine ? 'off the rack' : 'for you'}. ${paid}`);
    const slot = D.CLOTHES[it.c].slot;
    if (!st.worn[slot] || D.STARTER_CLOTHES.includes(st.worn[slot])) require('./commands').wearItem(p, it.c); else out(p, C('d', `Put it on with: wear ${it.c}`));
    return;
  }
  if (it.g) {
    st.inv[it.g] = (st.inv[it.g] || 0) + n; p.dirty = true;
    out(p, `${mine ? 'You bag up' : `${server(l)} bags up`} ${D.qtyOf(n, it.g)} for you. ${paid} ${C('d', `(${st.inv[it.g]} total${D.GOODS[it.g].gift ? '; a good gift for someone' : ''})`)}`);
    return;
  }
  const had = perkLeft(st, it.eat); givePerk(st, it.eat); p.dirty = true;
  const verb = kindOf(l) === 'food' ? 'eat' : kindOf(l) === 'theater' ? (/ticket|show|movie|film/i.test(it.n) ? 'watch the show with' : 'enjoy') : 'drink';
  out(p, `You ${verb === 'watch the show with' ? 'take a seat and watch the show' : `${verb} the ${esc(it.n)}`} at ${esc(b.name)}. ${paid} ${C('G', `You're ${PERKS[it.eat].n} for ${fmtT(PERKS[it.eat].for)}`)}${C('d', ` (${PERKS[it.eat].d}${had ? ', topped back up' : ''}).`)}`);
  toRoom(st.room, p, C('d', `${esc(p.display)} ${verb === 'eat' ? 'eats' : verb === 'drink' ? 'has' : 'enjoys'} ${verb === 'watch the show with' ? 'the show' : 'the ' + esc(it.n)}.`));
}

// buy a round: everyone here gets a drink (or a bite): every player in the room, the staff and the regulars.
function cmdRound(p) {
  const l = here(p);
  if (!l || kindOf(l) === 'goods') { out(p, 'You buy rounds at a bar, café, restaurant, food cart or theater.'); return; }
  const b = l.building, st = p.st, it = menuOf(l).filter(x => x.eat).sort((x, y) => x.p - y.p)[0];
  if (!it) { out(p, `${esc(b.name)} has nothing to serve a round of. (menu)`); return; }
  if (!serving(l, p)) { out(p, C('y', `Nobody's working at ${esc(b.name)} right now.`)); return; }
  const players = G.players ? [...G.players.values()].filter(x => x.conn && x.st.room === l.id && !x.st.travel) : [p];
  if (!players.includes(p)) players.push(p);
  const staff = (b.staff || []).map(id => G.world.residents[id]).filter(Boolean);
  const count = players.length + staff.length + REGULARS, cost = Math.round(it.p * count * 100) / 100;
  if (!stockFor(l, it, count)) { out(p, C('y', `${esc(b.name)} doesn't have enough stock for a round of ${count}.`)); return; }
  if (!charge(p, l, cost)) { out(p, C('y', `A round of ${esc(it.n)} for ${count} (${plural(players.length, 'person', 'people')} here, ${plural(staff.length, 'worker')} and ${REGULARS} regulars) costs ${money(cost)}. You have ${money(st.cash)}.`)); return; }
  takeStock(l, it, count);
  for (const x of players) { givePerk(x.st, it.eat); x.dirty = true; }
  for (const r of staff) r.happy = Math.min(100, r.happy + 3);
  // once a day per customer, a round is good for the place's reputation
  const day = W().dayNum(); b.rounds = b.rounds && b.rounds.day === day ? b.rounds : { day, by: [] };
  let rep = '';
  if (!b.rounds.by.includes(p.name) && b.owner !== p.name) { b.rounds.by.push(p.name); b.rep = Math.min(100, (b.rep || 50) + 2); rep = ' The regulars won\'t forget it.'; }
  out(p, `${C('G', `You buy a round of ${esc(it.n)} for the house`)} ${b.owner === p.name ? C('d', '(on you, from your own stock)') : $$(cost)}. ${C('d', `${count} served; everyone here is ${PERKS[it.eat].n} for ${fmtT(PERKS[it.eat].for)}.${rep}`)}`);
  for (const x of players) if (x !== p) out(x, `${C('G', `${esc(p.display)} buys a round of ${esc(it.n)} for the house!`)} ${C('d', `You're ${PERKS[it.eat].n} for ${fmtT(PERKS[it.eat].for)} (${PERKS[it.eat].d}).`)}`);
  if (count - REGULARS >= 3) news(`${esc(p.display)} bought a round for the house at ${esc(b.name)}.`);
  W().townLog(`${p.display} bought a round at ${b.name}.`);
}

// tip <name> <amount>: a little extra for whoever's working here.
function cmdTip(p, args) {
  const l = here(p) || (() => { const x = M.lot(p.st.room); return x && x.building && D.BLUEPRINTS[x.building.bp].kind === 'business' ? (H().bdata(x), x) : null; })();
  if (!l) { out(p, 'You tip the staff at a business, while they\'re working.'); return; }
  const m = String(args || '').trim().match(/^(.*?)\s+\$?([\d.]+)$/), b = l.building;
  const staff = (b.staff || []).map(id => G.world.residents[id]).filter(Boolean), on = [...G.players.values()].filter(x => H().onDuty(x, l) && x !== p);
  const names = [...staff.map(r => H().fullName(r).split(' ')[0]), ...on.map(x => esc(x.display))];
  if (!m) { out(p, names.length ? `Tip whom? Working here: ${names.join(', ')}. ${lt('(tip <name> <amount>)')}` : 'Nobody\'s working here to tip.'); return; }
  const amt = Math.round(parseFloat(m[2]) * 100) / 100, t = m[1].toLowerCase();
  if (!(amt >= 1 && amt <= MAX_TIP)) { out(p, `Tips are $1 to $${MAX_TIP}.`); return; }
  if (p.st.cash < amt) { out(p, C('y', `You only have ${money(p.st.cash)}.`)); return; }
  const r = staff.find(x => x.first.toLowerCase().startsWith(t) || H().fullName(x).toLowerCase() === t), x = !r && on.find(y => y.name.startsWith(t) || y.display.toLowerCase().startsWith(t));
  if (!r && !x) { out(p, names.length ? `Nobody here by that name. Working here: ${names.join(', ')}.` : 'Nobody\'s working here to tip.'); return; }
  p.st.cash -= amt; p.dirty = true;
  if (r) {
    r.cash = (r.cash || 0) + amt; const was = r.happy; r.happy = Math.min(100, r.happy + Math.min(10, amt / 2));
    out(p, `You tuck ${$$(amt)} in the tip jar for ${C('w', esc(H().fullName(r)))}. ${C('d', r.happy > was + 3 ? 'They light up.' : 'They nod thanks.')}`);
    if (b.owner !== p.name) H().notice(b.owner, `${esc(p.display)} tipped ${esc(H().fullName(r))} ${money(amt)} at ${esc(b.name)}.`);
  } else {
    x.st.cash += amt; x.st.stats.tips = (x.st.stats.tips || 0) + amt; x.dirty = true;
    out(p, `You tip ${C('G', esc(x.display))} ${$$(amt)}.`);
    out(x, C('G', `${esc(p.display)} tips you ${money(amt)}.`));
  }
}

module.exports = { kindOf, here, menuOf, itemName, serving, cmdMenu, cmdBuy, cmdEat, cmdRound, cmdTip, payMult, xpMult, perkLines, PERKS };
