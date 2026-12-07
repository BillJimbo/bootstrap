// Contracting: a Contractor's Yard is a business whose staff build for other players.
// The yard owner sets a rate (dollars per unit of construction work). A player with a construction site
// hires a yard (contract <yard>, standing on the site) and pays as the work gets done. The yard's NPC crew
// works contracted sites on its own, even offline; the yard owner and players employed there can build too.
const { G, now, out, displayOf } = require('./state');
const { esc, C, norm, lt, money } = require('./util');
const D = require('./data');
const M = require('./map');

const DEFAULT_RATE = 3, CREW_PER_HOUR = 15; // an NPC crew member does about 15 units of work an hour (a new player does 20)
// When no player has work for them, a yard's crew builds the town's new roads (the treasury pays up to ROAD_RATE a unit)
// or, failing that, takes jobs out of state at OUT_SHARE of that (about $2.55 a unit: a crew member covers a normal wage).
const ROAD_RATE = DEFAULT_RATE, OUT_SHARE = .85;
const H = () => require('./people');
const P = () => require('./player');
const isYard = l => !!(l && l.building && D.BLUEPRINTS[l.building.bp].cat === 'contract');
const yards = () => Object.values(G.world.lots).filter(isYard);
const rateOf = l => (l.building.rate || DEFAULT_RATE);
// Construction work on a lot: a building going up (l.site), or an upgrade to a finished business (l.building.reno).
const job = l => (l && (l.site || (l.building && l.building.reno))) || null;
const jobName = l => l.site ? `a ${D.BLUEPRINTS[l.site.bp].n.toLowerCase()} on lot ${l.n}` : `the upgrade at ${l.building.name}`;
const sitesFor = yardId => Object.values(G.world.lots).filter(l => { const j = job(l); return j && j.contract && j.contract.yard === yardId; });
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
  const j = job(l); if (!j) return false;
  if (l.owner === p.name || isHelper(p, l)) return true;
  const c = j.contract, y = c && G.world.lots[c.yard];
  return !!(y && isYard(y) && (y.building.owner === p.name || (p.st.job && p.st.job.lot === y.id)));
}
// A contracted site this player could go work on (for "build" when you're not standing on one).
const contractedSiteFor = p => { const y = yardOfPlayer(p); const site = y ? sitesFor(y.id).find(l => !job(l).contract.paused) : null; return site || Object.values(G.world.lots).find(l => isHelper(p, l)) || null; };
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
  const c = job(l).contract, y = G.world.lots[c.yard], owner = G.players.get(l.owner), boss = G.players.get(y.building.owner);
  const cost = units * c.rate;
  if (!owner || owner.st.cash < cost) {
    if (!c.paused) { c.paused = true; H().notice(l.owner, `${C('R', 'You can\'t pay')} ${esc(y.building.name)} for work on your site. They've stopped until you can. ${C('d', '(contract shows it)')}`); H().notice(y.building.owner, `${esc(displayOf(l.owner))} can't pay for work on ${esc(jobName(l))}. Your crew stopped there.`); }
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
  const c = job(l).contract, y = c && G.world.lots[c.yard];
  if (c && y && y.building) H().notice(y.building.owner, `Your crew finished ${esc(jobName(l))} for ${esc(owner.display)}. ${money(c.paid || 0)} billed in all.`);
  if (l.site) { P().completeBuilding(owner, l); return; }
  // an upgrade: one more staff slot
  const b = l.building; b.up = (b.up || 0) + 1; delete b.reno; owner.dirty = true;
  H().notice(owner.name, `${C('G', 'The upgrade at ' + esc(b.name) + ' is finished.')} It has room for ${H().slots(l)} staff now. (post job to fill it)`);
  for (const x of G.players.values()) if (x.st.act === 'build' && x.st.room === l.id) P().stopAct(x, C('G', `The upgrade at ${esc(b.name)} is finished.`));
}
// Add work to a site, billing the owner if it's contract work. Returns 'done', 'ok' or 'unpaid'.
function addWork(l, units, contractWork) {
  const site = job(l);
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
    for (const l of sites) if (job(l).contract.paused) { const o = G.players.get(l.owner); if (o && o.st.cash >= 50) job(l).contract.paused = false; } // they can pay again
    const active = sites.filter(l => !job(l).contract.paused), units = crew * CREW_PER_HOUR * dt / 3600;
    if (active.length) { b.doing = 'contracts'; for (const l of active) addWork(l, units / active.length, true); continue; }
    // no player work: the town's new road, paid by the treasury, if it can afford it
    const boss = G.players.get(b.owner), road = Math.min(rateOf(y), ROAD_RATE), cost = units * road;
    if ((G.world.treasury || 0) >= cost && require('./roads').crewWork(units, b.owner, true)) {
      require('./roads').crewWork(units, b.owner); G.world.treasury -= cost; b.day.rev += cost; b.roadPaid = (b.roadPaid || 0) + cost; b.doing = 'road';
      if (boss) { boss.st.cash += cost; boss.st.stats.sales = (boss.st.stats.sales || 0) + cost; boss.dirty = true; }
      continue;
    }
    // otherwise jobs out of state, for a little less than the town pays
    const pay = units * Math.min(rateOf(y), DEFAULT_RATE) * OUT_SHARE; b.day.rev += pay; b.awayPaid = (b.awayPaid || 0) + pay; b.doing = 'away';
    if (boss) { boss.st.cash += pay; boss.st.stats.sales = (boss.st.stats.sales || 0) + pay; boss.dirty = true; }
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
  const l = M.lot(p.st.room), w = norm(args), j = job(l);
  if (!l || !j || l.owner !== p.name) {
    const mine = Object.values(G.world.lots).filter(x => job(x) && x.owner === p.name && job(x).contract);
    if (mine.length) { for (const x of mine) { const y = G.world.lots[job(x).contract.yard], c = job(x).contract; out(p, `${x.site ? 'Lot ' + x.n : esc(x.building.name) + ' (upgrade)'}: ${esc(y && y.building ? y.building.name : 'a yard that closed')} at ${money(c.rate)}/unit, ${Math.floor(job(x).prog / job(x).need * 100)}% done, ${money(c.paid || 0)} paid${c.paused ? C('R', ' (stopped: you couldn\'t pay)') : ''}.`); } return; }
    out(p, `Stand on your construction site, or in a business you're upgrading, to hire a contractor. ${C('d', '(contractors lists them)')}`); return;
  }
  if (w === 'none' || w === 'cancel' || w === 'off') {
    if (!j.contract) { out(p, 'You don\'t have a contractor on this job.'); return; }
    const y = G.world.lots[j.contract.yard]; j.contract = null; p.dirty = true;
    out(p, 'You let the contractor go. The site is yours alone again.');
    if (y && y.building) H().notice(y.building.owner, `${esc(p.display)} ended the contract on ${esc(jobName(l))}.`);
    return;
  }
  if (!w) { out(p, lt('Hire which contractor? (contract <yard>, or contractors for the list)')); return; }
  const id = M.findRoom(args), y = id && M.lot(id);
  if (!isYard(y)) { out(p, `There's no contractor's yard called "${esc(args)}". (contractors)`); return; }
  if (y === l) { out(p, 'Your own crew can just do it: build.'); return; }
  const rate = rateOf(y), left = j.need - j.prog;
  j.contract = { yard: y.id, rate, since: now(), paid: 0, done: 0 }; p.dirty = true;
  out(p, `You hire ${C('w', esc(y.building.name))} at ${money(rate)} per unit. ${C('d', `What's left (${Math.ceil(left)} units) would cost about ${money(left * rate)}. You pay as they work; you can still build yourself, for free.`)}`);
  H().notice(y.building.owner, `${esc(p.display)} hired ${esc(y.building.name)} for ${esc(jobName(l))} at ${money(rate)}/unit. Your crew will start on it; you and your staff can build there too.`);
}
// contractors: every yard in town
function cmdContractors(p) {
  const list = yards();
  out(p, C('C', 'Contractors') + C('d', '   (stand on your site and type contract <yard>)'.replace(/</g, '&lt;').replace(/>/g, '&gt;')));
  const here = M.lot(p.st.room), j = here && here.owner === p.name ? job(here) : null;
  require('./threed').panel(p, 'contractors', 'Contractors', j ? (j.contract ? 'You have a contractor on this job.' : 'Hire one for this job, or build it yourself.') : 'Stand on your construction site to hire one.',
    [...list.map(y => j ? [`Hire ${y.building.name} (${money(rateOf(y))}/unit)`, `contract ${y.building.name}`] : [`Go to ${y.building.name} (${money(rateOf(y))}/unit)`, `goto ${y.building.name}`]), ...(j && j.contract ? [['Let the contractor go', 'contract none']] : [])]);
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
  const jobs = sitesFor(l.id), b = l.building, doing = b.doing === 'road' ? 'building the new road for the town' : b.doing === 'away' ? `on jobs out of state (${money(Math.min(rateOf(l), DEFAULT_RATE) * OUT_SHARE)} a unit)` : null;
  return [C('d', `Rate: ${money(rateOf(l))} per unit of work. `) + (jobs.length ? C('G', `Jobs: ${jobs.map(x => `${x.site ? 'lot ' + x.n : esc(x.building.name) + ' upgrade'} (${Math.floor(job(x).prog / job(x).need * 100)}%)`).join(', ')}`) : C('d', `No jobs in town right now${doing ? `; the crew is ${doing}` : ''}.`)) + C('d', ' Your crew works contracted jobs on its own, then the town\'s new roads (paid by the treasury), then jobs out of state.')];
}

module.exports = { job, ROAD_RATE, OUT_SHARE, isHelper, cmdAllow, isYard, yardOfPlayer, canBuildOn, contractedSiteFor, addWork, crewStep, cmdRate, cmdContract, cmdContractors, siteLine, yardLines, DEFAULT_RATE };
