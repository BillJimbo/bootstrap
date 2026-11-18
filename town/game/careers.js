// Promotions at the NPC workplaces: Sal's, Rosie's, Finch's and Town Hall.
// To move up you need enough shifts there, the skill, a good relationship with the boss and one thing
// that boss cares about (boots, a home, a building of your own...). Then you have to ask, and pitch yourself.
const { G, now, out, news } = require('./state');
const { esc, C, pick, money, fmtT } = require('./util');
const D = require('./data');
const P = require('./player');
const W = require('./world');
const { relOf, addF } = require('./rel');
const F = require('./favors');

const ownsBuilding = p => Object.values(G.world.lots).some(l => l.building && l.building.owner === p.name);
const outer = st => !!(st.worn.outer && D.CLOTHES[st.worn.outer]);

// likes = the pitch this boss can't resist. value = a hint about it, dropped in conversation.
const CAREERS = {
  sals: { boss: 'sal', skill: 'mechanics', start: 'pumpgas', likes: 'skill', value: 'Your hands tell me everything I need to know. It\'s all skill, kid.', ranks: ['Gas Jockey',
    { t: 'Mechanic', ok: p => P.wearingBoots(p.st), no: 'Mechanics work under the cars all day. Boots, or no deal.' },
    { t: 'Head Mechanic', ok: p => P.wearing(p.st, 'work gloves'), no: 'I\'ve seen too many busted knuckles. The head mechanic wears gloves.' },
    { t: 'Garage Partner', ok: p => ownsBuilding(p), no: 'A partner has skin in this town. Put up a building of your own first.' }] },
  diner: { boss: 'rosie', skill: 'service', start: 'dishwash', likes: 'record', value: 'Around here, showing up every single shift is what counts, sugar.', ranks: ['Dishwasher',
    { t: 'Line Cook', ok: p => p.st.worn.feet && p.st.worn.feet !== 'old sneakers', no: 'I can\'t have you sliding around my grill in those flappy sneakers. Get real shoes.' },
    { t: 'Shift Lead', ok: p => !!P.homeLot(p.st) || p.st.motel, no: 'My shift lead opens at five in the morning. You need a real bed, not a creek bank.' },
    { t: 'Diner Manager', ok: p => outer(p.st), no: 'The manager greets every customer at the door. Something smarter than a t-shirt, hon. A jacket.' }] },
  store: { boss: 'mabel', skill: 'hustle', start: 'oddjobs', likes: 'friend', value: 'I only trust people I know. Took me twenty years to trust my own husband.', ranks: ['Stock Kid',
    { t: 'Clerk', ok: p => P.isClean(p.st), no: 'The clerk is the first thing customers see. Have a shower first.' },
    { t: 'Buyer', ok: p => P.lvl(p.st, 'fitness') >= 3, no: 'Buyers haul the deliveries off the truck. You need a stronger back. (fitness 3)' },
    { t: 'Assistant Manager', ok: p => !!P.homeLot(p.st), no: 'I need to know you\'re staying in Bootstrap. A place of your own, not a motel key.' }] },
  townhall: { boss: 'hattie', skill: 'construction', start: 'repairs', likes: 'bold', value: 'This town was built by people who asked for things. Loudly.', ranks: ['Handyman',
    { t: 'Town Carpenter', ok: p => P.wearing(p.st, 'work gloves'), no: 'Town carpenters wear gloves. Our insurance company insists, and so do I.' },
    { t: 'Building Inspector', ok: p => p.st.stats.built >= 1, no: 'How can you inspect buildings if you\'ve never built one? Put up something of your own.' },
    { t: 'Public Works Director', ok: () => W.population() >= 20, no: () => `Public works for a town of ${W.population()}? Grow Bootstrap to 20 people, then we'll talk.` }] },
};
const PITCHES = [['record', 'My record speaks for itself.'], ['skill', 'I\'ve gotten really good at this.'], ['friend', 'We\'ve always gotten along, haven\'t we?'], ['bold', 'Promote me, or I\'ll find a job that will.']];

const bossRoom = id => Object.keys(CAREERS).find(r => CAREERS[r].boss === id);
const job = (st, room) => st.careers[room] || (st.careers[room] = { sh: 0, r: 0, ask: 0 });
const titleOf = (room, r) => { const R = CAREERS[room].ranks[r]; return typeof R === 'string' ? R : R.t; };
const raise = (r) => Math.round((D.RANK_MULT[r] / D.RANK_MULT[r - 1] - 1) * 100);
const say = (p, id, text) => out(p, `${C('w', D.NPCS[id].n)} says, "${esc(text)}"`);

// What's missing for the next rank, in the boss's words. [] means ready; null means top rank.
function needs(p, room) {
  const c = CAREERS[room], j = job(p.st, room), n = j.r + 1, R = c.ranks[n];
  if (!R) return null;
  const miss = [];
  if (j.sh < D.RANK_SHIFTS[n]) miss.push(['shifts', `You've put in ${j.sh} shifts. I need to see more from you first.`]);
  if (P.lvl(p.st, c.skill) < D.RANK_SKILL[n]) miss.push(['skill', `Your ${c.skill} isn't there yet. Get better at the work.`]);
  if (relOf(p.st, c.boss).f < D.RANK_FRIEND[n]) miss.push(['friend', 'Honestly? I don\'t feel like I know you well enough yet.']);
  if (!R.ok(p)) miss.push(['gear', typeof R.no === 'function' ? R.no() : R.no]);
  return miss;
}

// ---------- dialogue menus (p.dlg lives in memory only; a number picks an option) ----------
// keep: the menu stays open after an answer (type another number), until you leave or talk to someone else.
function menu(p, opts, keep) {
  p.dlg = { opts, room: p.st.room, keep: !!keep };
  opts.forEach(([t], i) => out(p, `  ${require('./util').A(String(i + 1), `${i + 1}) ${esc(t)}`)}`));
  out(p, C('d', '  (type a number)'));
}
function pickOption(p, i) {
  const d = p.dlg;
  if (!d || d.room !== p.st.room) { p.dlg = null; out(p, `You're not talking to anyone. ${C('d', '(talk &lt;name&gt; first)')}`); return; }
  const o = d.opts[i - 1];
  if (!o) { out(p, `Pick a number from 1 to ${d.opts.length}.`); return; }
  p.dlg = null;
  out(p, C('d', `You: "${esc(o[0])}"`));
  o[1]();
  if (d.keep && !p.dlg) p.dlg = d; // still talking: another number picks again
}

function bossMenu(p, id) {
  const room = bossRoom(id), c = CAREERS[room], st = p.st, j = job(st, room), next = c.ranks[j.r + 1];
  if (st.room !== room) return;
  const back = () => bossMenu(p, id), opts = [];
  if (!j.sh) {
    opts.push(['Are you hiring?', () => {
      const b = P.blocker(p, c.start);
      say(p, id, b ? 'Always. But first:' : `Sure. Start whenever you like. Type ${c.start}.`);
      if (b) out(p, C('d', '  ' + b));
      out(p, C('d', `  Work enough shifts here and you can work your way up: ${c.ranks.map((_, r) => titleOf(room, r)).join(' → ')}.`));
    }]);
  } else {
    opts.push(['How am I doing?', () => {
      const miss = needs(p, room);
      if (!miss) say(p, id, pick(['You\'re running the place. What else is there?', 'Best hire I ever made. Don\'t let it go to your head.']));
      else if (!miss.length) say(p, id, 'Honestly? I think you\'re ready for more. Maybe you should ask me.');
      else {
        say(p, id, `You're a good ${titleOf(room, j.r).toLowerCase()}. ${miss[0][1]}`);
        for (const m of miss.slice(1)) say(p, id, `And: ${m[1]}`);
      }
      if (miss && Math.random() < .6) out(p, C('d', `  ${D.NPCS[id].n} adds, "When you do ask me, remember: ${esc(c.value)}"`));
      back();
    }]);
    if (next) opts.push(['I\'d like a promotion.', () => askPromo(p, id)]);
    if (next) opts.push(['What\'s the next step up?', () => {
      const here = Object.keys(D.JOBS).filter(a => D.JOBS[a].room === room && D.JOBS[a].pay), nowJ = here.filter(a => P.rankOk(p.st, a)), nj = here.find(a => D.JOBS[a].rank === j.r + 1);
      const cur = Math.max(0, ...nowJ.map(a => P.rateFor(p.st, a))), nxt = Math.max(0, ...(nj ? [nj] : nowJ).map(a => P.rateFor(p.st, a))) * D.RANK_MULT[j.r + 1] / D.RANK_MULT[j.r];
      say(p, id, `Next step up is ${next.t}. That pays about ${money(nxt)} an hour${nj ? ` ${D.JOBS[nj].ing}` : ''}, at your level. You make about ${money(cur)} now.`);
      back();
    }]);
  }
  opts.push(...F.options(p, id, back));
  opts.push(['Goodbye.', () => out(p, `You say goodbye to ${D.NPCS[id].n}.`)]);
  menu(p, opts, true);
}

function askPromo(p, id) {
  const room = bossRoom(id), c = CAREERS[room], j = job(p.st, room), next = c.ranks[j.r + 1];
  if (!next) { say(p, id, 'Promote you to what? My job? Not a chance.'); return; }
  if (now() < j.ask) { say(p, id, `We talked about this. Ask me again in ${fmtT(j.ask - now())}.`); return; }
  const miss = needs(p, room);
  if (miss.length) { say(p, id, `Not yet. ${miss[0][1]}`); return; }
  say(p, id, `The ${next.t} job? Alright. Convince me. Why you?`);
  menu(p, PITCHES.map(([k, t]) => [k === 'record' ? `${t} ${j.sh} shifts.` : t, () => pitch(p, id, k)]));
}

function pitch(p, id, k) {
  const room = bossRoom(id), c = CAREERS[room], st = p.st, j = job(st, room), nx = j.r + 1, nt = c.ranks[nx].t;
  let ch;
  if (k === c.likes) ch = 1;
  else if (k === 'record') ch = .3 + Math.min(.4, (j.sh / D.RANK_SHIFTS[nx] - 1) * .4);
  else if (k === 'skill') ch = .3 + Math.min(.4, (P.lvl(st, c.skill) - D.RANK_SKILL[nx]) * .08);
  else if (k === 'friend') ch = .3 + Math.min(.4, (relOf(st, c.boss).f - D.RANK_FRIEND[nx]) / 60);
  else ch = .15;
  if (Math.random() < ch) {
    j.r = nx; p.dirty = true;
    say(p, id, k === c.likes ? pick(['That\'s exactly what I wanted to hear.', 'Now that\'s the answer I was waiting for.']) : pick(['...You know what? Fine. You\'ve earned it.', 'I had my doubts. Not anymore.']));
    require('./state').alert(p);
    out(p, C('Y', `*** You've been promoted to ${nt}! Pay for every job at ${esc(D.NPCS[id].n)}'s place goes up ${raise(nx)}%. ***`));
    addF(p, id, 3);
    // If you were working the job you just outgrew, move straight to the new one.
    if (st.act && D.JOBS[st.act].room === room && !P.rankOk(st, st.act)) {
      const nj = Object.keys(D.JOBS).find(a => D.JOBS[a].room === room && P.rankOk(st, a));
      if (nj && !P.blocker(p, nj)) { st.act = nj; st.prog = 0; out(p, C('G', `You start ${D.JOBS[nj].ing}.`)); }
      else P.stopAct(p, C('d', `You stop ${D.JOBS[st.act].ing}.${nj ? ' ' + P.blocker(p, nj) : ''}`));
    }
    const newJob = Object.keys(D.JOBS).find(a => D.JOBS[a].room === room && D.JOBS[a].rank === nx);
    if (newJob && !st.act) out(p, C('d', `  You can work as a ${nt.toLowerCase()} now. Type ${newJob}.`));
    if (k === 'bold') {
      const b = Math.round(P.rateFor(st, c.start) * 2);
      P.earn(p, b); out(p, C('G', `${D.NPCS[id].n} likes your nerve and throws in a bonus. +${money(b)}`));
    }
    if (!c.ranks[nx + 1]) news(`${esc(p.display)} is now ${nt} under ${D.NPCS[id].n}.`);
    return;
  }
  j.ask = now() + (k === 'bold' ? 2 : 1) * 86400; p.dirty = true;
  addF(p, id, k === 'bold' ? -8 : -2);
  const why = { record: 'Lots of people show up. That doesn\'t make them leaders.', skill: 'Being good at the work isn\'t the same as running it.', friend: 'Liking you and promoting you are different things.', bold: 'Is that a threat? Get back to work before I change my mind about keeping you.' }[k];
  say(p, id, `${why} Not this time.`);
  out(p, C('d', `  You can ask again in ${k === 'bold' ? '2 days' : 'a day'}. Talk to ${D.NPCS[id].n} more and figure out what they value.`));
}

// career: every NPC job you've worked, your title and what's next.
function cmdCareer(p) {
  const rooms = Object.keys(CAREERS).filter(r => p.st.careers[r] && p.st.careers[r].sh);
  if (!rooms.length) { out(p, `You haven't worked for anyone in town yet. Sal, Rosie, Mabel and Mayor Briggs all hire. ${C('d', '(jobs shows what you can do where you are)')}`); return; }
  out(p, C('C', 'Career') + C('d', '   (talk to the boss to ask for a promotion)'));
  for (const r of rooms) {
    const c = CAREERS[r], j = p.st.careers[r], next = c.ranks[j.r + 1];
    const nx = next ? C('d', `next: ${next.t} (${j.sh}/${D.RANK_SHIFTS[j.r + 1]} shifts, ${c.skill} ${P.lvl(p.st, c.skill)}/${D.RANK_SKILL[j.r + 1]})`) : C('G', 'top of the ladder');
    const pay = D.RANK_MULT[j.r] > 1 ? C('G', ` +${Math.round((D.RANK_MULT[j.r] - 1) * 100)}% pay`) : '';
    out(p, `  ${C('w', titleOf(r, j.r).padEnd(22))} ${C('d', `for ${D.NPCS[c.boss].n}`.padEnd(24))}${pay}   ${nx}`);
    if (now() < j.ask) out(p, C('d', `      ${D.NPCS[c.boss].n} said to ask again in ${fmtT(j.ask - now())}.`));
  }
}

// The promotion command: "promotion" / "ask sal for a promotion" from anywhere a boss is standing.
function cmdPromotion(p) {
  const id = Object.keys(D.NPCS).find(i => D.NPCS[i].room === p.st.room && bossRoom(i) === p.st.room);
  if (!id) { out(p, 'There\'s no boss here to ask. Promotions come from Sal, Rosie, Mabel or Mayor Briggs, at their own place.'); return; }
  if (!job(p.st, p.st.room).sh) { say(p, id, 'Promote you? You don\'t even work here.'); return; }
  out(p, C('d', `You ask ${D.NPCS[id].n} for a word.`));
  askPromo(p, id);
}
const titles = st => Object.keys(CAREERS).filter(r => st.careers && st.careers[r] && st.careers[r].r).map(r => titleOf(r, st.careers[r].r));

module.exports = { CAREERS, bossRoom, bossMenu, pickOption, menu, cmdCareer, cmdPromotion, titles, titleOf };
