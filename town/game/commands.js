// Everything a player can type.
const { G, now, out, send, online, inRoom, toRoom, toAll, news, displayOf } = require('./state');
const { esc, C, A, pick, cap, norm, lt, money, $$, fmtT, bar, plural } = require('./util');
const D = require('./data');
const M = require('./map');
const P = require('./player');
const W = require('./world');
const X = require('./cmd2');
const H = require('./people');
const R = require('./rel');
const { relOf, relTier, relTag, addF } = R;
const K = require('./careers');
const F = require('./favors');
const BB = require('./bulletin');
const GL = require('./goals');
const MG = require('./manage');
const FN = require('./finch');

const rn = id => esc(M.roomName(id));

// ---------- looking around ----------
function lotDesc(p, l) {
  const B = l.site ? D.BLUEPRINTS[l.site.bp] : l.building ? D.BLUEPRINTS[l.building.bp] : null;
  if (l.building && !l.building.owner) return `${B.d} ${C('y', `Foreclosed by the bank. For sale at Town Hall: ${money(l.foreclosed || 0)}, building included (buy lot ${l.n}).`)}`;
  if (l.building) return `${B.d} ${C('d', `Built by ${esc(displayOf(l.building.owner))}.`)}${p.st.home === l.id ? C('G', ' This is your home.') : ''}`;
  if (l.site) { const K = require('./contract'), cl = K.siteLine(l); return `A construction site: a ${B.n.toLowerCase()} taking shape. ${C('w', Math.floor(l.site.prog / l.site.need * 100) + '% done.')}${K.canBuildOn(p, l) ? C('d', ' Type build to keep working.') : ''}${l.owner === p.name && !l.site.contract ? C('d', ' (contract <yard> hires a crew; allow <player> lets a friend help)'.replace(/</g, '&lt;').replace(/>/g, '&gt;')) : ''}${cl ? ' ' + cl : ''}`; }
  if (l.owner === p.name) return `An empty lot with fresh survey stakes. ${C('G', 'It\'s yours.')} ${C('d', 'blueprints shows what you can build; build <blueprint> starts it.'.replace('<blueprint>', '&lt;blueprint&gt;'))}`;
  if (l.owner) return `An empty lot with fresh survey stakes. A sign says PRIVATE PROPERTY: ${esc(displayOf(l.owner).toUpperCase())}.`;
  return `Weeds, a few wildflowers and a rusted FOR SALE sign. ${C('d', `Buy it at Town Hall for ${money(W.lotPriceAt(l))}.`)}`;
}
function look(p) {
  const st = p.st, r = st.room, street = M.isStreet(r), l = M.lot(r);
  const KIND = { highway: 'highway', main: 'main street', industrial: 'industrial road', rural: 'country road', local: 'local street' };
  out(p, C('C', rn(r)) + C('d', (street ? `  ·  ${KIND[M.STREETS[r].kind] || 'local street'}` : '  ·  ' + (M.addrOf(r) || M.STREETS[M.streetOf(r)].n)) + (M.areaOf(r) === 'county' ? '  ·  Pine County' : '')));
  out(p, street ? M.STREETS[r].d.replace('{pop}', W.population()) : M.PLACES[r] ? M.PLACES[r].d : lotDesc(p, l));
  if (street) {
    const here = M.placesOn(r);
    if (here.length) out(p, C('d', 'Here: ') + here.sort((a, b) => ((M.PLACES[a] || {}).addr || M.LOT_ADDR[a] || 0) - ((M.PLACES[b] || {}).addr || M.LOT_ADDR[b] || 0)).map(k => A(`enter ${M.lot(k) ? 'lot ' + M.lot(k).n : M.PLACES[k].short.split(' ')[0]}`, rn(k), M.lot(k) && !M.lot(k).building && !M.lot(k).site ? 'd' : 'w') + C('d', ` (${(M.PLACES[k] || {}).addr || M.LOT_ADDR[k]})`)).join(C('d', ', ')) + C('d', '  (enter <place>; street draws them)'.replace('<place>', '&lt;place&gt;')));
  }
  const things = M.PLACES[r] && M.PLACES[r].things;
  if (things) out(p, C('d', 'You notice: ') + Object.keys(things).map(t => A('look ' + t, t)).join(', ') + C('d', '  (look <thing>)'.replace('<thing>', '&lt;thing&gt;')));
  const ppl = Object.entries(D.NPCS).filter(([, n]) => n.room === r);
  if (ppl.length) out(p, C('d', 'People here: ') + ppl.map(([id, n]) => A('talk ' + id, n.n, 'Y') + relTag(st, id)).join(', ') + C('d', '  (talk <name>)'.replace('<name>', '&lt;name&gt;')));
  const folk = X.residentsHere(r);
  if (folk.length) out(p, C('d', 'Townsfolk here: ') + folk.map(x => A('talk ' + x.first.toLowerCase(), esc(x.first + ' ' + x.last), 'c')).join(', '));
  const pl = inRoom(r, p);
  if (pl.length) out(p, C('d', 'Players here: ') + pl.map(x => A(`tell ${x.name} `, esc(x.display), 'G', true)).join(', '));
  if (l && l.building) for (const line of X.buildingInfo(p, l)) out(p, line);
  const jobs = Object.keys(D.JOBS).filter(a => D.JOBS[a].room === r || (a === 'build' && l && l.site && require('./contract').canBuildOn(p, l)) || (a === 'work' && l && l.building && P.jobRoom(p, 'work') === r) || (D.JOBS[a].room === 'HOME' && P.homeLot(st) && P.homeLot(st).id === r) || (D.JOBS[a].room === 'MILL' && (P.millAt(r) || (P.homeLot(st) && P.homeLot(st).id === r)))).filter(a => P.rankOk(p.st, a));
  if (jobs.length) out(p, C('m', '» You could: ') + jobs.map(a => A(a, a)).join(', '));
  if (r === 'townhall') { const bb = BB.summary(); out(p, C('m', '» ') + (bb ? `${bb} (${C('w', 'bulletin')}). ` : '') + `${C('w', 'pin <message>'.replace('<', '&lt;').replace('>', '&gt;'))} to post one.`); }
  if (r === 'diner' || r === 'sals') out(p, C('m', '» ') + `${C('w', 'shop')}: ${r === 'diner' ? 'coffee, donuts and pie' : 'motor oil, and a used pickup for sale'}`);
  if (r === 'motel') out(p, C('m', '» ') + `${C('w', 'rent room')} ($${R.motelRate(st)}/day, showers free) or ${C('w', 'shower')} (${R.showerCost(st) ? '$' + R.showerCost(st) : 'free for you'})`);
  if (r === 'store') out(p, C('m', '» ') + `${C('w', 'shop')} to see what Mabel sells`);
  if (r === 'bank') out(p, C('m', '» ') + `${C('w', 'bank')} for your account; ${C('w', 'deposit')}, ${C('w', 'withdraw')}, ${C('w', 'borrow')}, ${C('w', 'repay')}`);
  if (r === 'townhall') out(p, C('m', '» ') + `${C('w', 'lots')} shows every lot; ${C('w', 'town')} shows how Bootstrap is doing`);
  if (street) { const rl = require('./roads').lookLine(r); if (rl) out(p, C('m', '» ') + rl); }
  if (street) {
    const nb = M.neighbors(r);
    out(p, C('g', 'Exits: ') + Object.entries(nb).map(([d, k]) => `${A(d, M.DIRS[d][2])} ${C('d', '(' + (M.crossArea(r, k) ? `${M.STREETS[k].n} to ${M.AREAS[M.STREETS[k].area].n}, about ${fmtT(P.stepCost(r, k, st))}` : M.STREETS[k].st === M.STREETS[r].st ? M.blockShort(k) : M.blockName(k)) + ')')}`).join(', '));
  } else out(p, C('g', 'Exit: ') + `${A('out', 'out')} ${C('d', '(' + rn(M.streetOf(r)) + ')')}`);
}
function lookAt(p, w) {
  const t = norm(w), st = p.st;
  if (/^(me|self|myself|outfit|clothes)$/.test(t)) return describeOutfit(p);
  const things = M.PLACES[st.room] && M.PLACES[st.room].things;
  if (things) { const k = Object.keys(things).find(k => k === t || k.startsWith(t)); if (k) return out(p, things[k]); }
  const npc = Object.values(D.NPCS).find(n => n.room === st.room && norm(n.n).includes(t));
  if (npc) return out(p, npc.d);
  const pl = inRoom(st.room, p).find(x => x.name.startsWith(t));
  if (pl) return out(p, `${C('G', esc(pl.display))} has ${require('./looks').describe(pl.st)}, and is wearing ${outfitText(pl.st)}. ${C('d', P.wearingBoots(pl.st) ? 'They look ready to work.' : '')}`);
  const g = D.GOODS[t] || D.GOODS[t.replace(/s$/, '')];
  if (g) return out(p, g.d);
  const cl = Object.keys(D.CLOTHES).find(k => k === t || (st.wardrobe.includes(k) && k.includes(t)));
  if (cl) return out(p, D.CLOTHES[cl].d);
  const r = M.findRoom(w);
  if (r && M.streetOf(r) === M.streetOf(st.room)) return out(p, M.lot(r) ? lotDesc(p, M.lot(r)) : M.PLACES[r] ? M.PLACES[r].d : M.STREETS[r].d.replace('{pop}', W.population()));
  out(p, `You don't see any ${esc(w)} here.`);
}

// ---------- getting around ----------
function startTravel(p, to) {
  const st = p.st;
  if (st.room === to) { out(p, `You're already at ${rn(to)}.`); return; }
  const tl = M.lot(to);
  if (tl && tl.building && !H.canEnter(p, tl)) { out(p, `The door of ${rn(to)} is locked. ${C('d', `It's a private home. (knock ${esc(tl.building.name.toLowerCase())}, and the owner can invite you)`)}`); return; }
  const path = P.routeTo(st.room, to);
  if (!path) { out(p, 'You can\'t get there from here.'); return; }
  if (st.act) { const warn = ownerLeaving(p); P.stopAct(p, C('d', `You stop ${D.JOBS[st.act].ing}.`)); if (warn) out(p, warn); }
  st.resume = null;
  let total = 0, from = st.room;
  for (const r of path) { total += P.stepCost(from, r, st); from = r; }
  if (!total) { // stepping into or out of a place on the same street
    const old = st.room;
    st.room = path[path.length - 1]; p.dirty = true;
    toRoom(old, p, C('d', `${esc(p.display)} leaves.`)); toRoom(st.room, p, C('d', `${esc(p.display)} arrives.`));
    look(p); return;
  }
  st.travel = { path, i: 0, left: P.stepCost(st.room, path[0], st), to };
  p.dirty = true;
  const hwy = [st.room, ...path].some((r, i, a) => i && M.crossArea(a[i - 1], r));
  const drives = [st.room, ...path].some((r, i, a) => i && M.isStreet(a[i - 1]) && M.isStreet(r) && P.canDrive(st, a[i - 1], r));
  out(p, `${drives ? 'You climb into your pickup and drive' : 'You set off on foot'} toward ${C('w', rn(to))}: about ${fmtT(total)}.${st.pickup && !drives && st.parked ? C('d', ' (your pickup is parked: drive on)') : st.pickup && !drives ? C('y', ' Your pickup is out of gas.') + C('d', ' (fill up at Sal\'s)') : hwy && !st.pickup ? C('d', ' (It\'s a long walk up Highway 9. Sal sells a used pickup.)') : ''} ${C('d', '(stop halts you)')}`);
}
function move(p, d) {
  const nb = M.neighbors(M.streetOf(p.st.room))[d];
  if (!nb) { out(p, 'You can\'t go that way.'); return; }
  startTravel(p, nb);
}
function cmdEnter(p, w) {
  if (!w) { out(p, 'Enter where?'); return; }
  const street = M.streetOf(p.st.room);
  const here = M.placesOn(street).find(k => norm(M.roomName(k)).includes(norm(w)) || (M.PLACES[k] && norm(M.PLACES[k].short).includes(norm(w))) || (M.lot(k) && norm('lot ' + M.lot(k).n) === norm(w)));
  const r = here || M.findRoom(w);
  if (!r) { out(p, `There's no "${esc(w)}" here.`); return; }
  startTravel(p, r);
}
function cmdOut(p) { if (M.isStreet(p.st.room)) { out(p, 'You\'re already outside.'); return; } startTravel(p, M.streetOf(p.st.room)); }
function cmdGoto(p, w) {
  if (!w) { out(p, 'Go where? (map)'); return; }
  let r = M.findRoom(w);
  if (!r) { const n = Object.values(D.NPCS).find(n => norm(n.n).includes(norm(w))); if (n) r = n.room; }
  if (!r && /^home$/i.test(w.trim())) r = P.homeLot(p.st) ? p.st.home : null;
  if (!r) { out(p, `You don't know any place called "${esc(w)}". (map)`); return; }
  startTravel(p, r);
}
// The map: each street drawn as a line of blocks (═ for highways and main streets, ─ for the rest),
// with intersections where streets cross. You're the *. Bootstrap and Pine County are separate maps; each shows
// where the highway leaves for the other one. map county / map town shows either from anywhere.
const ARROW = { n: '▲', s: '▼', e: '►', w: '◄' };
function cmdMap(p, args) {
  const words = String(args || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  const area = words.some(w => /^(county|rural|country|pine|farm|farms)$/.test(w)) ? 'county' : words.some(w => /^(town|bootstrap|city)$/.test(w)) ? 'town' : M.areaOf(p.st.room);
  const want = words.find(w => /^(small|compact|full)$/.test(w)) || '';
  const S = Object.fromEntries(M.openStreets().filter(k => M.STREETS[k].area === area).map(k => [k, M.STREETS[k]]));
  if (!Object.keys(S).length) { out(p, 'Nothing is open out there yet.'); return; }
  const other = area === 'town' ? 'county' : 'town';
  // where the highway leaves this map: a marker in the next square over
  const EX = {};
  for (const k of Object.keys(S)) for (const [d, nb] of Object.entries(M.neighbors(k))) if (M.crossArea(k, nb)) EX['>' + nb] = { x: S[k].x + M.DIRS[d][0], y: S[k].y + M.DIRS[d][1], from: k, to: nb, d };
  const cells = [...Object.values(S), ...Object.values(EX)], xs = cells.map(s => s.x), ys = cells.map(s => s.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys), here = M.streetOf(p.st.room);
  out(p, area === 'town' ? C('C', 'Bootstrap') + C('d', `  (${W.townLevel()}, population ${W.population()})`) : C('C', M.AREAS.county.n) + C('d', `  (${M.AREAS.county.d})`));
  // Full layout needs about 17 characters per column; narrow screens (phones) get short labels like "Main2".
  const screen = (p.conn && p.conn.cols) || 120;
  const small = want === 'small' || want === 'compact' || (want !== 'full' && screen < 2 + (maxX - minX + 1) * 17);
  const code = k => EX[k] ? `${ARROW[EX[k].d]}${other === 'town' ? 'Town' : 'Cnty'}` : `${S[k].ab.replace(/[^A-Za-z0-9]/g, '').slice(0, 4)}${S[k].no / 100}`;
  const CELL = small ? 6 : 17, at = (x, y) => Object.keys(S).find(k => S[k].x === x && S[k].y === y) || Object.keys(EX).find(k => EX[k].x === x && EX[k].y === y);
  const big = k => !!EX[k] || S[k].kind === 'highway' || S[k].kind === 'main';
  const joined = (a, b) => EX[a] ? EX[a].from === b : EX[b] ? EX[b].from === a : M.linked(a, b);
  for (let y = minY; y <= maxY; y++) {
    let row = '', link = '';
    for (let x = minX; x <= maxX; x++) {
      const k = at(x, y);
      if (!k) { row += ' '.repeat(CELL); link += ' '.repeat(CELL); continue; }
      const label = (small ? code(k) : EX[k] ? `${ARROW[EX[k].d]} ${M.AREAS[other].n}` : `${S[k].ab} ${S[k].lab || S[k].no}${k === here ? '*' : ''}`).slice(0, CELL - 1), r = at(x + 1, y), d = at(x, y + 1); // long voted names are cut to fit
      const east = r && joined(k, r) ? (big(k) && big(r) ? '═' : '─') : ' ';
      row += C(k === here ? 'Y' : EX[k] ? 'm' : big(k) ? 'w' : 'c', esc(label)) + C('d', east.repeat(Math.max(1, CELL - label.length)));
      link += (d && joined(k, d) ? (big(k) && big(d) ? (small ? ' ║' : '  ║') : (small ? ' │' : '  │')) : '   ').padEnd(CELL, ' ');
    }
    out(p, (small ? '' : '  ') + row.replace(/\s+$/, ''));
    if (y < maxY) out(p, (small ? '' : '  ') + C('d', link.replace(/\s+$/, '')));
  }
  out(p, S[here] ? (small ? C('Y', `You: ${rn(here)}`) : C('d', '  * = you')) : C('d', `  You're in ${M.AREAS[M.areaOf(p.st.room)].n}: ${rn(p.st.room)}.`));
  out(p, '');
  const byStreet = {};
  for (const k of Object.keys(S).sort((a, b) => S[a].no - S[b].no)) (byStreet[S[k].st] = byStreet[S[k].st] || []).push(k);
  for (const [st, ks] of Object.entries(byStreet)) {
    const places = ks.flatMap(k => M.placesOn(k).filter(id => M.PLACES[id] || (M.lot(id) && (M.lot(id).building || M.lot(id).site))).map(id => `${rn(id)} (${M.addrOf(id).split(' ')[0]})`));
    const free = ks.reduce((a, k) => a + M.placesOn(k).filter(id => M.lot(id) && !M.lot(id).owner).length, 0);
    const first = S[ks[0]], last = S[ks[ks.length - 1]];
    const blocks = first.lab ? (ks.length > 1 ? `miles ${first.no / 100}-${last.no / 100}` : first.lab) : ks.length > 1 ? `${first.no}-${last.no} blocks` : `${first.no} block`;
    if (small) { out(p, `${C(ks.includes(here) ? 'Y' : 'w', code(ks[0]).replace(/\d+$/, ''))} ${first.n} ${C('d', blocks)}${free ? C('G', ` ${free} for sale`) : ''}`); if (places.length) out(p, C('d', '  ' + places.join(', '))); }
    else out(p, `  ${C(ks.includes(here) ? 'Y' : 'w', first.n.padEnd(15))} ${C('d', blocks.padEnd(16))} ${places.join(', ') || C('d', 'nothing built yet')}${free ? C('G', `  ${free} lot${free > 1 ? 's' : ''} for sale`) : ''}`);
  }
  for (const e of Object.values(EX)) {
    const t = fmtT(P.stepCost(e.from, e.to, p.st)), road = M.STREETS[area === 'town' ? e.to : e.from].n, from = `${S[e.from].ab} ${S[e.from].lab || S[e.from].no}`;
    if (small) out(p, `${C('m', code('>' + e.to))} ${road} ${M.DIRS[e.d][2]} to ${M.AREAS[other].n}, ${t} ${C('d', `(map ${other})`)}`);
    else out(p, `  ${C('m', road.padEnd(15))} ${C('d', `${M.DIRS[e.d][2]} from ${from}:`)} ${M.AREAS[other].n}, about ${t}${p.st.pickup ? ' in your pickup' : ' on foot'} ${C('d', `(map ${other})`)}`);
  }
  out(p, C('d', (small ? 'street <name>: a street up close.' : '  street <name> draws a street up close, building by building (street main).').replace('<name>', '&lt;name&gt;')));
  const drive = `The drive between Bootstrap and Pine County takes ${fmtT(M.HIGHWAY_LEG)} on foot, ${fmtT(M.PICKUP_LEG)} in a pickup.`;
  out(p, C('d', (small ? `goto <place or address>. 10s a block. ${drive} (map full for the big map)` : `  goto <place or address> walks you anywhere (goto 210 main). Walking takes 10 seconds a block. ${drive}`).replace('<place or address>', '&lt;place or address&gt;')));
}

// ---------- work ----------
function cmdJobs(p) {
  out(p, C('C', 'Work in Bootstrap') + C('d', '   (type the job name where it happens; it keeps going on its own)'));
  { const h = P.hoursToday(p.st), left = Math.max(0, D.NPC_HOURS_TOTAL - h.all); out(p, C('d', `  NPC jobs: up to ${D.NPC_HOURS / 3600} hours a day at each place, ${D.NPC_HOURS_TOTAL / 3600} in all. You have ${fmtT(left)} left today (resets at midnight). Businesses run all day.`)); }
  for (const [a, J] of Object.entries(D.JOBS)) {
    if (a === 'helpout' || J.hidden) continue;
    // Sal's and Rosie's are one ladder each: show only the job for your rank, with the next step noted.
    if (!P.rankOk(p.st, a)) continue;
    const up = Object.keys(D.JOBS).find(k => D.JOBS[k].room === J.room && D.JOBS[k].rank && !P.rankOk(p.st, k));
    const where = J.room === 'SITE' ? 'your construction site' : J.room === 'EMPLOYER' ? 'a player business' : J.room === 'HOME' ? 'your own home' : J.room === 'MILL' ? 'home, or a sawmill' : M.roomName(J.room);
    const pay = J.pay ? `~${money(P.rateFor(p.st, a))}/hr` : J.item ? `1 ${J.item}/shift` : J.forage ? 'finds' : J.make ? `${J.makeN || 1} ${J.make}` : 'progress';
    const b = P.blocker(p, a);
    out(p, `  ${C(b ? 'd' : 'w', a.padEnd(10))} ${esc(where.padEnd(24))} ${C('G', pay.padEnd(15))} ${C('d', J.skill)}${b ? C('y', '  ' + b.split('.')[0]) : ''}`);
    if (up) out(p, C('d', `             → ${up} once ${D.NPCS[D.CAREER_BOSS[J.room]].n} promotes you (${require('./careers').titleOf(J.room, 1)}): about ${money(P.rateFor(Object.assign({}, p.st, { careers: { ...p.st.careers, [J.room]: { sh: 0, r: 1, ask: 0 } } }), up))}/hr`));
    if (J.perk) out(p, C('d', `             + ${esc(J.perk)}`));
  }
}
function startJob(p, a) {
  if (a === 'shower') return cmdShower(p); // not a job: ten seconds under the water
  if (D.JOBS[a].maxRank !== undefined && !P.rankOk(p.st, a)) { // you've outgrown it: do the job for your rank instead
    const now2 = Object.keys(D.JOBS).find(k => D.JOBS[k].room === D.JOBS[a].room && D.JOBS[k].rank && P.rankOk(p.st, k));
    if (now2) { out(p, C('d', `You're past ${a} now. Starting ${now2} instead.`)); a = now2; }
  }
  const st = p.st, J = D.JOBS[a], r = P.jobRoom(p, a);
  if (st.travel) { st.travel.then = a; out(p, `You'll start ${J.ing} when you get to ${C('w', rn(st.travel.to))}.`); return; }
  if (a === 'work' && r && require('./contract').isYard(M.lot(r))) { const s = require('./contract').contractedSiteFor(p); out(p, s ? `A contractor's work is out on the job site. Go to ${C('w', rn(s.id))} and type ${C('w', 'build')}.` : 'Your yard has no jobs right now. When someone hires you (contract), go to their site and type build.'); return; }
  if ((a === 'build' || a === 'work' || D.JOBS[a].room === 'HOME' || D.JOBS[a].room === 'MILL' || D.JOBS[a].room === 'ROAD' || a === 'helpout') && !r) { out(p, C('y', P.blocker(p, a))); return; }
  if (r !== st.room) { out(p, `You can't do that here. That's at ${C('w', rn(r))} (${C('w', 'goto ' + goHint(r))}).`); return; }
  if (st.act === a) { out(p, `You're already ${J.ing}.`); return; }
  const b = P.blocker(p, a);
  if (b) { out(p, C('y', b)); if (J.pay && P.hoursLeft(st, a) <= 0) { st.resume = { act: a, day: W.dayNum() }; out(p, C('d', `  You'll start on your own after midnight (in ${fmtT(W.secsToMidnight())}) if you're still here.`)); } return; }
  st.act = a; st.prog = 0; st.resume = null; p.dirty = true;
  out(p, C('G', `You start ${J.ing}.`) + C('d', ' (it keeps going on its own, even after you close the page; stop to quit)'));
  const rate = P.rateFor(st, a);
  out(p, C('d', `Each shift takes about ${fmtT(P.shiftTime(st, a))}.${rate ? ` At your level it pays about ${money(rate)}/hr.` : ''}`));
  if (a === 'work' && M.lot(r) && M.lot(r).building && M.lot(r).building.owner === p.name) { const bp = D.BLUEPRINTS[M.lot(r).building.bp]; out(p, C('d', bp.cat === 'producer' ? `It's your place, so there's no wage: you count as crew, and everything you make (${bp.makes}) is yours. (biz shows how it's doing)` : bp.cat === 'industry' ? 'It\'s your place, so there\'s no wage: you count as crew, and the export money is yours. (biz shows how it\'s doing)' : 'It\'s your place, so there\'s no wage: being on duty brings customers in, and every sale is yours. (biz shows how it\'s doing)')); }
  if (J.pay) { const left = P.hoursLeft(st, a); if (left < D.NPC_HOURS) out(p, C('d', `You have ${fmtT(left)} of work left here today.`)); }
}
function cmdStop(p) {
  const st = p.st;
  if (st.travel) { st.travel = null; out(p, `You stop at ${C('w', rn(st.room))}.`); look(p); return; }
  if (!st.act) {
    if (st.resume) { st.resume = null; out(p, 'You won\'t go back to work after midnight.'); return; }
    const jl = st.job && M.lot(st.job.lot);
    out(p, `You're not doing anything.${jl && jl.building ? C('d', ` (To quit your job at ${esc(jl.building.name)}, type resign.)`) : ''}`); return;
  }
  const warn = ownerLeaving(p);
  P.stopAct(p, `You stop ${D.JOBS[st.act].ing}.`);
  if (warn) out(p, warn);
}
// Walking away from your own business with nobody else on duty: say what happens.
function ownerLeaving(p) {
  const st = p.st, l = M.lot(st.room);
  if (st.act !== 'work' || !l || !l.building || l.building.owner !== p.name || D.BLUEPRINTS[l.building.bp].kind !== 'business') return null;
  const b = H.bdata(l); if (b.staff.length || H.playerStaff(l).some(x => x !== p)) return null;
  return C('y', `Nobody else is on duty at ${esc(b.name)}, so it's closed until someone works there, and its reputation slips while it's closed.`) + C('d', ' (post job &lt;wage&gt; to hire help)');
}
// How to get somewhere, for "goto ..." hints.
function goHint(r) { if (M.PLACES[r]) return M.PLACES[r].short.split(' ')[0]; const l = M.lot(r); if (l) return 'lot ' + l.n; const s = M.STREETS[r]; return s ? `${s.n.toLowerCase()} ${s.no}` : String(r); }
function cmdTime(p) {
  const h = P.hoursToday(p.st), left = Math.max(0, D.NPC_HOURS_TOTAL - h.all);
  out(p, `It's ${C('w', W.clock())} in Bootstrap. Midnight is in ${fmtT(W.secsToMidnight())}: gifts, favors, NPC job hours and Mabel's shelves reset then.`);
  out(p, C('d', `  You have ${fmtT(left)} of NPC work left today (up to ${D.NPC_HOURS / 3600} hours at each place).${p.st.resume ? ` You'll go back to ${D.JOBS[p.st.resume.act].ing} after midnight.` : ''}`));
}

// ---------- the store, the motel, showers ----------
function parseQty(args) {
  let parts = args.trim().split(/\s+/).filter(Boolean), q = 1, set = false;
  const isQ = s => /^(\d+|all|max)$/i.test(s || '');
  const val = s => /^(all|max)$/i.test(s) ? Infinity : parseInt(s, 10);
  if (isQ(parts[0])) { q = val(parts.shift()); set = true; } else if (isQ(parts[parts.length - 1])) { q = val(parts.pop()); set = true; }
  return { q, set, name: parts.join(' ').toLowerCase() };
}
const findGood = w => { w = D.itemKey(norm(w)); if (!w) return null; const K = Object.keys(D.GOODS); return K.find(k => k === w || k === w.replace(/s$/, '')) || K.find(k => k.startsWith(w)) || K.find(k => k.includes(w)) || null; };
const findCloth = w => { w = norm(w); return Object.keys(D.CLOTHES).find(k => k === w) || Object.keys(D.CLOTHES).find(k => D.CLOTHES[k].p && k.includes(w)) || null; };
// What each place sells, besides Finch's: Rosie's counter and Sal's oil shelf.
const SHOPS = { diner: 'Rosie\'s counter', sals: 'Sal\'s shelf' };
// Sal's used pickup: the drive up Highway 9 to Pine County takes M.PICKUP_LEG seconds instead of M.HIGHWAY_LEG on foot.
const PICKUP = 2500;
const pickupLine = st => `    ${'used pickup'.padEnd(14)} ${C('Y', money(PICKUP).padEnd(8))} ${C('d', `around town in ${fmtT(M.DRIVE_BLOCK)} a block instead of ${fmtT(D.WALK)}, and Highway 9 to Pine County in ${fmtT(M.PICKUP_LEG)} instead of ${fmtT(M.HIGHWAY_LEG)}`)}${st.pickup ? C('G', '   yours') : ''}`;
// Gas for the pickup: Sal fills the tank (or as much as you can pay for). gauge shows how much is left.
function cmdFill(p, gauge) {
  const st = p.st;
  if (!st.pickup) { out(p, `You don't have anything to put gas in. ${C('d', 'Sal sells a used pickup at Sal\'s Gas & Garage on Route 9.')}`); return; }
  const g = st.gas || 0, line = `${g.toFixed(1)} of ${P.TANK} gallons, about ${Math.floor(g / P.GAL_BLOCK)} blocks of driving`;
  if (gauge && st.room !== 'sals') { out(p, `Your pickup's tank: ${C(g < P.TANK * .2 ? 'y' : 'w', line)}. ${C('d', 'Fill up at Sal\'s on Route 9 (fill up).')}`); return; }
  if (st.room !== 'sals') { out(p, `The only pump in town is at ${C('w', 'Sal\'s Gas & Garage')} on Route 9. ${C('d', `(your tank: ${line})`)}`); return; }
  const need = Math.round((P.TANK - g) * 10) / 10;
  if (need < .1) { out(p, `Your tank's already full. Sal taps the gauge anyway. ${C('d', `(${line})`)}`); return; }
  const gal = Math.min(need, Math.floor(st.cash / P.GAS_PRICE * 10) / 10);
  if (gal < .1) { out(p, C('y', `Gas is ${money(P.GAS_PRICE)} a gallon, and you have ${money(st.cash)}. Sal says, "No credit. It's on the sign."`)); return; }
  const cost = Math.round(gal * P.GAS_PRICE * 100) / 100;
  st.cash -= cost; st.gas = Math.round((g + gal) * 1000) / 1000; p.dirty = true;
  out(p, `${gal < need ? 'Sal pumps what you can pay for' : 'Sal fills your tank'}: ${gal.toFixed(1)} gallons for ${$$(cost)}. ${C('d', `(${(st.gas).toFixed(1)} of ${P.TANK} gallons, about ${Math.floor(st.gas / P.GAL_BLOCK)} blocks of driving)`)}`);
}
// drive on / drive off: use the pickup for trips, or leave it parked and walk. drive alone flips it.
function cmdDrive(p, args) {
  const st = p.st, w = String(args || '').trim().toLowerCase();
  if (!st.pickup) { out(p, `You don't have a pickup. ${C('d', 'Sal sells a used one at Sal\'s Gas & Garage on Route 9.')}`); return; }
  const on = /^(on|yes|start)$/.test(w) ? true : /^(off|no|stop|park)$/.test(w) ? false : !!st.parked;
  if (w && !/^(on|yes|start|off|no|stop|park)$/.test(w)) { out(p, lt('drive on or drive off (drive alone switches it)')); return; }
  st.parked = !on; p.dirty = true;
  if (on) out(p, `You'll drive your pickup from now on: ${fmtT(M.DRIVE_BLOCK)} a block, ${fmtT(M.PICKUP_LEG)} up Highway 9.${(st.gas || 0) < P.GAL_BLOCK ? C('y', ' The tank\'s empty, though.') + C('d', ' (fill up at Sal\'s)') : C('d', ` (${(st.gas || 0).toFixed(1)} gallons in the tank)`)}`);
  else out(p, `You leave the pickup parked and walk everywhere: ${fmtT(D.WALK)} a block, and it saves gas. ${C('d', '(drive on to use it again)')}`);
  if (st.travel) out(p, C('d', 'That starts with your next block.'));
}
function buyPickup(p) {
  const st = p.st;
  if (st.room !== 'sals') { out(p, `Sal has a used pickup for sale at ${C('w', 'Sal\'s Gas & Garage')} on Route 9.`); return; }
  if (st.pickup) { out(p, 'You already have a pickup. Sal says one is plenty for anybody.'); return; }
  if (st.cash < PICKUP) { out(p, C('y', `Sal pats the hood. "${money(PICKUP)}, cash. She's got 212,000 miles on her and she'll do 212,000 more." You have ${money(st.cash)}.`)); return; }
  st.cash -= PICKUP; st.pickup = true; st.gas = P.TANK; p.dirty = true;
  out(p, C('G', 'Sal tosses you the keys to a faded green pickup with a cracked windshield and a new set of tires.') + ` ${$$(PICKUP)}`);
  out(p, `Sal says, "Starts every time if you pump it twice. Highway 9's all yours." ${C('d', `(you drive everywhere now: ${fmtT(M.DRIVE_BLOCK)} a block around town, ${fmtT(M.PICKUP_LEG)} up Highway 9 to Pine County. The tank's full; fill up here when it runs low)`)}`);
  W.townLog(`${p.display} bought Sal's old pickup.`);
}
const soldAt = g => D.GOODS[g].at || 'store';
// Player bars sell six-packs to players, from the bar's beer stock. The bar's price setting sets the price.
const PT = require('./patrons'); // buying from player businesses: menus, eat/drink, rounds, tips
function cmdShop(p) {
  const r = p.st.room;
  if (PT.here(p)) return PT.cmdMenu(p);
  if (SHOPS[r]) {
    out(p, C('Y', SHOPS[r]) + C('d', '   (buy <n> <item>)'.replace(/</g, '&lt;').replace(/>/g, '&gt;')));
    for (const [k, g] of Object.entries(D.GOODS)) if (g.p && soldAt(k) === r) out(p, `    ${k.padEnd(14)} ${C('Y', money(g.p).padEnd(8))} per ${g.unit}${p.st.inv[k] ? C('G', `   you have ${p.st.inv[k]}`) : ''}`);
    if (r === 'sals') { out(p, pickupLine(p.st) + C('d', p.st.pickup ? '' : ' (buy pickup)')); out(p, `    ${'gas'.padEnd(14)} ${C('Y', money(P.GAS_PRICE).padEnd(8))} per gallon${p.st.pickup ? C('d', `   your tank: ${(p.st.gas || 0).toFixed(1)} of ${P.TANK} gallons (fill up)`) : ''}`); }
    return;
  }
  if (r !== 'store') { out(p, `Mabel's shop is ${C('w', 'Finch\'s General Store')} on Main Street. Rosie sells coffee, donuts and pie at the diner; Sal keeps motor oil.`); return; }
  out(p, C('Y', 'Finch\'s General Store') + C('d', '   (buy <n> <item>; sell <n> boards or logs)'.replace(/</g, '&lt;').replace(/>/g, '&gt;')));
  out(p, C('d', '  Prices climb as Mabel\'s shelves empty, and drop back when the truck comes at midnight.'));
  out(p, C('w', '  Building supplies'));
  const m = R.shopMult(p.st);
  if (m < 1) out(p, C('G', `  You get ${Math.round((1 - m) * 100)}% off${R.perk(p.st, 'mabel', R.FRIEND) ? ' (Mabel\'s friend)' : ''}${p.st.lastOdd && now() - p.st.lastOdd < 86400 ? ' (staff discount)' : ''}.`));
  const row = ([k, g]) => out(p, `    ${D.itemName(k).padEnd(14)} ${C(FN.left(k) < 1 ? 'R' : 'Y', (FN.left(k) < 1 ? 'sold out' : money(FN.price(k) * m)).padEnd(9))}per ${g.unit}${FN.limited(k) ? C('d', `  (${FN.left(k)} left today)`) : ''}${g.sell ? C('d', `   (Mabel buys at ${money(FN.buyback(k, k === 'lumber' ? R.lumberSell(p.st) : g.sell))})`) : ''}${p.st.inv[k] ? C('G', `   you have ${p.st.inv[k]}`) : ''}`);
  Object.entries(D.GOODS).filter(([k, g]) => !g.gift && !g.task && !g.sup && soldAt(k) === 'store').forEach(row);
  out(p, C('w', '  Business supplies') + C('d', '   (carry them to your business and type stock)'));
  Object.entries(D.GOODS).filter(([k, g]) => g.sup && g.p).forEach(row);
  out(p, C('w', '  Gifts') + C('d', '   (give <item> to <name>; everyone loves something)'.replace(/</g, '&lt;').replace(/>/g, '&gt;')));
  Object.entries(D.GOODS).filter(([k, g]) => g.gift && g.p && soldAt(k) === 'store').forEach(row);
  out(p, C('d', '    (coffee, donuts and pie are at Rosie\'s; motor oil at Sal\'s)'));
  out(p, C('w', '  Clothes'));
  for (const [k, c] of Object.entries(D.CLOTHES)) if (c.p) out(p, `    ${k.padEnd(14)} ${C('Y', money(c.p * m).padEnd(8))} ${C('d', c.slot)}${p.st.wardrobe.includes(k) ? C('G', '   owned') : ''}`);
}
function cmdBuy(p, args) {
  if (/^lot\b/i.test(args.trim())) return cmdBuyLot(p, args.trim().replace(/^lot\s*/i, ''));
  if (/^(the )?bank$/i.test(args.trim())) return require('./bank').cmdBuyBank(p);
  if (PT.cmdBuy(p, args)) return;
  if (require('./supply').cmdYardBuy(p, args)) return; // off the pile at a logging camp, sawmill or other producer
  if (/^(a |the |sal'?s |used |old )*(pickup|pick-up|truck|pickup truck)$/i.test(args.trim())) return buyPickup(p);
  if (/^(some )?(gas|gasoline|fuel)$/i.test(args.trim())) return cmdFill(p);
  const st = p.st;
  if (st.room !== 'store' && !SHOPS[st.room]) { out(p, `You can buy things at ${C('w', 'Finch\'s General Store')}, Rosie's Diner or Sal's${st.room === 'townhall' ? `, or a lot here: ${C('w', 'buy lot <n>'.replace('<n>', '&lt;n&gt;'))}` : ''}.`); return; }
  const { q, name } = parseQty(args);
  const g = findGood(name);
  if (g && !D.GOODS[g].p && D.GOODS[g].sup) { out(p, `Nobody in town sells ${g} yet. ${C('d', 'Order it by phone from your business: order <n>.'.replace('<n>', '&lt;n&gt;'))}`); return; }
  if (g && !D.GOODS[g].p) { out(p, `Nobody sells ${g}. ${C('d', g === 'trout' ? '(catch your own: fish at Willow Creek)' : D.JOBS.forage && ['wildflowers', 'blackberries', 'morels', 'arrowhead', 'cannery bottle'].includes(g) ? '(find your own: forage at Willow Creek)' : D.GOODS[g].task ? '' : '(make your own at home)')}`); return; }
  if (g && soldAt(g) !== st.room) { out(p, `${cap(g)} ${g.endsWith('s') ? 'are' : 'is'} sold at ${C('w', M.roomName(soldAt(g)))}.`); return; }
  if (!g && SHOPS[st.room]) { out(p, `${SHOPS[st.room]} doesn't have that. (shop)`); return; }
  if (g) {
    const G2 = D.GOODS[g], atStore = st.room === 'store', m = atStore ? R.shopMult(st) : 1, have = atStore ? FN.left(g) : Infinity;
    const costFor = k => atStore ? Math.round(FN.costOf(g, k) * m * 100) / 100 : Math.round(k * G2.p * 100) / 100;
    let n = q;
    if (q === Infinity) { n = 0; while (n < Math.min(have, 10000) && costFor(n + 1) <= st.cash) n++; }
    if (have < 1) { out(p, C('y', `Mabel's sold out of ${D.itemName(g)} today. The truck comes at midnight. ${C('d', '(suppliers, or order it by phone from your business)')}`)); return; }
    if (n > have) { out(p, C('y', `Mabel only has ${D.qtyOf(have, g)} left today. The truck comes at midnight.`)); return; }
    if (n < 1) { out(p, C('y', 'You can\'t afford any.')); return; }
    const cost = costFor(n);
    if (cost > st.cash) { out(p, C('y', `${D.qtyOf(n, g)} cost ${money(cost)}. You have ${money(st.cash)}.`)); return; }
    st.cash -= cost; st.inv[g] = (st.inv[g] || 0) + n; p.dirty = true;
    if (atStore) FN.take(g, n);
    const climbed = atStore && cost > n * G2.p * m * 1.02 ? ` About ${money(cost / n)} each: her price climbs as the shelf empties.` : '';
    out(p, `You buy ${D.qtyOf(n, g)} for ${$$(cost)}. ${C('d', `(${st.inv[g]} total${atStore && FN.limited(g) ? `; Mabel has ${FN.left(g)} left today` : ''}.${climbed})`)}`); return;
  }
  const c = findCloth(name);
  if (c && D.CLOTHES[c].p) {
    if (st.wardrobe.includes(c)) { out(p, `You already own the ${c}.`); return; }
    const price = D.CLOTHES[c].p * R.shopMult(st);
    if (st.cash < price) { out(p, C('y', `The ${c} cost${c.endsWith('s') ? '' : 's'} ${money(price)}. You have ${money(st.cash)}.`)); return; }
    st.cash -= price; st.wardrobe.push(c); p.dirty = true;
    out(p, `You buy the ${C('w', c)} for ${$$(price)}.`);
    const slot = D.CLOTHES[c].slot;
    if (!st.worn[slot] || D.STARTER_CLOTHES.includes(st.worn[slot])) wear(p, c, true); else out(p, C('d', `Put it on with: wear ${c}`));
    return;
  }
  { const sc = findCloth(name); if (sc && D.CLOTHES[sc].shop) { out(p, `Mabel doesn't carry ${sc}. ${C('d', 'Clothes like that come from the shops players run in town. (menu, inside one)')}`); return; } }
  out(p, `Mabel doesn't sell that. (${C('w', 'shop')})`);
}
function cmdSell(p, args) {
  const st = p.st, { q, name } = parseQty(args), g = findGood(name);
  if (!g || !D.GOODS[g].sell) { out(p, 'Mabel only buys boards and logs.'); return; }
  if (st.room !== 'store') { out(p, `Sell ${D.itemName(g)} to Mabel at ${C('w', 'Finch\'s General Store')}.`); return; }
  const have = st.inv[g] || 0, space = FN.room(g), want = Math.min(have, q === Infinity ? have : q), n = Math.min(want, space);
  if (want < 1) { out(p, `You don't have any ${D.itemName(g)}.`); return; }
  if (n < 1) { out(p, `Mabel shakes her head. "I've got all the ${D.itemName(g)} I can store, dear. ${D.qtyOf(FN.MAX[g], g)} out back. Come back when folks have bought some."`); return; }
  const base = g === 'lumber' ? R.lumberSell(st) : D.GOODS[g].sell;
  let got = 0; for (let i = 0; i < n; i++) { got += FN.buyback(g, base); FN.sellTo(g, 1); }
  got = Math.round(got * 100) / 100;
  st.inv[g] -= n; if (!st.inv[g]) delete st.inv[g];
  P.earn(p, got);
  if (n < want) out(p, C('d', `Mabel only has room for ${D.qtyOf(n, g)}. You keep the rest.`));
  out(p, `Mabel counts your ${g === 'logs' ? 'logs' : 'boards'} twice and pays ${$$(got)} for ${D.qtyOf(n, g)}.${FN.buyback(g, base) < base ? C('d', ` "I'm swimming in ${D.itemName(g)}, dear. I can't pay what I used to."`) : ''}`);
}
function cmdRentRoom(p) {
  const st = p.st;
  if (st.room !== 'motel') { out(p, `Rooms are at the ${C('w', 'Route 9 Motel')}.`); return; }
  if (st.motel) { out(p, 'You already have a room. (checkout to leave)'); return; }
  const rate = R.motelRate(st);
  if (st.cash < rate) { out(p, C('y', `Dale wants the first day, ${money(rate)}, up front. You have ${money(st.cash)}.`)); return; }
  st.motel = true; st.clean = now() + D.CLEAN_FOR; p.dirty = true;
  out(p, `Dale slides a key across the desk: room 4. ${C('d', `$${rate} a day${rate < D.MOTEL_DAY ? ' (Dale\'s friend rate)' : ''}, taken as you go. Showers are free while you stay.`)} You take a long hot shower.`);
}
function cmdCheckout(p) {
  if (!p.st.motel) { out(p, 'You don\'t have a motel room.'); return; }
  p.st.motel = false; p.dirty = true; out(p, 'You drop the key on the desk. Dale doesn\'t look up.');
}
// Showering takes ten seconds (the shower act in player.js); you're clean, and pay, when it's done.
function startShower(p, how) {
  const st = p.st;
  if (st.travel) { out(p, 'Get where you\'re going first.'); return; }
  if (st.act === 'shower') { out(p, 'You\'re already in the shower.'); return; }
  st.shower = Object.assign({ room: st.room }, how); st.act = 'shower'; st.prog = 0; st.resume = null; p.dirty = true;
  out(p, `${how.start} ${C('d', `(${D.JOBS.shower.time} seconds)`)}`);
}
function cmdShower(p) {
  const st = p.st, l = M.lot(st.room);
  if (l && l.building && l.owner === p.name && D.BLUEPRINTS[l.building.bp].kind === 'home') { const B = D.BLUEPRINTS[l.building.bp], dur = B.shower || D.CLEAN_FOR; return startShower(p, { dur, cost: 0, start: 'You step into the shower in your own place and turn the hot water all the way up.', msg: `You towel off. Nobody knocked.${B.shower ? ' A real bathroom makes all the difference.' : ''}` }); }
  if (st.room === 'creek') { out(p, 'You splash creek water on your face. You gasp. You are not, in Rosie\'s opinion, clean.'); return; }
  const sc = R.showerCost(st);
  if (st.room !== 'motel') { out(p, `Showers: the ${C('w', 'Route 9 Motel')} ($${sc}, free with a room), or your own place.`); return; }
  const cost = st.motel ? 0 : sc;
  if (st.cash < cost) { out(p, C('y', `A shower is ${money(sc)}. You have ${money(st.cash)}.`)); return; }
  startShower(p, { dur: D.CLEAN_FOR, cost, start: st.motel ? 'You step into the shower in your room.' : cost ? `Dale hands you a towel the size of a napkin and points down the hall. ${C('d', `(${money(cost)} when you're done)`)}` : 'Dale waves you down the hall. "On the house, friend."',
    msg: `You're clean.${cost ? ` You pay Dale ${$$(cost)} on the way out.` : ''}` });
}

// ---------- clothes ----------
function outfitText(st) {
  const w = st.worn, a = k => (/s$/.test(k) ? '' : /^[aeiou]/.test(k) ? 'an ' : 'a ') + C('w', k);
  const parts = [];
  if (w.top) parts.push(a(w.top) + (w.outer ? ' under ' + a(w.outer) : ''));
  if (w.legs) parts.push(a(w.legs)); if (w.feet) parts.push(a(w.feet)); if (w.extra) parts.push(a(w.extra));
  return parts.slice(0, -1).join(', ') + (parts.length > 1 ? ' and ' : '') + parts[parts.length - 1];
}
function describeOutfit(p) { out(p, `You have ${require('./looks').describe(p.st)}. You're wearing ${outfitText(p.st)}.${P.isClean(p.st) ? ' You\'re clean.' : C('d', ' You could use a shower.')}`); }
function wear(p, k, quiet) {
  const st = p.st, c = D.CLOTHES[k];
  st.worn[c.slot] = k; p.dirty = true;
  out(p, quiet ? `You put ${/s$/.test(k) ? 'them' : 'it'} on.` : `You put on the ${C('w', k)}.`);
  if (st.act && P.blocker(p, st.act)) P.stopAct(p, C('d', `You can't keep ${D.JOBS[st.act].ing} dressed like that.`));
}
function cmdWear(p, w) {
  if (!w) return describeOutfit(p);
  const t = norm(w), st = p.st, k = st.wardrobe.find(x => x === t) || st.wardrobe.find(x => x.includes(t));
  if (!k) { out(p, `You don't own that. (${C('w', 'wardrobe')})`); return; }
  if (P.wearing(st, k)) { out(p, `You're already wearing the ${k}.`); return; }
  wear(p, k);
}
function cmdRemove(p, w) {
  const st = p.st, t = norm(w);
  for (const slot of ['outer', 'extra']) if (st.worn[slot] && (!t || st.worn[slot].includes(t))) { out(p, `You take off the ${st.worn[slot]}.`); st.worn[slot] = null; p.dirty = true; return; }
  out(p, Object.values(st.worn).some(x => x && t && x.includes(t)) ? 'You\'d be arrested. Wear something else instead.' : 'You aren\'t wearing that.');
}
function cmdWardrobe(p) {
  const st = p.st;
  out(p, C('C', 'Your clothes') + C('d', '   (wear <item>, remove <item>)'.replace(/</g, '&lt;').replace(/>/g, '&gt;')));
  for (const slot of ['top', 'outer', 'legs', 'feet', 'extra']) {
    const items = st.wardrobe.filter(k => D.CLOTHES[k] && D.CLOTHES[k].slot === slot);
    if (items.length) out(p, `  ${C('d', slot.padEnd(6))} ${items.map(k => P.wearing(st, k) ? C('G', '*' + k) : k).join(', ')}`);
  }
  describeOutfit(p);
  const pacts = [];
  for (const slot of ['top', 'outer', 'legs', 'feet', 'extra']) {
    const items = st.wardrobe.filter(k => D.CLOTHES[k] && D.CLOTHES[k].slot === slot); if (!items.length) continue;
    const row = items.map(k => !P.wearing(st, k) ? [`Wear the ${k}`, `wear ${k}`] : slot === 'outer' || slot === 'extra' ? [`Take off the ${k}`, `remove ${k}`] : null).filter(Boolean);
    if (row.length) pacts.push([slot === 'extra' ? 'extras' : slot], ...row);
  }
  require('./threed').panel(p, 'wardrobe', 'Your clothes', 'Wearing: ' + Object.values(st.worn).filter(Boolean).join(', '), pacts);
}

// ---------- lots and building ----------
function cmdLots(p) {
  out(p, C('C', 'The plat map of Bootstrap') + C('d', '   (buy lot <n> at Town Hall; Main Street costs more, quiet and industrial roads less)'.replace('<n>', '&lt;n&gt;')));
  for (const l of Object.values(G.world.lots).sort((a, b) => a.n - b.n)) {
    const status = l.foreclosed && !l.owner ? C('y', `${esc(l.building ? l.building.name : 'empty')}: foreclosed, for sale at ${money(l.foreclosed)}`) : l.building ? C('w', esc(l.building.name)) : l.site ? C('y', `${D.BLUEPRINTS[l.site.bp].n} under construction, ${Math.floor(l.site.prog / l.site.need * 100)}%`) : l.owner ? C('d', 'empty') : C('G', 'for sale');
    out(p, `  Lot ${String(l.n).padEnd(3)} ${(M.LOT_ADDR[l.id] + ' ' + M.STREETS[l.street].n).padEnd(22)} ${(l.owner ? esc(displayOf(l.owner)) : C('Y', money(Math.round(W.lotPriceAt(l) * R.lotMult(p.st))))).padEnd(14)} ${status}`);
  }
  out(p, C('d', `  Prices are what you'd pay today${R.lotMult(p.st) < 1 ? ', with your discount' : ''}. Every lot sold raises every lot's price ${Math.round((D.LOT_GROWTH - 1) * 100)}%.`));
  out(p, C('d', '  Short on cash? buy lot <n> mortgage: 20% down, and the bank lends the rest against your property.'.replace('<n>', '&lt;n&gt;')));
}
function cmdBuyLot(p, w) {
  const st = p.st;
  if (st.room !== 'townhall') { out(p, `Lots are sold at ${C('w', 'Town Hall')} on East Main Street.`); return; }
  const m = String(w).match(/(\d+)/);
  if (!m) { out(p, `Which lot? (${C('w', 'lots')} shows them all; ${C('w', 'buy lot 3')})`); return; }
  const l = Object.values(G.world.lots).find(x => x.n === +m[1]);
  if (!l) { out(p, 'There\'s no lot with that number.'); return; }
  if (l.owner) { out(p, l.owner === p.name ? 'You already own that lot.' : `Lot ${l.n} belongs to ${esc(displayOf(l.owner))}.`); return; }
  const mine = Object.values(G.world.lots).filter(x => x.owner === p.name).length, useLoan = /\bmortgage\b/i.test(String(w)), fore = l.foreclosed;
  const cap = R.maxLots(st), today = W.dayNum();
  if (D.LOTS_PER_DAY && (st.lotDay || {}).day === today && st.lotDay.n >= D.LOTS_PER_DAY) { out(p, `Mayor Briggs shakes her head. "${D.LOTS_PER_DAY === 1 ? 'One lot' : D.LOTS_PER_DAY + ' lots'} per person per day while we get the town going. Come back tomorrow!" ${C('d', `(resets at midnight, in ${fmtT(W.secsToMidnight())})`)}`); return; }
  if (mine >= cap) { out(p, `Mayor Briggs shakes her head. "${cap} lots per person while the town is this small. Leave some for the next folks off the highway."`); return; }
  const price = fore ? fore : Math.round(W.lotPriceAt(l) * R.lotMult(st));
  if (useLoan) { if (!require('./bank').mortgage(p, price)) return; st.cash += price; } // the bank pays; mortgage() took the down payment
  if (st.cash < price) { out(p, C('y', `Lot ${l.n} costs ${money(price)}. You have ${money(st.cash)}.${price > st.cash * 1.2 ? C('d', ` (buy lot ${l.n} mortgage: 20% down, the bank lends the rest)`) : ''}`)); return; }
  st.cash -= price; l.owner = p.name; l.paid = price; G.world.treasury += price; p.dirty = true;
  st.lotDay = { day: today, n: ((st.lotDay || {}).day === today ? st.lotDay.n : 0) + 1 };
  if (fore) { delete l.foreclosed; if (l.building) l.building.owner = p.name; out(p, C('G', `You buy the foreclosed property${l.building ? `, ${esc(l.building.name)} and all` : ''}.`)); }
  else G.world.lotsSold++;
  out(p, C('G', `Mayor Briggs stamps the deed with gusto. Lot ${l.n}, ${M.addrOf(l.id)}, is yours.`) + ` ${$$(price)}`);
  out(p, `Mayor Briggs says, "Land's only going up from here. Build something people need!"${useLoan ? ' And congratulations on the mortgage. Pay the bank on time and it\'ll lend you more.' : ''}`);
  out(p, C('d', `Property tax is ${(D.LOT_TAX_DAY * 100).toFixed(1)}% of what the property is worth, per day (${money(P.taxPerDay(l))} now; more once you build on it, and as land prices rise). It goes to the town. Go look at it: goto lot ${l.n}. Then blueprints.`));
  W.townLog(`${p.display} bought lot ${l.n} on ${M.STREETS[l.street].n}.`);
  news(`${esc(p.display)} bought lot ${l.n}, ${M.addrOf(l.id)}. Land prices just went up again.`);
}
// Where a zoned blueprint can go: a street's name when all of it is zoned, or the exact blocks ("Highway 9, mile 6") when only some are.
function zoneNames(B) {
  const byStreet = {};
  for (const z of B.zone) (byStreet[M.STREETS[z].st] = byStreet[M.STREETS[z].st] || []).push(z);
  return Object.entries(byStreet).flatMap(([st, ks]) => Object.values(M.STREETS).filter(S => S.st === st).length === ks.length ? [M.STREETS[ks[0]].n] : ks.map(k => M.blockName(k)));
}
function cmdBlueprints(p) {
  const st = p.st;
  out(p, C('C', 'Blueprints') + C('d', '   (stand on your empty lot and type build <blueprint>)'.replace('<blueprint>', '&lt;blueprint&gt;')));
  const lv = G.world.level || 0;
  for (const [k, B] of Object.entries(D.BLUEPRINTS)) {
    if ((B.lvl || 0) > lv + 1) continue; // only show what's unlocked, plus the next level's
    const lock = (B.lvl || 0) > lv ? C('R', ` [needs a ${W.levelName(B.lvl)}]`) : '', zone = B.zone ? C('y', ` [only on ${zoneNames(B).join(', ')}]`) : '';
    const what = B.kind === 'home' ? `${B.rooms} room${B.rooms > 1 ? 's' : ''}${B.rent > 1 ? `, tenants pay up to ${Math.round((B.rent - 1) * 100)}% more` : B.rent < 1 ? `, tenants pay ${Math.round((1 - B.rent) * 100)}% less` : ''}${B.family ? ', families' : ''}` : B.cat === 'industry' ? `industry, ${B.slots} workers, sells out of town` : `${B.cat}, ${B.slots} staff`;
    const mats = Object.entries(B.mat).map(([g, n]) => C((st.inv[g] || 0) >= n ? 'G' : 'w', `${n} ${D.itemName(g)}`) + C('d', ` (${st.inv[g] || 0})`)).join(', ');
    const req = Object.entries(B.req).map(([s, v]) => C(P.lvl(st, s) >= v ? 'G' : 'R', `${s} ${v}`)).join(', ');
    out(p, `  ${C('w', k.padEnd(10))} ${C('d', '(' + what + ')')}${lock}${zone} ${B.d}`);
    out(p, `             ${C('d', 'needs')} ${mats}${req ? C('d', '; ') + req : ''}${C('d', `; about ${fmtT(B.work * D.JOBS.build.time)} of work`)}`);
  }
}
function cmdBuild(p, args) {
  const st = p.st, l = M.lot(st.room), w = norm(args);
  if (!l) { const site = Object.values(G.world.lots).find(x => x.site && x.owner === p.name); out(p, site ? `Your construction site is at ${C('w', rn(site.id))} (goto lot ${site.n}).` : `You build on your own lot. Buy one at ${C('w', 'Town Hall')}.`); return; }
  if (l.owner !== p.name) { if (require('./contract').job(l) && require('./contract').canBuildOn(p, l)) return startJob(p, 'build'); out(p, 'This isn\'t your lot.' + (l.site ? ` (${esc(displayOf(l.owner))} can let you help: allow ${p.name}.)` : '')); return; }
  if (l.building) { if (l.building.reno) return startJob(p, 'build'); out(p, `${rn(l.id)} is already built.${D.BLUEPRINTS[l.building.bp].kind === 'business' ? C('d', ' (upgrade adds room for more staff)') : ''}`); return; }
  if (l.site) { if (w && D.BLUEPRINTS[w] && w !== l.site.bp) { out(p, `You're already building a ${D.BLUEPRINTS[l.site.bp].n.toLowerCase()} here.`); return; } return startJob(p, 'build'); }
  if (!w) return cmdBlueprints(p);
  const k = Object.keys(D.BLUEPRINTS).find(x => x === w || x.startsWith(w));
  if (!k) { out(p, `There's no blueprint called "${esc(args)}". (blueprints)`); return; }
  const B = D.BLUEPRINTS[k];
  if ((B.lvl || 0) > (G.world.level || 0)) { out(p, C('y', `Mayor Briggs won't permit a ${B.n.toLowerCase()} until Bootstrap is a ${W.levelName(B.lvl)}. (town shows how close it is)`)); return; }
  if (B.zone && !B.zone.includes(l.street)) { const ns = zoneNames(B); out(p, C('y', `A ${B.n.toLowerCase()} can only go on ${ns.slice(0, -1).join(', ')}${ns.length > 1 ? ' or ' : ''}${ns[ns.length - 1]}.${B.zone.some(z => M.STREETS[z].area === 'county') ? ' (map county)' : ''}`)); return; }
  for (const [s, v] of Object.entries(B.req)) if (P.lvl(st, s) < v) { out(p, C('y', `A ${B.n.toLowerCase()} needs ${s} ${v}. Build something smaller first.`)); return; }
  const short = Object.entries(B.mat).filter(([g, n]) => (st.inv[g] || 0) < n);
  if (short.length) { out(p, C('y', `You're short on materials: ${short.map(([g, n]) => `${n - (st.inv[g] || 0)} more ${D.itemName(g)}`).join(', ')}. (Finch's General Store; or chop logs at the creek, and saw them into boards at home or a sawmill)`)); return; }
  for (const [g, n] of Object.entries(B.mat)) { st.inv[g] -= n; if (!st.inv[g]) delete st.inv[g]; }
  l.site = { bp: k, prog: 0, need: B.work, started: now() };
  out(p, C('G', `You stake out a ${B.n.toLowerCase()} and pile your materials on lot ${l.n}.`));
  toRoom(st.room, p, C('d', `${esc(p.display)} starts building a ${B.n.toLowerCase()}.`));
  startJob(p, 'build');
}
function cmdRename(p, name) {
  const l = M.lot(p.st.room);
  if (!l || !l.building || l.owner !== p.name) { out(p, 'Stand inside a building you own to rename it.'); return; }
  const n = String(name || '').replace(/[^A-Za-z0-9' &.-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 32);
  if (n.length < 3) { out(p, 'Rename it to what? (3 to 32 letters)'); return; }
  l.building.name = n; p.dirty = true;
  out(p, `You paint a new sign: ${C('w', esc(n))}.`);
}
// demolish: tear down your building (or a construction site) and get the lot back empty.
// A salvage crew pays a quarter of what the materials cost (half for a site, most of whose materials are still in the pile).
function cmdDemolish(p, args) {
  const st = p.st, l = M.lot(st.room);
  if (l && l.owner !== p.name && (l.building || l.site)) { out(p, 'That isn\'t yours to tear down.'); return; }
  if (!l || l.owner !== p.name || !(l.building || l.site)) { out(p, 'Stand on a lot you own with a building or construction site on it to demolish it.'); return; }
  const site = !l.building, bpk = site ? l.site.bp : l.building.bp, B = D.BLUEPRINTS[bpk];
  const what = site ? `the ${B.n.toLowerCase()} site on lot ${l.n}` : l.building.name;
  const mats = Object.entries(B.mat).reduce((a, [g, n]) => a + n * D.GOODS[g].p, 0), up = site ? 0 : (l.building.up || 0);
  const salvage = Math.round((mats + 30 * D.GOODS.lumber.p * up * (up + 1) / 2) * (site ? .5 : .25));
  // the bank won't let you knock down what it's lending against
  const BK = require('./bank'), a = BK.acct(st);
  if (a.loan > .01 && a.loan > (BK.worth(p) - P.buildingValue(l)) * BK.MORTGAGE) { out(p, C('y', `The bank is lending against ${esc(what)}. Pay your loan down to ${money(Math.max(0, (BK.worth(p) - P.buildingValue(l)) * BK.MORTGAGE))} first (you owe ${money(a.loan)}; repay at the bank).`)); return; }
  const b = l.building || {}, res = G.world.residents || {};
  const tenants = (b.tenants || []).map(id => res[id]).filter(Boolean), staff = (b.staff || []).map(id => res[id]).filter(Boolean);
  const pstaff = H.playerStaff(l).filter(x => x !== p);
  const yardSites = site ? [] : Object.values(G.world.lots).filter(x => x.site && x.site.contract && x.site.contract.yard === l.id);
  if (norm(args) !== 'confirm') {
    out(p, C('Y', `Tear down ${esc(what)}?`) + ' This can\'t be undone.');
    const lose = [];
    if (tenants.length) lose.push(`${plural(tenants.length, 'tenant')} lose${tenants.length === 1 ? 's' : ''} their home`);
    if (staff.length + pstaff.length) lose.push(`${plural(staff.length + pstaff.length, 'worker')} lose${staff.length + pstaff.length === 1 ? 's' : ''} their job`);
    if (!site && b.stock > 0) lose.push(`${Math.floor(b.stock)} units of stock are thrown out`);
    if (!site && b.orders && b.orders.length) lose.push('deliveries on the way are cancelled (no refund)');
    if (yardSites.length) lose.push(`${plural(yardSites.length, 'construction site')} you're contracted on lose their crew`);
    if (st.home === l.id) lose.push('you lose your home');
    if (lose.length) out(p, '  ' + C('R', cap(lose.join('; ')) + '.'));
    out(p, `  A salvage crew pays ${C('G', money(salvage))} for what's left${site ? ' of your materials' : ''}. The lot stays yours, empty and ready to build on.`);
    out(p, C('d', '  Type ') + C('w', 'demolish confirm') + C('d', ' to go ahead.'));
    return;
  }
  const by = esc(p.display);
  for (const r of tenants) { r.home = null; r.rent = 0; r.owed = 0; r.since = now(); r.happy = Math.max(0, r.happy - 10); }
  for (const r of staff) { r.job = null; r.title = 0; r.unpaid = 0; if (st.mgr && st.mgr.res === r.id) { st.mgr = null; out(p, C('d', `${esc(H.fullName(r))} was your manager. You'll handle applications yourself again.`)); } }
  for (const x of pstaff) { x.st.job = null; if (x.st.act === 'work') P.stopAct(x); x.dirty = true; H.notice(x.name, `${by} tore down ${esc(what)}. You're out of a job there.`); }
  for (const x of yardSites) { const o = x.owner; x.site.contract = null; if (o && o !== p.name) H.notice(o, `${by} tore down ${esc(what)}, the yard building your site on lot ${x.n}. Hire another contractor (contractors).`); }
  for (const x of G.players.values()) if (x.st.room === l.id && (x.st.act === 'build' || x.st.act === 'work')) P.stopAct(x, C('y', `${by} is tearing the place down.`));
  G.world.apps = (G.world.apps || []).filter(ap => ap.lot !== l.id);
  if (st.home === l.id) st.home = null;
  l.building = null; l.site = null;
  P.earn(p, salvage); p.dirty = true;
  out(p, C('G', site ? `A crew clears ${esc(what)} and hauls your materials off. They pay you ${money(salvage)} for them.` : `A crew with a backhoe knocks down ${esc(what)} and hauls it off. They pay you ${money(salvage)} for the salvage.`) + C('d', ` Lot ${l.n} is empty again. (build &lt;blueprint&gt;)`));
  toRoom(st.room, p, C('y', `${by} has ${esc(what)} torn down.`));
  W.townLog(`${p.display} tore down ${what}.`);
  if (!site) news(`${by} tore down ${esc(what)} on ${M.STREETS[l.street].n}.${tenants.length ? ` ${plural(tenants.length, 'tenant')} went looking for a new place.` : ''}`);
}
function cmdHome(p) {
  const l = P.homeLot(p.st);
  if (!l) { out(p, p.st.motel ? 'Home, for now, is room 4 at the Route 9 Motel.' : 'You don\'t have a home yet. Willow Creek is free, if you don\'t mind the cold.'); return; }
  if (p.st.room === l.id) { out(p, `You're home: ${C('w', rn(l.id))}.`); return; }
  startTravel(p, l.id);
}
function cmdMoveIn(p) {
  const l = M.lot(p.st.room);
  if (!l || !l.building || l.owner !== p.name) { out(p, 'Stand inside a building you own to move in.'); return; }
  p.st.home = l.id; p.dirty = true; out(p, C('G', `You move into ${rn(l.id)}.`));
}
function cmdTown(p) {
  const w = G.world, lots = Object.values(w.lots), nx = W.nextLevel();
  out(p, C('C', 'Bootstrap') + C('d', `   founded 1911, refounded by hitchhikers`));
  out(p, `  Size         ${C('w', W.townLevel())}, population ${C('w', W.population())}${nx ? C('d', `   (${nx[1]} at ${nx[0]}: new streets, lots and buildings)`) : ''}`);
  { const T = require('./tourism').today(), ty = w.tourYday || {}, spent = (ty.food || 0) + (ty.fun || 0) + (ty.goods || 0); out(p, `  Tourists     ${C('w', `about ${T.visitors} a day`)}${T.weekend ? C('G', ' (weekend crowd)') : ''}${T.guests ? C('d', `, ${T.guests} of them hotel guests`) : ''}${spent ? C('d', `; they spent ${money(spent)} yesterday`) : ''}   ${C('d', '(more come for bars, restaurants, shops and hotels)')}`); }
  const ind = lots.filter(l => l.building && D.BLUEPRINTS[l.building.bp].cat === 'industry');
  if (ind.length) out(p, `  Industry     ${ind.map(l => C('w', esc(l.building.name))).join(', ')}`);
  out(p, `  Treasury     ${$$(w.treasury)}   ${C('d', '(lot sales and property tax)')}`);
  out(p, `  Lots         ${lots.filter(l => l.owner).length} of ${lots.length} sold, ${lots.filter(l => l.building).length} built on, cheapest open lot ${money(W.cheapestLot())}`);
  const b = lots.filter(l => l.building);
  if (b.length) out(p, `  Buildings    ${b.map(l => C('w', esc(l.building.name)) + (b.filter(x => x.building.name === l.building.name).length > 1 ? C('d', ` (${M.addrOf(l.id)})`) : '')).join(', ')}`);
  if (w.log.length) { out(p, C('d', '  Recently:')); for (const e of w.log.slice(-6)) out(p, C('d', `    ${fmtT(now() - e.t)} ago: `) + esc(e.text)); }
}

// ---------- people ----------
const PETE_TIPS = [
  'Chop deadfall at the creek. Free logs, if your back holds out. Saw them into boards at home, or take them to a sawmill: the bandsaw gets three boards a log.',
  'Rosie hires anybody who\'s clean. Three-dollar showers at the motel.',
  'Sal\'ll let you pump gas with no experience. Get boots, learn engines, then ask him for the garage.',
  'Town Hall sells the empty lots. Build something. Folks follow buildings.',
  'This town had two thousand people when the cannery ran. It could again.',
  'A log cabin takes sixty logs and eight boxes of nails. I built three in my day.',
  'Mayor Briggs talks big. Thing is, she means it.',
  'Want to learn carpentry before you build? The mayor pays for repairs at Town Hall.',
];
// Pete's friends get tips about what the town actually needs right now.
function peteSharpTip() {
  const w = G.world, lots = Object.values(w.lots), b = lots.filter(l => l.building).map(l => D.BLUEPRINTS[l.building.bp]);
  const res = Object.values(w.residents || {}), tips = [];
  const cats = { food: 'food', goods: 'a shop', fun: 'a bar' };
  for (const [cat, what] of Object.entries(cats)) if (!b.some(x => x.cat === cat)) tips.push(`Nobody in town sells ${cat === 'food' ? 'food but Rosie' : cat === 'goods' ? 'goods but Mabel' : 'fun at all'}. ${cap(what)} would do well, I'd bet.`);
  const roomless = res.filter(r => !r.home).length, jobless = res.filter(r => !r.home || (!r.job && !r.outside)).filter(r => !r.job && !r.outside).length;
  if (roomless) tips.push(`${roomless} ${roomless > 1 ? 'folks are' : 'person is'} sleeping at Dale's, looking for a room. Somebody ought to build a bunkhouse.`);
  if (jobless) tips.push(`${jobless} ${jobless > 1 ? 'people need' : 'person needs'} work. Post a job and they'll come running.`);
  const free = lots.filter(l => !l.owner);
  if (free.length) tips.push(`${free.length} lot${free.length > 1 ? 's' : ''} left for sale, the cheapest ${money(W.cheapestLot())}. Prices only go up from here.`);
  else tips.push('Every lot in town is sold. The mayor\'s going to have to zone a new street.');
  return pick(tips);
}
function npcLine(p, id) {
  const st = p.st, L = s => P.lvl(st, s);
  switch (id) {
    case 'rosie': {
      const r = P.rankAt(st, 'diner');
      if (!P.isClean(st)) return 'Sugar, I\'d love the help, but you can\'t touch my dishes smelling like the highway. Shower at the motel, three bucks.';
      if (!r && !st.rel.rosie?.hired) { relOf(st, 'rosie').hired = 1; return 'Clean as a whistle. Dishes are in the sink, pay\'s in cash. Type dishwash. Show up enough and you might make it to the grill.'; }
      if (r && st.act !== 'cook') return 'Grill\'s hot and it\'s yours. Type cook.';
      if ((G.world.npcShare && G.world.npcShare.diner || 1) < .6) return 'Half my regulars eat at those new places now. Tips are down, I won\'t lie to you.';
      return pick([r ? 'Don\'t burn my hash browns.' : 'Everybody starts at the sink. Even me.', 'This town needs people. Real people who stay.', 'You want a pancake? You look like you want a pancake.', `${W.population()} people. When I was a girl it was two thousand.`]);
    }
    case 'sal': {
      const r = P.rankAt(st, 'sals');
      if (!r && !P.wearingBoots(st)) return 'You can pump gas, no experience needed. Type pumpgas. Get yourself boots from Mabel and someday I\'ll teach you to wrench.';
      if (!r && L('mechanics') < 3) return 'Boots, good. Pump gas a while longer. Learn the sounds engines make. Then ask me about a wrench.';
      if (!r) return 'You know your way around an engine now. If you want the garage, you\'ll have to ask me for it.';
      if (st.act !== 'wrench') return 'Bay\'s open. Grab a wrench. Type wrench.';
      return pick(['I pay fair. You work fair.', 'That logging truck\'s been leaking oil since 1998. Nobody cares.', 'More people means more cars. More cars means more work. Build, kid.']);
    }
    case 'pete':
      return R.perk(st, 'pete', R.FRIEND) && Math.random() < .7 ? peteSharpTip() : pick([...PETE_TIPS, ...require('./chat').TIPS]);
    case 'hattie':
      return pick([`Welcome to Bootstrap! Population ${W.population()}. Lots start at ${money(W.cheapestLot())}, and they only go up. Most folks take a mortgage at the bank next door: twenty percent down.`,
        'Short on cash? Bootstrap Savings & Loan, right next door, will write you a mortgage. Twenty percent down.',
        `The treasury has ${money(G.world.treasury)}. Someday that pays for a school. And a stoplight that actually changes.`,
        'Every lot you buy funds this town. Every building you put up brings us closer to a real main street again.',
        'This old building needs more love than I can give it. Handy? Type repairs. I pay, and you\'ll learn to build.']);
    case 'mabel':
      if (FN.left('lumber') < 30) return `I'm nearly out of boards. Everybody in town is building! It's ${money(FN.price('lumber'))} a board now, or chop logs at the creek and saw your own boards.`;
      if ((G.world.npcShare && G.world.npcShare.store || 1) < .6) return 'Business is slow, dear. All these new shops in town. I don\'t have as much work for you as I used to.';
      return pick([`Boards are ${money(FN.price('lumber'))} each and logs ${money(FN.price('logs'))}. I buy boards for ${money(FN.buyback('lumber', D.GOODS.lumber.sell))} and logs for ${money(FN.buyback('logs', D.GOODS.logs.sell))}. Type shop.`, 'Work boots, forty-five dollars. Sal won\'t let you in the garage without them.', 'Odd jobs, if you want them. Type oddjobs. I pay in cash and opinions.']);
    case 'doris': {
      const BK = require('./bank'), a = BK.acct(st), b = BK.bank();
      if (a.owed > 1) return `Hon, you're ${money(a.owed)} behind on your loan. The bank gets nervous at three days. Pay something down: repay and an amount.`;
      if (a.loan > .01) return pick([`You owe ${money(a.loan)}. Five percent comes out of your cash every day, so keep some on hand.`, 'Paying a loan down early saves you the interest. Nobody ever does it, but you could.']);
      if (a.save > .01) return pick([`${money(a.save)} in savings, earning ${money(BK.dailyInterest(a))} a day. That adds up while you sleep.`, 'Your money\'s safe here. Safer than under a mattress at the motel, anyway.']);
      return pick([`Savings earn ${b.save}% a day here, up to ${money(BK.saveCap())} a day for any one account. Bring me cash you don't need and type deposit.`, `Need money for a lot? The bank lends against property, and Town Hall will write you a mortgage: twenty percent down.`, 'Thirty-one years at this window. I\'ve seen this town go broke twice. It\'s coming back now.']);
    }
    case 'dale':
      return pick([`Rooms are ${money(D.MOTEL_DAY)} a day, showers ${money(D.SHOWER)}. Type rent room or shower.`, 'Ice machine\'s broken. Has been since the Clinton administration.', 'You\'re the most exciting thing that\'s happened here all week.']);
  }
  return '...';
}
function cmdTalk(p, w) {
  const here = Object.entries(D.NPCS).filter(([, n]) => n.room === p.st.room);
  const folk = X.residentsHere(p.st.room);
  const pl = w && inRoom(p.st.room, p).find(x => x.name.startsWith(norm(w)));
  if (pl) { out(p, `${esc(pl.display)} is another player. ${C('d', `Say something to everyone here with say <message>, or just to them with tell ${pl.name} <message>.`.replace(/</g, '&lt;').replace(/>/g, '&gt;'))}`); return; }
  if (!here.length && !folk.length) { out(p, pick(['Nobody here wants to chat.', 'You talk to yourself. Good listener.'])); return; }
  const hit = w ? here.find(([, n]) => norm(n.n).includes(norm(w))) : here[0];
  if (!hit) { const r = H.findResident(w, p.st.room) || (!w && folk[0]); if (r) return X.talkResident(p, r); out(p, `There's no one called "${esc(w)}" here.`); return; }
  const [id, n] = hit;
  out(p, `${C('w', n.n)} says, "${esc(npcLine(p, id))}"`);
  const r = relOf(p.st, id);
  if (now() - r.last >= D.TALK_COOLDOWN) {
    r.last = now(); addF(p, id, r.f === 0 ? 4 : 6); p.dirty = true;
    if (id === 'pete' && R.perk(p.st, 'pete', R.CLOSE)) { out(p, C('d', 'Pete shows you how to cut a clean mortise joint with a pocketknife.')); P.gainXp(p, 'construction', 30); }
  }
  if (K.bossRoom(id) === p.st.room) K.bossMenu(p, id);
  else { K.menu(p, [...F.options(p, id), ['Goodbye.', () => out(p, `You say goodbye to ${n.n}.`)]], true); if (id === 'pete') out(p, C('d', '  (Or ask him anything about Bootstrap: ask <question>)'.replace('<', '&lt;').replace('>', '&gt;'))); }
}
function cmdPerks(p) {
  out(p, C('C', 'Friendship perks') + C('d', `   (friend at ${D.REL_AT[1]}, close friend at ${D.REL_AT[2]}; friends shows how close you are)`));
  for (const id of Object.keys(R.PERKS)) {
    const f = p.st.rel[id] ? Math.round(p.st.rel[id].f) : 0;
    out(p, `  ${C('w', D.NPCS[id].n)} ${C('d', `(${f})`)}`);
    for (const x of R.perkLines(p.st, id)) out(p, `    ${x.on ? C('G', '✓') : C('d', '·')} ${C(x.on ? 'w' : 'd', (x.lvl === R.FRIEND ? 'friend' : 'close').padEnd(7))} ${esc(x.t)}`);
  }
}
function cmdFriends(p) {
  const ids = Object.keys(p.st.rel).filter(id => D.NPCS[id]);
  if (!ids.length) { out(p, 'You don\'t know anyone yet. Talk to people: talk <name>.'.replace('<name>', '&lt;name&gt;')); return; }
  out(p, C('C', 'People you know') + C('d', '   (talk every 8 hours, one gift a day, one favor a day)'));
  for (const id of ids.sort((a, b) => p.st.rel[b].f - p.st.rel[a].f)) { let pk = R.perkLines(p.st, id).filter(x => x.on).map(x => x.t); if (id === 'dale' && pk.length > 1) pk = pk.slice(1); /* Dale's close rate replaces his friend rate */ out(p, `  ${C('w', D.NPCS[id].n.padEnd(22))} ${C('d', esc(M.roomName(D.NPCS[id].room).padEnd(24)))} ${D.REL_LABEL[relTier(p.st, id)].padEnd(13)} [${bar(p.st.rel[id].f / 100)}] ${C('w', String(Math.round(p.st.rel[id].f)).padStart(3))}${C('d', '/100')}  ${F.todayTag(p.st, id)}`); if (pk.length) out(p, C('G', `      perks: ${esc(pk.join('; '))}`)); }
  out(p, C('d', '  Friends (45) and close friends (75) get perks. perks lists them all.'));
  out(p, C('d', `  Gifts and favors reset at midnight (${W.TZ.split('/').pop().replace(/_/g, ' ')} time), in ${fmtT(W.secsToMidnight())}. Talking counts once every 8 hours per person.`));
}

// ---------- you ----------
function cmdStats(p) {
  const st = p.st, home = P.homeLot(st);
  out(p, C('C', esc(p.display)) + C('d', `   in Bootstrap for ${fmtT(now() - st.born)}`));
  out(p, `  Cash        ${$$(st.cash)}     Net worth ${$$(P.netWorth(p))}${st.taxOwed > .01 ? C('R', `     Taxes owed ${money(st.taxOwed)}`) : ''}`);
  out(p, `  Home        ${home ? C('w', rn(home.id)) : st.motel ? 'Route 9 Motel, room 4 ' + C('R', `($${R.motelRate(st)}/day)`) : C('d', 'nowhere (Willow Creek is free)')}`);
  out(p, `  Location    ${C('w', rn(st.room))}${M.areaOf(st.room) === 'county' ? C('d', ' (Pine County)') : ''}     Doing: ${C('w', st.travel ? (P.drivingNow(st) ? 'driving' : 'walking') : st.act ? D.JOBS[st.act].ing : 'nothing')}${st.pickup ? C('d', `     Vehicle: Sal's old pickup (${(st.gas || 0).toFixed(1)} of ${P.TANK} gallons of gas${st.parked ? '; parked, you\'re walking: drive on' : ''})`) : ''}`);
  out(p, `  Clean       ${P.isClean(st) ? C('G', `yes, for ${fmtT(st.clean - now())}`) : C('d', 'no')}`);
  { const pk = PT.perkLines(st); if (pk.length) out(p, `  Feeling     ${pk.join('; ')}`); }
  const lots = Object.values(G.world.lots).filter(l => l.owner === p.name);
  if (lots.length) { out(p, `  Property    ${lots.map(l => C('w', rn(l.id))).join(', ')}`); out(p, `              ${C('d', `worth ${money(lots.reduce((a, l) => a + P.propertyValue(l), 0))}; tax ${money(lots.reduce((a, l) => a + P.taxPerDay(l), 0))} a day (0.5% of value)`)}`); }
  const tt = K.titles(st); if (tt.length) out(p, `  Titles      ${tt.map(t => C('Y', t)).join(', ')}`);
  out(p, `  Lifetime    ${money(st.stats.earned)} from work${st.stats.sales ? `, ${money(st.stats.sales)} from business` : ''}${st.stats.rent ? `, ${money(st.stats.rent)} in rent` : ''}, ${st.stats.shifts} shifts worked, ${st.stats.built} built, ${money(st.stats.taxes)} paid in taxes`);
}
function cmdSkills(p) {
  out(p, C('C', 'Skills'));
  for (const sk of D.SKILLS) { const s = p.st.skills[sk] || { l: 1, x: 0 }; out(p, `  ${sk.padEnd(13)} ${C('Y', ('level ' + s.l).padEnd(9))} [${bar(s.x / D.xpNeed(s.l))}]  ${C('d', D.SKILL_INFO[sk])}`); }
}
function cmdInventory(p) {
  const st = p.st, inv = Object.entries(st.inv);
  out(p, C('C', 'Your backpack'));
  out(p, `  Cash   ${$$(st.cash)}`);
  out(p, `  Goods  ${inv.length ? inv.map(([k, n]) => `${n} ${D.itemName(k)}`).join(', ') : C('d', 'nothing but a toothbrush and a paperback with no cover')}`);
  describeOutfit(p);
}

// ---------- other players ----------
function findOnline(w) { w = norm(w); if (!w) return null; const all = online(); return all.find(x => x.name === w) || all.find(x => x.name.startsWith(w)) || null; }
function cmdWho(p) {
  const list = online();
  out(p, C('C', `Online now (${list.length})`));
  for (const x of list) out(p, `  ${C(x === p ? 'Y' : 'G', esc(x.display.padEnd(16)))} ${C('w', rn(x.st.room).padEnd(30))} ${C('d', x.st.travel ? 'walking' : x.st.act ? D.JOBS[x.st.act].ing : 'idle')}`);
  out(p, C('d', lt('  tell <name> <message> to talk privately; shout <message> to talk to everyone.')));
}
function cmdTop(p) {
  const rows = [...G.players.values()].map(x => [x, P.netWorth(x)]).sort((a, b) => b[1] - a[1]).slice(0, 15);
  out(p, C('C', 'Wealthiest people in Bootstrap'));
  rows.forEach(([x, nw], i) => out(p, `  ${String(i + 1).padStart(2)}. ${C(x === p ? 'Y' : 'w', esc(x.display.padEnd(16)))} ${money(nw).padStart(12)}${x.conn ? C('G', '  online') : ''}`));
}
function cmdSend(p, rest) {
  const [who, amt] = rest, t = findOnline(who), n = Math.round(parseFloat(String(amt || '').replace(/[$,]/g, '')) * 100) / 100;
  if (!who || !amt) { out(p, lt('Usage: send <player> <amount>   (they need to be here with you)')); return; }
  if (!t) { out(p, `No one called "${esc(who)}" is online. (who)`); return; }
  if (t === p) { out(p, 'You move money from one pocket to the other. Thrilling.'); return; }
  if (t.st.room !== p.st.room) { out(p, `${esc(t.display)} isn't here. You have to hand cash over in person.`); return; }
  if (!(n > 0)) { out(p, 'Send how much?'); return; }
  if (p.st.cash < n) { out(p, C('y', `You don't have ${money(n)}.`)); return; }
  p.st.cash -= n; t.st.cash += n; p.dirty = t.dirty = true;
  out(p, `You hand ${$$(n)} to ${C('G', esc(t.display))}.`); out(t, `${C('G', esc(p.display))} hands you ${$$(n)}.`);
}

// help: the ten things you need first, and topics for the rest (help building, help money, ...).
const HELP_TOPICS = { around: 'Getting around', money: 'Work and money', building: 'Building', owners: 'Landlords and owners', townsfolk: 'Townsfolk and jobs', you: 'You', players: 'Other players' };
function cmdHelp(p, args) {
  const want = norm(args), topic = Object.keys(HELP_TOPICS).find(k => want && (k.startsWith(want) || norm(HELP_TOPICS[k]).includes(want)));
  if (!topic) {
    const E = (c, d) => out(p, `  ${A(c.split(' <')[0].split(' /')[0] + (c.includes('<') ? ' ' : ''), esc(c), 'w', c.includes('<'))}${' '.repeat(Math.max(1, 22 - c.length))}${d}`);
    out(p, C('Y', '=== Bootstrap ===') + C('d', '   the essentials'));
    E('look', 'where you are, who\'s here, what you could do'); E('map', 'the town map (map county: Pine County, up Highway 9)'); E('street', 'the block you\'re on, every building drawn'); E('goto <place>', 'walk anywhere: goto diner, goto creek');
    E('jobs', 'every job and what it pays'); E('stop', 'stop working or walking'); E('talk <name>', 'chat with people; get to know them');
    E('inventory', 'your backpack'); E('stats', 'your money and progress'); E('goals', 'ideas for what to do, with small rewards'); E('shop', 'what\'s for sale where you are'); E('ask <question>', 'Old Pete answers questions about the game');
    out(p, C('d', '  More: ') + Object.entries(HELP_TOPICS).map(([k, t]) => A('help ' + k, 'help ' + k)).join(C('d', ' · ')));
    out(p, C('d', '  Shortcuts: most commands work from their first few letters (blue, inv, fri). The town keeps running while you\'re away; jobs keep going for up to 36 hours.'));
    return;
  }
  const L = (c, d) => { if (secName === HELP_TOPICS[topic]) out(p, `  ${C('w', esc(c))}${' '.repeat(Math.max(1, 26 - c.length))}${d}`); };
  let secName = '';
  const head = t => { secName = t; if (t === HELP_TOPICS[topic]) out(p, C('C', t)); };
  out(p, C('Y', '=== Bootstrap: ' + HELP_TOPICS[topic].toLowerCase() + ' ==='));
  head('Getting around');
  L('look (l)', 'describe where you are'); L('look <thing>', 'look closer at something or someone'); L('n s e w', 'walk along the streets');
  L('enter <place> / out', 'go into a building or lot, or back outside'); L('goto <place>', 'walk anywhere, even to a person'); L('map', 'the map you\'re on; map county or map town shows the other one'); L('street [name]', 'a close-up of the block you\'re on, drawn building by building (street main: the whole street)'); L('buy pickup', 'at Sal\'s: drive everywhere, 5 seconds a block instead of 10, and Pine County in 20 seconds instead of 2 minutes'); L('fill up / gauge', 'gas for your pickup at Sal\'s ($2.50 a gallon), or check how much is left'); L('drive on / drive off', 'use the pickup for trips, or leave it parked and walk (park works too)');
  head('Work and money');
  L('jobs', 'every job in town and what it pays'); L('<job name>', 'start working (it keeps going while you\'re away)'); L('stop', 'stop working or walking');
  L('shop / buy / sell', 'Finch\'s, plus Rosie\'s counter and Sal\'s shelf'); L('menu / buy <item>', 'what a player\'s café, bar, shop or theater sells'); L('eat / drink', 'a meal (well fed: +10% pay for 4h) or a drink or show (relaxed: +10% XP)'); L('buy a round', 'drinks for everyone in the room, the staff and the regulars'); L('tip <name> <$>', 'tip whoever\'s working'); L('forage', 'look for wildflowers, berries and old finds at the creek');
  L('carve / smoke / bake', 'make gifts at home: carvings, smoked trout, berry pie'); L('saw', 'saw logs into boards: 2 a log at home, 3 on a sawmill\'s bandsaw'); L('rent room / checkout', 'the Route 9 Motel'); L('shower', 'get clean (the motel, or your own place)'); L('appearance', 'change your hair, skin and clothing color (at the motel, or a home you own)');
  head('Building');
  L('lots / buy lot <n>', 'the plat map, and buying a lot (Town Hall)'); L('buy lot <n> mortgage', '20% down, the bank lends the rest'); L('blueprints', 'what you can build and what it takes');
  L('build <blueprint>', 'start building on your lot; build keeps going'); L('contractors / contract <yard>', 'hire a building crew for your site'); L('allow / unallow <player>', 'let a friend help build your site, for free');
  L('rate <$>', 'what your Contractor\'s Yard charges per unit of work'); L('rename <name>', 'name a building you own'); L('demolish', 'tear down your building or site (asks first)'); L('home / movein', 'go home, or move into a building you own');
  L('town', 'how Bootstrap is doing'); L('roads / roadwork', 'new roads the town is building; volunteer to help');
  L('propose / vote <name>', 'name a new street'); L('bulletin / pin <msg>', 'read the Town Hall board, or pin a card to it');
  head('Landlords and owners');
  L('list room <rent> / unlist', 'rent out spare rooms in your home (per day)'); L('apps', 'applications for your rooms and jobs');
  L('approve <n> / reject <n>', 'answer an application'); L('tenants / evict <name>', 'who rents from you');
  L('post job <wage> [n]', 'hire at your business (per hour)'); L('unpost', 'stop hiring'); L('staff / fire <name>', 'who works for you');
  L('work', 'run your own business, or work at your employer\'s'); L('biz', 'how your businesses are doing');
  L('stock / order <n>', 'your stockroom (unloads supplies you carry in), or order more'); L('suppliers', 'who in town makes supplies, and their prices');
  L('wholesale <$> / take <n>', 'your farm, workshop, brewery or logging camp: its price, or carry goods out'); L('ship on / off', 'your farm or logging camp: truck what piles up past 100 out of state, or keep it all for town buyers'); L('price low|normal|high', 'what your shop, café, bar or theater charges (producers use wholesale)'); L('upgrade', 'room for one more worker: buy materials, then build it or hire a yard (contract <yard>)'); L('menu add <name> <$>', 'your menu for players: add, price, remove, reset'); L('advertise / upgrade', 'a day of ads, or room for one more worker');
  L('promote / raise <name>', 'move staff up (Senior, Lead), or set their pay'); L('offer <name> <wage>', 'hire a townsperson away from someone else'); L('match <name>', 'take their counteroffer');
  L('manager <name> / rules', 'a staff member who answers applications for you'); L('invite / uninvite <player>', 'let a player into your home');
  head('Townsfolk and jobs');
  L('residents', 'everyone who has moved to town'); L('board', 'player businesses that are hiring'); L('apply <business>', 'apply for a job there');
  L('resign', 'quit your job at a player business'); L('notices', 'what happened while you were away'); L('knock <place>', 'knock on a private home');
  head('You');
  L('stats (sc)', 'your money, home and progress'); L('ask <question>', 'ask Old Pete anything about how Bootstrap works'); L('suggest <category> <idea>', 'send an idea to whoever runs the town'); L('time', 'the time in town, and when things reset'); L('bank / deposit / withdraw', 'your savings at Bootstrap Savings & Loan'); L('borrow / repay', 'loans against your property (paid back daily)'); L('goals', 'ideas for what to do next, with small rewards'); L('skills', 'what you\'re good at'); L('i / inventory', 'what\'s in your backpack');
  L('wardrobe / wear / remove', 'your clothes'); L('talk <name> / friends', 'the people of Bootstrap');
  L('give <item> to <name>', 'a gift (one a day each), or a favor they asked for'); L('perks', 'what friendship with each person gets you');
  L('career / promotion', 'your job titles, and asking your boss to move up'); L('password', 'change your password');
  head('Other players');
  L('who', 'everyone online'); L('say / emote', 'talk or act for the room'); L('tell <player> <msg>', 'a private message');
  L('give <n> <item> to <player>', 'hand someone something (you both have to be here)'); L('sell <n> <item> to <player> for <$>', 'a safe trade: they accept or decline');
  L('shout <msg>', 'talk to the whole town'); L('sound on / off', 'a soft ping for tells and notices'); L('send <player> <amount>', 'hand cash to someone here'); L('top', 'the wealthiest people in town'); L('logout', 'log out on this device');
  out(p, C('d', '  Other topics: ') + Object.entries(HELP_TOPICS).filter(([k]) => k !== topic).map(([k]) => A('help ' + k, k)).join(C('d', ' · ')));
}

// ---------- the command line ----------
const VERBS = ['look', 'help', 'map', 'street', 'fill', 'gauge', 'refuel', 'drive', 'park', 'appearance', 'goto', 'enter', 'out', 'jobs', 'stop', 'shop', 'buy', 'sell', 'rent', 'checkout', 'shower', 'lots', 'blueprints', 'build', 'rename', 'demolish', 'menu', 'eat', 'drink', 'tip', 'round', 'home', 'movein', 'town',
  'stats', 'skills', 'inventory', 'wardrobe', 'wear', 'remove', 'talk', 'friends', 'perks', 'give', 'bank', 'deposit', 'withdraw', 'borrow', 'repay', 'rates', 'stock', 'order', 'allow', 'unallow', 'roads', 'propose', 'vote', 'suppliers', 'wholesale', 'ship', 'take', 'contract', 'contractors', 'rate', 'price', 'advertise', 'upgrade', 'promote', 'raise', 'offer', 'match', 'manager', 'rules', 'goals', 'bulletin', 'pin', 'unpin', 'sound', 'career', 'promotion', 'who', 'say', 'emote', 'tell', 'shout', 'send', 'top', 'logout', 'north', 'south', 'east', 'west', 'residents', 'list', 'unlist', 'apps', 'approve', 'reject', 'tenants', 'evict',
  'post', 'unpost', 'staff', 'fire', 'board', 'apply', 'resign', 'time', 'suggest', 'ask', 'biz', 'notices', 'invite', 'uninvite', 'knock', ...Object.keys(D.JOBS)];

// Shortened commands. First the hand-picked ones, then any start of a command ("blue", "inv", "fri").
// Words the game already understands (every case label below) are never rewritten.
const SHORT = { bp: 'blueprints', blue: 'blueprints', inv: 'inventory', st: 'stats', sk: 'skills', fr: 'friends', res: 'residents', ten: 'tenants',
  bul: 'bulletin', wd: 'wardrobe', not: 'notices', gl: 'goals', car: 'career', bz: 'biz', sh: 'shop', tw: 'town', mp: 'map', pk: 'perks', jb: 'jobs',
  ap: 'apps', app: 'apps', bd: 'board', rl: 'rules', mg: 'manager', adv: 'advertise', up: 'upgrade', pr: 'price', fav: 'friends' };
const KNOWN = new Set([...require('fs').readFileSync(__filename, 'utf8').matchAll(/case '([a-z?]+)'/g)].map(m => m[1]));
const PREFER = ['look', 'inventory', 'stats', 'skills', 'shop', 'buy', 'sell', 'talk', 'goto', 'map', 'jobs', 'work', 'build', 'blueprints', 'friends', 'give',
  'help', 'home', 'town', 'lots', 'residents', 'tenants', 'staff', 'biz', 'apps', 'approve', 'reject', 'notices', 'goals', 'bulletin', 'career', 'perks',
  'wardrobe', 'wear', 'remove', 'who', 'say', 'tell', 'shout', 'stop', 'shower', 'rent', 'checkout', 'enter', 'out'];
// Commands that look like a typo of what was typed (up to 2 letters off, closest first).
function editDist(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1), i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1] ? d[i - 2][j - 2] + 1 : 99);
  return d[a.length][b.length];
}
function suggest(w) {
  if (w.length < 2) return [];
  const max = w.length <= 4 ? 1 : 2;
  return [...new Set(VERBS)].map(v => [v, editDist(w, v)]).filter(([, d]) => d <= max).sort((a, b) => a[1] - b[1]).slice(0, 3).map(([v]) => v);
}
function expand(verb) {
  if (KNOWN.has(verb) || D.JOBS[verb] || D.JOB_ALIAS[verb]) return verb;
  if (SHORT[verb]) return SHORT[verb];
  if (verb.length < 2) return verb;
  const hits = VERBS.filter(v => v.startsWith(verb));
  if (!hits.length) return verb;
  hits.sort((a, b) => (PREFER.indexOf(a) + 1 || 999) - (PREFER.indexOf(b) + 1 || 999));
  return hits[0];
}
// After a command that changes what an open 3D panel shows (approve, fire, wear...), quietly rebuild the panel.
const REFRESH = { apps: [/^(approve|accept|hire|reject|deny|decline)$/, 'apps'], staff: [/^(fire|raise|pay|wage|promote|manager|managers)$/, 'staff'], tenants: [/^(evict|unlist)$/, 'tenants'],
  wardrobe: [/^(wear|don|remove|doff|unwear)$/, 'wardrobe'], menu: [/^(menu|buy|purchase|eat|drink)$/, 'menu'], board: [/^(apply|resign|quitjob)$/, 'board'],
  roads: [/^(propose|vote)$/, 'roads'], contractors: [/^contract$/, 'contractors'], bulletin: [/^(pin|unpin)$/, 'bulletin'], suppliers: [/^(order|phone)$/, 'suppliers'] };
function run(p, line) {
  run1(p, line);
  const k = p.threed && p.srvPanel, rf = k && REFRESH[k], v = expand(String(line).trim().split(/\s+/)[0].toLowerCase());
  if (rf && rf[0].test(v) && (v !== 'menu' || /\s/.test(String(line).trim()))) { p.mute = true; try { run1(p, rf[1]); } finally { p.mute = false; } }
}
function run1(p, line) {
  const raw = String(line).slice(0, 300), trimmed = raw.trim();
  if (!trimmed) return;
  out(p, C('echo', '> ' + esc(trimmed)));
  if (/^\d+$/.test(trimmed)) return K.pickOption(p, +trimmed);
  const [v0, ...rest] = trimmed.split(/\s+/), args = rest.join(' ');
  let verb = expand(v0.toLowerCase());
  const dirs = { n: 'n', north: 'n', s: 's', south: 's', e: 'e', east: 'e', w: 'w', west: 'w' };
  if (dirs[verb] && !args) return move(p, dirs[verb]);
  if ((verb === 'go' || verb === 'walk') && dirs[args.toLowerCase()]) return move(p, dirs[args.toLowerCase()]);
  if (D.JOB_ALIAS[verb] && !args) verb = D.JOB_ALIAS[verb];
  if (verb === 'oddjobs' && p.st.room === 'townhall') verb = 'repairs';
  if (D.JOBS[verb] && verb !== 'build') return startJob(p, verb);
  const me = esc(p.display);
  switch (verb) {
    case 'look': case 'l': case 'examine': case 'x': return args ? lookAt(p, args.replace(/^at\s+/i, '')) : look(p);
    case 'help': case '?': case 'commands': return cmdHelp(p, args);
    case 'map': if (/^(street|here|block)$/i.test(String(args).trim())) return require('./street').cmdStreet(p, ''); return cmdMap(p, args);
    case 'street': case 'streetview': case 'view': case 'block': return require('./street').cmdStreet(p, args);
    case 'threedee': return require('./threed').cmd(p, args); // secret: the 3D view (not in help or tab completion)
    case 'goto': case 'go': case 'walk': case 'travel': case 'visit': return cmdGoto(p, args);
    case 'enter': case 'in': case 'inside': return cmdEnter(p, args);
    case 'out': case 'leave': case 'exit': case 'outside': return cmdOut(p);
    case 'where': return out(p, `You're at ${C('w', rn(p.st.room))}.`);
    case 'jobs': case 'acts': return cmdJobs(p);
    case 'stop': case 'quit': return cmdStop(p);
    case 'shop': case 'store': return cmdShop(p);
    case 'menu': return PT.cmdMenu(p, args);
    case 'eat': return PT.cmdEat(p, args, false);
    case 'drink': return PT.cmdEat(p, args, true);
    case 'tip': return PT.cmdTip(p, args);
    case 'round': return PT.cmdRound(p);
    case 'list': return /^room/i.test(args) || /^\$?\d/.test(args) ? X.cmdListRoom(p, args) : M.lot(p.st.room) ? X.cmdListRoom(p, args) : cmdShop(p);
    case 'unlist': return X.cmdUnlist(p);
    case 'residents': case 'townsfolk': case 'people': return X.cmdResidents(p);
    case 'apps': case 'applications': return X.cmdApps(p);
    case 'approve': case 'accept': case 'hire': if (verb === 'accept' && !args.trim() && require('./trade').accept(p)) return; return X.cmdApprove(p, args); // a trade offer to you comes first
    case 'reject': case 'deny': case 'decline': if (verb === 'decline' && !args.trim() && require('./trade').decline(p)) return; return X.cmdReject(p, args);
    case 'tenants': return X.cmdTenants(p);
    case 'evict': return X.cmdEvict(p, args);
    case 'post': return X.cmdPost(p, args);
    case 'unpost': return X.cmdUnpost(p);
    case 'staff': case 'employees': return X.cmdStaff(p);
    case 'fire': return X.cmdFire(p, args);
    case 'board': case 'jobboard': return X.cmdBoard(p);
    case 'apply': return X.cmdApply(p, args.replace(/^(for|to|at)\s+/i, '').replace(/^(a )?job (at )?/i, ''));
    case 'resign': case 'quitjob': return X.cmdResign(p);
    case 'biz': case 'business': case 'businesses': return X.cmdBiz(p);
    case 'notices': case 'notes': case 'mail': return X.cmdNotices(p);
    case 'invite': return X.cmdInvite(p, args, true);
    case 'uninvite': return X.cmdInvite(p, args, false);
    case 'knock': return X.cmdKnock(p, args.replace(/^(on)\s+/i, ''));
    case 'work': return startJob(p, 'work');
    case 'buy': case 'purchase': return cmdBuy(p, args);
    case 'fill': case 'fillup': case 'refuel': case 'refill': return cmdFill(p);
    case 'drive': case 'driving': case 'truck': case 'pickup': return cmdDrive(p, args);
    case 'park': return cmdDrive(p, 'off');
    case 'gauge': case 'tank': case 'fuel': return cmdFill(p, true); // (gas on its own is the pumping-gas job at Sal's)
    case 'sell': if (require('./trade').sell(p, args)) return; return cmdSell(p, args);
    case 'rent': return /lot|house|cabin/i.test(args) ? out(p, 'Renting player buildings comes soon. For now: rent room at the motel.') : cmdRentRoom(p);
    case 'checkout': case 'check': return cmdCheckout(p);
    case 'shower': case 'wash': case 'bathe': return cmdShower(p);
    case 'appearance': case 'mirror': case 'customize': case 'customise': case 'haircut': case 'dye': return require('./looks').cmdAppearance(p, verb === 'haircut' ? 'hair ' + args : verb === 'dye' ? 'hairc ' + args : args);
    case 'lots': case 'plat': case 'deeds': return cmdLots(p);
    case 'blueprints': case 'blueprint': case 'plans': return cmdBlueprints(p);
    case 'build': case 'construct': return cmdBuild(p, args);
    case 'rename': case 'name': return cmdRename(p, args);
    case 'home': return cmdHome(p);
    case 'movein': return cmdMoveIn(p);
    case 'demolish': case 'teardown': case 'bulldoze': return cmdDemolish(p, args);
    case 'town': case 'census': return cmdTown(p);
    case 'stats': case 'score': case 'sc': case 'st': case 'me': return cmdStats(p);
    case 'skills': case 'sk': return cmdSkills(p);
    case 'i': case 'inv': case 'inventory': case 'backpack': case 'pack': return cmdInventory(p);
    case 'wardrobe': case 'clothes': return cmdWardrobe(p);
    case 'wear': case 'don': return cmdWear(p, args);
    case 'remove': case 'doff': case 'unwear': return cmdRemove(p, args);
    case 'promotion': return K.cmdPromotion(p);
    case 'promote': return args.trim() ? MG.cmdPromote(p, args) : K.cmdPromotion(p); // promote <name> is for your staff; promote alone asks your boss
    case 'raise': return args.trim() ? MG.cmdRaise(p, args) : K.cmdPromotion(p);
    case 'career': case 'careers': case 'title': return K.cmdCareer(p);
    case 'talk': case 'chat': case 'ask': case 'greet': {
      if (/promot|raise/i.test(args)) return K.cmdPromotion(p);
      const tm = args.match(/^(.*?)\s+(\d+)$/); // talk sal 2: talk, then pick option 2
      cmdTalk(p, (tm ? tm[1] : args).replace(/^(to|with)\s+/i, ''));
      if (tm && p.dlg) K.pickOption(p, +tm[2]);
      return;
    }
    case 'time': case 'clock': case 'date': return cmdTime(p);
    case 'friends': return cmdFriends(p);
    case 'roads': case 'road': return require('./roads').cmdRoads(p);
    case 'propose': return require('./roads').cmdPropose(p, args);
    case 'vote': return require('./roads').cmdVote(p, args);
    case 'bank': case 'balance': case 'account': return require('./bank').cmdBank(p);
    case 'deposit': if (p.st.room !== 'bank' && require('./supply').cmdDeposit(p, args)) return; return require('./bank').cmdDeposit(p, args); // goods into a business here, or cash at the bank
    case 'withdraw': return require('./bank').cmdWithdraw(p, args);
    case 'borrow': case 'loan': return require('./bank').cmdBorrow(p, args);
    case 'repay': return require('./bank').cmdRepay(p, args);
    case 'rates': return require('./bank').cmdRates(p, args);
    case 'stock': case 'stockroom': case 'supplies': return require('./supply').cmdStock(p);
    case 'order': case 'phone': return require('./supply').cmdOrder(p, args);
    case 'suppliers': case 'supplier': return require('./supply').cmdSuppliers(p);
    case 'wholesale': return require('./supply').cmdWholesale(p, args);
    case 'ship': return require('./supply').cmdShip(p, args);
    case 'take': return require('./supply').cmdTake(p, args);
    case 'restock': case 'unload': return require('./supply').cmdRestock(p);
    case 'rate': return require('./contract').cmdRate(p, args);
    case 'contract': return require('./contract').cmdContract(p, args);
    case 'allow': return require('./contract').cmdAllow(p, args, true);
    case 'unallow': case 'disallow': return require('./contract').cmdAllow(p, args, false);
    case 'contractors': case 'contractor': return require('./contract').cmdContractors(p);
    case 'price': case 'prices': return MG.cmdPrice(p, args);
    case 'advertise': case 'ad': case 'ads': return MG.cmdAdvertise(p);
    case 'upgrade': case 'expand': return MG.cmdUpgrade(p);
    case 'pay': case 'wage': return MG.cmdRaise(p, args);
    case 'offer': case 'poach': return MG.cmdOffer(p, args);
    case 'manager': case 'managers': return MG.cmdManager(p, args);
    case 'match': return MG.cmdMatch(p, args);
    case 'rules': return MG.cmdRules(p, args);
    case 'goals': case 'goal': case 'todo': return GL.cmdGoals(p);
    case 'bulletin': case 'notes': case 'corkboard': return BB.cmdBulletin(p);
    case 'pin': return BB.cmdPin(p, args);
    case 'unpin': return BB.cmdUnpin(p);
    case 'perks': case 'benefits': return cmdPerks(p);
    case 'who': case 'players': return cmdWho(p);
    case 'top': case 'richest': case 'leaderboard': return cmdTop(p);
    case 'say': case "'": if (!args) return out(p, 'Say what?'); out(p, `You say, "${esc(args)}"`); return toRoom(p.st.room, p, `${C('G', me)} says, "${esc(args)}"`);
    case 'emote': case ':': if (!args) return out(p, 'Emote what?'); out(p, `${C('G', me)} ${esc(args)}`); return toRoom(p.st.room, p, `${C('G', me)} ${esc(args)}`);
    case 'shout': case 'yell': case 'ooc': if (!args) return out(p, 'Shout what?'); { const t = `${C('C', '[town]')} ${C('G', me)}: ${esc(args)}`; out(p, t); return toAll(t, p); }
    case 'tell': case 'whisper': case 'msg': case 'dm': {
      const [who, ...words] = rest, msg = words.join(' '), t = findOnline(who);
      if (!who || !msg) return out(p, lt('Usage: tell <player> <message>'));
      if (!t) return out(p, `No one called "${esc(who)}" is online. (who)`);
      if (t === p) return out(p, 'You mutter to yourself.');
      out(p, `You tell ${C('G', esc(t.display))}, "${esc(msg)}"`); out(t, `${C('G', me)} tells you, "${esc(msg)}"`); return require('./state').alert(t);
    }
    case 'give': case 'gift': case 'offer': {
      if (require('./trade').give(p, args)) return; if (F.cmdGive(p, args)) return;
      const gm = args.match(/^(.*?)\s+to\s+(\S+)\s*$/i);
      if (gm) {
        const t = findOnline(gm[2]);
        if (t && t.st.room === p.st.room && /^\$?[\d,.]+$/.test(gm[1].trim())) return cmdSend(p, [gm[2], gm[1]]);
        out(p, t ? `${esc(t.display)} isn't here. You have to hand things over in person.` : `There's nobody called "${esc(gm[2])}" here to give that to. ${C('d', 'You can give gifts to the folks who run things in town (Sal, Rosie, Mabel, Pete...) and to other players standing with you.')}`); return;
      }
      return verb === 'give' ? cmdSend(p, rest) : out(p, lt('Give what to whom? (give <item> to <name>)'));
    }
    case 'send': case 'wire': return cmdSend(p, rest);
    case 'clear': case 'cls': return send(p, { t: 'clear' });
    case 'save': return out(p, C('g', 'Your progress saves on its own.'));
    case 'sound': case 'sounds': return out(p, 'Sound is a setting in your browser. Refresh the page, then try sound on again.');
  }
  const near = suggest(v0.toLowerCase());
  if (near.length) { out(p, `There's no command "${esc(v0)}". Did you mean: ${near.map(v => C('w', v)).join(', ')}? ${C('d', '(help lists them all)')}`); return; }
  out(p, pick([`You try to ${esc(trimmed)}. A pickup truck honks at you.`, `"${esc(trimmed)}" isn't a thing people do in Bootstrap. Yet.`, `Old Pete would have an opinion about "${esc(trimmed)}".`]) + C('d', ' Try help to see what you can do.'));
}

function complete(p, v) {
  const parts = v.split(' ');
  if (parts.length === 1) { const m = VERBS.filter(x => x.startsWith(v.toLowerCase())); return m.length === 1 ? { v: m[0] + ' ' } : { list: m }; }
  const w = parts.slice(1).join(' ').toLowerCase(), cmd = parts[0].toLowerCase();
  const pool = ['goto', 'enter', 'go'].includes(cmd) ? [...M.openStreets().map(k => M.STREETS[k].n.toLowerCase()), ...Object.values(M.PLACES).map(s => s.short.split(' ')[0]), ...Object.values(G.world.lots).map(l => 'lot ' + l.n)]
    : cmd === 'talk' ? Object.values(D.NPCS).filter(n => n.room === p.st.room).map(n => n.n.toLowerCase())
    : ['tell', 'send'].includes(cmd) ? online().map(x => x.name)
    : cmd === 'wear' ? p.st.wardrobe.slice()
    : cmd === 'build' ? Object.keys(D.BLUEPRINTS)
    : [...Object.keys(D.GOODS), ...Object.keys(D.CLOTHES)];
  const m = pool.find(x => x.startsWith(w));
  return m ? { v: parts[0] + ' ' + m } : {};
}

function ui(p) {
  const st = p.st;
  const rate = st.act && !st.travel && D.JOBS[st.act].pay ? P.rateFor(st, st.act) : 0;
  const prompt = `[${money(st.cash)}${rate ? ' +' + money(rate) + '/hr' : ''}]: `;
  let status = ` ${p.display} | ${M.roomName(st.room)} | `;
  if (st.travel) { const tr = st.travel; let left = tr.left, from = tr.path[tr.i]; for (let i = tr.i + 1; i < tr.path.length; i++) { left += P.stepCost(from, tr.path[i], st); from = tr.path[i]; } status += `${P.drivingNow(st) ? 'driving' : 'walking'} to ${M.roomName(tr.to)} ${fmtT(left)}${P.drivingNow(st) ? ` · gas ${Math.round((st.gas || 0) / P.TANK * 100)}%` : ''}`; }
  else if (st.act) { const T = P.shiftTime(st, st.act); status += `${D.JOBS[st.act].ing} [${bar(st.prog / T)}] ${fmtT(T - st.prog)}`; }
  else status += st.resume ? `idle (back to ${D.JOBS[st.resume.act].ing} after midnight)` : 'idle';
  status += ` | ${W.clock()}`;
  return { prompt, status };
}

function arrive(p) {
  out(p, C('Y', ' ____              _       _                   '));
  out(p, C('Y', '| __ )  ___   ___ | |_ ___| |_ _ __ __ _ _ __  '));
  out(p, C('Y', "|  _ \\ / _ \\ / _ \\| __/ __| __| '__/ _` | '_ \\ "));
  out(p, C('Y', '| |_) | (_) | (_) | |_\\__ \\ |_| | | (_| | |_) |'));
  out(p, C('Y', '|____/ \\___/ \\___/ \\__|___/\\__|_|  \\__,_| .__/ '));
  out(p, C('Y', '                                        |_|    '));
  out(p, '');
  out(p, 'The trucker hasn\'t said a word in two hundred miles. Now he pulls onto the shoulder, air brakes hissing.');
  out(p, `"This is as far as I go," he says. You climb down with your backpack and ${$$(D.START_CASH)}. The truck pulls away, and the dust settles.`);
  out(p, `A faded sign: ${C('w', `WELCOME TO BOOTSTRAP, POP. ${W.population() - 1}`)}. Make that ${W.population()}. Beyond it, a gas station, a motel, and a main street that has seen better days.`);
  out(p, C('d', 'Things take real time here: start a job, close the page, and come back in an hour, or tomorrow.'));
  out(p, '');
  out(p, `A man in a grease-stained cap leans out of the garage across the road. ${C('Y', 'Sal')} says, "New in town? I could use somebody on the pumps. Or ask around, everybody needs a hand with something."`);
  out(p, C('d', '  Try: ') + ['enter sals', 'map', 'goals', 'help'].map(c => C('w', c)).join(C('d', ' · ')));
  out(p, '');
  look(p);
}

module.exports = { run, look, complete, ui, arrive, VERBS, startJob, wearItem: (p, k) => wear(p, k, true) };
