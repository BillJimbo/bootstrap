// The shared town: lots, buildings, townsfolk, the treasury, and the clock.
const { G } = require('./state');
const { LOTS } = require('./map');
const { NPCS, TOWN_LEVELS, LOT_BASE, LOT_GROWTH } = require('./data');

const { STREETS } = require('./map');
const newLot = l => ({ id: l.id, n: l.n, street: l.street, owner: null, paid: 0, site: null, building: null });
const streetLvl = id => STREETS[id].lvl || 0;
// Lots appear when their street is zoned (the town reaches that level).
function zoneLots(w) { for (const l of LOTS) if (streetLvl(l.street) <= (w.level || 0) && !w.lots[l.id]) w.lots[l.id] = newLot(l); }
// The town's wall clock. Game time runs at real speed, so wall time = when game time was 0, plus game time.
// Daily resets (gifts, favors) happen at midnight in the town's timezone (TOWN_TZ, Pacific by default).
const TZ = process.env.TOWN_TZ || 'America/Los_Angeles';
const wallMs = t => (G.epoch || Date.now() - G.world.t * 1000) + t * 1000;
const fmtDay = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const fmtTime = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
function dayNum(t = G.world.t) { const [y, m, d] = fmtDay.format(new Date(wallMs(t))).split('-').map(Number); return Date.UTC(y, m - 1, d) / 86400000; }
function secsToMidnight(t = G.world.t) { const [h, mi, s] = fmtTime.format(new Date(wallMs(t))).split(':').map(Number); return 86400 - (h * 3600 + mi * 60 + s); }
function createWorld() {
  const w = { v: 3, t: 0, realAt: Date.now(), founded: Date.now(), treasury: 0, lotsSold: 0, lots: {}, log: [], residents: {}, apps: [], seq: 0, appSeq: 0, level: 0 };
  zoneLots(w);
  G.epoch = Date.now();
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
    G.epoch = (w.realAt || Date.now()) - (w.t || 0) * 1000;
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

module.exports = { TZ, dayNum, secsToMidnight, createWorld, loadWorld, saveWorld, population, townLevel, levelName, checkLevel, nextLevel, lotPrice, townLog, tickWorld };
