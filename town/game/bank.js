// Bootstrap Savings & Loan, on East Main Street. The town runs it until a player buys it.
//  - savings: deposit / withdraw; savings earn interest every day
//  - loans: borrow against your property (up to half its value); interest accrues, and 5% of the balance is
//    paid automatically each day from your cash, like property tax
//  - mortgages: buy lot <n> mortgage at Town Hall pays 20% down and borrows the rest
//  - foreclosure: fall three days of payments behind and the bank takes your most valuable property
//  - a player with enough cash can buy the bank: they set the rates, fund new loans from their own cash,
//    collect the loan interest, pay savers' interest, and get foreclosed property. Until then, interest goes to the treasury.
const { G, now, out, news, displayOf } = require('./state');
const { esc, C, lt, money, $$, fmtT } = require('./util');
const D = require('./data');
const M = require('./map');

// Savings earn 1% a day, but nobody's savings can earn more than SAVE_CAP (0.5%) of what the whole server is worth
// (every player's net worth added up, theirs included) in a day: a $200k account on a $300k server earns at most $1.5k a day.
const SAVE_CAP = .005;
const TOWN_RATES = { save: 1, loan: 1 }, PAY_RATE = .05, MIN_PAY = 5, BEHIND_DAYS = 3, EQUITY = .5, MORTGAGE = .8, DOWN = .2;
const DAY = 86400;
const P = () => require('./player'), H = () => require('./people'), W = () => require('./world');
function bank() {
  const w = G.world; w.bank = w.bank || { owner: null, save: TOWN_RATES.save, loan: TOWN_RATES.loan };
  if (!w.bank.owner && w.bank.save === .2) w.bank.save = TOWN_RATES.save; // the town's old savings rate (a player's bank keeps its own)
  return w.bank;
}
// Everything the server is worth: all players' net worth added up (recounted at most once a minute), and the most
// any one savings account can earn in a day.
let econAt = -1e9, econ = 0;
function economy() { const t = now(); if (t - econAt >= 60) { econAt = t; econ = [...G.players.values()].reduce((a, x) => a + Math.max(0, P().netWorth(x)), 0); } return econ; }
const saveCap = () => economy() * SAVE_CAP;
const dailyInterest = a => Math.min(a.save * bank().save / 100, saveCap());
const acct = st => st.bank || (st.bank = { save: 0, loan: 0, owed: 0 });
const ownerP = () => bank().owner && G.players.get(bank().owner);
const price = () => 20000 + 500 * W().population(); // what it costs to buy the bank
const propertyOf = p => Object.values(G.world.lots).filter(l => l.owner === p.name);
const worth = p => propertyOf(p).reduce((a, l) => a + P().propertyValue(l), 0);
const payPerDay = a => a.loan > .01 ? Math.max(MIN_PAY, a.loan * PAY_RATE) : 0;
// Money the bank lends: from the owner's cash if a player owns it (false if they can't), otherwise from the town.
function fund(n, borrower) {
  const o = ownerP(); if (!o) return true;
  if (o === borrower) return false; // no lending to yourself
  if (o.st.cash < n) return false;
  o.st.cash -= n; o.dirty = true; return true;
}
// Interest the bank earns, and interest it pays savers.
function earn(n) { const o = ownerP(); if (o) { o.st.cash += n; o.st.stats.earned += n; o.dirty = true; } else G.world.treasury += n; }
function payInterest(n) { const o = ownerP(); if (!o) return n; const paid = Math.min(n, Math.max(0, o.st.cash)); o.st.cash -= paid; o.dirty = true; return paid; }

// Every tick, for every player: savings interest, loan interest, and the automatic loan payment.
function tick(p, dt) {
  const st = p.st, a = st.bank; if (!a) return;
  const b = bank(), f = dt / DAY;
  if (a.save > .01) { const i = payInterest(Math.min(a.save * b.save / 100, saveCap()) * f); a.save += i; }
  if (a.loan > .01) {
    const due = payPerDay(a) * f, interest = a.loan * b.loan / 100 * f;
    a.loan += interest; a.owed += due;
    // Pay from cash first, then from savings, before anything goes unpaid.
    const fromCash = Math.min(a.owed, Math.max(0, st.cash), a.loan);
    if (fromCash > 0) { st.cash -= fromCash; a.owed -= fromCash; a.loan -= fromCash; earn(fromCash); }
    const fromSave = Math.min(a.owed, a.save, a.loan);
    if (fromSave > 0) { a.save -= fromSave; a.owed -= fromSave; a.loan -= fromSave; earn(fromSave); }
    if (a.loan <= .01) { a.loan = 0; a.owed = 0; out(p, C('G', 'Your loan is paid off.')); }
    else if (a.owed > payPerDay(a) * BEHIND_DAYS) foreclose(p);
    else if (a.owed > payPerDay(a) && !a.warned) { a.warned = true; H().notice(p.name, `${C('R', 'You\'re behind on your loan payments')} (${money(a.owed)} owed). Fall ${BEHIND_DAYS} days behind and the bank takes your property.`); }
    else if (a.owed < 1) a.warned = false;
    p.dirty = true;
  }
}
// The bank takes the borrower's most valuable property. Its value comes off the loan.
function foreclose(p) {
  const st = p.st, a = acct(st), lots = propertyOf(p).sort((x, y) => P().propertyValue(y) - P().propertyValue(x)), l = lots[0];
  if (!l) { a.owed = 0; return; } // nothing to take
  const value = P().propertyValue(l), o = ownerP(), credit = Math.min(a.loan, value * .8);
  a.loan -= credit; a.owed = 0; a.warned = false;
  if (st.home === l.id) st.home = null;
  if (st.act && st.room === l.id) P().stopAct(p);
  const what = l.building ? l.building.name : l.site ? `the ${D.BLUEPRINTS[l.site.bp].n.toLowerCase()} site on lot ${l.n}` : `lot ${l.n}`;
  if (o && o !== p) { l.owner = o.name; if (l.building) l.building.owner = o.name; H().notice(o.name, `Your bank foreclosed on ${esc(what)} from ${esc(p.display)}. It's yours now.`); }
  else { l.owner = null; if (l.building) l.building.owner = null; l.site = null; l.foreclosed = Math.round(value * .9); }
  H().notice(p.name, `${C('R', 'The bank foreclosed on ' + esc(what) + '.')} ${money(credit)} came off your loan; you still owe ${money(a.loan)}.`);
  W().townLog(`The bank foreclosed on ${what}.`);
  news(`The bank foreclosed on ${esc(what)}.${l.foreclosed ? ` It's for sale at Town Hall for ${money(l.foreclosed)}.` : ''}`);
  p.dirty = true;
}

// ---------- commands (at the bank) ----------
const atBank = p => { if (p.st.room !== 'bank') { out(p, `That's done at ${C('w', 'Bootstrap Savings & Loan')} on East Main Street.`); return false; } return true; };
const amount = (args, all) => { const s = String(args).trim().toLowerCase(); if (s === 'all' || s === 'max') return all; const n = parseFloat(s.replace(/[$,]/g, '')); return n > 0 ? Math.round(n * 100) / 100 : 0; };
function cmdBank(p) {
  const a = acct(p.st), b = bank(), o = ownerP(), lim = Math.max(0, worth(p) * EQUITY - a.loan);
  out(p, C('C', 'Bootstrap Savings & Loan') + C('d', `   ${o ? `owned by ${esc(o.display)}` : 'run by the town'}`));
  out(p, `  Savings     ${$$(a.save)}   ${C('d', `earning ${b.save}% a day: ${money(dailyInterest(a))} a day`)}${a.save * b.save / 100 > saveCap() ? C('y', ` (capped: no account earns more than ${money(saveCap())} a day, ${SAVE_CAP * 100}% of what the whole town is worth)`) : ''}`);
  out(p, `  Loan        ${a.loan > .01 ? C('R', money(a.loan)) : money(0)}   ${C('d', `${b.loan}% a day interest; ${money(payPerDay(a))} a day paid from your cash`)}${a.owed > 1 ? C('R', `   behind: ${money(a.owed)}`) : ''}`);
  out(p, `  You can borrow up to ${money(lim)} ${C('d', `(half your property's value of ${money(worth(p))}, less what you owe)`)}`);
  out(p, C('d', '  deposit <n> / withdraw <n> / borrow <n> / repay <n|all>; at Town Hall: buy lot <n> mortgage (20% down)'.replace(/</g, '&lt;').replace(/>/g, '&gt;')));
  if (!o) out(p, C('d', `  The town would sell this bank for ${money(price())}. (buy bank)`));
  else if (o === p) out(p, C('d', '  It\'s your bank: rates <savings%> <loan%> sets the rates; loans come out of your cash, and loan interest comes to you.'.replace(/</g, '&lt;').replace(/>/g, '&gt;')));
}
function cmdDeposit(p, args) {
  if (!atBank(p)) return;
  const a = acct(p.st), n = Math.min(amount(args, p.st.cash), p.st.cash);
  if (!(n > 0)) { out(p, lt('Deposit how much? (deposit <amount>, or deposit all)')); return; }
  p.st.cash -= n; a.save += n; p.dirty = true;
  out(p, `You deposit ${$$(n)}. Savings: ${money(a.save)}, earning ${bank().save}% a day (${money(dailyInterest(a))} a day${a.save * bank().save / 100 > saveCap() ? ', the most any account can earn' : ''}).`);
}
function cmdWithdraw(p, args) {
  if (!atBank(p)) return;
  const a = acct(p.st), n = Math.min(amount(args, a.save), a.save);
  if (!(n > 0)) { out(p, lt('Withdraw how much? (withdraw <amount>, or withdraw all)')); return; }
  a.save -= n; p.st.cash += n; p.dirty = true;
  out(p, `The teller counts out ${$$(n)}. Savings: ${money(a.save)}.`);
}
function cmdBorrow(p, args) {
  if (!atBank(p)) return;
  const a = acct(p.st), lim = Math.max(0, worth(p) * EQUITY - a.loan), n = amount(args, lim);
  if (a.owed > payPerDay(a)) { out(p, C('y', 'You\'re behind on your payments. Catch up first.')); return; }
  if (!(n > 0)) { out(p, `Borrow how much? You can borrow up to ${money(lim)} against your property. ${C('d', '(borrow <amount>)'.replace(/</g, '&lt;').replace(/>/g, '&gt;'))}`); return; }
  if (n > lim) { out(p, C('y', `The bank will lend you up to ${money(lim)}: half of what your property is worth, less what you already owe.`)); return; }
  if (!fund(n, p)) { out(p, C('y', ownerP() === p ? 'You can\'t lend to yourself.' : `${esc(ownerP().display)}'s bank doesn't have ${money(n)} to lend right now.`)); return; }
  a.loan += n; p.st.cash += n; p.dirty = true;
  out(p, `You sign the papers and walk out with ${$$(n)}. ${C('d', `You owe ${money(a.loan)} at ${bank().loan}% a day; ${money(payPerDay(a))} a day comes out of your cash automatically.`)}`);
}
function cmdRepay(p, args) {
  if (!atBank(p)) return;
  const a = acct(p.st), n = Math.min(amount(args, a.loan), a.loan, p.st.cash);
  if (a.loan < .01) { out(p, 'You don\'t owe the bank anything.'); return; }
  if (!(n > 0)) { out(p, lt('Repay how much? (repay <amount>, or repay all)')); return; }
  p.st.cash -= n; a.loan -= n; a.owed = Math.max(0, a.owed - n); earn(n); p.dirty = true;
  if (a.loan < .01) { a.loan = 0; a.owed = 0; }
  out(p, `You pay ${$$(n)} on your loan. ${a.loan ? `You owe ${money(a.loan)}.` : C('G', 'You\'re debt free.')}`);
}
// The town sells the bank to a player with enough cash. Repaid loans and interest go to them from now on.
function cmdBuyBank(p) {
  if (!atBank(p)) return;
  const b = bank(), cost = price();
  if (b.owner) { out(p, b.owner === p.name ? 'It\'s already your bank.' : `The bank belongs to ${esc(displayOf(b.owner))}.`); return; }
  if (p.st.cash < cost) { out(p, C('y', `The town wants ${money(cost)} for the bank. You have ${money(p.st.cash)}.`)); return; }
  p.st.cash -= cost; G.world.treasury += cost; b.owner = p.name; p.dirty = true;
  out(p, C('G', `Mayor Briggs hands you the keys to Bootstrap Savings & Loan. It's yours.`) + ` ${$$(cost)}`);
  out(p, C('d', 'From now on, new loans come out of your cash and loan payments come to you. You pay savers their interest. Foreclosed property is yours. rates <savings%> <loan%> sets the rates.'.replace(/</g, '&lt;').replace(/>/g, '&gt;')));
  W().townLog(`${p.display} bought Bootstrap Savings & Loan.`);
  news(`${esc(p.display)} bought Bootstrap Savings & Loan from the town for ${money(cost)}.`);
}
function cmdRates(p, args) {
  const b = bank();
  const nums = String(args).match(/\d+(\.\d+)?/g);
  if (b.owner !== p.name || !nums || nums.length < 2) { out(p, `The bank pays ${C('w', b.save + '%')} a day on savings (no account earns more than ${money(saveCap())} a day: ${SAVE_CAP * 100}% of what the whole town is worth) and charges ${C('w', b.loan + '%')} a day on loans.${b.owner === p.name ? C('d', ' (rates <savings%> <loan%>, like rates 1 1)'.replace(/</g, '&lt;').replace(/>/g, '&gt;')) : ''}`); return; }
  const s = Math.max(0, Math.min(2, parseFloat(nums[0]))), l = Math.max(.1, Math.min(5, parseFloat(nums[1])));
  b.save = s; b.loan = l;
  out(p, `New rates: savings earn ${C('w', s + '%')} a day; loans cost ${C('w', l + '%')} a day.`);
  news(`Bootstrap Savings & Loan has new rates: ${s}% a day on savings, ${l}% a day on loans.`);
}
// Mortgage for a lot at Town Hall: 20% down, the rest borrowed. Returns true if it went through.
function mortgage(p, cost) {
  const a = acct(p.st), down = Math.round(cost * DOWN * 100) / 100, loan = cost - down;
  if (a.owed > payPerDay(a)) { out(p, C('y', 'The bank won\'t write a mortgage while you\'re behind on payments.')); return false; }
  if (p.st.cash < down) { out(p, C('y', `The mortgage needs ${money(down)} down (20%). You have ${money(p.st.cash)}.`)); return false; }
  if (a.loan + loan > (worth(p) + cost) * MORTGAGE) { out(p, C('y', 'The bank won\'t lend that much against your property. Pay down your loan first.')); return false; }
  if (!fund(loan, p)) { out(p, C('y', ownerP() === p ? 'You can\'t lend to yourself.' : `${esc(ownerP().display)}'s bank doesn't have ${money(loan)} to lend right now.`)); return false; }
  p.st.cash -= down; a.loan += loan; p.dirty = true;
  out(p, `You put ${$$(down)} down and the bank lends you ${money(loan)}. ${C('d', `You owe ${money(a.loan)}; ${money(payPerDay(a))} a day comes out of your cash.`)}`);
  return true;
}
const netOf = st => st.bank ? st.bank.save - st.bank.loan : 0;

module.exports = { SAVE_CAP, saveCap, economy, dailyInterest, worth, acct, MORTGAGE, tick, cmdBank, cmdDeposit, cmdWithdraw, cmdBorrow, cmdRepay, cmdBuyBank, cmdRates, mortgage, netOf, bank };
void now; void fmtT; void M;
