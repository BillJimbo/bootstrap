// Phase 3: running your businesses. Price, ads, upgrades, promotions and raises, poaching
// townsfolk from other owners, and managers who handle applications by your rules.
const { G, now, out, displayOf } = require('./state');
const { esc, C, norm, lt, money, $$ } = require('./util');
const D = require('./data');
const M = require('./map');
const H = require('./people');

const mine = p => H.allBuildings().filter(l => l.building.owner === p.name);
const hereBiz = p => { const l = M.lot(p.st.room); return l && l.building && l.building.owner === p.name && H.bpOf(l).kind === 'business' ? (H.bdata(l), l) : null; };
const needBiz = p => { const l = hereBiz(p); if (!l) out(p, 'Stand inside a business you own.'); return l; };
const resName = r => esc(H.fullName(r));
// One of your staff, by name: { r } for a townsperson, { x } for a player, plus the building.
function findStaff(p, w) {
  const t = norm(w); if (!t) return null;
  for (const l of mine(p).filter(l => H.bpOf(l).kind === 'business')) {
    const r = l.building.staff.map(id => G.world.residents[id]).find(r => r && (norm(H.fullName(r)) === t || norm(r.first).startsWith(t) || norm(r.last).startsWith(t)));
    if (r) return { r, l };
    const x = H.playerStaff(l).find(x => x.name.startsWith(t));
    if (x) return { x, l };
  }
  return null;
}

// price low|normal|high
function cmdPrice(p, args) {
  const l = needBiz(p); if (!l) return;
  const b = l.building, w = norm(args), bp = H.bpOf(l);
  if (bp.cat === 'industry') { out(p, `Industry sells to buyers out of state at market price. There's nothing to set.${bp.makes ? C('d', ' (wholesale <price> sets what your yard charges town buyers)'.replace(/</g, '&lt;').replace(/>/g, '&gt;')) : ''}`); return; }
  if (bp.cat === 'producer') { out(p, `${esc(b.name)} doesn't have customers walking in: it sells ${bp.makes} wholesale. ${C('d', 'wholesale <price> sets what it charges.'.replace(/</g, '&lt;').replace(/>/g, '&gt;'))}`); return; }
  if (bp.cat === 'contract') { out(p, `A contractor's yard charges by the job. ${C('d', 'rate <$> sets what you charge per unit of work.'.replace(/</g, '&lt;').replace(/>/g, '&gt;'))}`); return; }
  if (!H.PRICE[w]) { out(p, `${esc(b.name)} charges ${C('w', b.price)} prices. ${C('d', 'price low: more customers, less per sale, reputation grows. price high: fewer customers, more per sale, reputation slips.')}`); return; }
  b.price = w; p.dirty = true;
  out(p, `You rewrite the prices at ${esc(b.name)}: ${C('w', w)}. ${C('d', w === 'low' ? '35% more customers, 20% less per sale.' : w === 'high' ? '30% fewer customers, 30% more per sale.' : 'Back to normal.')}`);
}
// advertise: a day of ads in the county paper
function cmdAdvertise(p) {
  const l = needBiz(p); if (!l) return;
  const b = l.building, cost = 40 * (1 + (G.world.level || 0));
  if (H.bpOf(l).cat === 'industry') { out(p, 'Your buyers are out of state. Ads in the county paper won\'t help.'); return; }
  if (['producer', 'contract'].includes(H.bpOf(l).cat)) { out(p, `Your buyers are other owners, not shoppers. Ads in the county paper won't help. (${H.bpOf(l).cat === 'contract' ? 'contractors' : 'suppliers'} lists you for them)`); return; }
  if (b.adUntil > now()) { out(p, `Your ad is already running for ${require('./util').fmtT(b.adUntil - now())}.`); return; }
  if (p.st.cash < cost) { out(p, C('y', `An ad costs ${money(cost)}. You have ${money(p.st.cash)}.`)); return; }
  p.st.cash -= cost; b.adUntil = now() + 86400; p.dirty = true;
  out(p, `You buy a day of ads for ${esc(b.name)} in the county paper and on the radio. ${$$(cost)} ${C('d', '(50% more customers for 24 hours)')}`);
}
// upgrade: one more staff slot (twice at most). Pay for materials, then it takes construction work: build it
// yourself (build, standing in it), let friends help, or hire a contractor (contract <yard>). The business stays open.
const UP_WORK = 60;
function cmdUpgrade(p) {
  const l = needBiz(p); if (!l) return;
  const b = l.building;
  if (b.reno) { const c = b.reno.contract, y = c && G.world.lots[c.yard]; out(p, `The upgrade at ${esc(b.name)} is ${Math.floor(b.reno.prog / b.reno.need * 100)}% done.${y && y.building ? ` ${esc(y.building.name)} is on it.` : ''} ${C('d', '(build to work on it; contract <yard> hires a crew)'.replace(/</g, '&lt;').replace(/>/g, '&gt;'))}`); return; }
  if (b.up >= 2) { out(p, `${esc(b.name)} can't get any bigger.`); return; }
  const cash = 250 * (b.up + 1), lumber = 30 * (b.up + 1);
  if (p.st.cash < cash || (p.st.inv.lumber || 0) < lumber) { out(p, C('y', `Adding room for one more worker takes ${money(cash)} and ${lumber} boards. You have ${money(p.st.cash)} and ${p.st.inv.lumber || 0} boards.`)); return; }
  p.st.cash -= cash; p.st.inv.lumber -= lumber; if (!p.st.inv.lumber) delete p.st.inv.lumber;
  b.reno = { prog: 0, need: UP_WORK * (b.up + 1), since: now() }; p.dirty = true;
  out(p, `You buy the materials to knock out a wall and add another station. ${$$(cash)} ${C('d', `It takes ${b.reno.need} units of construction work: build here to do it yourself, or hire a crew with contract <yard> (contractors lists them). ${esc(b.name)} stays open meanwhile.`.replace(/</g, '&lt;').replace(/>/g, '&gt;'))}`);
}
// promote <name>: worker -> Senior -> Lead. They count for 15% more each, and expect 15% more pay.
function cmdPromote(p, args) {
  const s = findStaff(p, args);
  if (!s) { out(p, lt('Promote which of your staff? (promote <name>)')); return; }
  if (s.r) {
    const r = s.r;
    if ((r.title || 0) >= 2) { out(p, `${resName(r)} is already your Lead.`); return; }
    r.title = (r.title || 0) + 1; r.job.wage = Math.round(r.job.wage * 1.15 * 100) / 100; r.happy = Math.min(100, r.happy + 10);
    out(p, `You promote ${C('w', resName(r))} to ${C('Y', H.TITLES[r.title])} at ${esc(s.l.building.name)}. Their pay goes up to ${money(r.job.wage)}/hr. ${C('d', 'They pull 15% more weight, and they\'re happier.')}`);
  } else {
    const j = s.x.st.job;
    if ((j.title || 0) >= 2) { out(p, `${esc(s.x.display)} is already your Lead.`); return; }
    j.title = (j.title || 0) + 1; j.wage = Math.round(j.wage * 1.15 * 100) / 100; s.x.dirty = true;
    out(p, `You promote ${C('G', esc(s.x.display))} to ${C('Y', H.TITLES[j.title])}. Their pay goes up to ${money(j.wage)}/hr.`);
    H.notice(s.x.name, `${esc(p.display)} promoted you to ${H.TITLES[j.title]} at ${esc(s.l.building.name)}! Pay: ${money(j.wage)}/hr.`);
  }
  p.dirty = true;
}
// raise <name> <wage>: set one person's pay
function cmdRaise(p, args) {
  const m = String(args).match(/^(.*?)\s+\$?(\d+(?:\.\d+)?)$/);
  const s = m && findStaff(p, m[1]), wage = m && parseFloat(m[2]);
  if (!s) { out(p, lt('Whose pay? (raise <name> <wage per hour>)')); return; }
  if (!(wage >= D.MIN_WAGE)) { out(p, `The town minimum is ${money(D.MIN_WAGE)}/hr.`); return; }
  const job = s.r ? s.r.job : s.x.st.job, old = job.wage, who = s.r ? resName(s.r) : esc(s.x.display);
  job.wage = wage; p.dirty = true;
  if (s.r) s.r.happy = Math.max(0, Math.min(100, s.r.happy + (wage > old ? 8 : -15)));
  else { s.x.dirty = true; H.notice(s.x.name, `${esc(p.display)} changed your pay at ${esc(s.l.building.name)}: ${money(old)} → ${money(wage)}/hr.`); }
  out(p, `${who}'s pay: ${money(old)} → ${C('w', money(wage) + '/hr')}.${wage < old ? C('R', ' They are not happy about it.') : ''}`);
}
// offer <townsperson> <wage>: try to hire someone away from another business (or someone looking)
// offer <townsperson> <wage>: try to hire someone away from another business (or someone looking).
// Too low, and they counter with the wage they'd take; match it (match <name>, or offer that much) within
// 10 minutes and they're yours. Lowball the counter, or let it lapse, and they won't hear another offer for 6 hours.
const COUNTER_FOR = 600, COOLDOWN = 6 * 3600;
function hire(p, l, r, wage) { out(p, H.approve({ id: 0, kind: 'job', lot: l.id, res: r.id, t: now(), switch: true, wage })); r.counter = null; p.dirty = true; }
function cmdOffer(p, args) {
  const l = needBiz(p); if (!l) return;
  const m = String(args).match(/^(.*?)\s+\$?(\d+(?:\.\d+)?)$/);
  const r = m && H.findResident(m[1]), wage = m && parseFloat(m[2]);
  if (!r) { out(p, lt('Offer a job to whom? (offer <townsperson> <wage per hour>, standing in your business)')); return; }
  if (!(wage >= D.MIN_WAGE)) { out(p, `The town minimum is ${money(D.MIN_WAGE)}/hr.`); return; }
  if (H.openSlots(l) < 1) { out(p, `${esc(l.building.name)} has no open spot. (upgrade, or let someone go)`); return; }
  const cur = r.job && G.world.lots[r.job.lot];
  if (cur && cur.building.owner === p.name) { out(p, `${resName(r)} already works for you. (raise ${r.first.toLowerCase()} &lt;wage&gt;)`); return; }
  // Answering their counteroffer?
  const c = r.counter;
  if (c && c.by === p.name && now() < c.until) {
    if (wage >= c.wage) return hire(p, l, r, wage);
    r.counter = null; r.offered = now();
    out(p, `${resName(r)} shakes their head. "I told you my number: ${money(c.wage)}. Never mind." ${C('d', '(they won\'t hear another offer for a few hours)')}`); return;
  }
  if (c && c.until <= now() && r.offered == null) r.offered = c.until; // a counter that lapsed starts the wait
  if (r.offered != null && now() - r.offered < COOLDOWN) { out(p, `${resName(r)} already heard an offer recently. Give them ${require('./util').fmtT(COOLDOWN - (now() - r.offered))}.`); return; }
  // What they'd take: commuters want to beat their pay out of town; people with a job want 15% more (30% if they're happy there).
  const loyal = cur ? (r.happy > 70 ? 1.3 : 1.15) : .9, base = cur ? r.job.wage : r.wage;
  const need = r.outside ? Math.max(r.outside * 1.05, r.outside + 1) : base * loyal;
  if (wage >= need && !(r.outside && wage <= r.outside)) return hire(p, l, r, wage);
  const ask = Math.ceil(need);
  r.counter = { by: p.name, lot: l.id, wage: ask, until: now() + COUNTER_FOR };
  const why = r.outside ? `I make ${money(r.outside)} an hour out of town.` : cur ? `I'm making ${money(r.job.wage)} at ${esc(cur.building.name)}.` : `That's less than I was hoping for.`;
  out(p, `${resName(r)} thinks it over. "${why} Make it ${C('Y', money(ask))} and I'll come work for you." ${C('d', `(match ${r.first.toLowerCase()}, or offer ${r.first.toLowerCase()} ${ask}, in the next 10 minutes)`)}`);
  p.dirty = true;
}
// match <townsperson>: take their counteroffer.
function cmdMatch(p, args) {
  const r = H.findResident(args), c = r && r.counter;
  if (!r || !c || c.by !== p.name || now() >= c.until) { out(p, r ? `${resName(r)} isn't waiting on an answer from you.` : lt('Match whose counteroffer? (match <name>)')); return; }
  const l = G.world.lots[c.lot];
  if (!l || !l.building || l.building.owner !== p.name) { out(p, 'That business isn\'t yours anymore.'); return; }
  if (H.openSlots(l) < 1) { out(p, `${esc(l.building.name)} has no open spot anymore.`); return; }
  hire(p, l, r, c.wage);
}

// manager <name> | manager none: one of your staff (a townsperson, or a player) handles applications
function cmdManager(p, args) {
  const w = norm(args);
  if (!w) {
    const m = p.st.mgr;
    if (!m) { out(p, `You handle every application yourself. ${C('d', 'manager <name> makes one of your staff your manager: a townsperson handles applications by your rules (+$10/hr); a player gets to answer them for you.')}`); return; }
    const who = m.res ? (G.world.residents[m.res] ? resName(G.world.residents[m.res]) : 'someone who left') : esc(displayOf(m.player));
    out(p, `Your manager is ${C('w', who)}${m.res ? ', following your rules (rules)' : ' (a player who answers your applications)'}. ${C('d', '(manager none to handle it yourself)')}`); return;
  }
  if (w === 'none' || w === 'off') { p.st.mgr = null; p.dirty = true; out(p, 'You\'ll handle applications yourself.'); return; }
  const s = findStaff(p, w);
  if (!s) { out(p, 'Your manager has to be someone on your staff. (staff)'); return; }
  if (s.r) { p.st.mgr = { res: s.r.id }; s.r.happy = Math.min(100, s.r.happy + 10); out(p, `${C('w', resName(s.r))} is your manager now. They'll answer room and job applications from townsfolk by your ${C('w', 'rules')}, for an extra ${money(10)}/hr.`); }
  else { p.st.mgr = { player: s.x.name }; out(p, `${C('G', esc(s.x.display))} is your manager now. They can see and answer applications for your buildings.`); H.notice(s.x.name, `${esc(p.display)} made you their manager. Type ${C('w', 'apps')} to see applications for their buildings, and approve or reject them.`); }
  p.dirty = true;
}
// rules: what a townsperson manager approves
function cmdRules(p, args) {
  const r = p.st.rules = p.st.rules || {}, [k, v] = norm(args).split(' ');
  const set = { tenants: ['any', 'reliable', 'working'], staff: ['any', 'reliable', 'hardworking'] };
  if (set[k] && set[k].includes(v)) r[k] = v;
  else if (k === 'skill' && v !== undefined) r.skill = Math.max(0, Math.min(10, parseInt(v, 10) || 0));
  else if (k === 'wage' && v !== undefined) r.wage = Math.max(0, parseFloat(v) || 0);
  else if (k === 'restock' && v !== undefined) r.restock = Math.max(0, Math.min(500, parseInt(v, 10) || 0));
  else if (k) { out(p, lt('Rules: rules tenants any|reliable|working, rules staff any|reliable|hardworking, rules skill <0-10>, rules wage <most they can ask for>, rules restock <n>')); return; }
  p.dirty = true;
  out(p, C('C', 'Your manager\'s rules') + C('d', '   (anything that fails a rule is turned down)'));
  out(p, `  Tenants  ${C('w', r.tenants || 'any')}   ${C('d', 'reliable = no flaky ones; working = must have a job')}`);
  out(p, `  Staff    ${C('w', r.staff || 'any')}   ${C('d', 'reliable = no flaky ones; hardworking = only hardworking')}`);
  out(p, `  Skill    ${C('w', r.skill ? `at least ${r.skill} in something` : 'any')}`);
  out(p, `  Wage     ${C('w', r.wage ? `only people asking ${money(r.wage)}/hr or less` : 'any')}`);
  out(p, `  Restock  ${C('w', r.restock ? `phone in an order when a stockroom drops below ${r.restock}` : 'off')}   ${C('d', 'your manager orders by phone, paid from your cash')}`);
  if (!p.st.mgr || !p.st.mgr.res) out(p, C('d', '  (You don\'t have a townsperson as manager, so nobody follows these yet: manager <name>.)'));
  const on = (k, v) => (r[k] || 'any') === v ? ' ✓' : '';
  require('./threed').panel(p, 'rules', 'Your manager\'s rules', 'Anything that fails a rule is turned down.', [
    ['Tenants'], ...set.tenants.map(v => [`Tenants: ${v}${on('tenants', v)}`, `rules tenants ${v}`]),
    ['Staff'], ...set.staff.map(v => [`Staff: ${v}${on('staff', v)}`, `rules staff ${v}`]),
    ['Limits'], [`Lowest skill: ${r.skill || 'any'}…`, 'rules skill {}', 'At least how much skill in something? (0 to 10, 0 = any)'],
    [`Highest wage asked: ${r.wage ? money(r.wage) : 'any'}…`, 'rules wage {}', 'The most they can ask for per hour? (0 = any)'],
    [`Restock below: ${r.restock || 'off'}…`, 'rules restock {}', 'Phone in an order when a stockroom drops below how many? (0 = off)']]);
}

module.exports = { cmdMatch, cmdPrice, cmdAdvertise, cmdUpgrade, cmdPromote, cmdRaise, cmdOffer, cmdManager, cmdRules };
