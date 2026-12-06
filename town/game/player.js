// A player's own state, and what happens to them as time passes: walking, working shifts, bills.
const { G, now, out, toRoom } = require('./state');
const { C, esc, money, rf, pick } = require('./util');
const D = require('./data');
const M = require('./map');

function freshState() {
  return {
    room: 'route9', cash: D.START_CASH, skills: {}, inv: {}, wardrobe: D.STARTER_CLOTHES.slice(),
    worn: { top: 'faded t-shirt', outer: null, legs: 'worn jeans', feet: 'old sneakers', extra: null },
    act: null, prog: 0, travel: null, careers: {}, motel: false, clean: 0, home: null, taxOwed: 0, rel: {}, job: null, notices: [],
    born: now(), lastSeen: now(), away: null,
    stats: { earned: 0, shifts: 0, built: 0, taxes: 0 },
  };
}
function fixState(st) { // fill in anything an older save is missing
  const f = freshState();
  for (const k of Object.keys(f)) if (st[k] === undefined) st[k] = f[k];
  st.stats = Object.assign(f.stats, st.stats);
  if (!M.roomName(st.room) || (!M.STREETS[st.room] && !M.PLACES[st.room] && !G.world.lots[st.room])) st.room = 'route9';
  if (st.act && !D.JOBS[st.act]) st.act = null;
  if (st.pickup && st.gas === undefined) st.gas = TANK; // pickups bought before gas existed start with a full tank
  if (!st.promoFix) { // jobs became rank-based: anyone who could already wrench or cook keeps that job
    st.promoFix = 1;
    const up = (room, ok) => { const c = st.careers[room] || (st.careers[room] = { sh: 0, r: 0, ask: 0 }); if (ok && !c.r) { c.r = 1; c.sh = Math.max(c.sh, D.RANK_SHIFTS[1]); } };
    up('sals', lvl(st, 'mechanics') >= 3); up('diner', lvl(st, 'service') >= 5);
  }
  return st;
}

const R = require('./rel');
const lvl = (st, sk) => (st.skills[sk] && st.skills[sk].l) || 1;
function gainXp(p, sk, n) {
  const st = p.st, s = st.skills[sk] || (st.skills[sk] = { l: 1, x: 0 });
  if (sk === 'mechanics' && R.perk(st, 'sal', R.FRIEND)) n *= 1.25; // Sal's tricks
  n *= require('./patrons').xpMult(st); // relaxed: a drink or a show at a player business
  s.x += n;
  while (s.x >= D.xpNeed(s.l)) { s.x -= D.xpNeed(s.l); s.l++; out(p, C('Y', `*** Your ${sk} skill is now level ${s.l}! ***`)); }
}
function earn(p, n) { p.st.cash += n; if (n > 0) p.st.stats.earned += n; p.dirty = true; }
const isClean = st => st.clean > now();
const wearing = (st, k) => Object.values(st.worn).includes(k);
const wearingBoots = st => !!(st.worn.feet && D.CLOTHES[st.worn.feet] && D.CLOTHES[st.worn.feet].work);
function homeLot(st) { const l = st.home && G.world.lots[st.home]; return l && l.building ? l : null; }
// Sawing logs (the saw job): by hand at home, or on the bandsaw at any finished sawmill, which is faster and wastes less.
// Someone else's mill charges MILL_FEE a log, paid to its owner.
const MILL_FEE = 1, MILL_BOARDS = 3, MILL_SPEED = 2.5;
const millAt = room => { const l = G.world.lots[room]; return l && l.building && l.building.bp === 'sawmill' ? l : null; };

// Where a job happens for this player ("SITE" means their own construction site)
function jobRoom(p, a) {
  const J = D.JOBS[a];
  if (J.room === 'EMPLOYER') { // your employer's business, or your own business if you're standing in it
    const here = G.world.lots[p.st.room];
    if (here && here.building && here.owner === p.name && D.BLUEPRINTS[here.building.bp].kind === 'business') return here.id;
    if (p.st.job && G.world.lots[p.st.job.lot] && G.world.lots[p.st.job.lot].building) return p.st.job.lot;
    const mine = Object.values(G.world.lots).find(l => l.building && l.owner === p.name && D.BLUEPRINTS[l.building.bp].kind === 'business');
    return mine ? mine.id : null;
  }
  if (J.room === 'HOME') { const h = homeLot(p.st); return h ? h.id : null; } // crafts at your own place
  if (J.room === 'MILL') { if (millAt(p.st.room)) return p.st.room; const h = homeLot(p.st); return h ? h.id : null; } // a sawmill you're standing in, or home
  if (J.room === 'SHOWER') return p.st.shower ? p.st.shower.room : null; // the shower you stepped into
  if (J.room === 'ROAD') return require('./roads').projectFrom(p.st.room) ? p.st.room : null; // next to survey stakes
  if (J.room === 'HELP') return p.st.helping ? D.NPCS[p.st.helping.id].room : null; // a favor someone asked for
  if (J.room !== 'SITE') return J.room;
  const K = require('./contract'), here = G.world.lots[p.st.room];
  if (here && K.canBuildOn(p, here)) return here.id; // your site, or one your yard is contracted on
  const mine = Object.values(G.world.lots).find(l => (l.site || (l.building && l.building.reno)) && l.owner === p.name);
  if (mine) return mine.id;
  const job = K.contractedSiteFor(p);
  return job ? job.id : null;
}
// Why this player can't do this job right now, or null
// The jobs at Sal's and Rosie's follow your rank there: you pump gas until Sal makes you a mechanic, then you wrench.
const RANK_LOW = {
  wrench: 'Sal hasn\'t made you a mechanic yet. Pump gas, then ask him for a promotion. (talk sal)',
  cook: 'Rosie hasn\'t put you on the grill yet. Wash dishes, then ask her for a promotion. (talk rosie)',
};
const RANK_HIGH = {
  pumpgas: 'You\'re a mechanic now. The pumps are for the new kid. Type wrench.',
  dishwash: 'You\'re a cook now. Somebody else can scrub the plates. Type cook.',
};
const rankOk = (st, a) => { const J = D.JOBS[a]; return !(J.rank && rankAt(st, J.room) < J.rank) && !(J.maxRank !== undefined && rankAt(st, J.room) > J.maxRank); };
function blocker(p, a) {
  const J = D.JOBS[a], st = p.st;
  if (J.req) for (const [k, v] of Object.entries(J.req)) if (lvl(st, k) < v) return `You need ${k} ${v} for that.`;
  if (J.rank && rankAt(st, J.room) < J.rank) return RANK_LOW[a] || 'You haven\'t been promoted to that yet.';
  if (J.maxRank !== undefined && rankAt(st, J.room) > J.maxRank) return RANK_HIGH[a] || 'You\'re past that job now.';
  if (J.clean && !isClean(st)) return 'Rosie won\'t let you near the kitchen until you\'ve had a shower. (motel: shower, $3; free with a room or your own place)';
  if (J.boots && !wearingBoots(st)) return 'Sal won\'t let you in the garage without work boots. (Finch\'s General Store)';
  if (a === 'build') { const r = jobRoom(p, a); if (!r) return 'You don\'t have anything under construction. (buy a lot at Town Hall, then build there)'; }
  if (J.room === 'HOME' && !homeLot(st)) return 'You need a place of your own for that. (build a cabin or house, then movein)';
  if (J.room === 'MILL' && !homeLot(st) && !millAt(st.room)) return 'Saw logs at a place of your own, or on the bandsaw at a sawmill. (build a log cabin, then movein)';
  if (J.room === 'MILL') { const m = millAt(st.room); if (m && m.building.owner !== p.name && st.cash < MILL_FEE) return `The sawmill charges ${money(MILL_FEE)} a log. You have ${money(st.cash)}.`; }
  if (J.use) for (const [k, n] of Object.entries(J.use)) if ((st.inv[k] || 0) < n) return `You need ${n} ${k} for that. You have ${st.inv[k] || 0}.${k === 'blackberries' ? ' (forage at Willow Creek)' : k === 'trout' ? ' (fish at Willow Creek)' : k === 'logs' ? ' (chop at Willow Creek, or buy logs at Finch\'s)' : ''}`;
  if (J.pay && hoursLeft(st, a) <= 0) return `${HOME_TIME[J.room] || 'That\'s all the work there is today.'} (NPC jobs: ${D.NPC_HOURS / 3600} hours a day at each place, ${D.NPC_HOURS_TOTAL / 3600} in all; resets at midnight)`;
  if (a === 'roadwork' && !require('./roads').projectFrom(st.room)) { const h = require('./roads').standHint(); return h ? `There's no road being built from here. Volunteers work at ${h.text}, next to the survey stakes.` : 'No new roads are being built right now. (roads)'; }
  if (a === 'helpout' && !st.helping) return 'Nobody needs your help right now. (ask someone: Need a hand with anything?)';
  if (a === 'helpout' && st.helping.clean && !isClean(st)) return 'Rosie won\'t let you behind the counter until you\'ve had a shower.';
  if (a === 'work') { const r = jobRoom(p, a); if (!r) return 'You don\'t have a job at a player business, or a business of your own. (board shows open jobs)'; }
  return null;
}
const shiftTime = (st, a) => a === 'helpout' ? (st.helping ? st.helping.secs : 60) : a === 'shower' ? D.JOBS.shower.time : D.JOBS[a].time / (a === 'saw' && millAt(st.room) ? MILL_SPEED : 1) / ((1 + .03 * (lvl(st, D.JOBS[a].skill) - 1)) * (1 + .01 * (lvl(st, 'fitness') - 1)));
// Promotion rank at an NPC workplace multiplies the pay of every job there.
const rankAt = (st, room) => (st.careers && st.careers[room] && st.careers[room].r) || 0;
const rankMult = (st, a) => (D.CAREER_ROOMS.includes(D.JOBS[a].room) ? D.RANK_MULT[rankAt(st, D.JOBS[a].room)] : 1) * (D.JOBS[a].room === 'diner' && R.perk(st, 'rosie', R.FRIEND) ? 1.1 : 1);
// Where you work changes the pay: Rosie's tips grow with the town (+1% per townsperson, up to double),
// Sal gets more cars (+0.5% per townsperson, up to +50%),
// and Town Hall pays more as the treasury fills (up to +50% at $5,000).
function placeMult(a) {
  const room = D.JOBS[a].room, w = G.world;
  const busy = room === 'diner' || room === 'store' ? .6 + .4 * ((w.npcShare && w.npcShare[room]) || 1) : 1; // fewer customers, less work
  if (room === 'diner') return (1 + Math.min(1, Object.keys(w.residents || {}).length * .01)) * busy;
  if (room === 'store') return busy;
  if (room === 'sals') return 1 + Math.min(.5, Object.keys(w.residents || {}).length * .005); // more people, more cars
  if (room === 'townhall') return 1 + Math.min(.5, (w.treasury || 0) / 10000);
  return 1;
}
const npcMult = (st, a) => D.NPC_PAY * (1 + D.NPC_SKILL * (lvl(st, D.JOBS[a].skill) - 1)) * rankMult(st, a) * placeMult(a);
const payFor = (st, a) => { const J = D.JOBS[a]; return J.pay ? rf(J.pay[0], J.pay[1]) * npcMult(st, a) : 0; };
// NPC work hours used today, per workplace and in all (reset at midnight, town time).
function hoursToday(st) {
  const d = require('./world').dayNum();
  if (!st.hours || st.hours.day !== d) st.hours = { day: d, by: {}, all: 0 };
  return st.hours;
}
const HOME_TIME = { sals: 'Sal wipes his hands. "That\'s enough for today, kid. Go home."', diner: 'Rosie takes your apron. "Go home and rest, sugar. Come back tomorrow."',
  store: 'Mabel flips the sign to CLOSED. "That\'ll do for today, dear."', townhall: 'Mayor Briggs locks the tool closet. "The town thanks you. Same time tomorrow?"', creek: 'The fish have stopped biting for today.' };
function hoursLeft(st, a) { const J = D.JOBS[a], h = hoursToday(st); return Math.max(0, Math.min(D.NPC_HOURS - (h.by[J.room] || 0), D.NPC_HOURS_TOTAL - h.all)); }
function rateFor(st, a) { if (a === 'work') return st.job ? st.job.wage : 0; const J = D.JOBS[a]; return J.pay ? (J.pay[0] + J.pay[1]) / 2 * npcMult(st, a) / shiftTime(st, a) * 3600 : 0; }

function stopAct(p, msg) { if (msg) out(p, msg); p.st.act = null; p.st.prog = 0; p.dirty = true; }

function finishShift(p) {
  const st = p.st, a = st.act, J = D.JOBS[a], L = lvl(st, J.skill);
  let msg = pick(J.lines);
  st.stats.shifts++;
  if (a === 'build') {
    const l = G.world.lots[jobRoom(p, a)], site = require('./contract').job(l), B = l.site ? D.BLUEPRINTS[site.bp] : { n: `Upgrade of ${l.building.name}` };
    const gloves = st.worn.extra && D.CLOTHES[st.worn.extra] && D.CLOTHES[st.worn.extra].build || 1;
    const tools = R.perk(st, 'sal', R.CLOSE) ? 1.1 : 1; // Sal's tools
    const units = (1 + .06 * (L - 1)) * gloves * tools, K = require('./contract');
    const helping = require('./contract').isHelper(p, l); // a friend the owner allowed: free work
    const forClient = l.owner !== p.name && !helping; // building on someone else's site, for your yard
    if (forClient) { // staff (not the yard's owner) are paid their wage for the shift, like any job
      const y = K.yardOfPlayer(p), boss = y && G.players.get(y.building.owner);
      if (y && boss && boss !== p) {
        const pay = (p.st.job ? p.st.job.wage : 0) * shiftTime(st, a) / 3600;
        if (boss.st.cash < pay) { stopAct(p, C('R', `${esc(y.building.name)} can't pay you for that shift.`)); return; }
        boss.st.cash -= pay; boss.dirty = true; require('./people').bdata(y).day.wages += pay; earn(p, pay); msg += ' ' + C('Y', '+' + money(pay));
      }
    }
    gainXp(p, 'construction', 10 + L);
    const pct = Math.floor(Math.min(1, (site.prog + units) / site.need) * 100);
    const res = K.addWork(l, units, forClient);
    if (res === 'unpaid') { stopAct(p, C('y', `${esc(require('./state').displayOf(l.owner))} can't pay for more work right now. You stop.`)); return; }
    if (res !== 'done') out(p, `${msg} ${C('d', `(${B.n}${l.owner !== p.name ? ` for ${esc(require('./state').displayOf(l.owner))}` : ''}: ${pct}%)`)}`);
    return;
  }
  if (a === 'helpout') { require('./favors').finishHelp(p); return; }
  if (a === 'shower') { // ten seconds under the water: clean, and pay for it now (nothing if you got out early)
    const sh = st.shower; st.shower = null;
    if (!sh) { stopAct(p); return; }
    if (sh.cost && st.cash < sh.cost) { stopAct(p, C('y', `Dale wants ${money(sh.cost)} for the hot water, and you don't have it.`)); return; }
    st.cash -= sh.cost || 0; st.clean = now() + sh.dur;
    stopAct(p, `${sh.msg} ${C('d', `(clean for ${require('./util').fmtT(sh.dur)})`)}`);
    return;
  }
  if (a === 'roadwork') { // volunteer work on a new road: construction XP and the mayor's thanks, no pay
    const gloves = st.worn.extra && D.CLOTHES[st.worn.extra] && D.CLOTHES[st.worn.extra].build || 1;
    const res = require('./roads').work(p, (1 + .06 * (L - 1)) * gloves);
    gainXp(p, 'construction', 10 + L); require('./favors').workBonus(p, 'hattie');
    if (res && !res.done) out(p, `${msg} ${C('d', `(${res.label}: ${res.pct}%)`)}`);
    if (res && res.done) stopAct(p, C('G', 'The road is built!'));
    return;
  }
  if (J.forage) { // what you turn up along the creek
    const roll = Math.random(), L2 = lvl(st, 'hustle'), luck = Math.min(.1, .01 * (L2 - 1));
    const got = roll < .04 + luck / 2 ? 'cannery bottle' : roll < .07 + luck ? 'arrowhead' : roll < .20 + luck ? 'morels' : roll < .58 ? 'wildflowers' : roll < .92 ? 'blackberries' : null;
    gainXp(p, 'hustle', 6 + L2);
    if (got) { st.inv[got] = (st.inv[got] || 0) + 1; out(p, `${msg} ${got === 'arrowhead' || got === 'cannery bottle' ? C('Y', `You find ${got === 'arrowhead' ? 'an arrowhead' : 'an old cannery bottle'}!`) : C('d', `You find ${got}.`)} ${C('d', `(${st.inv[got]})`)}`); }
    else out(p, `${msg} ${C('d', 'Nothing this time.')}`);
    return;
  }
  if (J.make) { // crafts at home: use something up, make something
    let made = J.makeN || 1, extra = '';
    const mill = a === 'saw' && millAt(st.room);
    if (mill) { // the bandsaw: more boards from a log, and the owner's fee
      made = MILL_BOARDS; msg = pick(['The bandsaw screams through a log. Three clean boards.', 'You feed a log to the headrig and stack the boards it spits out.', 'Sawdust in your hair, three boards on the cart.']);
      if (mill.building.owner !== p.name) {
        const o = G.players.get(mill.building.owner);
        st.cash -= MILL_FEE; if (o) { o.st.cash += MILL_FEE; o.st.stats.earned += MILL_FEE; o.dirty = true; }
        const b = mill.building; b.day = b.day || { rev: 0, cogs: 0, wages: 0, rent: 0 }; b.day.rev += MILL_FEE;
        extra = C('d', ` (-${money(MILL_FEE)} to ${esc(mill.building.name)})`);
      }
    }
    for (const [k, n] of Object.entries(J.use)) { st.inv[k] -= n; if (st.inv[k] <= 0) delete st.inv[k]; }
    st.inv[J.make] = (st.inv[J.make] || 0) + made;
    gainXp(p, J.skill, 8 + L);
    out(p, `${msg}${extra} ${C('d', `(${st.inv[J.make]} ${J.make}${a === 'saw' ? `, ${st.inv.logs || 0} logs left` : ''})`)}`);
    return;
  }
  if (a === 'work') {
    const l = G.world.lots[jobRoom(p, a)], b = l.building;
    const wl = D.WORK_LINES[b.bp] || D.WORK_LINES[D.WORK_KIND[b.bp]]; if (wl) msg = pick(wl); // each kind of business has its own shift
    gainXp(p, 'service', 9 + L);
    if (b.owner === p.name) { const cat = D.BLUEPRINTS[b.bp].cat; out(p, `${msg} ${C('d', cat === 'producer' ? `(your own place: no wage, but the ${D.BLUEPRINTS[b.bp].makes} are yours)` : cat === 'industry' ? '(your own place: no wage, but the export money is yours)' : '(your own place: no wage, but every sale is yours)')}`); return; }
    const owner = G.players.get(b.owner), pay = st.job.wage * shiftTime(st, a) / 3600;
    if (!owner || owner.st.cash < pay) {
      stopAct(p, C('R', `${esc(b.name)} can't pay you for that shift.`) + C('d', ' You stop working. (resign to quit for good)'));
      require('./people').notice(b.owner, `${C('R', 'You couldn\'t pay ' + esc(p.display) + ' for a shift')} at ${esc(b.name)}. They stopped working.`);
      return;
    }
    owner.st.cash -= pay; owner.dirty = true; b.day = b.day || { rev: 0, cogs: 0, wages: 0, rent: 0 }; b.day.wages += pay;
    earn(p, pay);
    out(p, `${msg} ${C('Y', '+' + money(pay))}`);
    return;
  }
  if (J.item) {
    st.inv[J.item] = (st.inv[J.item] || 0) + 1;
    gainXp(p, J.skill, 9 + L);
    out(p, `${msg} ${C('d', `(${st.inv[J.item]} ${J.item})`)}`);
  } else {
    const pay = payFor(st, a) * require('./patrons').payMult(st); // well fed: a meal at a player business
    { const h = hoursToday(st), t = shiftTime(st, a); h.by[J.room] = (h.by[J.room] || 0) + t; h.all += t; }
    if (D.CAREER_ROOMS.includes(J.room)) { const c = st.careers[J.room] || (st.careers[J.room] = { sh: 0, r: 0, ask: 0 }); c.sh++; require('./favors').workBonus(p, D.CAREER_BOSS[J.room]); }
    if (a === 'fish' && Math.random() < .15) { st.inv.trout = (st.inv.trout || 0) + 1; msg += C('d', ' You keep one trout for yourself.'); }
    if (a === 'fish' && Math.random() < .015) { st.inv['old lure'] = (st.inv['old lure'] || 0) + 1; msg += C('Y', ' Your hook snags an old hand-painted lure!'); }
    const bonus = sideBenefit(p, a, J); if (bonus) msg += bonus;
    earn(p, pay); gainXp(p, J.skill, (9 + L) * (J.xp || 1));
    out(p, `${msg} ${C('Y', '+' + money(pay))}`);
  }
}
// What each workplace gives besides pay. Returns extra text for the shift line.
function sideBenefit(p, a, J) {
  const st = p.st, add = (k, n = 1) => { st.inv[k] = (st.inv[k] || 0) + n; };
  if (a === 'fish' && Math.random() < .02) { const c = Math.round(20 + Math.random() * 20); earn(p, c); return C('Y', ` A huge trout! Rosie pays ${money(c)} for it.`); }
  if (J.room === 'store') {
    st.lastOdd = now(); // Finch's staff discount for a day
    if (Math.random() < .08) { const k = Math.random() < .55 ? 'nails' : Math.random() < .6 ? 'shingles' : 'glass'; add(k); return C('G', ` Mabel pays you partly in ${k === 'nails' ? 'a box of nails' : k === 'shingles' ? 'a bundle of shingles' : 'a pane of glass'}.`); }
  }
  if (J.room === 'diner' && Math.random() < .04) { const k = Math.random() < .6 ? 'pie' : 'smoked trout'; add(k); return C('G', ` Rosie sends you home with leftover ${k}.`); }
  if (J.greasy) {
    const was = isClean(st); st.clean = 0;
    let t = was ? C('d', ' You\'re covered in grease now. (shower before kitchen work)') : '';
    if (Math.random() < .02) { add('motor oil'); t += C('G', ' Sal tips you a quart of motor oil.'); }
    return t;
  }
  return '';
}
function completeBuilding(p, l) {
  const st = p.st, B = D.BLUEPRINTS[l.site.bp];
  l.building = { bp: l.site.bp, name: `${p.display}'s ${B.n}`, owner: p.name, built: now() };
  const by = l.site.contract ? ' with help from your contractor' : '';
  l.site = null; st.stats.built++; p.dirty = true;
  const done = C('Y', `*** You finish building ${esc(l.building.name)}${by}! ***`);
  if (st.act === 'build' && st.room === l.id) stopAct(p, done); else out(p, done);
  if (!p.conn) require('./people').notice(p.name, `Your ${B.n.toLowerCase()} on lot ${l.n} is finished${by}.`);
  for (const x of G.players.values()) if (x !== p && x.st.act === 'build' && x.st.room === l.id) stopAct(x, C('G', `The ${B.n.toLowerCase()} is finished.`));
  require('./world').townLog(`${p.display} finished building a ${B.n.toLowerCase()} on ${M.STREETS[l.street].n}.`);
  require('./state').news(`${esc(p.display)} finished building a ${B.n.toLowerCase()} on ${M.STREETS[l.street].n}. Bootstrap grows.`);
  if (B.kind === 'business') {
    out(p, C('G', `${esc(l.building.name)} is open for business!`) + ' ' + C('d', 'Townsfolk will spend money here whenever someone is working: type work to run it yourself, or post job <wage> to hire. (rename <name> to name it)'.replace(/</g, '&lt;').replace(/>/g, '&gt;')));
  } else if (B.rooms > 1) out(p, C('d', `It has ${B.rooms} rooms. Rent the spare ones to newcomers: list room <rent per day>.`.replace('<rent per day>', '&lt;rent per day&gt;')));
  if (B.kind === 'home' && !homeLot(st)) {
    st.home = l.id;
    out(p, C('G', `You move in. For the first time in a long time, you have a home. Free showers, too. (rename <new name> to name it)`).replace('<new name>', '&lt;new name&gt;'));
    if (st.motel) { st.motel = false; out(p, C('d', 'You check out of the motel.')); }
  }
}

// Sal's pickup runs on gas: a 10-gallon tank, a little per block and more for the Highway 9 drive. Fill up at Sal's.
// With an empty tank you walk. A full tank (about $25) is roughly 500 blocks around town.
const TANK = 10, GAS_PRICE = 2.5, GAL_BLOCK = .02, GAL_HWY = .3;
const gasFor = (from, to) => M.crossArea(from, to) ? GAL_HWY : GAL_BLOCK;
// st.parked: the owner switched the pickup off (drive off) and walks everywhere until they switch it back on.
const canDrive = (st, from, to) => !!(st && st.pickup && !st.parked && (st.gas || 0) >= gasFor(from, to) - 1e-9);
// Is this player driving the step they're on right now?
const drivingNow = st => { const tr = st.travel, next = tr && tr.path[tr.i]; return !!(next && M.isStreet(st.room) && M.isStreet(next) && canDrive(st, st.room, next)); };
function burnGas(p, gal) {
  const st = p.st, before = st.gas || 0;
  st.gas = Math.max(0, Math.round((before - gal) * 1000) / 1000);
  if (before >= TANK * .2 && st.gas < TANK * .2 && st.gas >= GAL_BLOCK) out(p, C('y', `The gas gauge on your pickup is getting low: ${st.gas.toFixed(1)} gallons left.`) + C('d', ' (fill up at Sal\'s on Route 9)'));
  if (before >= GAL_BLOCK && st.gas < GAL_BLOCK) out(p, C('y', 'Your pickup sputters, coughs and rolls to a stop: out of gas. You\'ll have to walk until you fill up at Sal\'s.') + C('d', ' (fill up)'));
}

// Walking between streets takes time; stepping into or out of a place is instant. The highway between town
// and Pine County is one long leg. Sal's pickup makes both quick (a block in 5 seconds instead of 10, the highway in 20)
// as long as there's gas in it.
const stepCost = (from, to, st) => !(M.isStreet(from) && M.isStreet(to)) ? 0 : M.crossArea(from, to) ? (canDrive(st, from, to) ? M.PICKUP_LEG : M.HIGHWAY_LEG) : (canDrive(st, from, to) ? M.DRIVE_BLOCK : D.WALK);
function routeTo(from, to) { // list of rooms to pass through, ending at `to`
  const a = M.streetOf(from), b = M.streetOf(to), mid = M.streetPath(a, b);
  if (mid === null) return null;
  const path = [];
  if (!M.isStreet(from)) path.push(a);
  path.push(...mid);
  if (!M.isStreet(to)) path.push(to);
  return path.filter((r, i) => !(i === 0 && r === from));
}

// Advance one player by dt seconds.
function tickPlayer(p, dt) {
  const st = p.st;
  // walking
  if (st.travel) {
    const tr = st.travel;
    tr.left -= dt;
    while (st.travel && tr.left <= 0) {
      const next = tr.path[tr.i++];
      const from = st.room;
      if (M.isStreet(from) && M.isStreet(next) && canDrive(st, from, next)) burnGas(p, gasFor(from, next)); // that leg was driven
      st.room = next;
      if (!G.catchup) { toRoom(from, p, C('d', `${esc(p.display)} leaves.`)); toRoom(next, p, C('d', `${esc(p.display)} arrives.`)); }
      if (tr.i >= tr.path.length) { st.travel = null; out(p, `You arrive at ${C('w', M.roomName(st.room))}.`); require('./commands').look(p); if (tr.then) require('./commands').startJob(p, tr.then); }
      else tr.left += stepCost(st.room, tr.path[tr.i], st);
    }
    p.dirty = true;
  }
  // a new day: back to the NPC job that ran out of hours yesterday
  if (st.resume && !st.act && !st.travel && require('./world').dayNum() > st.resume.day) {
    const a = st.resume.act; st.resume = null;
    if (D.JOBS[a] && st.room === jobRoom(p, a) && (p.conn || now() - st.lastSeen <= D.OFFLINE_CAP)) {
      const b = blocker(p, a);
      if (b) out(p, C('y', `A new day, but you can't get back to ${D.JOBS[a].ing}: ${b}`));
      else { st.act = a; st.prog = 0; p.dirty = true; out(p, C('G', `A new day. You get back to ${D.JOBS[a].ing}.`)); }
    }
  }
  // working (stops after 36 hours away)
  if (st.act && !st.travel) {
    if (!p.conn && now() - st.lastSeen > D.OFFLINE_CAP) stopAct(p);
    else {
      st.prog += dt;
      let guard = 0;
      while (st.act && st.prog >= shiftTime(st, st.act) && guard++ < 500) {
        st.prog -= shiftTime(st, st.act);
        const b = blocker(p, st.act) || (jobRoom(p, st.act) !== st.room ? (st.act === 'shower' ? 'You left with shampoo in your hair.' : 'You\'re not at work anymore.') : null);
        if (b) {
          const a = st.act, capped = D.JOBS[a].pay && hoursLeft(st, a) <= 0 && jobRoom(p, a) === st.room;
          stopAct(p, C('y', `You stop ${D.JOBS[a].ing}. ${b}`));
          if (capped) { st.resume = { act: a, day: require('./world').dayNum() }; out(p, C('d', `  You'll get back to it on your own after midnight (in ${require('./util').fmtT(require('./world').secsToMidnight())}) if you're still here. (stop cancels that)`)); }
          break;
        }
        finishShift(p);
      }
    }
  }
  // bills: the motel, and property tax on lots (to the treasury)
  let bill = 0;
  if (st.motel) bill += R.motelRate(st) / 86400 * dt;
  const owned = Object.values(G.world.lots).filter(l => l.owner === p.name);
  const tax = owned.reduce((a, l) => a + taxPerDay(l) / 86400 * dt, 0);
  if (st.motel && st.cash < bill) { st.motel = false; out(p, C('R', 'You can\'t cover the motel. Dale sets your bag outside the door.')); bill = 0; }
  st.cash -= bill;
  st.taxOwed += tax;
  require('./bank').tick(p, dt); // savings interest, loan interest and the daily loan payment
  if (st.taxOwed > 0 && st.cash > 0) { const pay = Math.min(st.cash, st.taxOwed); st.cash -= pay; st.taxOwed -= pay; G.world.treasury += pay; st.stats.taxes += pay; }
}

// What a property is worth: the land at today's lot price (or what you paid, if that was more), plus the
// building: its materials at Finch's base prices, $3 for each unit of work that went into it, and any upgrades.
// A site under construction counts its materials and the work done so far. Property tax is 0.5% of this a day.
const WORK_VALUE = 3;
function buildingValue(l) {
  const bpk = l.building ? l.building.bp : l.site ? l.site.bp : null; if (!bpk) return 0;
  const B = D.BLUEPRINTS[bpk], mats = Object.entries(B.mat).reduce((a, [k, v]) => a + v * D.GOODS[k].p, 0);
  if (l.site) return mats + l.site.prog * WORK_VALUE;
  const up = l.building.up || 0;
  return mats + B.work * WORK_VALUE + 250 * up * (up + 1) / 2 + 30 * D.GOODS.lumber.p * up * (up + 1) / 2;
}
function propertyValue(l) { return Math.max(l.paid || 0, require('./world').lotPriceAt(l)) + buildingValue(l); }
const taxPerDay = l => { const o = G.players.get(l.owner); return propertyValue(l) * D.LOT_TAX_DAY * (o ? R.taxMult(o.st) : 1); };
function netWorth(p) {
  const st = p.st;
  const lots = Object.values(G.world.lots).filter(l => l.owner === p.name);
  return st.cash + lots.reduce((a, l) => a + propertyValue(l), 0) - st.taxOwed + require('./bank').netOf(st);
}

module.exports = { millAt, MILL_FEE, MILL_BOARDS, MILL_SPEED, TANK, GAS_PRICE, GAL_BLOCK, gasFor, canDrive, drivingNow, propertyValue, buildingValue, taxPerDay, hoursLeft, hoursToday, completeBuilding, stepCost, routeTo, freshState, fixState, lvl, gainXp, earn, isClean, wearing, wearingBoots, homeLot, jobRoom, blocker, shiftTime, rateFor, rankAt, rankOk, payFor, stopAct, tickPlayer, netWorth };
