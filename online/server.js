'use strict';
// Bootstrap City online: one game world, many players.
// Each logged-in player runs their own copy of the game (game/core.js) in a sandbox; the server
// sends their output to their browser and adds the shared parts: who, say, tell, shout, send, top.
const http = require('http');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const os = require('os');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const openStore = require('./store');

const PORT = Number(process.env.PORT) || 3000;
const GRACE_MS = 60 * 1000;      // keep a dropped player's game running this long, in case they reconnect
const FLUSH_MS = 30 * 1000;      // write changed saves to storage this often
const MAX_LINE = 300;

const CORE = new vm.Script(fs.readFileSync(path.join(__dirname, 'game', 'core.js'), 'utf8'), { filename: 'core.js' });
const EXTRA = new vm.Script(`
function __room(){return S.room;}
function __info(){return {name:S.name,room:S.room,roomName:rn(S.room),title:title(),nw:netWorth(),doing:S.travel?'on the move':actName()};}
function __cash(d){if(!Number.isFinite(d))return false;if(d<0&&S.cash<-d)return false;S.cash+=d;save();return true;}
function __tab(v){
  const MPV=['who','top','tell','shout','send','logout'];
  const parts=v.split(' ');
  if(parts.length===1){const m=[...new Set([...VERBS,...MPV])].filter(x=>x.startsWith(v.toLowerCase()));return m.length===1?{v:m[0]+' '}:{list:m};}
  const w=parts.slice(1).join(' ').toLowerCase();
  const pool=parts[0]==='goto'?[...Object.keys(ROOMS),...Object.values(ROOMS).map(r=>r.n.toLowerCase())]:
    ['talk','flirt','date'].includes(parts[0])?Object.values(NPCS).filter(n=>n.room===S.room).map(n=>n.n.toLowerCase()):
    ['tell','send'].includes(parts[0])?__mp.online().map(n=>n.toLowerCase()):
    parts[0]==='look'?Object.keys(ROOMS[S.room].things||{}):
    parts[0]==='wear'?S.wardrobe.slice():
    [...Object.keys(CARS).map(k=>k.toLowerCase()),...Object.keys(CLOTHES),...BIZ.map(b=>b.id),...Object.values(GEAR).flat().filter(Boolean).map(t=>t.n)];
  const m=pool.find(x=>x.startsWith(w));return m?{v:parts[0]+' '+m}:{};
}`, { filename: 'extra.js' });
const CLIENT = fs.readFileSync(path.join(__dirname, 'public', 'index.html'));

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const C = (c, t) => `<span class="${c}">${t}</span>`;
const money = n => '$' + Math.round(n).toLocaleString('en-US');

function hashPass(p) {
  const salt = crypto.randomBytes(16).toString('hex');
  return salt + ':' + crypto.scryptSync(p, salt, 32).toString('hex');
}
function checkPass(p, stored) {
  const [salt, h] = String(stored).split(':');
  if (!salt || !h) return false;
  const a = crypto.scryptSync(p, salt, 32), b = Buffer.from(h, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const tokHash = t => crypto.createHash('sha256').update(String(t)).digest('hex');

let store;
const sessions = new Map(); // account name -> Session

const others = (room, except) => [...sessions.values()].filter(s => s !== except && s.ctx && s.room === room);
function toRoom(room, except, html) { for (const s of others(room, except)) s.out(html); }
function toAll(html, except) { for (const s of sessions.values()) if (s !== except) s.out(html); }
// ---------- the shared stock market ----------
// One set of prices for everyone. Prices drift every 2 minutes, earnings surprises hit everyone at once,
// and big orders move the price: the more money compared with a stock's liquidity, the bigger the move.
const MARKET_STEP_MS = 120 * 1000;
const LIQUIDITY = { PEAR: 5e7, GLOBO: 2e7, FIZZ: 1.5e7, OILY: 3e7, RKT: 5e6, MEME: 1e6 };
const MAX_IMPACT = 0.25;
let market = null; // {tick, stocks:{SYM:{p,last,trend,v,n}}}
let marketDirty = false;
const rf = (a, b) => a + Math.random() * (b - a);
function stockList() { // read the stock list from the game itself, so new stocks show up automatically
  const el = () => ({ textContent: '', addEventListener() {} });
  const els = { out: { childNodes: { length: 0 }, appendChild() {}, removeChild() {} }, cmd: el(), prompt: el(), status: el() };
  const ctx = vm.createContext({
    document: { getElementById: id => els[id], createElement: () => ({}), addEventListener() {} }, addEventListener() {},
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, setInterval() {}, setTimeout() {}, clearInterval() {}, clearTimeout() {}, console,
  });
  CORE.runInContext(ctx);
  return JSON.parse(vm.runInContext('JSON.stringify(STOCKS)', ctx));
}
function openMarket(saved) {
  const list = stockList();
  let old = null; try { old = saved ? JSON.parse(saved) : null; } catch (e) {}
  market = { tick: (old && old.tick) || 0, stocks: {} };
  for (const s of list) {
    const o = old && old.stocks && old.stocks[s.s];
    market.stocks[s.s] = o ? { ...o, v: s.v, n: s.n } : { p: s.p, last: s.p, trend: 0, v: s.v, n: s.n };
  }
}
function marketNews(html) { for (const s of sessions.values()) if (s.ctx) { try { s.ctx.news(html); } catch (e) {} } }
function marketStep() {
  for (const q of Object.values(market.stocks)) {
    if (Math.random() < .06) q.trend = rf(-.002, .0021);
    q.last = q.p;
    q.p = Math.max(.5, q.p * (1 + q.trend + (Math.random() + Math.random() - 1) * q.v * .5));
  }
  if (Math.random() < .06) { // an earnings surprise, for everyone
    const syms = Object.keys(market.stocks), sym = syms[Math.floor(Math.random() * syms.length)], q = market.stocks[sym];
    const up = Math.random() < .5, pc = rf(.08, .25);
    q.p = Math.max(.5, q.p * (up ? 1 + pc : 1 - pc));
    const why = up ? ['beats earnings', 'announces a hit product', 'gets a buyout offer'] : ['misses earnings', 'recalls a product', 'loses its CEO to a yacht accident'];
    marketNews(`${esc(q.n)} (${C('w', sym)}) ${why[Math.floor(Math.random() * 3)]}. ${C(up ? 'G' : 'R', (up ? '+' : '-') + (pc * 100).toFixed(0) + '%')}`);
  }
  market.tick++; marketDirty = true;
}
function impact(sym, n) { const q = market.stocks[sym]; return q ? Math.min(MAX_IMPACT, Math.abs(n) * q.p / (LIQUIDITY[sym] || 1e7)) : 0; }
function quote(sym, n) { const q = market.stocks[sym]; if (!q) return 0; const i = impact(sym, n); return n >= 0 ? q.p * (1 + i / 2) : q.p * (1 - i / 2); }
function trade(sym, n) {
  const q = market.stocks[sym]; if (!q || !n) return;
  const i = impact(sym, n), before = q.p;
  q.p = Math.max(.5, n > 0 ? q.p * (1 + i) : q.p * (1 - i));
  marketDirty = true;
  const move = q.p / before - 1;
  if (Math.abs(move) >= .02) marketNews(`${move > 0 ? 'Heavy buying' : 'Heavy selling'} in ${C('w', sym)} pushes it ${C(move > 0 ? 'G' : 'R', (move > 0 ? 'up ' : 'down ') + Math.abs(move * 100).toFixed(0) + '%')}. Someone knows something.`);
}
async function saveMarket() { if (!marketDirty) return; marketDirty = false; try { await store.putMeta('market', JSON.stringify(market)); } catch (e) { marketDirty = true; console.error('market save failed:', e.message); } }

function findOnline(w) {
  w = String(w || '').toLowerCase();
  if (!w) return null;
  const all = [...sessions.values()];
  return all.find(s => s.name === w) || all.find(s => s.name.startsWith(w)) || null;
}

class Session {
  constructor(rec, conn) {
    this.rec = rec; this.name = rec.name; this.display = rec.display; this.conn = conn;
    this.timers = new Set(); this.ui = { prompt: null, status: null }; this.dirty = false; this.grace = null;
    const self = this;
    const el = () => ({ textContent: '', value: '', addEventListener() {}, focus() {} });
    this.els = {
      out: {
        childNodes: { length: 0 }, firstChild: null, scrollHeight: 0, scrollTop: 0, clientHeight: 0,
        appendChild(d) { self.send({ t: 'out', h: d.innerHTML, c: d.className || '' }); },
        removeChild() {},
        set innerHTML(v) { if (v === '') self.send({ t: 'clear' }); }, get innerHTML() { return ''; },
      },
      cmd: el(), prompt: el(), status: el(),
    };
    const timer = (fn, ms, repeat) => {
      const f = () => { try { fn(); } catch (e) { console.error(`[${self.name}]`, e); } };
      const h = repeat ? setInterval(f, ms) : setTimeout(f, ms);
      self.timers.add(h); return h;
    };
    const sandbox = {
      document: { getElementById: id => self.els[id], createElement: () => ({ className: '', innerHTML: '' }), addEventListener() {}, hidden: false },
      addEventListener() {}, getSelection: () => ({ toString: () => '' }),
      localStorage: {
        getItem: () => self.rec.save || null,
        setItem: (k, v) => { self.rec.save = v; self.dirty = true; },
        removeItem: () => { self.rec.save = null; self.dirty = true; },
      },
      setInterval: (fn, ms) => timer(fn, ms, true), setTimeout: (fn, ms) => timer(fn, ms, false),
      clearInterval: h => { clearInterval(h); self.timers.delete(h); }, clearTimeout: h => { clearTimeout(h); self.timers.delete(h); },
      console,
      __mp: {
        here: () => self.ctx && self.ctx.__room ? others(self.ctx.__room(), self).map(s => s.display) : [],
        online: () => [...sessions.values()].map(s => s.display),
        market: () => market,
        quote: (sym, n) => quote(sym, n),
        trade: (sym, n) => trade(sym, n),
      },
    };
    const t0 = Date.now();
    this.ctx = vm.createContext(sandbox);
    EXTRA.runInContext(this.ctx);  // helper functions first: the game calls them while it loads
    CORE.runInContext(this.ctx);   // loads the save and catches up on time away
    try { this.ctx.__mpStocks(); } catch (e) {}
    if (!this.ctx.__info().name) this.ctx.run(this.display); // a brand-new character takes the account name
    this.room = this.ctx.__room();
    console.log(`[${this.name}] game started in ${Date.now() - t0}ms`);
    this.pushUI();
  }
  send(m) { if (this.conn && this.conn.readyState === 1) this.conn.send(JSON.stringify(m)); }
  out(html, c) { this.send({ t: 'out', h: html, c: c || '' }); }
  pushUI() {
    if (!this.ctx) return;
    try { this.ctx.render(); } catch (e) {}
    const p = this.els.prompt.textContent, s = this.els.status.textContent;
    if (p !== this.ui.prompt) { this.ui.prompt = p; this.send({ t: 'prompt', v: p }); }
    if (s !== this.ui.status) { this.ui.status = s; this.send({ t: 'status', v: s }); }
  }
  resendUI() { this.ui = { prompt: null, status: null }; this.pushUI(); }
  checkRoom() {
    if (!this.ctx) return;
    const r = this.ctx.__room();
    if (r === this.room) return;
    const old = this.room; this.room = r;
    toRoom(old, this, C('d', `${esc(this.display)} leaves.`));
    toRoom(r, this, C('d', `${esc(this.display)} arrives.`));
  }
  async flush() {
    if (!this.dirty || !this.ctx) return;
    this.dirty = false;
    try { this.rec.networth = this.ctx.__info().nw; } catch (e) {}
    try { await store.put(this.rec); } catch (e) { this.dirty = true; console.error(`[${this.name}] save failed:`, e.message); }
  }
  async end() {
    if (!this.ctx) return;
    try { this.ctx.save(); } catch (e) {}
    await this.flush();
    for (const h of this.timers) { clearInterval(h); clearTimeout(h); }
    this.timers.clear(); this.ctx = null;
    if (sessions.get(this.name) === this) sessions.delete(this.name);
    toRoom(this.room, this, C('d', `${esc(this.display)} logs off.`));
  }

  async command(line) {
    line = String(line).slice(0, MAX_LINE);
    const trimmed = line.trim();
    const [v0 = '', ...rest] = trimmed.split(/\s+/);
    const verb = v0.toLowerCase(), args = rest.join(' ');
    const echo = () => this.out(C('echo', '> ' + esc(trimmed)));
    const me = esc(this.display);
    switch (verb) {
      case 'who': case 'players': {
        echo();
        const list = [...sessions.values()].filter(s => s.ctx);
        this.out(C('C', `Online now (${list.length})`));
        for (const s of list) {
          const i = s.ctx.__info();
          this.out(`  ${C(s === this ? 'Y' : 'G', esc(s.display.padEnd(16)))} ${esc(i.title.padEnd(22))} ${C('w', esc(i.roomName.padEnd(26)))} ${C('d', esc(i.doing))}`);
        }
        this.out(C('d', '  tell <name> <message> to talk privately; shout <message> to talk to everyone.'.replace(/</g, '&lt;').replace(/>/g, '&gt;')));
        return this.pushUI();
      }
      case 'top': case 'leaderboard': case 'richest': {
        echo();
        const rows = (await store.top(25)).map(r => ({ name: r.name, display: r.display, nw: r.networth || 0 }));
        for (const s of sessions.values()) if (s.ctx) {
          const nw = s.ctx.__info().nw, row = rows.find(r => r.name === s.name);
          if (row) row.nw = nw; else rows.push({ name: s.name, display: s.display, nw });
        }
        rows.sort((a, b) => b.nw - a.nw);
        this.out(C('C', 'Richest players in Bootstrap City'));
        rows.slice(0, 15).forEach((r, i) => this.out(`  ${String(i + 1).padStart(2)}. ${C(r.name === this.name ? 'Y' : 'w', esc(r.display.padEnd(16)))} ${money(r.nw).padStart(18)}${sessions.has(r.name) ? C('G', '  online') : ''}`));
        return this.pushUI();
      }
      case 'say': case "'": {
        echo();
        if (!args) { this.out('Say what?'); return; }
        this.out(`You say, "${esc(args)}"`);
        toRoom(this.ctx.__room(), this, `${C('G', me)} says, "${esc(args)}"`);
        return;
      }
      case 'emote': case ':': case 'me': {
        if (verb === 'me' && !args) break; // "me" alone is the stats command
        echo();
        if (!args) { this.out('Emote what?'); return; }
        const t = `${C('G', me)} ${esc(args)}`;
        this.out(t); toRoom(this.ctx.__room(), this, t);
        return;
      }
      case 'shout': case 'ooc': case 'yell': {
        echo();
        if (!args) { this.out('Shout what?'); return; }
        const t = `${C('C', '[city]')} ${C('G', me)}: ${esc(args)}`;
        this.out(t); toAll(t, this);
        return;
      }
      case 'tell': case 'whisper': case 'msg': case 'dm': {
        echo();
        const [who, ...words] = rest;
        const msg = words.join(' ');
        const t = findOnline(who);
        if (!who || !msg) { this.out('Usage: tell &lt;player&gt; &lt;message&gt;'); return; }
        if (!t) { this.out(`No one called "${esc(who)}" is online. (who)`); return; }
        if (t === this) { this.out('You mutter to yourself.'); return; }
        this.out(`You tell ${C('G', esc(t.display))}, "${esc(msg)}"`);
        t.out(`${C('G', me)} tells you, "${esc(msg)}"`);
        return;
      }
      case 'send': case 'wire': {
        echo();
        const [who, amt] = rest;
        const t = findOnline(who);
        const n = Math.round(parseFloat(String(amt || '').replace(/[$,]/g, '')) * 100) / 100;
        if (!who || !amt) { this.out('Usage: send &lt;player&gt; &lt;amount&gt;   (they need to be here with you)'); return; }
        if (!t) { this.out(`No one called "${esc(who)}" is online. (who)`); return; }
        if (t === this) { this.out('You move money from one pocket to the other. Thrilling.'); return; }
        if (t.ctx.__room() !== this.ctx.__room()) { this.out(`${esc(t.display)} isn't here. You have to hand cash over in person. (who shows where everyone is)`); return; }
        if (!(n > 0) || n > 1e15) { this.out('Send how much?'); return; }
        if (!this.ctx.__cash(-n)) { this.out(C('y', `You don't have ${money(n)} in cash.`)); return; }
        t.ctx.__cash(n);
        this.out(`You hand ${C("Y", money(n))} to ${C("G", esc(t.display))}.`);
        t.out(`${C("G", me)} hands you ${C("Y", money(n))}.`);
        this.pushUI(); t.pushUI();
        return;
      }
      case 'name': echo(); this.out(`Your name comes from your account: ${C('w', me)}.`); return;
      case 'logout': case 'signout': {
        echo(); this.out('You head home for the night. See you soon.');
        this.send({ t: 'token', v: null });
        const c = this.conn; setTimeout(() => c && c.close(), 100);
        return;
      }
    }
    try {
      this.ctx.run(line);
      if (!this.ctx.__info().name) this.ctx.run(this.display); // after "reset", keep the account name
    } catch (e) {
      console.error(`[${this.name}] error running "${trimmed}":`, e);
      this.out(C('R', 'Something went wrong running that command. It has been logged.'));
    }
    if ((verb === 'stocks' || verb === 'market' || verb === 'ticker') && !args)
      this.out(C('d', '  This is the shared market: every player trades the same stocks. Big orders move the price for everyone.'));
    if (verb === 'help' || verb === '?' || verb === 'commands') {
      const L = (c, d) => this.out(`  ${C('w', esc(c.padEnd(26)))}${d}`);
      this.out(C('C', 'Other players'));
      L('who', 'everyone online, and where they are'); L('say <message>', 'talk to players in the same place');
      L('emote <action>', 'act it out for the room'); L('tell <player> <message>', 'a private message');
      L('shout <message>', 'talk to the whole city'); L('send <player> <amount>', 'hand cash to a player in the same place');
      L('top', 'the richest players'); L('logout', 'log out on this device');
    }
    this.checkRoom();
    this.pushUI();
  }
}

// ---------- connections and logging in ----------
function attach(conn, rec) {
  let s = sessions.get(rec.name);
  if (s && s.ctx) {
    clearTimeout(s.grace); s.grace = null;
    const old = s.conn; s.conn = conn;
    if (old && old !== conn) { try { old.send(JSON.stringify({ t: 'out', h: C('y', 'You logged in somewhere else.'), c: '' })); old.close(); } catch (e) {} }
    s.out(C('Y', `Welcome back, ${esc(s.display)}.`));
    s.ctx.run('look'); s.resendUI();
  } else {
    s = new Session(rec, conn);
    sessions.set(rec.name, s);
    toRoom(s.room, s, C('d', `${esc(s.display)} appears.`));
    const n = sessions.size - 1;
    s.out(C('d', n ? `${n} other ${n === 1 ? 'player is' : 'players are'} online. (who)` : 'You are the only player online right now.'));
  }
  conn.session = s;
  const tok = crypto.randomBytes(24).toString('hex');
  s.rec.tok = tokHash(tok);
  store.put(s.rec).catch(e => console.error('token save failed', e.message));
  conn.send(JSON.stringify({ t: 'token', v: tok }));
}

function greet(conn) {
  const o = (h, c) => conn.send(JSON.stringify({ t: 'out', h, c: c || '' }));
  o(C('Y', 'BOOTSTRAP CITY') + C('d', '  online'));
  o(C('d', 'From a cardboard box to a billion dollars, one command at a time. Now with other people.'));
  o('');
  o('Enter your name. A new name creates a new character.');
  conn.send(JSON.stringify({ t: 'prompt', v: 'Name: ' }));
  conn.stage = 'name';
}

async function onLogin(conn, line) {
  const o = (h, c) => conn.send(JSON.stringify({ t: 'out', h, c: c || '' }));
  const prompt = (v, mask) => { conn.send(JSON.stringify({ t: 'mask', on: !!mask })); conn.send(JSON.stringify({ t: 'prompt', v })); };
  const v = String(line).trim();
  switch (conn.stage) {
    case 'name': {
      if (!/^[A-Za-z]{3,16}$/.test(v)) { o(C('y', 'Names are 3 to 16 letters, no spaces.')); return prompt('Name: '); }
      conn.name = v.toLowerCase(); conn.display = v[0].toUpperCase() + v.slice(1).toLowerCase();
      conn.rec = await store.get(conn.name);
      o(C('echo', '> ' + esc(conn.display)));
      if (conn.rec) { conn.stage = 'pass'; return prompt('Password: ', true); }
      o(`${C('w', esc(conn.display))} is a new name. Choose a password (at least 4 characters).`);
      conn.stage = 'newpass'; return prompt('New password: ', true);
    }
    case 'pass': {
      if (!checkPass(v, conn.rec.pass)) {
        conn.tries = (conn.tries || 0) + 1;
        o(C('R', 'Wrong password.'));
        if (conn.tries >= 3) { o('Too many tries.'); return conn.close(); }
        return prompt('Password: ', true);
      }
      conn.stage = 'play'; prompt('', false);
      return attach(conn, conn.rec);
    }
    case 'newpass': {
      if (v.length < 4 || v.length > 100) { o(C('y', 'At least 4 characters, please.')); return prompt('New password: ', true); }
      conn.newpass = v; conn.stage = 'confirm'; return prompt('Type it again: ', true);
    }
    case 'confirm': {
      if (v !== conn.newpass) { o(C('y', "Those didn't match. Try again.")); conn.stage = 'newpass'; return prompt('New password: ', true); }
      if (await store.get(conn.name)) { o(C('y', 'Someone just took that name. Pick another.')); conn.stage = 'name'; return prompt('Name: ', false); }
      const rec = { name: conn.name, display: conn.display, pass: hashPass(v), tok: null, save: null, networth: 0 };
      await store.put(rec);
      console.log(`[${rec.name}] new account`);
      conn.stage = 'play'; prompt('', false);
      return attach(conn, rec);
    }
  }
}

async function onMessage(conn, raw) {
  const now = Date.now();
  conn.bucket = Math.min(20, (conn.bucket ?? 20) + (now - (conn.lastMsg || now)) / 100); conn.lastMsg = now;
  if (conn.bucket < 1) return; // too many messages too fast
  conn.bucket--;
  let m; try { m = JSON.parse(raw); } catch (e) { return; }
  if (!m || typeof m !== 'object') return;
  if (m.t === 'ping') return;
  if (m.t === 'hello') {
    if (conn.stage) return;
    if (typeof m.tok === 'string' && m.tok) {
      const rec = await store.byTok(tokHash(m.tok));
      if (rec) { conn.stage = 'play'; return attach(conn, rec); }
    }
    return greet(conn);
  }
  if (typeof m.v !== 'string') return;
  if (conn.stage !== 'play') { if (m.t === 'cmd') return onLogin(conn, m.v); return; }
  const s = conn.session;
  if (!s || !s.ctx || s.conn !== conn) return;
  if (m.t === 'cmd') return s.command(m.v);
  if (m.t === 'tab') {
    const r = s.ctx.__tab(m.v.slice(0, MAX_LINE));
    if (r.v) s.send({ t: 'tab', v: r.v });
    else if (r.list && r.list.length > 1) s.out(C('d', esc(r.list.join('  '))));
  }
}

function onClose(conn) {
  const s = conn.session;
  if (!s || s.conn !== conn) return;
  s.conn = null;
  s.grace = setTimeout(() => s.end().catch(e => console.error(e)), GRACE_MS);
}

// ---------- start ----------
async function main() {
  store = await openStore();
  openMarket(await store.getMeta('market'));
  const server = http.createServer((req, res) => {
    const url = (req.url || '/').split('?')[0];
    if (url === '/' || url === '/index.html') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' }); return res.end(CLIENT); }
    if (url === '/health') { res.writeHead(200, { 'content-type': 'text/plain' }); return res.end('ok'); }
    res.writeHead(404, { 'content-type': 'text/plain' }); res.end('Not found');
  });
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 });
  wss.on('connection', conn => {
    conn.on('message', raw => { try { onMessage(conn, raw).catch(e => console.error(e)); } catch (e) { console.error(e); } });
    conn.on('close', () => onClose(conn));
    conn.on('error', () => {});
  });
  setInterval(() => { for (const s of sessions.values()) { s.checkRoom(); s.pushUI(); } }, 1000);
  setInterval(() => { for (const s of sessions.values()) s.flush(); saveMarket(); }, FLUSH_MS);
  setInterval(marketStep, MARKET_STEP_MS);

  let stopping = false;
  const stop = async () => {
    if (stopping) return; stopping = true;
    console.log('Saving everyone before shutting down...');
    for (const s of [...sessions.values()]) { s.out(C('y', 'The server is restarting. Your progress is saved; refresh in a minute.')); await s.end(); }
    marketDirty = true; await saveMarket();
    await store.close();
    process.exit(0);
  };
  process.on('SIGTERM', stop); process.on('SIGINT', stop);

  server.listen(PORT, () => {
    console.log(`Bootstrap City online, saving to ${store.kind}`);
    console.log(`  On this computer:  http://localhost:${PORT}`);
    for (const list of Object.values(os.networkInterfaces())) for (const a of list || [])
      if (a.family === 'IPv4' && !a.internal) console.log(`  On your Wi-Fi:     http://${a.address}:${PORT}`);
  });
}
main().catch(e => { console.error(e); process.exit(1); });
