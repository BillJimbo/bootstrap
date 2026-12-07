// The one shared game state: the town, and every player (online or not).
const { C } = require('./util');

const G = {
  world: null,          // the town (see world.js)
  players: new Map(),   // account name -> player {name, display, pass, tok, st, conn, dirty}
  catchup: false,       // true while replaying time the server was asleep (no messages sent)
};

const now = () => G.world.t;

function send(p, m) { if (p && p.conn && p.conn.readyState === 1) p.conn.send(JSON.stringify(m)); }
function out(p, html = '', cls) { if (!G.catchup && !p.mute) send(p, { t: 'out', h: html, c: cls || '' }); }
const online = () => [...G.players.values()].filter(p => p.conn);
function inRoom(room, except) { return online().filter(p => p !== except && p.st.room === room); }
function toRoom(room, except, html) { for (const p of inRoom(room, except)) out(p, html); }
function toAll(html, except) { for (const p of online()) if (p !== except) out(p, html); }
// Something worth noticing if the player's tab is in the background (a tell, a notice, a promotion).
function alert(p) { send(p, { t: 'alert' }); }
function news(html) { for (const p of online()) out(p, C('C', '[TOWN] ') + html); }
function displayOf(name) { const p = G.players.get(name); return p ? p.display : name; }

module.exports = { G, now, send, out, online, inRoom, toRoom, toAll, news, displayOf, alert };
