// New roads are built by the town's players. When Bootstrap grows a level, Mayor Briggs surveys where new blocks
// will go (the planned blocks in map.js with that lvl). Volunteers stand on the block next to the survey stakes and
// type roadwork; it runs like a job. A block that extends an existing street opens as soon as it's built. The first
// block of a brand-new street goes to a naming vote for a day (propose <name>, vote <name>), then opens with that name.
const { G, now, out, news, displayOf } = require('./state');
const { esc, C, lt, fmtT, cap } = require('./util');
const D = require('./data');

const NEED = 350, VOTE_FOR = 86400; // a brand-new volunteer, alone and without gloves, takes about 12 hours per block
const M = () => require('./map'), W = () => require('./world'), H = () => require('./people');
const roads = () => (G.world.roads = G.world.roads || {});
// The first block of a street nobody has built yet: it needs a name.
const isNewStreet = k => { const S = M().STREETS[k]; return !Object.entries(M().STREETS).some(([kk, o]) => kk !== k && o.st === S.st && open(kk)); };
const blockLabel = k => { const S = M().STREETS[k]; return isNewStreet(k) && !(G.world.streetNames || {})[S.st] ? `a new street (${S.no} block)` : `${S.n}, ${S.no} block`; };
// Is this planned block built and open?
const open = k => { const S = M().STREETS[k]; return !S.lvl || !!(roads()[k] && roads()[k].stage === 'done'); };

// The town just reached this level: survey its planned blocks.
function survey(level) {
  const found = [];
  for (const [k, S] of Object.entries(M().STREETS)) if ((S.lvl || 0) === level && !roads()[k]) { roads()[k] = { stage: 'building', prog: 0, need: NEED, since: now(), workers: {} }; found.push(k); }
  return found;
}
// The project you can work on from where you're standing: a planned block next to this one.
function projectFrom(room) {
  const g = M().graphOf(room);
  for (const [d, k] of Object.entries(g)) { const r = roads()[k]; if (r && r.stage === 'building') return { k, d }; }
  return null;
}
// A contractor's crew working the town's new road (contract.js). check: only say whether there's a road to work.
function crewWork(units, credit, check) {
  const k = Object.keys(roads()).find(x => roads()[x].stage === 'building'); if (!k) return false;
  if (check) return true;
  const r = roads()[k]; r.prog = Math.min(r.need, r.prog + units); r.workers[credit] = (r.workers[credit] || 0) + units;
  if (r.prog >= r.need) finishBuilding(k);
  return true;
}
// One shift of road work. Called from the job loop.
function work(p, units) {
  const pr = projectFrom(p.st.room); if (!pr) return null;
  const r = roads()[pr.k];
  r.prog = Math.min(r.need, r.prog + units); r.workers[p.name] = (r.workers[p.name] || 0) + units;
  if (r.prog >= r.need) finishBuilding(pr.k);
  return { pct: Math.floor(r.prog / r.need * 100), label: blockLabel(pr.k), done: r.stage !== 'building' };
}
function finishBuilding(k) {
  const r = roads()[k], S = M().STREETS[k];
  const crew = Object.keys(r.workers).map(displayOf);
  if (isNewStreet(k) && !(G.world.streetNames || {})[S.st]) {
    r.stage = 'naming'; r.voteEnds = now() + VOTE_FOR; r.proposals = {}; r.votes = {};
    news(`The new road off ${neighborName(k)} is built! Thanks to ${esc(crew.join(', ') || 'the volunteers')}. Now it needs a name: propose <name> and vote <name> in the next day. (roads)`.replace(/</g, '&lt;').replace(/>/g, '&gt;'));
    for (const p of G.players.values()) H().notice(p.name, `The new road off ${neighborName(k)} needs a name. propose <name>, or vote for one (roads shows them). Voting ends in ${fmtT(VOTE_FOR)}.`.replace(/</g, '&lt;').replace(/>/g, '&gt;'));
  } else openRoad(k, crew);
}
const neighborName = k => { const g = M().graphOf(k), a = Object.values(g).find(x => open(x)); return a ? M().blockName(a) : 'town'; };
function openRoad(k, crew) {
  const r = roads()[k], S = M().STREETS[k];
  r.stage = 'done'; r.opened = now();
  W().zoneLots(G.world);
  const lots = M().LOTS.filter(l => l.street === k).length;
  W().townLog(`${S.n}, ${S.no} block opened.`);
  news(`${C('w', S.n + ', ' + S.no + ' block')} is open${crew && crew.length ? `, built by ${esc(crew.join(', '))}` : ''}! ${lots ? `${lots} new lot${lots > 1 ? 's' : ''} for sale at Town Hall.` : ''}`);
}
// Once a minute: close naming votes that have run out.
function step() {
  for (const [k, r] of Object.entries(roads())) if (r.stage === 'naming' && now() >= r.voteEnds) {
    const S = M().STREETS[k], tally = {};
    for (const n of Object.values(r.votes)) tally[n] = (tally[n] || 0) + 1;
    const order = Object.values(r.proposals).sort((a, b) => (tally[b.name] || 0) - (tally[a.name] || 0) || a.t - b.t);
    const name = order.length ? order[0].name : M().STREET_INFO[S.st].n;
    G.world.streetNames = G.world.streetNames || {}; G.world.streetNames[S.st] = name;
    M().applyNames();
    news(`The votes are in: the new road is ${C('w', name)}${order.length ? ` (${tally[name] || 0} vote${(tally[name] || 0) === 1 ? '' : 's'}, proposed by ${esc(displayOf(order[0].by))})` : ', the mayor\'s pick, since nobody proposed a name'}.`);
    openRoad(k, Object.keys(r.workers).map(displayOf));
  }
}
// Street names: letters, spaces and apostrophes; a road type on the end if they left it off.
function cleanName(raw) {
  let n = String(raw).replace(/[^A-Za-z' ]/g, '').replace(/\s+/g, ' ').trim();
  if (n.length < 3 || n.length > 28) return null;
  n = n.split(' ').map(w => cap(w.toLowerCase())).join(' ');
  if (!/ (Street|Road|Avenue|Lane|Drive|Way|Boulevard|Court|Place|Trail|Row|Loop|Hill|Circle)$/.test(n)) n += ' Street';
  return n;
}

// ---------- commands ----------
// Where to stand to work on the road being built: { at, text } or null.
function standHint() {
  for (const [k, r] of Object.entries(roads())) {
    if (r.stage !== 'building') continue;
    const from = Object.entries(M().graphOf(k)).find(([, a]) => open(a)); if (!from) continue;
    const s = M().STREETS[from[1]];
    return { k, at: from[1], text: `${M().blockName(from[1])} (goto ${s.n.toLowerCase()} ${s.no})` };
  }
  return null;
}
// Who has worked a block, plus anyone working it right now (credit only lands at the end of each shift).
const onIt = (name, k) => { const x = G.players.get(name); return !!(x && x.st.act === 'roadwork' && (projectFrom(x.st.room) || {}).k === k); };
const crewOf = k => { const names = Object.keys(roads()[k].workers); for (const x of G.players.values()) if (!names.includes(x.name) && onIt(x.name, k)) names.push(x.name); return names; };
function cmdRoads(p) {
  const list = Object.entries(roads()).filter(([, r]) => r.stage !== 'done');
  out(p, C('C', 'New roads') + C('d', '   (built by volunteers: stand next to the survey stakes and type roadwork)'));
  if (!list.length) { const nx = W().nextLevel(); out(p, C('d', `  Nothing planned right now.${nx ? ` Mayor Briggs surveys new roads when Bootstrap becomes a ${nx[1]} (${nx[0]} people).` : ''}`)); require('./threed').panel(p, 'roads', 'New roads', 'Nothing planned right now.', []); return; }
  for (const [k, r] of list) {
    const from = Object.entries(M().graphOf(k)).find(([, a]) => open(a)), opp = { n: 'north', s: 'south', e: 'east', w: 'west' }, back = { n: 's', s: 'n', e: 'w', w: 'e' };
    const where = from ? `${opp[back[from[0]]]} of ${M().blockName(from[1])} (goto ${M().STREETS[from[1]].n.toLowerCase()} ${M().STREETS[from[1]].no})` : 'out past the edge of town';
    if (r.stage === 'building') out(p, `  ${C('w', blockLabel(k))}, ${where}: ${C('y', Math.floor(r.prog / r.need * 100) + '% built')}${crewOf(k).length ? C('d', ` (volunteers: ${crewOf(k).map(n => displayOf(n) + (onIt(n, k) ? ' (working now)' : '')).join(', ')})`) : ''}`);
    else {
      const tally = {}; for (const n of Object.values(r.votes)) tally[n] = (tally[n] || 0) + 1;
      out(p, `  ${C('w', 'A new road')} ${where}: ${C('Y', 'needs a name')} ${C('d', `(voting ends in ${fmtT(r.voteEnds - now())}; propose <name>, vote <name>)`.replace(/</g, '&lt;').replace(/>/g, '&gt;'))}`);
      const props = Object.values(r.proposals).sort((a, b) => (tally[b.name] || 0) - (tally[a.name] || 0));
      if (!props.length) out(p, C('d', '    No names yet. Propose one!'));
      props.forEach((x, i) => out(p, `    ${C('w', String(i + 1) + ')')} ${esc(x.name).padEnd(24)} ${tally[x.name] || 0} vote${(tally[x.name] || 0) === 1 ? '' : 's'}   ${C('d', 'proposed by ' + esc(displayOf(x.by)))}${r.votes[p.name] === x.name ? C('G', '  your vote') : ''}`));
    }
  }
  const pacts = [];
  for (const [k, r] of list) {
    const from = Object.entries(M().graphOf(k)).find(([, a]) => open(a));
    if (r.stage === 'building') { pacts.push([`${blockLabel(k)}: ${Math.floor(r.prog / r.need * 100)}% built`]); if (from) pacts.push(['Go help build it', `goto ${M().STREETS[from[1]].n.toLowerCase()} ${M().STREETS[from[1]].no}`]); continue; }
    const tally = {}; for (const n of Object.values(r.votes)) tally[n] = (tally[n] || 0) + 1;
    pacts.push(['A new road needs a name']);
    for (const x of Object.values(r.proposals)) pacts.push([`Vote: ${x.name} (${tally[x.name] || 0})${r.votes[p.name] === x.name ? ' · your vote' : ''}`, `vote ${x.name}`]);
    pacts.push(['Propose a name…', 'propose {}', 'What should the road be called? (like Maple Street)']);
  }
  require('./threed').panel(p, 'roads', 'New roads', list.length ? '' : 'Nothing planned right now.', pacts);
}
const naming = () => Object.entries(roads()).find(([, r]) => r.stage === 'naming');
function cmdPropose(p, args) {
  const nm = naming(); if (!nm) { const h = standHint(); out(p, h ? `The new road has to be built before it gets a name. It's ${Math.floor(roads()[h.k].prog / roads()[h.k].need * 100)}% done; volunteers work on it at ${h.text}. (roads)` : 'There\'s no new road waiting for a name right now. (roads)'); return; }
  const [, r] = nm, name = cleanName(args);
  if (!name) { out(p, lt('Propose what name? (propose <name>, like propose Maple Street; 3 to 28 letters)')); return; }
  if (Object.values(r.proposals).some(x => x.name === name && x.by !== p.name)) { out(p, `${name} is already proposed. Vote for it instead.`); return; }
  r.proposals[p.name] = { name, by: p.name, t: now() }; r.votes[p.name] = name; p.dirty = true;
  out(p, `You propose ${C('w', name)} (and vote for it). ${C('d', 'Tell people! Voting ends in ' + fmtT(r.voteEnds - now()) + '.')}`);
  news(`${esc(p.display)} proposes naming the new road ${C('w', name)}. (vote ${name.split(' ')[0].toLowerCase()})`);
}
function cmdVote(p, args) {
  const nm = naming(); if (!nm) { out(p, 'There\'s nothing to vote on right now. (roads)'); return; }
  const [, r] = nm, t = String(args).trim().toLowerCase(), props = Object.values(r.proposals);
  const pick = /^\d+$/.test(t) ? (() => { const tally = {}; for (const n of Object.values(r.votes)) tally[n] = (tally[n] || 0) + 1; return props.sort((a, b) => (tally[b.name] || 0) - (tally[a.name] || 0))[+t - 1]; })() : props.find(x => x.name.toLowerCase() === t || x.name.toLowerCase().startsWith(t));
  if (!pick) { out(p, `Vote for which name? ${C('d', '(roads lists them; or propose your own)')}`); return; }
  r.votes[p.name] = pick.name; p.dirty = true;
  out(p, `You vote for ${C('w', pick.name)}. ${C('d', `(voting ends in ${fmtT(r.voteEnds - now())})`)}`);
}
// A line for look on a street block next to survey stakes.
function lookLine(room) {
  const pr = projectFrom(room); if (!pr) return null;
  const r = roads()[pr.k], dir = { n: 'north', s: 'south', e: 'east', w: 'west' }[pr.d];
  return `Survey stakes run ${dir}: ${blockLabel(pr.k)} is planned, ${Math.floor(r.prog / r.need * 100)}% built. ${C('d', 'roadwork to volunteer; roads for the full list.')}`;
}

module.exports = { crewWork, standHint, survey, projectFrom, work, step, open, cmdRoads, cmdPropose, cmdVote, lookLine, cleanName, NEED };
void D;
