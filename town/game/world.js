// The shared town: lots, buildings, townsfolk, the treasury, and the clock.
const { G } = require('./state');
const { LOTS } = require('./map');
const { NPCS, TOWN_LEVELS, LOT_BASE, LOT_GROWTH } = require('./data');

const { STREETS } = require('./map');
const newLot = l => ({ id: l.id, n: l.n, street: l.street, owner: null, paid: 0, site: null, building: null });
const streetLvl = id => STREETS[id].lvl || 0;
// Lots appear when their street is zoned (the town reaches that level).
function zoneLots(w) { for (const l of LOTS) if (streetLvl(l.street) <= (w.level || 0) && !w.lots[l.id]) w.lots[l.id] = newLot(l); }
function createWorld() {
  const w = { v: 3, t: 0, realAt: Date.now(), founded: Date.now(), treasury: 0, lotsSold: 0, lots: {}, log: [], residents: {}, apps: [], seq: 0, appSeq: 0, level: 0 };
  zoneLots(w);
  return w;
}
function loadWorld(json) {
  const w = createWorld();
  if (!json) return w;
  try {
    const d = JSON.parse(json);
    Object.assign(w, d);
    w.level = w.level || 0;
    zoneLots(w);
    w.residents = w.residents || {}; w.apps = w.apps || []; w.seq = w.seq || 0; w.appSeq = w.appSeq || 0;
  } catch (e) { console.error('world load failed, starting fresh:', e.message); }
  return w;
}
const saveWorld = () => { G.world.realAt = Date.now(); return JSON.stringify(G.world); };

function population() { return Object.keys(NPCS).length + G.players.size + Object.keys(G.world.residents || {}).length; }
const levelFor = pop => { let i = 0; TOWN_LEVELS.forEach(([n], k) => { if (pop >= n) i = k; }); return i; };
// The town's level only goes up: once a street is zoned it stays, even if people leave.
function townLevel() { return TOWN_LEVELS[Math.max(G.world.level || 0, levelFor(population()))][1]; }
const levelName = i => TOWN_LEVELS[i][1];
const LEVEL_LINES = [null,
  'Bootstrap is a VILLAGE now! Mayor Briggs has zoned Pine Street for homes and Mill Road for industry. A sawmill and a market can be built.',
  'Bootstrap is a TOWN now! Cannery Row and Elm Street are open. Apartments, restaurants, a theater, and maybe even a new cannery.',
  'Bootstrap is a CITY now! Ridge Road is zoned, with lots overlooking the whole town.',
  'Bootstrap is a METROPOLIS. Nobody saw this coming, least of all Old Pete.'];
function checkLevel() {
  const w = G.world, want = levelFor(population());
  if (want <= (w.level || 0)) return;
  const { news } = require('./state'), H = require('./people');
  while ((w.level || 0) < want) {
    w.level = (w.level || 0) + 1;
    zoneLots(w);
    const streets = Object.keys(STREETS).filter(k => streetLvl(k) === w.level).map(k => STREETS[k].n);
    townLog(`Bootstrap became a ${levelName(w.level)}${streets.length ? `; ${streets.join(' and ')} zoned` : ''}.`);
    news(`*** ${LEVEL_LINES[w.level] || `Bootstrap is a ${levelName(w.level)} now!`} ***`);
    for (const p of G.players.values()) H.notice(p.name, `Bootstrap grew into a ${levelName(w.level)}.${streets.length ? ` New streets: ${streets.join(', ')}. New lots are for sale at Town Hall.` : ''}`);
  }
}
function nextLevel() { const p = population(); return TOWN_LEVELS.find(([n]) => n > p) || null; }
function lotPrice() { return Math.round(LOT_BASE * Math.pow(LOT_GROWTH, G.world.lotsSold)); }
function townLog(text) { const w = G.world; w.log.push({ t: w.t, text }); if (w.log.length > 30) w.log.shift(); }

function tickWorld(dt) { G.world.t += dt; require('./people').tickPeople(dt); }

module.exports = { createWorld, loadWorld, saveWorld, population, townLevel, levelName, checkLevel, nextLevel, lotPrice, townLog, tickWorld };
