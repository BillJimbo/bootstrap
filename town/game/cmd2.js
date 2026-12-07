// Phase 2 commands: townsfolk, renting rooms, hiring, working for players, notices, private homes.
const { G, now, out, toRoom, displayOf } = require('./state');
const { esc, C, pick, norm, lt, money, $$, fmtT, bar } = require('./util');
const D = require('./data');
const M = require('./map');
const P = require('./player');
const H = require('./people');

const rn = id => esc(M.roomName(id));
const mine = p => H.allBuildings().filter(l => l.building.owner === p.name);
// Buildings whose applications this player answers: their own, plus any owner who made them manager.
const managed = p => H.allBuildings().filter(l => { const b = l.building, o = G.players.get(b.owner); return b.owner === p.name || (o && o.st.mgr && o.st.mgr.player === p.name); });
const hereOwned = (p, kind) => { const l = M.lot(p.st.room); return l && l.building && l.building.owner === p.name && (!kind || H.bpOf(l).kind === kind) ? (H.bdata(l), l) : null; };
const resName = r => esc(H.fullName(r)) + (r.family ? C('d', ' & family') : '');
const resCol = (r, w) => resName(r) + ' '.repeat(Math.max(1, w - (H.fullName(r) + (r.family ? ' & family' : '')).length)); // padded for a column

// ---------- what you see inside a building ----------
function buildingInfo(p, l) {
  const b = H.bdata(l), bp = H.bpOf(l), own = b.owner === p.name, lines = [];
  if (bp.kind === 'home') {
    const who = [];
    if (H.ownerLives(l)) who.push(own ? 'you' : esc(displayOf(b.owner)));
    for (const id of b.tenants) { const r = G.world.residents[id]; if (r) who.push(resName(r) + C('d', ' (tenant)')); }
    const free = H.roomsFree(l);
    lines.push(C('d', `Rooms: ${bp.rooms}. `) + (who.length ? who.join(', ') : C('d', 'nobody lives here')) + (free ? C('d', `, ${free} empty`) + (b.listing ? C('G', ` (listed at ${money(b.listing.rent)}/day)`) : own ? C('d', ' (list room <rent> to rent it out)'.replace('<rent>', '&lt;rent&gt;')) : '') : ''));
  } else {
    const staff = b.staff.map(id => G.world.residents[id]).filter(Boolean).map(r => resName(r) + (r.title ? C('d', ` (${H.TITLES[r.title]})`) : '')), pstaff = H.playerStaff(l).map(x => C('G', esc(x.display)));
    lines.push(C('d', `Staff (${staff.length + pstaff.length}/${H.slots(l)}): `) + ([...staff, ...pstaff].join(', ') || C('d', 'nobody yet')) + (b.posts > 0 && H.openSlots(l) > 0 ? C('G', `   Hiring: ${Math.min(b.posts, H.openSlots(l))} at ${money(b.wage)}/hr (apply ${esc(b.name.toLowerCase())})`) : ''));
    const w = H.staffWeight(l);
    if (bp.cat === 'producer') lines.push(w > 0 ? C('G', `Working: making ${D.itemName(bp.makes)}.`) : C('y', 'Idle: nobody is working.') + (own ? C('d', ' (work, or post job <wage>)'.replace('<wage>', '&lt;wage&gt;')) : ''));
    else if (bp.cat === 'contract') lines.push(w > 0 ? C('G', 'The crew is ready to work.') : C('y', 'No crew yet.') + (own ? C('d', ' (post job <wage> to hire builders)'.replace('<wage>', '&lt;wage&gt;')) : ''));
    else lines.push(bp.supply && b.stock <= 0 ? C('R', 'Closed: out of ' + D.itemName(bp.supply) + '.') : w > 0 ? C('G', 'Open: customers are coming in.') : C('y', 'Closed: nobody is working.') + (own ? C('d', ' (work, or post job <wage>)'.replace('<wage>', '&lt;wage&gt;')) : ''));
    if (bp.cat === 'contract') lines.push(...require('./contract').yardLines(l));
    if (bp.cat === 'lodging') lines.push(require('./hotel').line(l));
    if (bp.makes) lines.push(require('./supply').producerLine(l) + C('d', (own ? ' (wholesale <price>, take <n>)' : ` (buy <n> ${D.itemName(bp.makes)})`).replace(/</g, '&lt;').replace(/>/g, '&gt;')));
    if (bp.cat === 'contract' || bp.cat === 'producer') { /* listed above */ }
    else if (own && bp.cat !== 'industry') lines.push(C('d', `Prices: ${b.price}. Reputation: ${Math.round(b.rep)}/100.`) + (b.adUntil > now() ? C('G', ' Ad running.') : '') + C('d', ' (price, advertise, upgrade)'));
    if (bp.supply && own) lines.push(C('d', 'Stockroom: ') + require('./supply').stockLine(l).split(': ').slice(1).join(': ') + C('d', ' (stock, order <n>)'.replace('<n>', '&lt;n&gt;')));
    if (own && bp.cat === 'industry') lines.push(C('d', `Industry: sells out of state, about ${money(bp.export)}/hr per worker on duty${bp.makes ? ` (a third less while the yard stacks up to ${require('./supply').MILL_KEEP} boards for local buyers)` : ''}.`));
    if (own) { const d = b.day, y = b.yday; lines.push(C('d', `Today: ${money(d.rev)} in sales, ${money(d.cogs)} supplies, ${money(d.wages)} wages.`) + (y ? C('d', `  Yesterday: ${money(y.rev - y.cogs - y.wages)} profit.`) : '')); }
  }
  return lines;
}
function residentsHere(room) { return Object.values(G.world.residents).filter(r => H.where(r) === room); }

// ---------- townsfolk ----------
function cmdResidents(p) {
  const list = Object.values(G.world.residents);
  if (!list.length) { out(p, C('d', 'No newcomers have settled in Bootstrap yet. List a room or post a job, and they\'ll come.')); return; }
  out(p, C('C', `Townsfolk (${list.length})`) + C('d', '   (talk to them wherever they are)'));
  for (const r of list.sort((a, b) => a.arrived - b.arrived)) {
    const home = r.home ? M.roomName(r.home) : 'looking (at the motel)';
    const work = r.outside ? `out of town, ${money(r.outside)}/hr` : r.job ? M.roomName(r.job.lot) : 'looking for work';
    out(p, `  ${C('w', resCol(r, 27))} ${C(r.home ? 'w' : 'y', esc(home.padEnd(26)))} ${C(r.outside || r.job ? 'd' : 'y', esc(work.padEnd(24)))} ${C(r.happy >= 60 ? 'G' : r.happy >= 35 ? 'y' : 'R', 'mood ' + Math.round(r.happy))}`);
  }
}
function residentLine(p, r) {
  const st = r.home ? null : 'room';
  if (r.unpaid > 2) return 'I haven\'t been paid. I\'m not working for free forever.';
  if (!r.home && r.family) return `There are three of us, so we need a house. We could pay up to ${money(Math.round(H.rentMax(r) * D.BLUEPRINTS.house.rent))} a day for a nice one.`;
  if (!r.home) return pick([`Know anyone renting? I can pay up to ${money(H.rentMax(r))} a day, more for a real house.`, 'The motel\'s fine, but I can\'t live in a motel. I need a real room.']);
  if (!r.outside && !r.job) return pick([`I need work. I'm hoping for ${money(r.wage)} an hour. Service ${r.skills.service}, labor ${r.skills.labor}, trade ${r.skills.trade}, if you're asking.`, 'Anybody hiring? I\'ll check the board again.']);
  if (r.happy < 35) return pick(['I don\'t know how much longer I can do this.', 'This town is wearing me down.']);
  void st;
  return pick([r.outside ? `Long drive to work, but it pays ${money(r.outside)} an hour. I ${r.outsideJob}.` : `Work's good at ${M.roomName(r.job.lot)}.`, 'Bootstrap\'s growing on me.', 'Did you hear somebody\'s building on East Main?', r.traits.includes('grumpy') ? 'What.' : 'Nice to see a friendly face.']);
}
function talkResident(p, r) {
  out(p, `${C('w', resName(r))} says, "${esc(residentLine(p, r))}"`);
  const rel = r.rel[p.name] || (r.rel[p.name] = { f: 0, last: -1e12 });
  if (now() - rel.last >= D.TALK_COOLDOWN) { rel.last = now(); rel.f = Math.min(100, rel.f + (H.has(r, 'friendly') ? 8 : H.has(r, 'grumpy') ? 3 : 5)); }
  // A homeless townsperson asked for a place: let the player offer a room they have listed.
  if (r.home) return;
  const offers = mine(p).filter(l => H.bpOf(l).kind === 'home' && l.building.listing && H.roomsFree(l) > 0);
  if (!offers.length) {
    if (mine(p).some(l => H.bpOf(l).kind === 'home')) out(p, C('d', '  (You have a home but no room listed. Stand inside it and type list room <rent> to offer one.)'.replace('<rent>', '&lt;rent&gt;')));
    return;
  }
  require('./careers').menu(p, [...offers.map(l => [`I'm renting a room at ${M.roomName(l.id)}, ${money(l.building.listing.rent)}/day.`, () => offerRoom(p, r, l)]), ['Never mind.', () => out(p, `You say goodbye to ${esc(H.fullName(r))}.`)]]);
}
function offerRoom(p, r, l) {
  const b = l.building, say = t => out(p, `${C('w', resName(r))} says, "${esc(t)}"`);
  if (!l.building || b.owner !== p.name || !b.listing || H.roomsFree(l) < 1) { out(p, 'That room isn\'t available anymore.'); return; }
  if (r.home) { say('Actually, I just found a place.'); return; }
  if (!H.suits(r, l)) { say('There are three of us. We need a whole house, not a room.'); return; }
  const max = H.rentMax(r, l);
  if (b.listing.rent > max) { say(`${money(b.listing.rent)} a day? That's more than I can afford. I could do ${money(max)}.`); return; }
  const a = { kind: 'room', res: r.id, lot: l.id };
  G.world.apps = G.world.apps.filter(x => !(x.res === r.id && x.kind === 'room'));
  const msg = H.approve(a); p.dirty = true;
  if (r.home === l.id) say('Deal. I\'ll grab my bag.');
  out(p, msg);
}

// ---------- renting rooms ----------
function cmdListRoom(p, args) {
  const l = hereOwned(p, 'home');
  if (!l) { out(p, 'Stand inside a home you own to list a room for rent.'); return; }
  const n = parseFloat(String(args).replace(/^room\s*/i, '').replace(/[$,]/g, ''));
  if (!(n > 0) || n > 100000) { out(p, lt('List a room for how much a day? (list room <rent>)')); return; }
  if (H.roomsFree(l) < 1) { out(p, `${rn(l.id)} has no empty rooms.`); return; }
  l.building.listing = { rent: Math.round(n * 100) / 100 }; p.dirty = true;
  const B = H.bpOf(l), far = H.inCounty(l) ? H.COUNTY.rent : 1;
  out(p, `You put a FOR RENT sign in the window: ${C('w', money(n) + '/day')}. ${C('d', `Newcomers who can afford it will apply. Most pay ${money(Math.round(120 * (B.rent || 1) * far))} to ${money(Math.round(250 * (B.rent || 1) * far))} for a room in a ${B.n.toLowerCase()}${far < 1 ? ' out in Pine County' : ''}${B.family ? ', and families (who only rent houses) a bit more' : ''}.`)}`);
}
function cmdUnlist(p) {
  const l = hereOwned(p, 'home');
  if (!l || !l.building.listing) { out(p, 'Stand inside a home of yours that has a room listed.'); return; }
  l.building.listing = null; p.dirty = true; out(p, 'You take down the FOR RENT sign. Current tenants stay.');
}
function cmdApps(p) {
  const ids = new Set(managed(p).map(l => l.id)), apps = G.world.apps.filter(a => ids.has(a.lot));
  if (!apps.length) { out(p, C('d', 'No applications right now.')); require('./threed').panel(p, 'apps', 'Applications', 'Nobody is waiting on you.', []); return; }
  const pacts = [];
  out(p, C('C', 'Applications') + C('d', '   (approve <n>, reject <n>)'.replace(/</g, '&lt;').replace(/>/g, '&gt;')));
  for (const a of apps) {
    const b = G.world.lots[a.lot].building;
    if (a.res) {
      const r = G.world.residents[a.res]; if (!r) continue;
      const info = a.kind === 'room' ? (r.job ? `works at ${M.roomName(r.job.lot)}, ${money(r.job.wage)}/hr` : r.outside ? `works out of town at ${money(r.outside)}/hr` : `no job yet, savings ${money(r.cash)}`) : `${r.outside ? `earns ${money(r.outside)}/hr out of town, would quit the commute` : `wants ${money(r.wage)}/hr`}; service ${r.skills.service}, labor ${r.skills.labor}, trade ${r.skills.trade}`;
      out(p, `  ${C('Y', '#' + a.id)} ${C('w', resName(r))} → ${a.kind === 'room' ? 'a room' : 'a job'} at ${esc(b.name)}   ${C('d', info + '; ' + r.traits.map(t => `${t} (${D.TRAITS[t]})`).join(', ') + '; ' + fmtT(now() - a.t) + ' ago')}`);
    } else out(p, `  ${C('Y', '#' + a.id)} ${C('G', esc(displayOf(a.player)))} ${C('d', '(player)')} → a job at ${esc(b.name)}   ${C('d', fmtT(now() - a.t) + ' ago')}`);
    const who = a.res ? (G.world.residents[a.res] ? H.fullName(G.world.residents[a.res]) : '') : displayOf(a.player) + ' (player)';
    if (who) pacts.push([`${who}: ${a.kind === 'room' ? 'a room' : 'a job'} at ${b.name}`], [`Approve ${who.split(' ')[0]}`, `approve ${a.id}`], [`Turn down ${who.split(' ')[0]}`, `reject ${a.id}`]);
  }
  require('./threed').panel(p, 'apps', 'Applications', 'The text log has their skills and traits.', pacts);
}
function findApp(p, args) {
  const m = String(args).match(/(\d+)/), ids = new Set(managed(p).map(l => l.id));
  const a = m ? G.world.apps.find(x => x.id === +m[1]) : G.world.apps.find(x => ids.has(x.lot));
  return a && ids.has(a.lot) ? a : null;
}
const noApps = p => !G.world.apps.some(a => managed(p).some(l => l.id === a.lot));
function cmdApprove(p, args) {
  const a = findApp(p, args);
  if (!a) { out(p, noApps(p) ? 'There\'s nothing waiting for you: no trade offers, and no applications at your buildings.' : `No application like that. (${C('w', 'apps')})`); return; }
  out(p, H.approve(a)); p.dirty = true;
}
function cmdReject(p, args) {
  const a = findApp(p, args);
  if (!a) { out(p, noApps(p) ? 'There\'s nothing waiting for you: no trade offers, and no applications at your buildings.' : `No application like that. (${C('w', 'apps')})`); return; }
  H.reject(a); out(p, 'You turn the application down.');
}
function cmdTenants(p) {
  const homes = mine(p).filter(l => H.bpOf(l).kind === 'home');
  if (!homes.length) { out(p, 'You don\'t own any homes.'); return; }
  out(p, C('C', 'Your tenants'));
  const pacts = [];
  for (const l of homes) {
    const b = l.building;
    out(p, `  ${C('w', esc(b.name))}${b.listing ? C('d', `   listed at ${money(b.listing.rent)}/day, ${H.roomsFree(l)} free`) : ''}`);
    if (!b.tenants.length) out(p, C('d', '    no tenants'));
    for (const id of b.tenants) { const r = G.world.residents[id]; if (r) out(p, `    ${resCol(r, 27)} ${money(r.rent)}/day${r.owed > .5 ? C('R', `  owes ${money(r.owed)}`) : C('G', '  paid up')}   ${C('d', 'mood ' + Math.round(r.happy))}`); }
    pacts.push([`${b.name}${b.listing ? ` · listed at ${money(b.listing.rent)}/day` : ''}`]);
    for (const id of b.tenants) { const r = G.world.residents[id]; if (r) pacts.push([`Evict ${H.fullName(r)} (${money(r.rent)}/day${r.owed > .5 ? `, owes ${money(r.owed)}` : ''})`, `evict ${H.fullName(r)}`]); }
  }
  pacts.push(['Applications', 'apps']);
  require('./threed').panel(p, 'tenants', 'Your tenants', 'Rent out a room from inside the home itself.', pacts);
}
function cmdEvict(p, args) {
  const r = H.findResident(args);
  const l = r && r.home && G.world.lots[r.home];
  if (!r || !l || l.building.owner !== p.name) { out(p, 'None of your tenants is called that.'); return; }
  l.building.tenants = l.building.tenants.filter(x => x !== r.id);
  r.home = null; r.rent = 0; r.since = now(); r.happy = Math.max(0, r.happy - 20); r.rej[l.id] = now() + 86400 * 30;
  out(p, `You give ${C('w', resName(r))} notice. They pack a duffel bag and head for the motel.`);
  require('./world').townLog(`${H.fullName(r)} was evicted from ${l.building.name}.`);
}

// ---------- hiring ----------
function cmdPost(p, args) {
  const l = hereOwned(p, 'business');
  if (!l) { out(p, 'Stand inside a business you own to post a job.'); return; }
  const cm = String(args).match(/\+\s*(\d+(?:\.\d+)?)\s*%?/), rest = String(args).replace(/\+\s*\d+(?:\.\d+)?\s*%?/, '');
  const nums = rest.match(/\d+(\.\d+)?/g) || [], wage = parseFloat(nums[0]), n = parseInt(nums[1] || '1', 10);
  if (!(wage >= D.MIN_WAGE)) { out(p, lt(`Post a job for what wage? (post job <wage per hour> [openings] [+commission%], like post job 25 2 +10%; the town minimum is ${money(D.MIN_WAGE)}/hr)`)); return; }
  const slots = H.openSlots(l);
  if (slots < 1) { out(p, `${rn(l.id)} is fully staffed.`); return; }
  const b = l.building; b.wage = wage; b.posts = Math.min(slots, Math.max(1, n)); b.commission = cm ? Math.min(50, parseFloat(cm[1])) : 0; p.dirty = true;
  out(p, `You pin a HELP WANTED sign up: ${C('w', `${b.posts} opening${b.posts > 1 ? 's' : ''} at ${money(wage)}/hr${b.commission ? ` + ${b.commission}% of sales` : ''}`)}.${b.commission ? C('d', ' (Commission goes to player staff on shift; townsfolk just take the wage.)') : ''} ${C('d', 'Anyone can see it on the job board (board). Townsfolk expect $25 to $45 an hour; players can apply as well.')}`);
}
function cmdUnpost(p) {
  const l = hereOwned(p, 'business');
  if (!l || !l.building.posts) { out(p, 'Stand inside a business of yours that is hiring.'); return; }
  l.building.posts = 0; p.dirty = true; out(p, 'You take down the HELP WANTED sign.');
}
function cmdStaff(p) {
  const biz = mine(p).filter(l => H.bpOf(l).kind === 'business');
  if (!biz.length) { out(p, 'You don\'t own any businesses.'); return; }
  out(p, C('C', 'Your staff'));
  const pacts = [];
  for (const l of biz) {
    const b = l.building;
    out(p, `  ${C('w', esc(b.name))}${b.posts ? C('d', `   hiring ${b.posts} at ${money(b.wage)}/hr`) : ''}`);
    for (const id of b.staff) { const r = G.world.residents[id]; if (r) out(p, `    ${resCol(r, 27)} ${C('Y', (H.TITLES[r.title || 0] || '').padEnd(7))}${p.st.mgr && p.st.mgr.res === r.id ? C('M', 'manager ') : ''}${money(r.job.wage)}/hr${r.unpaid > .5 ? C('R', '  unpaid!') : ''}   ${C('d', r.traits.join(', '))}`); }
    for (const x of H.playerStaff(l)) out(p, `    ${C('G', esc(x.display).padEnd(18))} ${money(x.st.job.wage)}/hr per shift worked   ${C('d', H.onDuty(x, l) ? 'working now' : 'not on shift')}`);
    if (!b.staff.length && !H.playerStaff(l).length) out(p, C('d', '    nobody'));
    pacts.push([`${b.name}${b.posts ? ` · hiring ${b.posts} at ${money(b.wage)}/hr` : ''}`]);
    for (const id of b.staff) { const r = G.world.residents[id]; if (!r) continue; const n = H.fullName(r), f = r.first;
      pacts.push([`${n}: change pay (now ${money(r.job.wage)}/hr)…`, `raise ${n} {}`, `New wage per hour for ${f}?`]);
      if ((r.title || 0) < 2) pacts.push([`${n}: promote`, `promote ${n}`]);
      if (!(p.st.mgr && p.st.mgr.res === r.id)) pacts.push([`${n}: make manager`, `manager ${n}`]);
      pacts.push([`${n}: let go`, `fire ${n}`]); }
    for (const x of H.playerStaff(l)) pacts.push([`${x.display}: change pay…`, `raise ${x.name} {}`, `New wage per hour for ${x.display}?`], [`${x.display}: let go`, `fire ${x.name}`]);
  }
  if (p.st.mgr) pacts.push(['Handle applications myself (no manager)', 'manager none']);
  pacts.push(['Applications', 'apps']);
  require('./threed').panel(p, 'staff', 'Your staff', 'Hire from inside the business: post a job.', pacts);
}
function cmdFire(p, args) {
  const t = norm(args);
  for (const l of mine(p).filter(l => H.bpOf(l).kind === 'business')) {
    const b = l.building;
    const r = b.staff.map(id => G.world.residents[id]).find(r => r && (norm(H.fullName(r)) === t || norm(r.first).startsWith(t)));
    if (r && t) { b.staff = b.staff.filter(x => x !== r.id); r.job = null; r.happy = Math.max(0, r.happy - 15); r.rej[l.id] = now() + 86400 * 30; out(p, `You let ${C('w', resName(r))} go from ${esc(b.name)}.`); return; }
    const x = H.playerStaff(l).find(x => t && x.name.startsWith(t));
    if (x) { x.st.job = null; if (x.st.act === 'work') P.stopAct(x); x.dirty = true; H.notice(x.name, `${esc(p.display)} let you go from ${esc(b.name)}.`); out(p, `You let ${C('G', esc(x.display))} go from ${esc(b.name)}.`); return; }
  }
  out(p, 'Nobody on your staff is called that.');
}
function cmdBoard(p) {
  const posts = H.allBuildings().filter(l => l.building.posts > 0 && H.openSlots(l) > 0);
  out(p, C('C', 'Job board') + C('d', '   (apply <business>)'.replace(/</g, '&lt;').replace(/>/g, '&gt;')));
  if (!posts.length) out(p, C('d', '  No player businesses are hiring right now.'));
  for (const l of posts) out(p, `  ${C('w', esc(l.building.name).padEnd(26))} ${M.STREETS[l.street].n.padEnd(18)} ${C('G', (money(l.building.wage) + '/hr' + (l.building.commission ? ` +${l.building.commission}%` : '')).padEnd(16))} ${Math.min(l.building.posts, H.openSlots(l))} open   ${C('d', 'owner ' + esc(displayOf(l.building.owner)))}`);
  require('./threed').panel(p, 'board', 'Job board', p.st.job ? `You work at ${M.roomName(p.st.job.lot)}.` : 'Player businesses hiring now.', [...posts.map(l => [`Apply: ${l.building.name}, ${money(l.building.wage)}/hr`, `apply ${l.building.name}`]), ...(p.st.job ? [['Resign from my job', 'resign']] : [])]);
  out(p, C('d', '  Always hiring: Rosie\'s Diner (dishwash), Sal\'s Gas & Garage (pumpgas), Finch\'s (oddjobs), Town Hall (repairs), the creek (fish, chop).'));
}
function cmdApply(p, args) {
  const r = M.findRoom(args), l = r && M.lot(r);
  if (!l || !l.building || H.bpOf(l).kind !== 'business') { out(p, `Apply where? (${C('w', 'board')} shows who's hiring)`); return; }
  const b = H.bdata(l);
  if (b.owner === p.name) { out(p, 'You own it. Just type work there.'); return; }
  if (p.st.job) { out(p, `You already work at ${rn(p.st.job.lot)}. (resign first)`); return; }
  if (!(b.posts > 0 && H.openSlots(l) > 0)) { out(p, `${esc(b.name)} isn't hiring right now.`); return; }
  if (G.world.apps.some(a => a.player === p.name && a.lot === l.id)) { out(p, 'You already applied there.'); return; }
  H.apply('job', l.id, { player: p.name });
  out(p, `You apply for a job at ${C('w', esc(b.name))} (${money(b.wage)}/hr). ${C('d', `${esc(displayOf(b.owner))} will get your application.`)}`);
}
function cmdResign(p) {
  if (!p.st.job) { out(p, 'You don\'t work for anyone.'); return; }
  const l = G.world.lots[p.st.job.lot], name = l && l.building ? l.building.name : 'your job';
  if (p.st.act === 'work' && !(l && l.building && l.building.owner === p.name)) P.stopAct(p);
  p.st.job = null; p.dirty = true;
  out(p, `You hand in your apron at ${esc(name)}.`);
  if (l && l.building) H.notice(l.building.owner, `${esc(p.display)} quit ${esc(name)}.`);
}

// ---------- your businesses ----------
function cmdBiz(p) {
  const biz = mine(p).filter(l => H.bpOf(l).kind === 'business');
  if (!biz.length) { out(p, 'You don\'t own a business yet. Build a food cart, café, shop or bar (blueprints).'); return; }
  out(p, C('C', 'Your businesses'));
  for (const l of biz) {
    const b = l.building, bp = H.bpOf(l), d = b.day, y = b.yday;
    out(p, `  ${C('w', esc(b.name).padEnd(24))} ${C('d', bp.cat.padEnd(8))} staff ${b.staff.length + H.playerStaff(l).length}/${H.slots(l)}   ${bp.cat === 'industry' ? C('d', 'exports'.padEnd(18)) : bp.cat === 'producer' ? C('d', `wholesale ${money(b.sell || bp.price)}`.padEnd(18)) : bp.cat === 'contract' ? C('d', 'builds for hire'.padEnd(18)) : C('d', `${b.price.padEnd(6)} rep ${String(Math.round(b.rep)).padEnd(3)}${b.adUntil > now() ? ' ad' : '   '}  `)}   ${H.staffWeight(l) > 0 ? C('G', 'open') : C('y', 'closed')}   today ${money(d.rev - d.cogs - d.wages)} profit${y ? C('d', `   yesterday ${money(y.rev - y.cogs - y.wages)}`) : ''}`);
  }
  const sp = G.world.spendYday || {};
  const ty = G.world.tourYday || {};
  if (Object.keys(sp).length) out(p, C('d', `  Yesterday the town spent ${money(sp.food || 0)} on food, ${money(sp.goods || 0)} on goods and ${money(sp.fun || 0)} on fun (tourists brought ${money((ty.food || 0) + (ty.goods || 0) + (ty.fun || 0))} of that), shared by every business that sells it (Rosie's and Finch's too).`));
  out(p, C('d', '  Sales come from townsfolk spending their wages, split by staff on duty, price, reputation and ads. Industry sells out of state instead.'));
  for (const l of biz.filter(l => H.bpOf(l).supply)) out(p, '  ' + require('./supply').stockLine(l));
  out(p, C('d', '  Inside a business: price low|normal|high and advertise (shops, food and fun), wholesale (producers), upgrade, stock, order. Staff: promote, raise, offer, manager, rules.'));
}

// ---------- notices and private homes ----------
function cmdNotices(p) {
  const n = p.st.notices || [];
  if (!n.length) { out(p, C('d', 'No notices.')); return; }
  out(p, C('C', 'Notices'));
  for (const x of n.slice(-15)) out(p, `  ${C(x.read ? 'd' : 'w', fmtT(now() - x.t) + ' ago')}  ${x.h}`);
  for (const x of n) x.read = true; p.dirty = true;
}
function cmdInvite(p, args, on) {
  const l = hereOwned(p, 'home');
  if (!l) { out(p, 'Stand inside a home you own.'); return; }
  const t = norm(args), x = [...G.players.values()].find(x => x.name === t || (t && x.name.startsWith(t)));
  if (!x || x === p) { out(p, 'Invite who?'); return; }
  const b = l.building;
  b.invited = b.invited.filter(n => n !== x.name); if (on) b.invited.push(x.name); p.dirty = true;
  out(p, on ? `${C('G', esc(x.display))} can come into ${esc(b.name)} now.` : `${esc(x.display)} can't come in anymore.`);
  H.notice(x.name, on ? `${esc(p.display)} invited you into ${esc(b.name)}.` : `${esc(p.display)} took back your invitation to ${esc(b.name)}.`);
}
function cmdKnock(p, args) {
  const r = M.findRoom(args) || null, l = r && M.lot(r);
  if (!l || !l.building || M.streetOf(r) !== M.streetOf(p.st.room)) { out(p, 'Knock on whose door? It has to be on this street.'); return; }
  out(p, `You knock on the door of ${esc(l.building.name)}.`);
  H.notice(l.building.owner, `${esc(p.display)} knocked on the door of ${esc(l.building.name)}. ${C('d', `(invite ${p.name}, while you're inside)`)}`);
}

module.exports = { buildingInfo, residentsHere, cmdResidents, talkResident, cmdListRoom, cmdUnlist, cmdApps, cmdApprove, cmdReject, cmdTenants, cmdEvict,
  cmdPost, cmdUnpost, cmdStaff, cmdFire, cmdBoard, cmdApply, cmdResign, cmdBiz, cmdNotices, cmdInvite, cmdKnock };
