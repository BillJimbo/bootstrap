// The shared town: lots, buildings, townsfolk, the treasury, and the clock.
const { G } = require('./state');
const { LOTS } = require('./map');
const { NPCS, TOWN_LEVELS, LOT_BASE, LOT_GROWTH } = require('./data');

function createWorld() {
  const lots = {};
  for (const l of LOTS) lots[l.id] = { id: l.id, n: l.n, street: l.street, owner: null, paid: 0, site: null, building: null };
  return { v: 2, t: 0, realAt: Date.now(), founded: Date.now(), treasury: 0, lotsSold: 0, lots, log: [], residents: {}, apps: [], seq: 0, appSeq: 0 };
}
function loadWorld(json) {
  const w = createWorld();
  if (!json) return w;
  try {
    const d = JSON.parse(json);
    Object.assign(w, d);
    for (const l of LOTS) if (!w.lots[l.id]) w.lots[l.id] = { id: l.id, n: l.n, street: l.street, owner: null, paid: 0, site: null, building: null };
    w.residents = w.residents || {}; w.apps = w.apps || []; w.seq = w.seq || 0; w.appSeq = w.appSeq || 0;
  } catch (e) { console.error('world load failed, starting fresh:', e.message); }
  return w;
}
const saveWorld = () => { G.world.realAt = Date.now(); return JSON.stringify(G.world); };

function population() { return Object.keys(NPCS).length + G.players.size + Object.keys(G.world.residents || {}).length; }
function townLevel() { const p = population(); let lv = TOWN_LEVELS[0][1]; for (const [n, name] of TOWN_LEVELS) if (p >= n) lv = name; return lv; }
function nextLevel() { const p = population(); return TOWN_LEVELS.find(([n]) => n > p) || null; }
function lotPrice() { return Math.round(LOT_BASE * Math.pow(LOT_GROWTH, G.world.lotsSold)); }
function townLog(text) { const w = G.world; w.log.push({ t: w.t, text }); if (w.log.length > 30) w.log.shift(); }

function tickWorld(dt) { G.world.t += dt; require('./people').tickPeople(dt); }

module.exports = { createWorld, loadWorld, saveWorld, population, townLevel, nextLevel, lotPrice, townLog, tickWorld };
