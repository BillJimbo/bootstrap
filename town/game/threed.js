// The secret 3D view ("threedee"). The browser draws the town in 3D; the server only describes it. Walking in 3D
// sends the same commands a typing player would (north, goto lot12, out), so the server stays the one source of
// truth and a 3D player and a text player share one world. This file builds the description (a "scene") of the
// map you're on and sends it whenever it changes.
const { G, send, out, displayOf } = require('./state');
const { C } = require('./util');
const D = require('./data');
const M = require('./map');

// What one place looks like: which model to draw, its name and a status line.
function placeInfo(id) {
  const H = require('./people');
  if (M.PLACES[id]) { const P = M.PLACES[id]; return { id, addr: P.addr, model: id, name: P.n, note: '', go: `goto ${id}` }; }
  const l = M.lot(id), base = { id, addr: M.LOT_ADDR[id], n: l.n, go: `goto ${id}` };
  if (l.building) {
    const b = l.building, bp = D.BLUEPRINTS[b.bp];
    const on = !b.owner ? false : bp.kind === 'home' ? true : (bp.cat === 'producer' || bp.cat === 'industry' || bp.cat === 'contract') ? H.staffWeight(l) > 0 : H.sellWeight(l) > 0;
    return { ...base, model: b.bp, cat: bp.kind === 'home' ? 'home' : bp.cat, name: b.name, note: !b.owner ? 'bank owned' : bp.kind === 'home' ? displayOf(b.owner) : `${displayOf(b.owner)}, ${on ? 'open' : 'closed'}`, on };
  }
  if (l.site) return { ...base, model: 'site', name: `Lot ${l.n}: ${D.BLUEPRINTS[l.site.bp].n}`, note: `${displayOf(l.owner)}, ${Math.floor(l.site.prog / l.site.need * 100)}% built` };
  if (l.foreclosed && !l.owner) return { ...base, model: 'forsale', name: `Lot ${l.n}`, note: 'bank owned' };
  if (l.owner) return { ...base, model: 'sold', name: `Lot ${l.n}`, note: `${displayOf(l.owner)}, empty` };
  return { ...base, model: 'forsale', name: `Lot ${l.n}`, note: `for sale, $${Math.round(require('./world').lotPriceAt(l)).toLocaleString('en-US')}` };
}

// ---- what's in the room you're in: people, things for sale, jobs, things to look at, and what you can do ----
// Every action is [label, command] or [label, command with {} for what the player types, the question to ask].
// The browser shows them as buttons, so anything here is playable from the 3D view without typing.
const money = n => '$' + (Math.round(n * 100) / 100).toFixed(2).replace(/\.00$/, '');
const SHOP_AT = { diner: 'diner', sals: 'sals', store: 'store' };
function giftActs(st, target) { // give a gift you're carrying
  return Object.entries(st.inv || {}).filter(([k, n]) => n > 0 && D.GOODS[k] && D.GOODS[k].gift).slice(0, 6).map(([k]) => [`Give ${k}`, `give ${k} to ${target}`]);
}
function room(p) {
  const st = p.st, r = st.room, l = M.lot(r), street = M.isStreet(r);
  const P = require('./player'), X = require('./cmd2'), H = require('./people'), R = require('./rel'), FN = require('./finch'), PT = require('./patrons'), { inRoom } = require('./state');
  const people = [], items = [], jobs = [], things = [], acts = [];
  // people
  const TELLER = [['My account', 'bank'], ['Deposit…', 'deposit {}', 'Deposit how much?'], ['Withdraw…', 'withdraw {}', 'Withdraw how much?'], ['Repay…', 'repay {}', 'Repay how much?']];
  for (const [id, n] of Object.entries(D.NPCS)) if (n.room === r) people.push({ name: n.n, who: 'npc', role: id === 'pete' ? 'bench' : 'counter', acts: [['Talk', `talk ${id}`], ...(id === 'doris' ? TELLER : []), ['Look', `look ${n.n.split(' ').pop().toLowerCase()}`], ...giftActs(st, id)] });
  for (const x of X.residentsHere(r)) { const first = x.first.toLowerCase(); people.push({ name: `${x.first} ${x.last}`, who: 'folk', role: l && l.building && (l.building.staff || []).includes(x.id) ? 'counter' : 'guest', acts: [['Talk', `talk ${first}`], ...(l && l.building && (l.building.staff || []).includes(x.id) && l.building.owner !== p.name ? [['Tip…', `tip ${first} {}`, `Tip ${x.first} how much?`]] : []), ...giftActs(st, first)] }); }
  // other players aren't listed here: they come live in their own message (others), with where they're standing
  // things to look at
  const th = M.PLACES[r] && M.PLACES[r].things;
  if (th) for (const k of Object.keys(th)) things.push({ name: k, acts: [['Look', `look ${k}`]] });
  // jobs here
  for (const a of Object.keys(D.JOBS)) {
    const J = D.JOBS[a];
    const ok = J.room === r || (a === 'build' && l && l.site && require('./contract').canBuildOn(p, l)) || (a === 'work' && l && l.building && P.jobRoom(p, 'work') === r) || (J.room === 'HOME' && P.homeLot(st) && P.homeLot(st).id === r) || (J.room === 'MILL' && (P.millAt(r) || (P.homeLot(st) && P.homeLot(st).id === r))) || (J.room === 'ROAD' && street && !!require('./roads').projectFrom(r));
    if (!ok || !P.rankOk(st, a)) continue;
    const pay = J.pay ? `${money(J.pay[0])}–${money(J.pay[1])} a shift` : a === 'saw' ? `${P.millAt(r) ? P.MILL_BOARDS : J.makeN} boards a log${P.millAt(r) && l.building.owner !== p.name ? `, ${money(P.MILL_FEE)} a log` : ''}` : J.make ? `makes ${J.make}` : '';
    jobs.push({ name: a, note: [pay, J.skill].filter(Boolean).join(', '), on: st.act === a, acts: st.act === a ? [['Stop working', 'stop']] : [[`Start: ${a}`, a], ['About this job', 'jobs']] });
  }
  // things for sale
  if (SHOP_AT[r]) {
    const atStore = r === 'store', m = atStore ? R.shopMult(st) : 1;
    for (const [k, g] of Object.entries(D.GOODS)) {
      if (!g.p || (g.at || 'store') !== r || g.task) continue;
      const left = atStore ? FN.left(k) : Infinity, price = atStore ? FN.price(k) * m : g.p;
      const sec = g.sup ? 'business supplies' : g.gift ? 'gifts' : 'building supplies';
      items.push({ name: D.itemName(k), sec, price, note: left < 1 ? 'sold out' : left !== Infinity ? `${left} left` : `per ${g.unit}`, have: st.inv[k] || 0,
        acts: left < 1 ? [['Look', `look ${k}`]] : [[`Buy 1 (${money(price)})`, `buy 1 ${k}`], ['Buy 10', `buy 10 ${k}`], ['Buy some…', `buy {} ${k}`, `How many ${k}?`], ['Look', `look ${k}`]] });
    }
    if (atStore) for (const [k, c] of Object.entries(D.CLOTHES)) if (c.p) items.push({ name: k, sec: 'clothes', price: c.p * m, note: c.slot, have: st.wardrobe.includes(k) ? 1 : 0, acts: st.wardrobe.includes(k) ? [['Wear', `wear ${k}`], ['Look', `look ${k}`]] : [[`Buy (${money(c.p * m)})`, `buy ${k}`], ['Look', `look ${k}`]] });
    if (r === 'sals') items.push({ name: 'used pickup', sec: 'vehicles', price: 2500, note: st.pickup ? `yours · gas ${(st.gas || 0).toFixed(1)}/${P.TANK} gal` : '5s a block, Hwy 9 in 20s', have: st.pickup ? 1 : 0, model: 'pickup', acts: st.pickup ? [[`Fill up the tank ($${P.GAS_PRICE.toFixed(2)}/gal)`, 'fill up'], ['Check the gauge', 'gauge']] : [['Buy the pickup ($2,500)', 'buy pickup']] });
    if (r === 'sals' && st.pickup) acts.push(['Fill up the tank', 'fill up']);
    if (atStore && (st.inv.lumber || 0) > 0) acts.push(['Sell boards…', 'sell {} boards', `Sell how many boards? (you have ${st.inv.lumber})`]);
    if (atStore && (st.inv.logs || 0) > 0) acts.push(['Sell logs…', 'sell {} logs', `Sell how many logs? (you have ${st.inv.logs})`]);
  }
  const S = require('./supply');
  if (S.isSeller(l)) { // a logging camp, sawmill or producer: its pile, at the wholesale price
    const b = l.building, mk = D.BLUEPRINTS[b.bp].makes, nm = D.itemName(mk), ready = Math.floor(b.out || 0), each = b.sell || D.BLUEPRINTS[b.bp].price;
    const carry = Math.floor(st.inv[mk] || 0);
    if (b.owner === p.name) { items.push({ name: nm, sec: 'your stock', price: each, note: `${ready} ready`, acts: [...(carry ? [[`Put your ${carry} ${nm} on the pile`, `deposit ${mk}`], ['Put some on the pile…', `deposit {} ${mk}`, `How many ${nm}? (you have ${carry})`]] : []), ['Take some…', 'take {}', `Take how many ${nm}? (${ready} ready)`], ['Take all', 'take'], ['Set the wholesale price…', 'wholesale {}', `Price per ${S.SUPPLY[mk].unit}?`], ...(D.BLUEPRINTS[b.bp].ship ? [b.shipOut ? ['Stop shipping out of state', 'ship off'] : [`Ship the surplus out of state (${'$'}${D.BLUEPRINTS[b.bp].ship.toFixed(2)} each)`, 'ship on']] : [])] }); }
    else items.push({ name: nm, sec: 'for sale', price: each, note: ready ? `${ready} ready` : 'none ready', acts: ready ? [[`Buy 1 (${money(each)})`, `buy 1 ${nm}`], ['Buy 10', `buy 10 ${nm}`], ['Buy some…', `buy {} ${nm}`, `How many ${nm}? (${ready} ready, ${money(each)} each)`]] : [['Look', 'look']] });
  }
  const kind = PT.kindOf(l);
  if (kind) {
    for (const it of PT.menuOf(l)) { const nm = PT.itemName(it); if (it.c) { const own = st.wardrobe.includes(it.c); items.push({ name: nm, sec: 'clothes', price: it.p, note: D.CLOTHES[it.c].slot, have: own ? 1 : 0, acts: own ? [['Wear', `wear ${nm}`], ['Look', `look ${nm}`]] : [[`Buy (${money(it.p)})`, `buy ${nm}`], ['Look', `look ${nm}`]] }); continue; } items.push({ name: nm, sec: it.eat ? 'served here' : 'to go', price: it.p, note: it.eat ? (it.eat === 'fed' ? 'well fed' : 'relaxed') : '', acts: [[`Buy (${money(it.p)})`, `buy ${nm}`], ...(it.g ? [['Buy some…', `buy {} ${nm}`, `How many ${nm}?`]] : [])] }); }
    acts.push(['Menu', 'menu']);
    if (kind === 'bar' || kind === 'food') acts.push(['Buy a round', 'buy a round']);
  }
  // what you can do in this room
  const A = (...a) => acts.push(a);
  if (r === 'motel') { A(st.motel ? 'Check out' : 'Rent a room', st.motel ? 'checkout' : 'rent room'); A('Shower', 'shower'); }
  if (require('./looks').canChange(p)) A('Look in the mirror (change your look)', 'appearance');
  if (r === 'bank') { A('My account', 'bank'); A('Deposit…', 'deposit {}', 'Deposit how much?'); A('Withdraw…', 'withdraw {}', 'Withdraw how much?'); A('Borrow…', 'borrow {}', 'Borrow how much?'); A('Repay…', 'repay {}', 'Repay how much?'); A('Rates', 'rates'); }
  if (r === 'townhall') { A('Plat map (lots)', 'lots'); A('Buy lot…', 'buy lot {}', 'Which lot number?'); A('Buy lot with a mortgage…', 'buy lot {} mortgage', 'Which lot number?'); A('Bulletin board', 'bulletin'); A('Pin a card…', 'pin {}', 'What does your card say?'); A('Town report', 'town'); A('Roads', 'roads'); }
  if (l && !l.building) {
    if (!l.owner) { A('Walk to Town Hall to buy it', 'goto townhall'); A('Look', 'look'); } // lots are sold at Town Hall
    else if (l.owner === p.name && !l.site) {
      A('Blueprints', 'blueprints');
      const lv = G.world.level || 0;
      for (const [k, B] of Object.entries(D.BLUEPRINTS)) if ((B.lvl || 0) <= lv && (!B.zone || B.zone.includes(l.street))) items.push({ name: B.n, sec: 'blueprints', price: 0, note: Object.entries(B.mat).map(([g, n]) => `${n} ${D.itemName(g)}`).join(', '), model: k, acts: [[`Build a ${B.n.toLowerCase()} here`, `build ${k}`], ['All blueprints', 'blueprints']] });
    }
    if (l.site) { A('Contractors', 'contractors'); if (l.owner === p.name) A('Let a friend help…', 'allow {}', 'Which player?'); }
  }
  if (l && l.building && l.building.owner === p.name) {
    const B = D.BLUEPRINTS[l.building.bp];
    if (B.kind === 'home') { A('Rent out a room…', 'list room {}', 'Rent per day?'); A('Tenants', 'tenants'); A('Applications', 'apps'); A('Invite a player…', 'invite {}', 'Which player?'); if (st.home !== l.id) A('Move in', 'movein'); }
    else { A('How it\'s doing', 'biz'); A('Staff', 'staff'); A('Applications', 'apps'); A('Hire (post a job)…', 'post job {}', 'Wage per hour?'); A('Stop hiring', 'unpost'); if (B.supply) { if ((st.inv[B.supply] || 0) >= 1) A(`Haul your ${Math.floor(st.inv[B.supply])} ${B.supply} into the stockroom`, `deposit ${B.supply}`); A('Stockroom', 'stock'); A('Order supplies…', 'order {}', `How many ${B.supply}?`); A('Suppliers', 'suppliers'); } if (!['producer', 'industry', 'contract'].includes(B.cat)) { A('Price low', 'price low'); A('Price normal', 'price normal'); A('Price high', 'price high'); A('Advertise', 'advertise'); } A('Upgrade', 'upgrade'); A('Manager rules', 'rules');
    A('Offer a townsperson a job…', 'offer {}', 'Who, and for what wage per hour? (like: ivy 40)');
    for (const x of Object.values(G.world.residents)) if (x.counter && x.counter.by === p.name && x.counter.lot === l.id && x.counter.until > G.world.t) A(`Match ${x.first} ${x.last}'s ask (${money(x.counter.wage)}/hr)`, `match ${x.first} ${x.last}`); if (B.cat === 'contract' || l.building.bp === 'yard') A('Set my rate…', 'rate {}', 'Charge how much per unit of work? ($1 to $50)'); }
    A('Rename…', 'rename {}', 'New name?');
  }
  if (street) { const roads = require('./roads'); if (roads.lookLine && roads.lookLine(r)) A('Roads', 'roads'); }
  // a shower stall: at the motel and in any home (you can use the one at the motel, or in a place you own)
  let shower = null;
  if (r === 'motel' || (l && l.building && D.BLUEPRINTS[l.building.bp].kind === 'home')) {
    const can = r === 'motel' || (l && l.building && l.owner === p.name);
    shower = st.act === 'shower' ? [['Get out early', 'stop']] : can ? [[r === 'motel' && !st.motel ? `Take a shower (${money(R.showerCost(st))})` : 'Take a shower', 'shower']] : [['Look around', 'look']];
  }
  return { people, items, jobs, things, acts, shower };
}

// The map the player is on: open blocks with their grid spots and links, the places on each, and where the player is.
function scene(p) {
  const st = p.st, area = M.areaOf(st.room), here = M.streetOf(st.room);
  const blocks = M.openStreets().filter(k => M.STREETS[k].area === area).map(k => {
    const S = M.STREETS[k], links = {}, away = {};
    for (const [d, nb] of Object.entries(M.neighbors(k))) if (M.STREETS[nb].area === area) links[d] = nb; else away[d] = { id: nb, to: M.AREAS[M.STREETS[nb].area].n, road: M.STREETS[nb].n };
    const plan = {}; for (const [d, nb] of Object.entries(M.graphOf(k))) { const rr = (G.world.roads || {})[nb]; if (rr && rr.stage !== 'done' && M.STREETS[nb].area === area) plan[d] = nb; }
    return { id: k, st: S.st, x: S.x, y: S.y, name: M.blockName(k), kind: S.kind, links, away, plan, places: M.placesOn(k).map(placeInfo).sort((a, b) => a.addr - b.addr) };
  });
  // new roads being built here: the planned block, the open block it grows from, and how far along it is
  const BACK = { n: 's', s: 'n', e: 'w', w: 'e' }, RD = require('./roads'), projects = [];
  for (const [k, rr] of Object.entries(G.world.roads || {})) {
    if (rr.stage === 'done' || !M.STREETS[k] || M.STREETS[k].area !== area) continue;
    const from = Object.entries(M.graphOf(k)).find(([, a]) => RD.open(a) && M.STREETS[a].area === area); if (!from) continue;
    const crew = Object.keys(rr.workers || {}).length;
    projects.push({ k, x: M.STREETS[k].x, y: M.STREETS[k].y, from: from[1], d: BACK[from[0]], pct: rr.stage === 'building' ? Math.floor(rr.prog / rr.need * 100) : 100, stage: rr.stage, crew });
  }
  let travel = null;
  if (st.travel) {
    const tr = st.travel, next = tr.path[tr.i];
    if (M.isStreet(st.room) && next && M.isStreet(next)) travel = { from: st.room, to: next, left: Math.max(0, tr.left), step: require('./player').stepCost(st.room, next, st), dest: M.roomName(tr.to) };
  }
  let info = null; try { info = room(p); } catch (e) { console.error('[3d] room', e); }
  const dlg = p.dlg && p.dlg.room === st.room ? { who: p.dlg.who || (Object.values(D.NPCS).filter(n => n.room === st.room).length === 1 ? Object.values(D.NPCS).find(n => n.room === st.room).n : null), opts: p.dlg.opts.map(o => String(o[0])) } : null;
  const P = require('./player');
  return { projects, here: info, dlg, worn: { ...st.worn }, look: require('./looks').look3d(st), driving: P.drivingNow(st), gas: st.pickup ? Math.round((st.gas || 0) / P.TANK * 100) : null, parked: !!st.parked, desc: M.isStreet(st.room) ? null : (M.PLACES[st.room] ? M.PLACES[st.room].d : null), act: st.act, cash: Math.round(st.cash * 100) / 100, area, areaName: M.AREAS[area].n, room: st.room, block: here, inside: M.isStreet(st.room) ? null : st.room, insideName: M.isStreet(st.room) ? null : M.roomName(st.room), travel, pickup: !!st.pickup, me: p.display, blocks };
}

// Called after every command and every tick: send the scene if anything in it changed (travel time aside).
function push(p) {
  if (!p.threed || !p.conn) return;
  const s = scene(p), key = JSON.stringify({ ...s, travel: s.travel && { ...s.travel, left: 0 } });
  if (key === p.lastScene) return;
  p.lastScene = key; send(p, { t: 'scene', s });
}

function cmd(p, args) {
  const off = /^(off|stop|exit|quit|2d|text)$/i.test(String(args || '').trim());
  if (off || p.threed) {
    p.threed = false; p.lastScene = null; send(p, { t: 'threed', on: false });
    out(p, C('d', 'The world goes flat again.'));
    return;
  }
  p.threed = true; p.lastScene = null; p.lastOthers = null; send(p, { t: 'threed', on: true });
  out(p, C('M', 'The world folds out into three dimensions.') + C('d', ' W/S or ↑/↓ to walk, A/D or ←/→ to turn, drag to look around (on a phone: the stick walks, two fingers zoom, tap the box to use what you face). Walk to the end of a block to go to the next one, and up to a door to go in. Enter types a command; Esc goes back to walking. threedee again turns it off.'));
  push(p);
}

// ---- other players, live ----
// A 3D player's browser reports where its avatar stands a few times a second (pos). Every player in 3D gets the
// other online players on the same map (outside) or in the same room (inside): live ones where they really are,
// players walking between blocks part way along the road, and everyone else standing on their block.
const r1 = n => Math.round(n * 10) / 10;
function onPos(p, v) {
  const [x, z, yaw, room] = String(v).split(','), X = +x, Z = +z, Y = +yaw, now = Date.now();
  if (![X, Z, Y].every(Number.isFinite) || Math.abs(X) > 5000 || Math.abs(Z) > 5000) return;
  if (room !== p.st.room || (p.pos3d && now - p.pos3d.t < 60 && p.pos3d.room === room)) return; // stale (they just moved rooms) or too fast
  p.pos3d = { x: X, z: Z, yaw: Y, room, t: now };
}
function others(p) {
  const { online } = require('./state'), P = require('./player');
  const st = p.st, inside = !M.isStreet(st.room), area = M.areaOf(st.room), now = Date.now(), list = [];
  for (const o of online()) {
    if (o === p || !o.conn || o.conn.stage !== 'play') continue;
    const os = o.st;
    if (inside ? os.room !== st.room : !(M.isStreet(os.room) && M.areaOf(os.room) === area)) continue;
    const e = { n: o.name, d: o.display, room: os.room, act: os.act ? D.JOBS[os.act].ing : null, w: os.worn, lk: require('./looks').look3d(os), a: os.act || null, pk: !!(os.pickup && os.travel && P.drivingNow(os)) }; // a: the job they're doing, animated // pk: driving their pickup right now // w: their outfit, drawn on their avatar
    if (o.threed && o.pos3d && o.pos3d.room === os.room && now - o.pos3d.t < 10000) Object.assign(e, { x: r1(o.pos3d.x), z: r1(o.pos3d.z), yaw: Math.round(o.pos3d.yaw * 100) / 100 });
    else if (!inside && os.travel) {
      const next = os.travel.path[os.travel.i];
      if (next && M.isStreet(next) && M.areaOf(next) === area) { const step = P.stepCost(os.room, next, os) || 1; e.to = next; e.f = Math.round(Math.max(0, Math.min(1, 1 - os.travel.left / step)) * 100) / 100; }
    }
    list.push(e);
  }
  return list;
}
function pushOthers(p) {
  if (!p.threed || !p.conn) return;
  const l = others(p), k = JSON.stringify(l);
  if (k === p.lastOthers) return;
  p.lastOthers = k; send(p, { t: 'others', v: l });
}

// A list command (apps, staff, tenants, board, wardrobe, menu) also hands a 3D player a panel of buttons for it,
// so nothing in those lists needs typing. acts: [label, command, question?]; a label alone is a heading.
function panel(p, key, title, sub, acts) {
  if (!p.threed || p.mute === 'text') return;
  p.srvPanel = key; send(p, { t: 'panel', v: { key, title, sub: sub || '', acts } });
}
module.exports = { panel, cmd, push, scene, room, onPos, pushOthers, others };
