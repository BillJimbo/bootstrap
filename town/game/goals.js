// An optional list of things to aim for (goals). It never pops up on its own: you see it only when you
// type goals, and a short line when you finish one. Small cash rewards, paid once.
const { G, out } = require('./state');
const { C, money } = require('./util');
const D = require('./data');

const has = (st, k) => (st.inv[k] || 0) > 0 || st.wardrobe.includes(k);
const ownsLot = p => Object.values(G.world.lots).some(l => l.owner === p.name);
const anyPeople = p => Object.values(G.world.lots).some(l => l.building && l.building.owner === p.name && ((l.building.tenants || []).length || (l.building.staff || []).length));

const GOALS = [
  { id: 'clean', t: 'Get cleaned up (a shower at the motel)', r: 3, ok: p => p.st.clean > 0 },
  { id: 'shift', t: 'Work your first shift', r: 5, ok: p => p.st.stats.shifts >= 1 },
  { id: 'friend', t: 'Get to know someone (acquaintance)', r: 5, ok: p => Object.keys(p.st.rel).some(id => D.NPCS[id] && p.st.rel[id].f >= D.REL_AT[0]) },
  { id: 'earn100', t: 'Earn $100', r: 10, ok: p => p.st.stats.earned >= 100 },
  { id: 'boots', t: 'Buy a pair of work boots', r: 5, ok: p => has(p.st, 'work boots') },
  { id: 'gift', t: 'Give someone a gift they love', r: 10, ok: p => !!p.st.goalFlags?.loved },
  { id: 'favor', t: 'Do someone a favor', r: 10, ok: p => Object.values(p.st.rel).some(r => r.fd !== undefined) },
  { id: 'promo', t: 'Get promoted', r: 25, ok: p => Object.values(p.st.careers || {}).some(c => c.r >= 1) },
  { id: 'lot', t: 'Buy a lot at Town Hall', r: 25, ok: ownsLot },
  { id: 'build', t: 'Finish building something', r: 50, ok: p => p.st.stats.built >= 1 },
  { id: 'people', t: 'Take in a tenant or hire a worker', r: 50, ok: anyPeople },
  { id: 'closefriend', t: 'Become close friends with someone', r: 25, ok: p => Object.keys(p.st.rel).some(id => D.NPCS[id] && p.st.rel[id].f >= D.REL_AT[2]) },
  { id: 'earn1000', t: 'Earn $1,000', r: 50, ok: p => p.st.stats.earned >= 1000 },
];

// Marks anything newly done. Players from before goals existed get credit, but no cash, for what they'd already done.
function check(p) {
  const st = p.st;
  if (!st.goals) { st.goals = {}; if (st.stats.shifts > 0) { for (const g of GOALS) if (g.ok(p)) st.goals[g.id] = 1; p.dirty = true; return; } }
  for (const g of GOALS) if (!st.goals[g.id] && g.ok(p)) {
    st.goals[g.id] = 1; st.cash += g.r; st.stats.earned += g.r; p.dirty = true;
    out(p, C('G', `✓ Goal: ${g.t}.`) + C('Y', ` +${money(g.r)}`) + C('d', '  (goals)'));
  }
}
function cmdGoals(p) {
  check(p);
  const st = p.st, done = GOALS.filter(g => st.goals[g.id]).length;
  out(p, C('C', 'Goals') + C('d', `   ${done} of ${GOALS.length} done. Ideas, not rules: play however you like.`));
  for (const g of GOALS) out(p, `  ${st.goals[g.id] ? C('G', '✓') : C('d', '·')} ${C(st.goals[g.id] ? 'd' : 'w', g.t.padEnd(44))} ${C(st.goals[g.id] ? 'd' : 'Y', money(g.r))}`);
}
const flag = (p, k) => { p.st.goalFlags = p.st.goalFlags || {}; p.st.goalFlags[k] = 1; p.dirty = true; };

module.exports = { cmdGoals, check, flag, GOALS };
