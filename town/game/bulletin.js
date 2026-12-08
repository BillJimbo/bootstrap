// The cork board at Town Hall: players pin short notes for everyone ("Hiring cooks at Ann's Cafe, $45/hr").
// One note per player (a new one replaces the old), 120 characters, gone after 3 days.
const { G, now, out, toRoom } = require('./state');
const { esc, C, fmtT, lt } = require('./util');

const MAX_LEN = 120, LIFE = 3 * 86400, MAX_NOTES = 20;
const notes = () => { const w = G.world; w.bulletin = (w.bulletin || []).filter(n => now() - n.t < LIFE); return w.bulletin; };

function cmdBulletin(p) {
  const list = notes();
  out(p, C('C', 'The bulletin board at Town Hall') + C('d', '   (pin <message> at Town Hall; unpin to take yours down)'.replace(/</g, '&lt;').replace(/>/g, '&gt;')));
  const mine = list.some(n => n.by === p.name), at = p.st.room === 'townhall';
  require('./threed').panel(p, 'bulletin', 'Bulletin board', list.length ? '' : 'Nothing but thumbtacks.', [
    ...list.slice().reverse().map(n => [`${n.d}: ${n.text}`]),
    ...(at ? [[mine ? 'Replace my card…' : 'Pin a card…', 'pin {}', 'What does your card say? (up to 120 characters)']] : []),
    ...(mine ? [['Take my card down', 'unpin']] : [])]);
  if (!list.length) { out(p, C('d', '  Nothing but thumbtacks and a faded flyer for the 1987 cannery picnic.')); return; }
  for (const n of list.slice().reverse()) out(p, `  ${C('w', esc(n.d.padEnd(14)))} ${esc(n.text)} ${C('d', `(${fmtT(now() - n.t)} ago)`)}`);
}
function cmdPin(p, text) {
  if (p.st.room !== 'townhall') { out(p, `The bulletin board is at ${C('w', 'Town Hall')} on East Main Street. (bulletin reads it from anywhere)`); return; }
  text = String(text || '').replace(/\s+/g, ' ').trim();
  if (!text) { out(p, lt('Pin what? (pin <message>, up to 120 characters)')); return; }
  if (text.length > MAX_LEN) { out(p, C('y', `That's ${text.length} characters. The cards only fit ${MAX_LEN}.`)); return; }
  const list = notes(), had = list.findIndex(n => n.by === p.name);
  if (had >= 0) list.splice(had, 1);
  list.push({ by: p.name, d: p.display, text, t: now() });
  while (list.length > MAX_NOTES) list.shift();
  out(p, `You ${had >= 0 ? 'take down your old card and ' : ''}pin a card to the board: "${esc(text)}" ${C('d', '(stays up 3 days)')}`);
  toRoom('townhall', p, C('d', `${esc(p.display)} pins a card to the bulletin board.`));
}
function cmdUnpin(p, who) {
  const list = notes(), target = who ? String(who).toLowerCase() : p.name;
  const i = list.findIndex(n => n.by === target);
  if (i < 0) { out(p, who ? `${esc(who)} has nothing on the board.` : 'You don\'t have anything on the board.'); return; }
  list.splice(i, 1);
  out(p, who ? `Took down ${esc(who)}'s card.` : 'You take your card down.');
}
// For the look at Town Hall: how many cards are up.
const summary = () => { const n = notes().length; return n ? `${n} card${n > 1 ? 's' : ''} on the bulletin board` : null; };

module.exports = { cmdBulletin, cmdPin, cmdUnpin, summary };
