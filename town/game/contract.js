// Contracting: a Contractor's Yard is a business whose staff build for other players.
// The yard owner sets a rate (dollars per unit of construction work). A player with a construction site
// hires a yard (contract <yard>, standing on the site) and pays as the work gets done. The yard's NPC crew
// works contracted sites on its own, even offline; the yard owner and players employed there can build too.
const { G, now, out, displayOf } = require('./state');
const { esc, C, norm, lt, money } = require('./util');
const D = require('./data');
const M = require('./map');

const DEFAULT_RATE = 3, CREW_PER_HOUR = 15; // an NPC crew member does about 15 units of work an hour (a new player does 20)
const H = () => require('./people');
const P = () => require('./player');
const isYard = l => !!(l && l.building && D.BLUEPRINTS[l.building.bp].cat === 'contract');
const yards = () => Object.values(G.world.lots).filter(isYard);
const rateOf = l => (l.building.rate || DEFAULT_RATE);
const sitesFor = yardId => Object.values(G.world.lots).filter(l => l.site && l.site.contract && l.site.contract.yard === yardId);
// The yard a player builds for: one they own, or the one they work at.
function yardOfPlayer(p) {
  const j = p.st.job && G.world.lots[p.st.job.lot];
  if (isYard(j)) return j;
  return yards().find(l => l.building.owner === p.name) || null;
}
// A friend the site's owner has allowed to help build (allow <player>). Their work is free.
const isHelper = (p, l) => !!(l && l.site && (l.site.helpers || []).includes(p.name));
// Can this player put work into this site? Their own, one they've been allowed to help on, or one contracted to their yard.
function canBuildOn(p, l) {
  if (!l || !l.site) return false;
  if (l.owner === p.name || isHelper(p, l)) return true;
  const c = l.site.contract, y = c && G.world.lots[c.yard];
  return !!(y && isYard(y) && (y.building.owner === p.name || (p.st.job && p.st.job.lot === y.id)));
}
// A contracted site this player could go work on (for "build" when you're not standing on one).
const contractedSiteFor = p => { const y = yardOfPlayer(p); const job = y ? sitesFor(y.id).find(l => !l.site.contract.paused) : null; return job || Object.values(G.world.lots).find(l => isHelper(p, l)) || null; };
// allow <player> / unallow <player>: let a friend help build the site you're standing on (or your only site).
function cmdAllow(p, args, on) {
  const here = M.lot(p.st.room), mine = Object.values(G.world.lots).filter(l => l.site && l.owner === p.name);
  const l = here && here.site && here.owner === p.name ? here : mine.length === 1 ? mine[0] : null;
  if (!l) { out(p, mine.length ? 'Stand on the construction site you mean.' : 'You don\'t have anything under construction.'); return; }
  const t = require('./util').norm(args), x = [...G.players.values()].find(q => q !== p && (q.name === t || (t && q.name.startsWith(t))));
  if (!x) { out(p, lt(`${on ? 'Allow' : 'Stop'} who? (${on ? 'allow' : 'unallow'} <player>)${(l.site.helpers || []).length ? ` Helping now: ${l.site.helpers.map(displayOf).join(', ')}.` : ''}`)); return; }
  l.site.helpers = (l.site.helpers || []).filter(n => n !== x.name); if (on) l.site.helpers.push(x.name); p.dirty = true;
  const what = `your ${D.BLUEPRINTS[l.site.bp].n.toLowerCase()} on lot ${l.n}`;
  if (on) { out(p, `${C('G', esc(x.display))} can help build ${what} now. Their work is free; the building stays yours.`); H().notice(x.name, `${esc(p.display)} asked you to help build their ${D.BLUEPRINTS[l.site.bp].n.toLowerCase()} on lot ${l.n}. Go there and type ${C('w', 'build')}.`); }
  else { out(p, `${esc(x.display)} can't work on ${what} anymore.`); if (x.st.act === 'build' && x.st.room === l.id) P().stopAct(x, C('d', `${esc(p.display)} doesn't need your help on lot ${l.n} anymore.`)); H().notice(x.name, `${esc(p.display)} doesn't need your help on lot ${l.n} anymore.`); }
}

// Bill the site owner for work done by the yard. Returns false if they can't pay (the contract pauses).
function bill(l, units) {
  const c = l.site.contract, y = G.world.lots[c.yard], owner = G.players.get(l.owner), boss = G.players.get(y.building.owner);
  const cost = units * c.rate;
  if (!owner || owner.st.cash < cost) {
    if (!c.paused) { c.paused = true; H().notice(l.owner, `${C('R', 'You can\'t pay')} ${esc(y.building.name)} for work on your site. They've stopped until you can. ${C('d', '(contract shows it)')}`); H().notice(y.building.owner, `${esc(displayOf(l.owner))} can't pay for work on lot ${l.n}. Your crew stopped there.`); }
    return false;
  }
  owner.st.cash -= cost; owner.dirty = true;
  if (boss) { boss.st.cash += cost; boss.dirty = true; }
  const b = H().bdata(y); b.day.rev += cost;
  c.paid = (c.paid || 0) + cost; c.done = (c.done || 0) + units;
  return true;
}
// Finish a site for its owner (whoever put in the last bit of work).
function finish(l) {
  const owner = G.players.get(l.owner); if (!owner) return;
  const c = l.site.contract, y = c && G.world.lots[c.yard];
  if (c && y && y.building) H().notice(y.building.owner, `Your crew finished the job on lot ${l.n} for ${esc(owner.display)}. ${money(c.paid || 0)} billed in all.`);
  P().completeBuilding(owner, l);
}
// Add work to a site, billing the owner if it's contract work. Returns 'done', 'ok' or 'unpaid'.
function addWork(l, units, contractWork) {
  const site = l.site;
  units = Math.min(units, site.need - site.prog);
  if (units <= 0) return 'ok';
  if (contractWork && !bill(l, units)) return 'unpaid';
  site.prog += units;
  if (site.prog >= site.need - 1e-9) { finish(l); return 'done'; }
  return 'ok';
}

// Once a game minute: each yard's NPC crew works its contracted sites (split evenly).
function crewStep(dt) {
  for (const y of yards()) {
    const b = H().bdata(y);
    let crew = 0;
    for (const id of b.staff) { const r = G.world.residents[id]; if (r) crew += (r.traits.includes('hardworking') ? 1.25 : r.traits.includes('lazy') ? .75 : 1) * (1 + .08 * ((r.skills.labor || 1) - 1)) * (1 + .15 * (r.title || 0)); }
    if (!crew) continue;
    const sites = sitesFor(y.id);
    for (const l of sites) if (l.site.contract.paused) { const o = G.players.get(l.owner); if (o && o.st.cash >= 50) l.site.contract.paused = false; } // they can pay again
    const active = sites.filter(l => !l.site.contract.paused);
    if (!active.length) continue;
    const each = crew * CREW_PER_HOUR * dt / 3600 / active.length;
    for (const l of active) addWork(l, each, true);
  }
}

// ---------- commands ----------
// rate <dollars>: what your yard charges per unit of work
function cmdRate(p, args) {
  const l = M.lot(p.st.room);
  if (!isYard(l) || l.building.owner !== p.name) { out(p, 'Stand in your Contractor\'s Yard to set your rate.'); return; }
  const n = parseFloat(String(args).replace(/[$,]/g, ''));
  if (!(n >= 1 && n <= 50)) { out(p, `Your rate is ${C('w', money(rateOf(l)))} per unit of work. ${C('d', '(rate <1-50>; a cabin is 50 units, a house 200, an apartment 450. Your NPC crew costs their wage; each does about 15 units an hour.)')}`); return; }
  l.building.rate = n; p.dirty = true;
  out(p, `${esc(l.building.name)} now charges ${C('w', money(n))} per unit of work. ${C('d', `A cabin would cost ${money(n * 50)}, a house ${money(n * 200)}. New contracts use this rate.`)}`);
}
// contract <yard> | contract none: hire a contractor for the site you're standing on
function cmdContract(p, args) {
  const l = M.lot(p.st.room), w = norm(args);
  if (!l || !l.site || l.owner !== p.name) {
    const mine = Object.values(G.world.lots).filter(x => x.site && x.owner === p.name && x.site.contract);
    if (mine.length) { for (const x of mine) { const y = G.world.lots[x.site.contract.yard], c = x.site.contract; out(p, `Lot ${x.n}: ${esc(y && y.building ? y.building.name : 'a yard that closed')} at ${money(c.rate)}/unit, ${Math.floor(x.site.prog / x.site.need * 100)}% done, ${money(c.paid || 0)} paid${c.paused ? C('R', ' (stopped: you couldn\'t pay)') : ''}.`); } return; }
    out(p, `Stand on your construction site to hire a contractor. ${C('d', '(contractors lists them)')}`); return;
  }
  if (w === 'none' || w === 'cancel' || w === 'off') {
    if (!l.site.contract) { out(p, 'You don\'t have a contractor on this site.'); return; }
    const y = G.world.lots[l.site.contract.yard]; l.site.contract = null; p.dirty = true;
    out(p, 'You let the contractor go. The site is yours alone again.');
    if (y && y.building) H().notice(y.building.owner, `${esc(p.display)} ended the contract on lot ${l.n}.`);
    return;
  }
  if (!w) { out(p, lt('Hire which contractor? (contract <yard>, or contractors for the list)')); return; }
  const id = M.findRoom(args), y = id && M.lot(id);
  if (!isYard(y)) { out(p, `There's no contractor's yard called "${esc(args)}". (contractors)`); return; }
  const rate = rateOf(y), left = l.site.need - l.site.prog;
  l.site.contract = { yard: y.id, rate, since: now(), paid: 0, done: 0 }; p.dirty = true;
  out(p, `You hire ${C('w', esc(y.building.name))} at ${money(rate)} per unit. ${C('d', `What's left (${Math.ceil(left)} units) would cost about ${money(left * rate)}. You pay as they work; you can still build yourself, for free.`)}`);
  H().notice(y.building.owner, `${esc(p.display)} hired ${esc(y.building.name)} to build a ${D.BLUEPRINTS[l.site.bp].n.toLowerCase()} on lot ${l.n} at ${money(rate)}/unit. Your crew will start on it; you and your staff can build there too.`);
}
// contractors: every yard in town
function cmdContractors(p) {
  const list = yards();
  out(p, C('C', 'Contractors') + C('d', '   (stand on your site and type contract <yard>)'.replace(/</g, '&lt;').replace(/>/g, '&gt;')));
  if (!list.length) { out(p, C('d', '  Nobody has built a Contractor\'s Yard yet. (blueprints: yard)')); return; }
  for (const y of list) {
    const b = H().bdata(y), crew = b.staff.length + H().playerStaff(y).length, jobs = sitesFor(y.id).length;
    out(p, `  ${C('w', esc(b.name).padEnd(26))} ${C('Y', (money(rateOf(y)) + '/unit').padEnd(12))} crew ${crew}/${H().slots(y)}   ${jobs} job${jobs === 1 ? '' : 's'}   ${C('d', 'owner ' + esc(displayOf(b.owner)))}`);
  }
}
// Lines for looking at a site or a yard.
function siteLine(l) {
  const c = l.site && l.site.contract, y = c && G.world.lots[c.yard], hp = (l.site && l.site.helpers || []).map(displayOf);
  const parts = [];
  if (c && y && y.building) parts.push(C('d', `Contractor: ${esc(y.building.name)} at ${money(c.rate)}/unit${c.paused ? ' (stopped: unpaid)' : ''}.`));
  if (hp.length) parts.push(C('d', `Helping: ${esc(hp.join(', '))}.`));
  return parts.length ? parts.join(' ') : null;
}
function yardLines(l) {
  const jobs = sitesFor(l.id);
  return [C('d', `Rate: ${money(rateOf(l))} per unit of work. `) + (jobs.length ? C('G', `Jobs: ${jobs.map(x => `lot ${x.n} (${Math.floor(x.site.prog / x.site.need * 100)}%)`).join(', ')}`) : C('d', 'No jobs right now.')) + C('d', ' Your crew works contracted sites on its own; players on staff can go build there.')];
}

module.exports = { isHelper, cmdAllow, isYard, yardOfPlayer, canBuildOn, contractedSiteFor, addWork, crewStep, cmdRate, cmdContract, cmdContractors, siteLine, yardLines, DEFAULT_RATE };
