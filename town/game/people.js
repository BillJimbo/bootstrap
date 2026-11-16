// The townsfolk: newcomers arrive, rent rooms, take jobs, spend their wages, and leave if life here is bad.
// Also: the money that flows between them, player landlords and player businesses.
const { G, now, out, news, displayOf } = require('./state');
const { C, esc, pick, rnd, rf, money } = require('./util');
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
  return b;
}
const allBuildings = () => Object.values(G.world.lots).filter(l => l.building).map(l => (bdata(l), l));
const ownerOf = l => G.players.get(l.building.owner);
function ownerLives(l) { const p = ownerOf(l); return !!(p && p.st.home === l.id); }
function roomsFree(l) { const bp = bpOf(l); return bp && bp.kind === 'home' ? Math.max(0, bp.rooms - (ownerLives(l) ? 1 : 0) - bdata(l).tenants.length) : 0; }
const playerStaff = l => [...G.players.values()].filter(p => p.st.job && p.st.job.lot === l.id);
function openSlots(l) { const bp = bpOf(l); return bp && bp.kind === 'business' ? Math.max(0, bp.slots - bdata(l).staff.length - playerStaff(l).length) : 0; }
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
const rentMax = r => Math.round(Math.max(income(r), r.wage) * 24 * .15);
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
    wage: 32 + (skills.service + skills.labor + skills.trade) * 2 + rnd(-3, 3), // what they hope to earn, per hour
    cash: rnd(400, 1500), home: null, rent: 0, job: null, happy: 60, arrived: now(), owed: 0, unpaid: 0, low: 0, rej: {}, rel: {},
  };
  w.residents[id] = r;
  return r;
}
function arrive() {
  const r = newResident();
  const want = r.outside ? `They ${r.outsideJob}, and they need a room.` : 'They need a room and a job.';
  news(`A pickup drops ${C('w', esc(fullName(r)))} on Route 9 with a duffel bag. ${want}`);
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
  notice(b.owner, `${C('w', esc(name))} applied ${kind === 'room' ? 'for a room at' : 'for a job at'} ${esc(b.name)}${esc(detail)}. Type ${C('w', 'apps')} to answer.`);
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
    r.home = l.id; r.rent = b.listing ? b.listing.rent : 0; b.tenants.push(r.id); r.happy = Math.min(100, r.happy + 10);
    require('./world').townLog(`${fullName(r)} moved into ${b.name}.`);
    return `${C('G', esc(fullName(r)))} moves into ${esc(b.name)} at ${money(r.rent)}/day.`;
  }
  if (a.res) {
    const r = R()[a.res];
    if (!r) return 'They already left town.';
    if (r.job) return `${fullName(r)} already took another job.`;
    if (openSlots(l) < 1) return 'There\'s no open position anymore.';
    r.job = { lot: l.id, wage: b.wage }; b.staff.push(r.id); b.posts = Math.max(0, b.posts - 1); r.happy = Math.min(100, r.happy + 10);
    return `${C('G', esc(fullName(r)))} starts at ${esc(b.name)} at ${money(b.wage)}/hr.`;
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
function staffWeight(l) {
  const bp = bpOf(l), b = bdata(l);
  let w = 0;
  for (const id of b.staff) { const r = R()[id]; if (r) w += has(r, 'hardworking') ? 1.25 : has(r, 'lazy') ? .75 : 1; }
  for (const p of [...G.players.values()]) if (onDuty(p, l)) w += 1 + .05 * ((p.st.skills.service && p.st.skills.service.l || 1) - 1);
  return w * bp.weight;
}
function econStep(dt) {
  const w = G.world, days = dt / 86400, hours = dt / 3600, res = Object.values(R());
  // wages, from player owners to their NPC staff
  for (const r of res) {
    if (r.outside) { r.cash += r.outside * hours; continue; }
    if (!r.job) continue;
    const l = w.lots[r.job.lot]; if (!l || !l.building) { r.job = null; continue; }
    const owner = ownerOf(l), due = r.job.wage * hours;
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
  for (const s of D.NPC_SELLERS) sellers[s.cat].push({ w: s.w });
  for (const l of allBuildings()) { const bp = bpOf(l); if (bp.kind === 'business') { const sw = staffWeight(l); if (sw > 0) sellers[bp.cat].push({ w: sw, l }); } }
  for (const [cat, share] of Object.entries(D.SPEND)) {
    if (!sellers[cat].length) continue;
    let pool = 0;
    for (const r of res) {
      const amt = Math.max(income(r), 15) * 24 * share * days * (.5 + r.happy / 100);
      if (r.cash > amt * 4) { r.cash -= amt; pool += amt; }
    }
    const total = sellers[cat].reduce((a, s) => a + s.w, 0);
    for (const s of sellers[cat]) {
      if (!s.l) continue;
      const rev = pool * s.w / total, cogs = rev * D.COGS, owner = ownerOf(s.l), b = bdata(s.l);
      b.day.rev += rev; b.day.cogs += cogs;
      if (owner) { owner.st.cash += rev - cogs; owner.dirty = true; owner.st.stats.sales = (owner.st.stats.sales || 0) + rev - cogs; }
    }
  }
  // happiness, looking for a room or a job, and leaving
  const funOpen = sellers.fun.length > 0;
  for (const r of res) {
    let target = 50 + (r.home ? 15 : -20) + (r.outside || r.job ? 15 : -10) - (r.unpaid > 2 ? 25 : 0) - (r.owed > r.rent * 2 ? 10 : 0) + (funOpen ? 5 : 0);
    if (r.home) { const l = w.lots[r.home], mates = bdata(l).tenants.map(id => R()[id]).filter(x => x && x !== r); if (mates.some(m => has(m, 'messy')) && has(r, 'tidy')) target -= 10; }
    r.happy += (Math.max(0, Math.min(100, target)) - r.happy) * .02;
    r.low = r.happy < 15 ? r.low + dt : 0;
    if (!r.home && now() - (r.since || r.arrived) > D.HOMELESS_LEAVE) { leave(r, 'couldn\'t find a place to live and hitched a ride out of town.'); continue; }
    if (r.low > 86400) { leave(r, 'was miserable here, packed up and left Bootstrap.'); continue; }
    if (r.cash < -200) { leave(r, 'ran out of money and left town.'); continue; }
    if (r.job && r.unpaid > 8) { const l = w.lots[r.job.lot], b = bdata(l); b.staff = b.staff.filter(x => x !== r.id); notice(b.owner, `${C('R', esc(fullName(r)) + ' quit ' + esc(b.name) + ':')} eight hours without pay.`); r.job = null; r.unpaid = 0; }
    if (Math.random() < .05) seek(r);
  }
  // old applications expire
  const before = w.apps.length;
  w.apps = w.apps.filter(a => now() - a.t < D.APP_EXPIRE || a.player);
  void before;
}
function seek(r) {
  const w = G.world;
  if (!r.home && !pendingFor(r.id, 'room')) {
    const opts = allBuildings().filter(l => l.building.listing && roomsFree(l) > 0 && l.building.listing.rent <= rentMax(r) && !(now() - (r.rej[l.id] || -1e12) < 12 * 3600));
    if (opts.length) { opts.sort((a, b) => a.building.listing.rent - b.building.listing.rent); apply('room', opts[0].id, { res: r.id }); }
  }
  if (!r.outside && !r.job && !pendingFor(r.id, 'job')) {
    const opts = allBuildings().filter(l => l.building.posts > 0 && openSlots(l) > 0 && l.building.wage >= r.wage * .9 && !(now() - (r.rej[l.id] || -1e12) < 12 * 3600));
    if (opts.length) { opts.sort((a, b) => b.building.wage - a.building.wage); apply('job', opts[0].id, { res: r.id }); }
  }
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
  for (const l of allBuildings()) {
    const b = bdata(l), d = b.day;
    b.yday = d; b.day = { rev: 0, cogs: 0, wages: 0, rent: 0 };
    const parts = [];
    if (d.rent > .01) parts.push(`${money(d.rent)} in rent`);
    if (d.rev > .01) parts.push(`${money(d.rev)} in sales (${money(d.rev - d.cogs)} after supplies)`);
    if (d.wages > .01) parts.push(`${money(d.wages)} paid in wages`);
    if (parts.length) notice(b.owner, `Yesterday at ${esc(b.name)}: ${parts.join(', ')}.`);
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

module.exports = { notice, bpOf, bdata, allBuildings, ownerOf, ownerLives, roomsFree, playerStaff, openSlots, onDuty, canEnter,
  fullName, income, rentMax, has, where, findResident, apply, approve, reject, pendingFor, staffWeight, tickPeople, leave, arrive };
