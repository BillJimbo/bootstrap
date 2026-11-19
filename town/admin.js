'use strict';
// Admin commands for whoever runs the server. Admins are the account names in the ADMINS setting
// (comma-separated, e.g. ADMINS=bill). Bans and backups live in the store's meta table, so a town wipe keeps them.
const crypto = require('crypto');
const { G, now, out, online, send } = require('./game/state');
const { C, esc, money, fmtT } = require('./game/util');
const W = require('./game/world');
const P = require('./game/player');

const ADMINS = new Set(String(process.env.ADMINS || '').toLowerCase().split(/[\s,]+/).filter(Boolean));
const isAdmin = p => ADMINS.has(p.name);
const MAX_BACKUPS = 5;
let ctx = null; // { store, flush, toRecord, hashPass }
let bans = new Set();

async function init(c) {
  ctx = c;
  try { bans = new Set(JSON.parse(await ctx.store.getMeta('bans') || '[]')); } catch (e) { bans = new Set(); }
}
const isBanned = name => bans.has(name);
const saveBans = () => ctx.store.putMeta('bans', JSON.stringify([...bans]));

// A full snapshot of the town and every player, kept in meta as backup:<time>. The newest 5 are kept.
async function backup(reason) {
  await ctx.flush(true);
  const snap = { at: new Date().toISOString(), reason, world: W.saveWorld(), players: [...G.players.values()].map(ctx.toRecord) };
  const key = 'backup:' + Date.now();
  await ctx.store.putMeta(key, JSON.stringify(snap));
  let list = []; try { list = JSON.parse(await ctx.store.getMeta('backups') || '[]'); } catch (e) {}
  list.push({ key, at: snap.at, reason, players: snap.players.length });
  while (list.length > MAX_BACKUPS) { const old = list.shift(); await ctx.store.putMeta(old.key, ''); }
  await ctx.store.putMeta('backups', JSON.stringify(list));
  return list.length;
}
async function listBackups() { try { return JSON.parse(await ctx.store.getMeta('backups') || '[]'); } catch (e) { return []; } }

function kick(p, why) {
  if (!p.conn) return false;
  const c = p.conn;
  out(p, C('R', why));
  send(p, { t: 'token', v: null });
  setTimeout(() => { try { c.close(); } catch (e) {} }, 100);
  return true;
}
function resetPlayer(p) {
  const w = G.world, gone = Object.values(w.lots).filter(l => l.owner === p.name).map(l => l.id);
  for (const id of gone) { const l = w.lots[id]; l.owner = null; l.site = null; l.building = null; }
  for (const r of Object.values(w.residents || {})) { // their tenants and staff are back to looking
    if (gone.includes(r.home)) { r.home = null; r.rent = 0; r.owed = 0; r.since = now(); }
    if (r.job && gone.includes(r.job.lot)) { r.job = null; r.unpaid = 0; }
  }
  w.apps = (w.apps || []).filter(a => !gone.includes(a.lot));
  for (const x of G.players.values()) if (x.st.job && gone.includes(x.st.job.lot)) { x.st.job = null; if (x.st.act === 'work') x.st.act = null; x.dirty = true; }
  p.st = P.freshState(); p.dirty = true;
}
const tempPass = () => crypto.randomBytes(6).toString('base64').replace(/[^A-Za-z0-9]/g, 'x').slice(0, 8);

const HELP = [
  ['admin players', 'everyone, online or not'],
  ['admin give <player> <amount>', 'add cash (negative takes it away)'],
  ['admin announce <message>', 'a message to everyone online'],
  ['admin kick <player>', 'disconnect someone'],
  ['admin ban / unban <player>', 'lock an account out, or let it back in'],
  ['admin password <player>', 'reset a password to a temporary one'],
  ['admin reset <player> confirm', 'start one player over (their lots go back on sale)'],
  ['admin unpin <player>', 'take a card off the bulletin board'],
  ['admin save', 'save everything now'],
  ['admin backup / backups', 'snapshot the whole town, or list snapshots'],
  ['admin restore <n> confirm', 'roll the whole town back to a snapshot'],
  ['admin wipe confirm', 'brand-new town for everyone (accounts stay)'],
  ['admin pete [briefing]', 'Old Pete\'s answers: on or off, today\'s use, what he knows'],
  ['admin suggestions [cat] [all]', 'players\' ideas, newest first (all: include handled ones)'],
  ['admin suggestions done <n>', 'mark one handled (or undo <n>, delete <n>)'],
];

// ---------- suggestions: players' ideas, kept in the meta table like bans, so a town wipe keeps them ----------
const CATS = { blueprints: 'new buildings', features: 'new things to do', jobs: 'jobs and careers', balance: 'prices, pay and pacing', bugs: 'something broken or confusing', story: 'townsfolk, writing and places', other: 'anything else' };
const MAX_SUGG = 500, SUGG_PER_DAY = 10, SUGG_LEN = 500;
const catOf = w => { w = String(w || '').toLowerCase().replace(/[:,.]$/, ''); return w && Object.keys(CATS).find(c => c === w || c === w + 's' || (w.length >= 3 && c.startsWith(w))); };
async function loadSugg() { try { return JSON.parse(await ctx.store.getMeta('suggestions') || '[]'); } catch (e) { return []; } }
const saveSugg = list => ctx.store.putMeta('suggestions', JSON.stringify(list));
function suggestUsage(p) {
  out(p, `Got an idea for Bootstrap? ${C('w', 'suggest &lt;category&gt; &lt;your idea&gt;')}   ${C('d', 'e.g. suggest blueprints a bakery on Main Street')}`);
  out(p, C('d', '  Categories: ') + Object.entries(CATS).map(([k, v]) => `${C('w', k)} ${C('d', '(' + v + ')')}`).join(', '));
}
async function suggest(p, args) {
  const words = String(args || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return suggestUsage(p);
  const cat = catOf(words[0]); if (cat) words.shift();
  const text = words.join(' ').slice(0, SUGG_LEN);
  if (text.length < 3) { out(p, `What's the idea? ${C('d', `(suggest ${cat || 'features'} &lt;your idea&gt;)`)}`); return; }
  const list = await loadSugg(), today = W.dayNum();
  if (list.filter(s => s.by === p.name && s.day === today).length >= SUGG_PER_DAY) { out(p, C('y', `That's ${SUGG_PER_DAY} suggestions today. Thank you! Save the rest for tomorrow.`)); return; }
  const id = list.reduce((a, s) => Math.max(a, s.id), 0) + 1;
  list.push({ id, by: p.name, cat: cat || 'other', text, at: new Date().toISOString(), day: today, done: false });
  while (list.length > MAX_SUGG) { const i = list.findIndex(s => s.done); list.splice(i >= 0 ? i : 0, 1); } // drop the oldest handled ones first
  await saveSugg(list);
  out(p, `You drop a note in the suggestion box at Town Hall. ${C('G', 'Thanks!')} ${C('d', `(#${id}, ${cat || 'other'}${cat ? '' : '; start with a category next time: suggest blueprints ...'})`)}`);
  for (const a of online()) if (a !== p && isAdmin(a)) out(a, C('M', '[SUGGESTION] ') + `${esc(p.display)} (${cat || 'other'}): ${esc(text)}`);
}
async function cmdSuggestions(p, rest) {
  const list = await loadSugg(), a1 = (rest[0] || '').toLowerCase();
  if (['done', 'undo', 'delete', 'del', 'remove'].includes(a1)) {
    const n = parseInt(String(rest[1] || '').replace('#', ''), 10), s = list.find(x => x.id === n);
    if (!s) { out(p, C('y', `No suggestion #${esc(rest[1] || '?')}.`)); return; }
    if (a1 === 'done') s.done = true; else if (a1 === 'undo') s.done = false; else list.splice(list.indexOf(s), 1);
    await saveSugg(list);
    out(p, `Suggestion #${n} ${a1 === 'done' ? 'marked done' : a1 === 'undo' ? 'is open again' : 'deleted'}.`); return;
  }
  const all = rest.some(w => w.toLowerCase() === 'all'), cat = rest.map(catOf).find(Boolean);
  const open = list.filter(s => !s.done), counts = Object.keys(CATS).map(c => [c, open.filter(s => s.cat === c).length]).filter(([, n]) => n);
  out(p, C('C', 'Suggestions') + C('d', `   ${open.length} open, ${list.length - open.length} done${counts.length ? '; ' + counts.map(([c, n]) => `${c} ${n}`).join(', ') : ''}`));
  const show = list.filter(s => (all || !s.done) && (!cat || s.cat === cat));
  if (!show.length) { out(p, C('d', `  Nothing ${all ? '' : 'open '}${cat ? 'in ' + cat + ' ' : ''}yet.`)); return; }
  for (const s of show.slice(-40).reverse()) out(p, `  ${C(s.done ? 'd' : 'Y', '#' + s.id)} ${C('d', s.at.slice(0, 10))} ${C('w', esc(displayName(s.by)))} ${C('y', '[' + s.cat + ']')} ${s.done ? C('d', esc(s.text) + ' (done)') : esc(s.text)}`);
  if (show.length > 40) out(p, C('d', `  ...and ${show.length - 40} older. (admin suggestions <category> narrows it down)`.replace('<', '&lt;').replace('>', '&gt;')));
  out(p, C('d', '  (admin suggestions done &lt;n&gt; when you\'ve handled one; admin suggestions all shows those too)'));
}
const displayName = n => { const x = G.players.get(n); return x ? x.display : n; };

async function run(p, args) {
  if (!isAdmin(p)) { out(p, 'Old Pete would have an opinion about "admin". (help)'); return; }
  const [sub0, ...rest] = String(args).trim().split(/\s+/), sub = (sub0 || '').toLowerCase();
  const who = () => { const n = (rest[0] || '').toLowerCase(), t = G.players.get(n); if (!t) out(p, C('y', `No player called "${esc(rest[0] || '')}".`)); return t; };
  const confirmed = rest[rest.length - 1] === 'confirm';
  switch (sub) {
    case '': case 'help':
      out(p, C('Y', '=== Admin ===') + C('d', `   admins: ${[...ADMINS].join(', ')}`));
      for (const [c, d] of HELP) out(p, `  ${C('w', esc(c.padEnd(30)))}${d}`);
      return;
    case 'players': case 'who': {
      const all = [...G.players.values()].sort((a, b) => b.st.lastSeen - a.st.lastSeen);
      out(p, C('C', `Players (${all.length}, ${online().length} online)`));
      for (const x of all) out(p, `  ${C(x.conn ? 'G' : 'w', esc(x.display.padEnd(16)))} ${money(x.st.cash).padStart(12)}   ${C('d', (x.conn ? 'online' : `seen ${fmtT(now() - x.st.lastSeen)} ago`).padEnd(18))} ${C('d', esc(require('./game/map').roomName(x.st.room)))}${bans.has(x.name) ? C('R', '  BANNED') : ''}${ADMINS.has(x.name) ? C('M', '  admin') : ''}`);
      return;
    }
    case 'give': {
      const t = who(); if (!t) return;
      const n = parseFloat(String(rest[1] || '').replace(/[$,]/g, ''));
      if (!isFinite(n) || n === 0 || Math.abs(n) > 1e9) { out(p, C('y', 'Give how much? (admin give <player> <amount>)')); return; }
      t.st.cash = Math.max(0, t.st.cash + n); t.dirty = true;
      out(p, `${esc(t.display)} now has ${money(t.st.cash)}.`);
      if (t !== p) out(t, C('M', n > 0 ? `The town office credits you ${money(n)}.` : `The town office takes back ${money(-n)}.`));
      console.log(`[admin] ${p.name} gave ${n} to ${t.name}`);
      return;
    }
    case 'announce': case 'say': {
      const msg = rest.join(' ').trim(); if (!msg) { out(p, C('y', 'Announce what?')); return; }
      for (const x of online()) { out(x, C('M', '[ANNOUNCEMENT] ') + esc(msg)); send(x, { t: 'alert' }); }
      return;
    }
    case 'kick': {
      const t = who(); if (!t) return;
      out(p, kick(t, 'You were disconnected by an admin.') ? `Kicked ${esc(t.display)}.` : `${esc(t.display)} isn't online.`);
      return;
    }
    case 'ban': {
      const t = who(); if (!t) return;
      if (t === p) { out(p, C('y', 'You can\'t ban yourself.')); return; }
      bans.add(t.name); t.tok = null; t.dirty = true; await saveBans();
      kick(t, 'Your account has been banned.');
      out(p, `Banned ${esc(t.display)}. They can't log in until you unban them.`); console.log(`[admin] ${p.name} banned ${t.name}`);
      return;
    }
    case 'unban': {
      const n = (rest[0] || '').toLowerCase();
      if (!bans.delete(n)) { out(p, C('y', `${esc(rest[0] || '?')} isn't banned.`)); return; }
      await saveBans(); out(p, `Unbanned ${esc(n)}.`); return;
    }
    case 'password': case 'pass': {
      const t = who(); if (!t) return;
      const tmp = tempPass();
      t.pass = ctx.hashPass(tmp); t.tok = null; t.dirty = true;
      kick(t, 'Your password was reset by an admin. Log in with the temporary password they give you.');
      out(p, `${esc(t.display)}'s temporary password is ${C('Y', tmp)}. Give it to them privately; they can change it with ${C('w', 'password')} once they log in.`);
      console.log(`[admin] ${p.name} reset the password for ${t.name}`);
      return;
    }
    case 'reset': {
      const t = who(); if (!t) return;
      if (!confirmed) { out(p, C('y', `This starts ${esc(t.display)} over with $20 and gives their lots back. Type admin reset ${esc(t.name)} confirm.`)); return; }
      await backup(`before resetting ${t.name}`);
      resetPlayer(t);
      if (t.conn) { out(t, C('M', 'An admin has reset your character. You\'re back at the start.')); require('./game/commands').arrive(t); }
      out(p, `Reset ${esc(t.display)}. (A backup was saved first.)`); console.log(`[admin] ${p.name} reset ${t.name}`);
      return;
    }
    case 'unpin': return require('./game/bulletin').cmdUnpin(p, rest[0] || '?');
    case 'pete': return require('./game/pete').cmdAdmin(p, rest);
    case 'suggestions': case 'suggestion': case 'suggest': case 'ideas': return cmdSuggestions(p, rest);
    case 'save':
      await ctx.flush(true); out(p, 'Everything is saved.'); return;
    case 'backup': {
      const n = await backup(`by ${p.name}`);
      out(p, `Backup saved. ${n} kept (the newest ${MAX_BACKUPS}).`); return;
    }
    case 'backups': {
      const list = await listBackups();
      if (!list.length) { out(p, 'No backups yet. (admin backup)'); return; }
      out(p, C('C', 'Backups') + C('d', '   (admin restore &lt;n&gt; confirm)'));
      list.forEach((b, i) => out(p, `  ${C('w', String(i + 1))}) ${esc(b.at.replace('T', ' ').slice(0, 19))} UTC   ${b.players} players   ${C('d', esc(b.reason || ''))}`));
      return;
    }
    case 'restore': {
      const list = await listBackups(), b = list[parseInt(rest[0], 10) - 1];
      if (!b) { out(p, C('y', 'Restore which backup? (admin backups lists them)')); return; }
      if (!confirmed) { out(p, C('y', `This rolls the whole town back to ${esc(b.at)}. Everything since is lost (a backup of now is saved first). Type admin restore ${rest[0]} confirm.`)); return; }
      let snap; try { snap = JSON.parse(await ctx.store.getMeta(b.key)); } catch (e) {}
      if (!snap) { out(p, C('R', 'That backup is missing or damaged.')); return; }
      await backup(`before restoring ${b.at}`);
      await ctx.load(snap.world, snap.players);
      for (const x of online()) { out(x, C('M', `[ANNOUNCEMENT] The town has been rolled back to ${esc(b.at.slice(0, 16).replace('T', ' '))} UTC.`)); require('./game/commands').look(x); }
      console.log(`[admin] ${p.name} restored ${b.key}`);
      return;
    }
    case 'wipe': {
      if (!confirmed) { out(p, C('y', 'This gives everyone a brand-new town: all money, buildings, townsfolk and progress are gone. Accounts and passwords stay. A backup is saved first. Type admin wipe confirm.')); return; }
      await backup(`before wipe by ${p.name}`);
      G.world = W.createWorld();
      for (const x of G.players.values()) { x.st = P.freshState(); x.dirty = true; }
      await ctx.flush(true);
      for (const x of online()) { out(x, C('M', '[ANNOUNCEMENT] The town has been reset. Everyone starts fresh.')); require('./game/commands').arrive(x); }
      console.log(`[admin] ${p.name} wiped the town`);
      return;
    }
  }
  out(p, C('y', `Unknown admin command "${esc(sub)}". (admin help)`));
}

module.exports = { init, run, isAdmin, isBanned, ADMINS, suggest };
