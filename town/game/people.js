// The townsfolk: newcomers arrive, rent rooms, take jobs, spend their wages, and leave if life here is bad.
// Also: the money that flows between them, player landlords and player businesses.
const { G, now, out, news, displayOf } = require('./state');
const { C, esc, pick, rnd, rf, money, plainVerb, fmtT } = require('./util');
const D = require('./data');
const M = require('./map');

const ECON_STEP = 60, ARRIVAL_STEP = 600;

// ---------- notices: things that happen to you, especially while you're away ----------
function notice(name, html) {
  const p = G.players.get(name); if (!p) return;
  const st = p.st; st.notices = st.notices || [];
  st.notices.push({ t: now(), h: html, read: !!p.conn });
  if (st.notices.length > 50) st.notices.shift();
  p.dirty = true;
  if (p.conn) { out(p, C('M', '[NOTICE] ') + html); require('./state').alert(p); }
}

// ---------- buildings ----------
const bpOf = l => l && l.building ? D.BLUEPRINTS[l.building.bp] : null;
function bdata(l) { // fill in phase 2 fields on a building
  const b = l.building;
  b.tenants = b.tenants || []; b.staff = b.staff || []; b.invited = b.invited || [];
  if (b.posts === undefined) b.posts = 0; if (b.wage === undefined) b.wage = 0;
  b.day = b.day || { rev: 0, cogs: 0, wages: 0, rent: 0 };
  if (!b.price) b.price = 'normal'; if (b.rep === undefined) b.rep = 50; if (!b.up) b.up = 0;
  if (b.stock === undefined) b.stock = D.BLUEPRINTS[b.bp] && D.BLUEPRINTS[b.bp].supply ? require('./supply').START_STOCK : 0; // a starter stockroom
  b.orders = b.orders || [];
  return b;
}
const allBuildings = () => Object.values(G.world.lots).filter(l => l.building).map(l => (bdata(l), l));
const ownerOf = l => G.players.get(l.building.owner);
function ownerLives(l) { const p = ownerOf(l); return !!(p && p.st.home === l.id); }
function roomsFree(l) { const bp = bpOf(l); return bp && bp.kind === 'home' ? Math.max(0, bp.rooms - (ownerLives(l) ? 1 : 0) - bdata(l).tenants.length) : 0; }
const playerStaff = l => [...G.players.values()].filter(p => p.st.job && p.st.job.lot === l.id);
const slots = l => { const bp = bpOf(l); return bp && bp.kind === 'business' ? bp.slots + (bdata(l).up || 0) : 0; };
function openSlots(l) { const bp = bpOf(l); return bp && bp.kind === 'business' ? Math.max(0, slots(l) - bdata(l).staff.length - playerStaff(l).length) : 0; }
const onDuty = (p, l) => p.st.act === 'work' && p.st.room === l.id && !p.st.travel;
function canEnter(p, l) {
  if (!l.building) return true;
  const b = bdata(l), bp = bpOf(l);
  return bp.kind !== 'home' || b.owner === p.name || b.invited.includes(p.name);
}

// ---------- residents ----------
const R = () => G.world.residents;
const fullName = r => `${r.first} ${r.last}`;
const income = r => r.outside ? r.outside : r.job ? r.job.wage : 0; // dollars per hour
// Out in Pine County tenants pay about half what they'd pay in town (COUNTY.rent).
const COUNTY = { rent: .5, shoppers: .25 };
const inCounty = l => !!(l && require('./map').STREETS[l.street] && require('./map').STREETS[l.street].area === 'county');
const rentMax = (r, l) => Math.round(Math.max(income(r), r.wage) * 24 * .15 * (r.family ? 1.3 : 1) * (l ? (bpOf(l).rent || 1) : 1) * (inCounty(l) ? COUNTY.rent : 1));
const suits = (r, l) => !r.family || !!bpOf(l).family; // families only rent houses
const has = (r, t) => r.traits.includes(t);
function where(r) { // where you'd find them
  if (r.job && G.world.lots[r.job.lot]) return r.job.lot;
  if (r.home && G.world.lots[r.home]) return r.home;
  return 'motel';
}
function findResident(w, room) {
  const t = String(w || '').toLowerCase().trim(); if (!t) return null;
  const list = Object.values(R()).filter(r => !room || where(r) === room);
  return list.find(r => fullName(r).toLowerCase() === t) || list.find(r => r.first.toLowerCase().startsWith(t) || r.last.toLowerCase().startsWith(t)) || null;
}

function newResident() {
  const w = G.world, id = 'r' + (++w.seq);
  const used = new Set(Object.values(R()).map(fullName));
  let first, last, tries = 0;
  do { first = pick(D.FIRST); last = pick(D.LAST); } while (used.has(first + ' ' + last) && tries++ < 50);
  const skills = { labor: rnd(1, 5), service: rnd(1, 5), trade: rnd(1, 5) };
  const traits = D.TRAIT_PAIRS.filter(() => Math.random() < .55).map(pr => pick(pr)).slice(0, 2);
  if (!traits.length) traits.push(pick(pick(D.TRAIT_PAIRS)));
  const outside = Math.random() < .45 ? rnd(40, 60) : 0;
  const r = {
    id, first, last, skills, traits, outside, outsideJob: outside ? pick(D.OUTSIDE_JOBS) : null,
    wage: 22 + Math.round((skills.service + skills.labor + skills.trade) * 1.5) + rnd(-3, 3), // what they hope to earn, per hour
    cash: rnd(400, 1500), home: null, rent: 0, job: null, happy: 60, arrived: now(), owed: 0, unpaid: 0, low: 0, rej: {}, rel: {},
  };
  if (Math.random() < .25) { r.family = 3; r.cash = Math.round(r.cash * 1.8); } // a family of three: only rents houses, pays and spends more, counts as 3 people
  w.residents[id] = r;
  return r;
}
function arrive() {
  const r = newResident();
  const want = (r.outside ? `They ${plainVerb(r.outsideJob)}, and they need a room.` : 'They need a room and a job.') + (r.family ? ' They\'ve got a family with them, so they\'re looking for a house.' : '');
  news(`A pickup drops ${C('w', esc(fullName(r)))}${r.family ? ' and family' : ''} on Route 9 with ${r.family ? 'a car full of boxes' : 'a duffel bag'}. ${want}`);
  require('./world').townLog(`${fullName(r)} arrived on Route 9.`);
  // Rosie hears everything first. Her close friends get the details.
  const R = require('./rel');
  for (const p of G.players.values()) if (R.perk(p.st, 'rosie', R.CLOSE))
    notice(p.name, `Rosie says: "${esc(fullName(r))} just came in for coffee. ${r.outside ? `Commutes out of town (${esc(r.outsideJob)}), needs a room, can pay about ${money(rentMax(r))} a day.` : `Needs a room and a job. Hoping for ${money(r.wage)} an hour. Service ${r.skills.service}, labor ${r.skills.labor}, trade ${r.skills.trade}.`} ${r.traits.join(', ')}."`);
}
function leave(r, why) {
  const w = G.world;
  if (r.home && w.lots[r.home] && w.lots[r.home].building) { const b = bdata(w.lots[r.home]); b.tenants = b.tenants.filter(x => x !== r.id); notice(b.owner, `${esc(fullName(r))} moved out of ${esc(b.name)} and left town.`); }
  if (r.job && w.lots[r.job.lot] && w.lots[r.job.lot].building) { const b = bdata(w.lots[r.job.lot]); b.staff = b.staff.filter(x => x !== r.id); notice(b.owner, `${esc(fullName(r))} quit ${esc(b.name)} and left town.`); }
  w.apps = w.apps.filter(a => a.res !== r.id);
  delete w.residents[r.id];
  news(`${C('w', esc(fullName(r)))} ${why}`);
  require('./world').townLog(`${fullName(r)} left Bootstrap.`);
}

// ---------- applications ----------
function apply(kind, lotId, who) { // who: {res} or {player}
  const w = G.world, l = w.lots[lotId], b = bdata(l);
  const a = { id: ++w.appSeq, kind, lot: lotId, t: now(), ...who };
  w.apps.push(a);
  const name = who.res ? fullName(R()[who.res]) : displayOf(who.player);
  const r = who.res && R()[who.res];
  const detail = r ? ` (${r.traits.join(', ')}; ${kind === 'room' ? (r.outside ? `works out of town, ${money(r.outside)}/hr` : `looking for work, savings ${money(r.cash)}`) : `skills: service ${r.skills.service}, labor ${r.skills.labor}, trade ${r.skills.trade}`})` : ' (a player)';
  const owner = G.players.get(b.owner), mgr = owner && owner.st.mgr;
  const handled = mgr && mgr.res && who.res ? C('d', ' Your manager will handle it.') : ` Type ${C('w', 'apps')} to answer.`;
  notice(b.owner, `${C('w', esc(name))} applied ${kind === 'room' ? 'for a room at' : 'for a job at'} ${esc(b.name)}${esc(detail)}.${handled}`);
  if (mgr && mgr.player && mgr.player !== who.player) notice(mgr.player, `As manager for ${esc(displayOf(b.owner))}: ${C('w', esc(name))} applied ${kind === 'room' ? 'for a room at' : 'for a job at'} ${esc(b.name)}. Type ${C('w', 'apps')} to answer.`);
  return a;
}
const pendingFor = (res, kind) => G.world.apps.find(a => a.res === res && a.kind === kind);
function approve(a) {
  const w = G.world, l = w.lots[a.lot], b = bdata(l);
  w.apps = w.apps.filter(x => x !== a);
  if (a.kind === 'room') {
    const r = R()[a.res];
    if (!r) return 'They already left town.';
    if (roomsFree(l) < 1) return 'There\'s no free room anymore.';
    if (r.home) return `${fullName(r)} already found a place.`;
    r.home = l.id; r.rent = b.listing ? b.listing.rent : 0; b.tenants.push(r.id); r.happy = Math.min(100, r.happy + 10); r.warnLeave = false;
    require('./world').townLog(`${fullName(r)} moved into ${b.name}.`);
    return `${C('G', esc(fullName(r)))} moves into ${esc(b.name)} at ${money(r.rent)}/day.`;
  }
  if (a.res) {
    const r = R()[a.res];
    if (!r) return 'They already left town.';
    if (r.job && !a.switch) return `${fullName(r)} already took another job.`;
    if (openSlots(l) < 1) return 'There\'s no open position anymore.';
    const wage = a.wage || b.wage;
    if (r.job) leaveJob(r, `${C('y', esc(fullName(r)) + ' quit ' + esc(G.world.lots[r.job.lot].building.name))} to work at ${esc(b.name)} for ${money(wage)}/hr.`);
    if (r.outside) { require('./world').townLog(`${fullName(r)} gave up the commute to work at ${b.name}.`); r.outside = 0; r.outsideJob = null; } // no more driving out of town
    r.job = { lot: l.id, wage }; b.staff.push(r.id); b.posts = Math.max(0, b.posts - 1); r.happy = Math.min(100, r.happy + 10);
    return `${C('G', esc(fullName(r)))} starts at ${esc(b.name)} at ${money(wage)}/hr.`;
  }
  const p = G.players.get(a.player);
  if (!p) return 'That player is gone.';
  if (p.st.job) return `${esc(p.display)} already has a job.`;
  if (openSlots(l) < 1) return 'There\'s no open position anymore.';
  p.st.job = { lot: l.id, wage: b.wage, since: now() }; b.posts = Math.max(0, b.posts - 1); p.dirty = true;
  notice(p.name, `You're hired at ${C('w', esc(b.name))} at ${money(b.wage)}/hr! Go there and type ${C('w', 'work')}. You're paid for every shift you work.`);
  return `${C('G', esc(p.display))} is hired at ${esc(b.name)} at ${money(b.wage)}/hr.`;
}
function reject(a) {
  const w = G.world; w.apps = w.apps.filter(x => x !== a);
  if (a.res && R()[a.res]) R()[a.res].rej[a.lot] = now();
  if (a.player) notice(a.player, `${esc(bdata(w.lots[a.lot]).name)} turned down your application.`);
}

// ---------- the economy, once a game minute ----------
const TITLES = ['', 'Senior', 'Lead'];           // promote your staff: they count for more, and cost more
const PRICE = { low: { w: 1.35, rev: .8 }, normal: { w: 1, rev: 1 }, high: { w: .7, rev: 1.3 } };
// A player on duty: service skill and title help, and an owner working their own place counts 50% more.
function playerWeight(p, l) {
  const own = l.building && l.building.owner === p.name;
  return (1 + .05 * ((p.st.skills.service && p.st.skills.service.l || 1) - 1)) * (1 + .15 * ((p.st.job && p.st.job.lot === l.id && p.st.job.title) || 0)) * (own ? 1.5 : 1);
}
// Commission: player staff on duty earn this share of sales, split by how much they pull in. Paid by the owner.
function payCommission(l, rev, sw) {
  const b = l.building, rate = (b.commission || 0) / 100; if (!rate || rev <= 0 || sw <= 0) return;
  const owner = ownerOf(l);
  for (const p of G.players.values()) {
    if (p.name === b.owner || !onDuty(p, l) || !p.st.job || p.st.job.lot !== l.id) continue;
    const c = rev * rate * playerWeight(p, l) * bpOf(l).weight / sw;
    if (!owner || owner.st.cash < c) continue;
    owner.st.cash -= c; owner.dirty = true; bdata(l).day.wages += c;
    p.st.cash += c; p.st.stats.earned += c; p.st.stats.commission = (p.st.stats.commission || 0) + c; p.dirty = true;
  }
}
function staffWeight(l) {
  const bp = bpOf(l), b = bdata(l);
  let w = 0;
  for (const id of b.staff) { const r = R()[id]; if (r) w += (has(r, 'hardworking') ? 1.25 : has(r, 'lazy') ? .75 : 1) * (1 + .15 * (r.title || 0)); }
  for (const p of [...G.players.values()]) if (onDuty(p, l)) w += playerWeight(p, l);
  return w * bp.weight;
}
// How much of the town's spending a business pulls in: staff, price, reputation and ads.
function sellWeight(l) {
  const b = bdata(l), sw = staffWeight(l);
  if (sw <= 0) return 0;
  if (bpOf(l).supply && b.stock <= 0) return 0; // out of supplies: closed
  // Shops, bars and restaurants out in Pine County see a fraction of the foot traffic. Industry and producers don't care.
  const far = inCounty(l) && ['food', 'goods', 'fun', 'lodging'].includes(bpOf(l).cat) ? COUNTY.shoppers : 1;
  return sw * PRICE[b.price].w * (.6 + b.rep / 125) * (b.adUntil > now() ? 1.5 : 1) * far;
}
function leaveJob(r, why) {
  const l = r.job && G.world.lots[r.job.lot];
  if (l && l.building) { const b = bdata(l); b.staff = b.staff.filter(x => x !== r.id); notice(b.owner, why); const o = ownerOf(l); if (o && o.st.mgr && o.st.mgr.res === r.id) { o.st.mgr = null; notice(b.owner, `${esc(fullName(r))} was your manager. You'll have to handle applications yourself again (manager <name>).`); } }
  r.job = null; r.title = 0;
}
// Rules a manager follows. Returns null if the applicant passes, or the reason they don't.
function failsRules(o, a) {
  const rules = o.st.rules || {}, r = R()[a.res];
  if (!r) return 'gone';
  if (a.kind === 'room') {
    if (rules.tenants === 'reliable' && has(r, 'flaky')) return 'flaky';
    if (rules.tenants === 'working' && !r.outside && !r.job) return 'no job';
  } else {
    if (rules.staff === 'reliable' && has(r, 'flaky')) return 'flaky';
    if (rules.staff === 'hardworking' && !has(r, 'hardworking')) return 'not hardworking';
    if (rules.skill && Math.max(r.skills.service, r.skills.labor, r.skills.trade) < rules.skill) return 'not skilled enough';
    if (rules.wage && r.wage > rules.wage) return 'wants too much';
  }
  return null;
}
function managersStep() {
  for (const o of G.players.values()) {
    const m = o.st.mgr; if (!m || !m.res) continue;
    const mr = R()[m.res];
    if (!mr || !mr.job || !G.world.lots[mr.job.lot] || G.world.lots[mr.job.lot].building.owner !== o.name) { o.st.mgr = null; continue; }
    const mine = new Set(allBuildings().filter(l => l.building.owner === o.name).map(l => l.id));
    for (const a of G.world.apps.filter(x => mine.has(x.lot) && x.res && now() - x.t >= 120)) {
      const r = R()[a.res], why = failsRules(o, a), b = G.world.lots[a.lot].building;
      const log = o.st.mgrLog = o.st.mgrLog || { yes: [], no: {} };
      if (why) { reject(a); if (r) r.rej[a.lot] = now() + 3 * 86400; log.no[why] = (log.no[why] || 0) + 1; }
      else { const msg = approve(a); if (/starts at|moves into/.test(msg)) log.yes.push(`${r ? fullName(r) : 'someone'} (${a.kind === 'room' ? 'room at' : 'job at'} ${b.name})`); }
      o.dirty = true; void b;
    }
  }
}
function econStep(dt) {
  const w = G.world, days = dt / 86400, hours = dt / 3600, res = Object.values(R());
  // wages, from player owners to their NPC staff
  for (const r of res) {
    if (r.outside) { r.cash += r.outside * hours; continue; }
    if (!r.job) continue;
    const l = w.lots[r.job.lot]; if (!l || !l.building) { r.job = null; continue; }
    if (bpOf(l).supply && bdata(l).stock <= 0) continue; // closed, out of supplies: staff are sent home, unpaid
    const owner = ownerOf(l), due = (r.job.wage + (owner && owner.st.mgr && owner.st.mgr.res === r.id ? 10 : 0)) * hours;
    if (owner && owner.st.cash >= due) { owner.st.cash -= due; owner.dirty = true; r.cash += due; bdata(l).day.wages += due; r.unpaid = Math.max(0, r.unpaid - hours); }
    else { r.unpaid += hours; if (r.unpaid >= 1 && r.unpaid - hours < 1) notice(l.building.owner, `${C('R', 'You can\'t pay ' + esc(fullName(r)) + '.')} Wages at ${esc(l.building.name)} are going unpaid.`); }
  }
  // rent, from tenants to player landlords; the motel for everyone still looking
  for (const r of res) {
    if (!r.home) { r.cash -= D.MOTEL_DAY * days; continue; }
    const l = w.lots[r.home]; if (!l || !l.building) { r.home = null; continue; }
    const owner = ownerOf(l);
    let due = r.rent * days + r.owed;
    if (has(r, 'flaky') && Math.random() < .3) { r.owed = due; continue; }
    const pay = Math.max(0, Math.min(due, r.cash));
    r.cash -= pay; r.owed = due - pay;
    if (owner) { owner.st.cash += pay; owner.dirty = true; owner.st.stats.rent = (owner.st.stats.rent || 0) + pay; }
    bdata(l).day.rent += pay;
  }
  // spending, shared among the businesses that sell each thing
  const sellers = { food: [], goods: [], fun: [] };
  const npcAt = [];
  for (const l of allBuildings()) {
    const bp = bpOf(l); if (bp.kind !== 'business') continue;
    const b = bdata(l), sw = staffWeight(l);
    // reputation drifts toward how well the place is run: staffed, fair prices
    const full = sw > 0 ? Math.min(1, (b.staff.length + playerStaff(l).length) / slots(l)) : 0;
    const ownerIn = [...G.players.values()].some(x => x.name === b.owner && onDuty(x, l));
    const target = sw > 0 ? 55 + 20 * full + (b.price === 'low' ? 15 : b.price === 'high' ? -15 : 0) + (ownerIn ? 10 : 0) : 20;
    b.rep += (target - b.rep) * .004 * (dt / 60);
    if (bp.cat === 'contract' || bp.cat === 'producer' || bp.cat === 'lodging') continue; // contractors and producers earn from other owners, not shoppers; hotels from guests (below)
    if (bp.cat === 'industry') { // exports: paid by the outside world for every worker on duty
      if (sw <= 0) continue;
      if (b.stock <= 0) continue; // nothing to mill or can
      const S = require('./supply'), rev = bp.makes ? S.millStep(l, sw, hours) : S.consume(l, sw * bp.export * hours), cogs = 0, owner = ownerOf(l); // the sawmill stacks boards first, then ships
      payCommission(l, rev, sw);
      b.day.rev += rev; b.day.cogs += cogs;
      if (owner) { owner.st.cash += rev - cogs; owner.dirty = true; owner.st.stats.sales = (owner.st.stats.sales || 0) + rev - cogs; }
      continue;
    }
    const sl = sellWeight(l); if (sl > 0) sellers[bp.cat].push({ w: sl, l });
  }
  // Rosie's and Finch's lose customers to strong player competition (down to 30% of their usual share).
  w.npcShare = w.npcShare || {};
  for (const s of D.NPC_SELLERS) {
    const players = sellers[s.cat].reduce((a, x) => a + x.w, 0), share = Math.max(.3, 1 - .1 * players);
    w.npcShare[s.room] = share; sellers[s.cat].push({ w: s.w * share });
  }
  void npcAt;
  const tour = require('./tourism').today(); // tourists off Route 9 bring outside money
  for (const [cat, share] of Object.entries(D.SPEND)) {
    if (!sellers[cat].length) continue;
    let pool = (tour.spend[cat] || 0) * days;
    w.tourDay = w.tourDay || {}; w.tourDay[cat] = (w.tourDay[cat] || 0) + pool;
    for (const r of res) {
      const amt = Math.max(income(r), 15) * 24 * share * days * (.5 + r.happy / 100) * (r.family ? 1.5 : 1);
      if (r.cash > amt * 4) { r.cash -= amt; pool += amt; }
    }
    const total = sellers[cat].reduce((a, s) => a + s.w, 0);
    w.spendDay = w.spendDay || {}; w.spendDay[cat] = (w.spendDay[cat] || 0) + pool;
    for (const s of sellers[cat]) {
      if (!s.l) continue;
      const b = bdata(s.l), rev = require('./supply').consume(s.l, pool * s.w / total) * PRICE[b.price].rev, cogs = 0, owner = ownerOf(s.l);
      payCommission(s.l, rev, staffWeight(s.l));
      b.day.rev += rev; b.day.cogs += cogs;
      if (owner) { owner.st.cash += rev - cogs; owner.dirty = true; owner.st.stats.sales = (owner.st.stats.sales || 0) + rev - cogs; }
    }
  }
  require('./hotel').step(days); // hotel guests pay for their rooms
  // happiness, looking for a room or a job, and leaving
  const funOpen = sellers.fun.length > 0;
  for (const r of res) {
    const homeLot = r.home && w.lots[r.home], comfort = homeLot && homeLot.building ? (bpOf(homeLot).comfort || 0) : 0;
    let target = 50 + comfort + (r.home ? 15 : -20) + (r.outside || r.job ? 15 : -10) - (r.unpaid > 2 ? 25 : 0) - (r.owed > r.rent * 2 ? 10 : 0) + (funOpen ? 5 : 0) - (r.job && r.job.wage < r.wage * .85 ? 10 : 0) + (r.title ? 5 : 0);
    if (r.home) { const l = w.lots[r.home], mates = bdata(l).tenants.map(id => R()[id]).filter(x => x && x !== r); if (mates.some(m => has(m, 'messy')) && has(r, 'tidy')) target -= 10; }
    r.happy += (Math.max(0, Math.min(100, target)) - r.happy) * .02;
    r.low = r.happy < 15 ? r.low + dt : 0;
    // Without a room, they leave after two days. (Someone with a job here stays on at the motel.) A warning goes out 12 hours before.
    if (!r.home && !r.job && !r.warnLeave && now() - (r.since || r.arrived) > D.HOMELESS_LEAVE - 12 * 3600) { r.warnLeave = true; news(`${C('w', esc(fullName(r)))}${r.family ? ' and family' : ''} still ${r.family ? 'haven\'t' : 'hasn\'t'} found a room, and will leave town in about 12 hours unless someone rents them one. ${C('d', `(they can pay about ${money(rentMax(r))} a day; residents)`)}`); }
    if (!r.home && !r.job && now() - (r.since || r.arrived) > D.HOMELESS_LEAVE) { leave(r, 'couldn\'t find a place to live and hitched a ride out of town.'); continue; }
    if (r.low > 12 * 3600 && !r.warnLow) { r.warnLow = true; warnMiserable(r); } else if (!r.low) r.warnLow = false;
    if (r.low > 86400) { leave(r, 'was miserable here, packed up and left Bootstrap.'); continue; }
    if (r.cash < -200) { leave(r, 'ran out of money and left town.'); continue; }
    if (r.job && r.unpaid > 8) { leaveJob(r, `${C('R', esc(fullName(r)) + ' quit ' + esc(w.lots[r.job.lot].building.name) + ':')} eight hours without pay.`); r.unpaid = 0; }
    if (r.job && Math.random() < .01) lookAround(r);
    if (Math.random() < .05) seek(r);
  }
  managersStep();
  require('./roads').step();
  require('./supply').step(dt);
  require('./contract').crewStep(dt);
  require('./world').checkLevel();
  // old applications expire
  const before = w.apps.length;
  w.apps = w.apps.filter(a => now() - a.t < D.APP_EXPIRE || a.player);
  w.apps = w.apps.filter(a => { // applications that can't happen anymore (they found a place, the house is full, they took a job)
    if (!a.res) return true;
    const r = R()[a.res], l = w.lots[a.lot]; if (!r || !l || !l.building) return false;
    if (a.kind === 'room') return !r.home && roomsFree(l) > 0;
    return a.switch || !r.job;
  });
  void before;
}
// Tell the boss and the landlord when someone's miserable enough to leave town in the next half day.
function warnMiserable(r) {
  const w = G.world, why = r.unpaid > 2 ? 'Their pay is late.' : !r.home ? 'They have nowhere to live.' : !r.job && !r.outside ? 'They can\'t find work.' : r.job && r.job.wage < r.wage * .85 ? `They feel underpaid (they hoped for ${money(r.wage)}/hr).` : 'Things just aren\'t working out for them.';
  const to = new Set();
  if (r.job && w.lots[r.job.lot] && w.lots[r.job.lot].building) to.add(w.lots[r.job.lot].building.owner);
  if (r.home && w.lots[r.home] && w.lots[r.home].building) to.add(w.lots[r.home].building.owner);
  for (const o of to) notice(o, `${C('y', esc(fullName(r)) + ' is miserable')} (mood ${Math.round(r.happy)}) and talking about leaving town. ${why}`);
}
function seek(r) {
  const w = G.world;
  if (!r.home && !pendingFor(r.id, 'room')) {
    const opts = allBuildings().filter(l => l.building.listing && roomsFree(l) > 0 && suits(r, l) && l.building.listing.rent <= rentMax(r, l) && !(now() - (r.rej[l.id] || -1e12) < 12 * 3600));
    if (opts.length) { opts.sort((a, b) => a.building.listing.rent - b.building.listing.rent); apply('room', opts[0].id, { res: r.id }); }
  }
  // A commuter now and then checks the board for a local job paying 15% more than their drive out of town.
  if (r.outside && !r.job && !pendingFor(r.id, 'job') && Math.random() < .2) {
    const opts = allBuildings().filter(l => l.building.posts > 0 && openSlots(l) > 0 && l.building.wage >= r.outside * 1.15 && !(now() - (r.rej[l.id] || -1e12) < 12 * 3600));
    if (opts.length) { opts.sort((a, b) => b.building.wage - a.building.wage); apply('job', opts[0].id, { res: r.id }); }
  }
  if (!r.outside && !r.job && !pendingFor(r.id, 'job')) {
    const opts = allBuildings().filter(l => l.building.posts > 0 && openSlots(l) > 0 && l.building.wage >= r.wage * .9 && !(now() - (r.rej[l.id] || -1e12) < 12 * 3600));
    if (opts.length) { opts.sort((a, b) => b.building.wage - a.building.wage); apply('job', opts[0].id, { res: r.id }); }
  }
}
// Someone with a job notices a better-paying one (15%+ more, or 30%+ if they're happy where they are) and applies.
function lookAround(r) {
  if (pendingFor(r.id, 'job')) return;
  const cur = G.world.lots[r.job.lot]; if (!cur || !cur.building) return;
  const need = r.job.wage * (r.happy > 70 && r.job.wage >= r.wage ? 1.3 : 1.15);
  const opts = allBuildings().filter(l => l.building.posts > 0 && openSlots(l) > 0 && l.building.owner !== cur.building.owner && l.building.wage >= need && !(now() - (r.rej[l.id] || -1e12) < 12 * 3600));
  if (!opts.length) return;
  opts.sort((a, b) => b.building.wage - a.building.wage);
  apply('job', opts[0].id, { res: r.id, switch: true });
}
function arrivalStep() {
  const w = G.world;
  const rooms = allBuildings().filter(l => l.building.listing).reduce((a, l) => a + roomsFree(l), 0);
  const jobs = allBuildings().reduce((a, l) => a + Math.min(l.building.posts, openSlots(l)), 0);
  const looking = Object.values(R()).filter(r => !r.home).length;
  const p = .02 + .06 * Math.min(rooms + jobs, 5) - .05 * looking;
  if (Math.random() < p) arrive();
}
function dailyStep() {
  G.world.spendYday = G.world.spendDay || {}; G.world.spendDay = {};
  G.world.tourYday = G.world.tourDay || {}; G.world.tourDay = {};
  for (const l of allBuildings()) {
    const b = bdata(l), d = b.day;
    b.yday = d; b.day = { rev: 0, cogs: 0, wages: 0, rent: 0 };
    const parts = [];
    if (d.rent > .01) parts.push(`${money(d.rent)} in rent`);
    if (d.rev > .01) parts.push(`${money(d.rev)} in sales`);
    if (d.cogs > .01) parts.push(`${money(d.cogs)} on supplies`);
    if (d.wages > .01) parts.push(`${money(d.wages)} paid in wages`);
    if (parts.length) notice(b.owner, `Yesterday at ${esc(b.name)}: ${parts.join(', ')}.`);
  }
  for (const o of G.players.values()) {
    const log = o.st.mgrLog; if (!log || (!log.yes.length && !Object.keys(log.no).length && !log.orders)) continue;
    const m = o.st.mgr && o.st.mgr.res && R()[o.st.mgr.res], who = m ? fullName(m) : 'Your manager';
    const no = Object.entries(log.no).map(([why, n]) => `${n} (${why})`).join(', ');
    notice(o.name, `${esc(who)}'s report: ${log.yes.length ? `took on ${esc(log.yes.join(', '))}` : 'nobody new'}${no ? `; turned down ${no}` : ''}${log.orders ? `; ordered ${money(log.orders)} of supplies` : ''}.`);
    o.st.mgrLog = { yes: [], no: {} };
  }
}
function tickPeople(dt) {
  const w = G.world;
  w.econAcc = (w.econAcc || 0) + dt; w.arrAcc = (w.arrAcc || 0) + dt;
  while (w.econAcc >= ECON_STEP) { w.econAcc -= ECON_STEP; econStep(ECON_STEP); }
  while (w.arrAcc >= ARRIVAL_STEP) { w.arrAcc -= ARRIVAL_STEP; arrivalStep(); }
  const day = Math.floor(w.t / 86400);
  if (w.day === undefined) w.day = day;
  if (day !== w.day) { w.day = day; dailyStep(); }
}

module.exports = { rentMax, COUNTY, inCounty, TITLES, PRICE, slots, sellWeight, leaveJob, failsRules, notice, bpOf, bdata, allBuildings, ownerOf, ownerLives, roomsFree, playerStaff, openSlots, onDuty, canEnter,
  fullName, income, rentMax, suits, has, where, findResident, apply, approve, reject, pendingFor, staffWeight, tickPeople, leave, arrive, payCommission };
