'use strict';
// Bootstrap: one shared town on one server. Players connect through the terminal page (public/index.html).
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const openStore = require('./store');
const { G, now, send, out, toRoom } = require('./game/state');
const { C, esc, fmtT, money } = require('./game/util');
const W = require('./game/world');
const P = require('./game/player');
const CMD = require('./game/commands');
const D = require('./game/data');
const ADMIN = require('./admin');
const PETE = require('./game/pete');
const GOALS = require('./game/goals');
const THREED = require('./game/threed');
const LOOKS = require('./game/looks');

const PORT = Number(process.env.PORT) || 3000;
const FLUSH_MS = 30 * 1000;
const CLIENT = fs.readFileSync(path.join(__dirname, 'public', 'index.html'));
let store;

// ---------- accounts ----------
function hashPass(p) { const salt = crypto.randomBytes(16).toString('hex'); return salt + ':' + crypto.scryptSync(p, salt, 32).toString('hex'); }
function checkPass(p, stored) {
  const [salt, h] = String(stored).split(':'); if (!salt || !h) return false;
  const a = crypto.scryptSync(p, salt, 32), b = Buffer.from(h, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const tokHash = t => crypto.createHash('sha256').update(String(t)).digest('hex');
function fromRecord(rec) {
  let st = null; try { st = rec.save ? JSON.parse(rec.save) : null; } catch (e) {}
  return { name: rec.name, display: rec.display, pass: rec.pass, tok: rec.tok, st: P.fixState(st || P.freshState()), conn: null, dirty: false };
}
const toRecord = p => ({ name: p.name, display: p.display, pass: p.pass, tok: p.tok, save: JSON.stringify(p.st), networth: P.netWorth(p) });

// ---------- saving ----------
async function flush(all) {
  for (const p of G.players.values()) if (p.dirty || all || p.conn) { p.dirty = false; try { await store.put(toRecord(p)); } catch (e) { p.dirty = true; console.error(`[${p.name}] save failed:`, e.message); } }
  try { await store.putMeta('world', W.saveWorld()); } catch (e) { console.error('world save failed:', e.message); }
}

// Roll the whole town back to a backup (admin restore). Online players stay connected.
async function loadSnapshot(world, recs) {
  G.world = W.loadWorld(world);
  const seen = new Set();
  for (const rec of recs) {
    const fresh = fromRecord(rec), cur = G.players.get(rec.name);
    if (cur) { cur.st = fresh.st; cur.dirty = true; } // passwords stay as they are now
    else G.players.set(rec.name, Object.assign(fresh, { dirty: true }));
    seen.add(rec.name);
  }
  for (const p of G.players.values()) if (!seen.has(p.name)) { p.st = P.freshState(); p.dirty = true; } // joined after the backup
  G.world.realAt = Date.now();
  await flush(true);
}

// ---------- time ----------
function step(dt) { W.tickWorld(dt); for (const p of G.players.values()) P.tickPlayer(p, dt); }
function catchUp(sec) { // the server was asleep: replay the missed time quickly, in coarse steps
  if (sec < 2) return;
  const t0 = Date.now();
  G.catchup = true;
  const chunk = sec > 6 * 3600 ? 60 : 10;
  while (sec > 0) { const dt = Math.min(chunk, sec); step(dt); sec -= dt; }
  G.catchup = false;
  if (sec > 60) console.log(`Caught up on ${Math.round(sec)}s of missed time in ${Date.now() - t0}ms`);
}
function pushUI(p) {
  if (!p.conn || p.conn.stage !== 'play') return; // not while typing a password
  const u = CMD.ui(p);
  if (u.prompt !== p.lastPrompt) { p.lastPrompt = u.prompt; send(p, { t: 'prompt', v: u.prompt }); }
  if (u.status !== p.lastStatus) { p.lastStatus = u.status; send(p, { t: 'status', v: u.status }); }
  THREED.push(p);
}

// ---------- connecting ----------
function welcomeBack(p) {
  const st = p.st, a = st.away;
  out(p, C('Y', `Welcome back to Bootstrap, ${esc(p.display)}.`));
  if (a && now() - a.t > 60) {
    out(p, C('C', `While you were away (${fmtT(now() - a.t)})...`));
    if (a.act) out(p, `  You kept ${D.JOBS[a.act].ing}${st.act !== a.act ? ', until you stopped' : ''}.`);
    const dc = st.cash - a.cash; out(p, `  Cash: ${C(dc >= 0 ? 'Y' : 'R', (dc >= 0 ? '+' : '') + money(dc))}`);
    const ds = st.stats.shifts - a.shifts; if (ds) out(p, `  Shifts worked: ${ds}`);
    for (const sk of D.SKILLS) { const x = (a.skills[sk] || 1), y = P.lvl(st, sk); if (y > x) out(p, C('Y', `  ${sk} ${x} → ${y}`)); }
    const fresh = G.world.log.filter(e => e.t > a.t).slice(-5);
    if (fresh.length) { out(p, C('C', '  Around town:')); for (const e of fresh) out(p, '    ' + esc(e.text)); }
    const unread = (st.notices || []).filter(n => !n.read);
    if (unread.length) { out(p, C('M', `  You have ${unread.length} new notice${unread.length > 1 ? 's' : ''}:`)); for (const n of unread.slice(-5)) out(p, '    ' + n.h); if (unread.length > 5) out(p, C('d', '    (notices shows the rest)')); for (const n of st.notices) n.read = true; }
    if (now() - a.t > D.OFFLINE_CAP) out(p, C('d', '  (Work stops after 36 hours away.)'));
  }
  out(p, '');
  CMD.look(p);
}
function attach(conn, p, isNew) {
  const old = p.conn;
  if (old && old !== conn) { try { old.send(JSON.stringify({ t: 'out', h: C('y', 'You logged in somewhere else.'), c: '' })); old.close(); } catch (e) {} }
  p.conn = conn; conn.player = p; p.lastPrompt = p.lastStatus = null; p.threed = false; p.lastScene = null;
  if (isNew) CMD.arrive(p); else welcomeBack(p);
  p.st.lastSeen = now(); p.st.away = null; p.dirty = true;
  toRoom(p.st.room, p, C('d', `${esc(p.display)} ${isNew ? 'climbs down from a truck.' : 'is here.'}`));
  const tok = crypto.randomBytes(24).toString('hex');
  p.tok = tokHash(tok);
  conn.send(JSON.stringify({ t: 'token', v: tok }));
  store.put(toRecord(p)).catch(e => console.error('save failed', e.message));
  pushUI(p);
}
function detach(conn) {
  const p = conn.player;
  if (!p || p.conn !== conn) return;
  p.conn = null;
  p.st.lastSeen = now();
  p.st.away = { t: now(), cash: p.st.cash, shifts: p.st.stats.shifts, act: p.st.act, skills: Object.fromEntries(D.SKILLS.map(s => [s, P.lvl(p.st, s)])) };
  p.dirty = true;
  toRoom(p.st.room, p, C('d', `${esc(p.display)} heads off.`));
}

function greet(conn) {
  const o = (h) => conn.send(JSON.stringify({ t: 'out', h, c: '' }));
  o(C('Y', 'BOOTSTRAP') + C('d', `   a small town, population ${W.population()}`));
  o('');
  o('You hitchhike into a tiny, half-empty town with $20 in your pocket. Work odd jobs, make friends,');
  o('buy a lot, build a home and a business, and help everyone else turn Bootstrap back into a real town.');
  o(C('d', 'Everything takes real time and keeps going while you\'re away, so it\'s a game you check in on.'));
  o('');
  o(C('y', 'Early test: the game is still being built, and the town may be reset now and then.'));
  o('');
  o(C('w', 'New here? Pick a name to start.') + C('d', ' Coming back? Type your name and password.'));
  conn.send(JSON.stringify({ t: 'prompt', v: 'Name: ' }));
  conn.stage = 'name';
}
async function onLogin(conn, line) {
  const o = (h) => conn.send(JSON.stringify({ t: 'out', h, c: '' }));
  const prompt = (v, mask) => { conn.send(JSON.stringify({ t: 'mask', on: !!mask })); conn.send(JSON.stringify({ t: 'prompt', v })); };
  const v = String(line).trim();
  switch (conn.stage) {
    case 'name': {
      if (!/^[A-Za-z]{3,16}$/.test(v)) { o(C('y', 'Names are 3 to 16 letters, no spaces.')); return prompt('Name: '); }
      conn.name = v.toLowerCase(); conn.display = v[0].toUpperCase() + v.slice(1).toLowerCase();
      o(C('echo', '> ' + esc(conn.display)));
      if (Object.values(D.NPCS).some(n => n.n.toLowerCase().split(' ').includes(conn.name))) { o(C('y', 'That name belongs to someone in town already. Pick another.')); return prompt('Name: '); }
      if (G.players.has(conn.name)) { conn.stage = 'pass'; return prompt('Password: ', true); }
      o(`${C('w', esc(conn.display))} is a new name. Choose a password (at least 4 characters).`);
      conn.stage = 'newpass'; return prompt('New password: ', true);
    }
    case 'pass': {
      const p = G.players.get(conn.name);
      if (!p || !checkPass(v, p.pass)) {
        conn.tries = (conn.tries || 0) + 1; o(C('R', 'Wrong password.'));
        if (conn.tries >= 3) { o('Too many tries.'); return conn.close(); }
        return prompt('Password: ', true);
      }
      if (ADMIN.isBanned(p.name)) { o(C('R', 'This account has been banned.')); return conn.close(); }
      conn.stage = 'play'; prompt('', false); return attach(conn, p, false);
    }
    case 'cpold': case 'cpnew': case 'cpconfirm': {
      const p = conn.player, back = msg => { o(msg); conn.stage = 'play'; prompt('', false); p.lastPrompt = p.lastStatus = null; pushUI(p); };
      if (!p || p.conn !== conn) return;
      if (conn.stage === 'cpold') { if (!checkPass(v, p.pass)) return back(C('y', 'That\'s not your current password. Nothing changed.')); conn.stage = 'cpnew'; return prompt('New password: ', true); }
      if (conn.stage === 'cpnew') { if (v.length < 4 || v.length > 100) return back(C('y', 'Passwords need at least 4 characters. Nothing changed.')); conn.newpass = v; conn.stage = 'cpconfirm'; return prompt('Type it again: ', true); }
      if (v !== conn.newpass) return back(C('y', 'Those didn\'t match. Nothing changed.'));
      p.pass = hashPass(v); p.dirty = true; conn.newpass = null;
      return back(C('G', 'Password changed.'));
    }
    case 'newpass': {
      if (v.length < 4 || v.length > 100) { o(C('y', 'At least 4 characters, please.')); return prompt('New password: ', true); }
      conn.newpass = v; conn.stage = 'confirm'; return prompt('Type it again: ', true);
    }
    case 'confirm': {
      if (v !== conn.newpass) { o(C('y', "Those didn't match. Try again.")); conn.stage = 'newpass'; return prompt('New password: ', true); }
      if (G.players.has(conn.name)) { o(C('y', 'Someone just took that name. Pick another.')); conn.stage = 'name'; return prompt('Name: ', false); }
      const p = { name: conn.name, display: conn.display, pass: hashPass(v), tok: null, st: P.freshState(), conn: null, dirty: true };
      G.players.set(p.name, p);
      console.log(`[${p.name}] new player`);
      W.townLog(`${p.display} arrived in town.`);
      // before you arrive: what you look like (game/looks.js), one question at a time
      conn.newp = p; conn.stage = 'look0'; p.st.look = { ...LOOKS.DEFAULT };
      o(''); o(`${C('w', 'One more thing: what do you look like?')} ${C('d', 'Type a number or a name. (You can change it later at the motel, or in a home of your own: appearance.)')}`);
      o(LOOKS.question(0)); return prompt(LOOKS.PARTS[0][1] + ': ', false);
    }
    case 'look0': case 'look1': case 'look2': case 'look3': {
      const i = +conn.stage.slice(4), [k, q, opts] = LOOKS.PARTS[i], p = conn.newp;
      if (!p) { conn.stage = 'name'; return prompt('Name: ', false); }
      const pick = LOOKS.pick(opts, v);
      if (!pick) { o(C('y', `Pick one of these (a number or the name):`)); o(LOOKS.question(i)); return prompt(q + ': ', false); }
      o(C('echo', `> ${q}: ${esc(pick)}`)); p.st.look[k] = pick; p.dirty = true;
      if (i + 1 < LOOKS.PARTS.length) { conn.stage = 'look' + (i + 1); o(LOOKS.question(i + 1)); return prompt(LOOKS.PARTS[i + 1][1] + ': ', false); }
      o(C('G', `${esc(p.display)}: ${LOOKS.describe(p.st)}, in a ${p.st.look.cloth} shirt.`));
      conn.newp = null; conn.stage = 'play'; prompt('', false); return attach(conn, p, true);
    }
  }
}
async function onMessage(conn, raw) {
  const t = Date.now();
  conn.bucket = Math.min(20, (conn.bucket ?? 20) + (t - (conn.lastMsg || t)) / 100); conn.lastMsg = t;
  if (conn.bucket < 1) return; conn.bucket--;
  let m; try { m = JSON.parse(raw); } catch (e) { return; }
  if (!m || typeof m !== 'object' || m.t === 'ping') return;
  if (m.t === 'cols') { const n = parseInt(m.v, 10); if (n >= 20 && n <= 400) conn.cols = n; return; } // how wide the player's screen is, in characters
  if (m.t === 'hello') {
    if (conn.stage) return;
    if (typeof m.tok === 'string' && m.tok) {
      const h = tokHash(m.tok), p = [...G.players.values()].find(x => x.tok === h);
      if (p && !ADMIN.isBanned(p.name)) { conn.stage = 'play'; return attach(conn, p, false); }
    }
    return greet(conn);
  }
  if (typeof m.v !== 'string') return;
  if (conn.stage !== 'play') { if (m.t === 'cmd') return onLogin(conn, m.v); return; }
  const p = conn.player; if (!p || p.conn !== conn) return;
  if (m.t === 't3on') { if (!p.threed) { p.threed = true; p.lastScene = p.lastOthers = null; } return THREED.push(p); } // still in 3D after a reconnect
  if (m.t === 't3panel') { p.srvPanel = null; return; } // they closed a panel the server gave them
  if (m.t === 'pos') return THREED.onPos(p, m.v); // where their 3D avatar is standing
  if (m.t === 't3err') { console.error(`[3d] ${p.name}: ${m.v.slice(0, 600)}`); p.threed = false; p.lastScene = null; return; } // the 3D view failed in their browser
  if (m.t === 'cmd') {
    if (/^\s*logout\s*$/i.test(m.v)) { out(p, 'You head off for the night. See you soon.'); send(p, { t: 'token', v: null }); p.tok = null; p.dirty = true; return setTimeout(() => conn.close(), 100); }
    if (/^\s*admin\b/i.test(m.v)) {
      out(p, C('echo', '> ' + esc(m.v.trim().replace(/^(admin\s+pass(word)?\s+\S+).*/i, '$1'))));
      try { await ADMIN.run(p, m.v.trim().replace(/^admin\s*/i, '')); } catch (e) { console.error(`[${p.name}] admin error:`, e); out(p, C('R', 'That admin command failed: ' + esc(e.message))); }
      return pushUI(p);
    }
    const peteQ = PETE.match(p, m.v);
    if (peteQ !== null) { // a question for Old Pete (Claude Haiku); runs in the background so the game keeps going
      out(p, C('echo', '> ' + esc(m.v.trim())));
      PETE.ask(p, peteQ).catch(e => console.error('[pete]', e)).finally(() => pushUI(p));
      return pushUI(p);
    }
    if (/^\s*(sugg\w*|ideas?|feedback)\b/i.test(m.v)) { // ideas go in the suggestion box (admin suggestions reads them)
      out(p, C('echo', '> ' + esc(m.v.trim())));
      try { await ADMIN.suggest(p, m.v.trim().replace(/^\S+\s*/, '')); } catch (e) { console.error(`[${p.name}] suggest error:`, e); out(p, C('R', 'The suggestion box is jammed. Try again in a minute.')); }
      return pushUI(p);
    }
    if (/^\s*(password|passwd|changepassword)\s*$/i.test(m.v)) {
      out(p, C('echo', '> password'));
      out(p, 'Changing your password. Type your current password (or anything else wrong to cancel).');
      conn.stage = 'cpold'; send(p, { t: 'mask', on: true }); send(p, { t: 'prompt', v: 'Current password: ' });
      return;
    }
    try { CMD.run(p, m.v); GOALS.check(p); } catch (e) { console.error(`[${p.name}] error running "${m.v}":`, e); out(p, C('R', 'Something went wrong running that command. It has been logged.')); }
    p.st.lastSeen = now(); p.dirty = true; pushUI(p);
  } else if (m.t === 'tab') {
    const r = CMD.complete(p, m.v.slice(0, 300));
    if (r.v) send(p, { t: 'tab', v: r.v }); else if (r.list && r.list.length > 1) out(p, C('d', esc(r.list.join('  '))));
  }
}

// ---------- start ----------
async function main() {
  store = await openStore();
  G.world = W.loadWorld(await store.getMeta('world'));
  for (const rec of await store.all()) G.players.set(rec.name, fromRecord(rec));
  console.log(`Loaded the town (${G.players.size} players) from ${store.kind}`);
  await ADMIN.init({ store, flush, toRecord, hashPass, load: loadSnapshot });
  console.log(ADMIN.ADMINS.size ? `Admins: ${[...ADMIN.ADMINS].join(', ')}` : 'No admins set (ADMINS=name,name to add some).');
  catchUp(Math.floor((Date.now() - G.world.realAt) / 1000));

  const server = http.createServer((req, res) => {
    const url = (req.url || '/').split('?')[0];
    if (url === '/' || url === '/index.html') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' }); return res.end(CLIENT); }
    if (url === '/health') { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end('ok'); }
    res.writeHead(404, { 'content-type': 'text/plain' }); res.end('Not found');
  });
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 });
  wss.on('connection', conn => {
    conn.on('message', raw => onMessage(conn, raw).catch(e => console.error(e)));
    conn.on('close', () => detach(conn));
    conn.on('error', () => {});
  });

  let last = Date.now(), goalTick = 0;
  setInterval(() => {
    const n = Math.floor((Date.now() - last) / 1000); if (n < 1) return; last += n * 1000;
    try {
      if (n > 5) catchUp(n); else for (let i = 0; i < n; i++) step(1);
      for (const p of G.players.values()) pushUI(p);
      if (++goalTick % 15 === 0) for (const p of G.players.values()) if (p.conn) GOALS.check(p); // shifts finishing on their own
    } catch (e) { console.error('tick error:', e); }
  }, 250);
  setInterval(() => { for (const p of G.players.values()) if (p.threed) THREED.pushOthers(p); }, 200); // other players' live spots, for the 3D view
  setInterval(() => flush(false), FLUSH_MS);

  let stopping = false;
  const stop = async () => {
    if (stopping) return; stopping = true;
    console.log('Saving the town before shutting down...');
    for (const p of G.players.values()) if (p.conn) out(p, C('y', 'The server is restarting. Everything is saved; refresh in a minute.'));
    await flush(true); await store.close(); process.exit(0);
  };
  process.on('SIGTERM', stop); process.on('SIGINT', stop);

  server.listen(PORT, () => {
    console.log('Bootstrap is running.');
    console.log(`  On this computer:  http://localhost:${PORT}`);
    for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) if (a.family === 'IPv4' && !a.internal) console.log(`  On your Wi-Fi:     http://${a.address}:${PORT}`);
  });
}
main().catch(e => { console.error(e); process.exit(1); });
