// The shared town: lots, buildings, townsfolk, the treasury, and the clock.
const { G } = require('./state');
const { LOTS } = require('./map');
const { NPCS, TOWN_LEVELS, LOT_BASE, LOT_GROWTH } = require('./data');

const { STREETS } = require('./map');
const newLot = l => ({ id: l.id, n: l.n, street: l.street, owner: null, paid: 0, site: null, building: null });
const streetLvl = id => STREETS[id].lvl || 0;
// Lots appear when their street is zoned (the town reaches that level).
const built = (w, k) => !streetLvl(k) || !!(w.roads && w.roads[k] && w.roads[k].stage === 'done');
function zoneLots(w) { for (const l of LOTS) if (streetLvl(l.street) <= (w.level || 0) && built(w, l.street) && !w.lots[l.id]) w.lots[l.id] = newLot(l); }
// The town's wall clock. Game time runs at real speed, so wall time = when game time was 0, plus game time.
// Daily resets (gifts, favors) happen at midnight in the town's timezone (TOWN_TZ, Pacific by default).
const TZ = process.env.TOWN_TZ || 'America/Los_Angeles';
const wallMs = t => (G.epoch || Date.now() - G.world.t * 1000) + t * 1000;
const fmtDay = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const fmtTime = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
const fmtClock = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hour: 'numeric', minute: '2-digit' });
const clock = (t = G.world.t) => fmtClock.format(new Date(wallMs(t))); // "7:42 PM", town time
function dayNum(t = G.world.t) { const [y, m, d] = fmtDay.format(new Date(wallMs(t))).split('-').map(Number); return Date.UTC(y, m - 1, d) / 86400000; }
function secsToMidnight(t = G.world.t) { const [h, mi, s] = fmtTime.format(new Date(wallMs(t))).split(':').map(Number); return 86400 - (h * 3600 + mi * 60 + s); }
function createWorld() {
  const w = { v: 4, roads: {}, streetNames: {}, t: 0, realAt: Date.now(), founded: Date.now(), treasury: 0, lotsSold: 0, lots: {}, log: [], residents: {}, apps: [], seq: 0, appSeq: 0, level: 0 };
  zoneLots(w);
  G.epoch = Date.now();
  require('./map').applyNames(w);
  return w;
}
function loadWorld(json) {
  const w = createWorld();
  if (!json) return w;
  try {
    const d = JSON.parse(json);
    Object.assign(w, d);
    w.level = w.level || 0; w.roads = w.roads || {}; w.streetNames = w.streetNames || {};
    if ((d.v || 0) < 4) { for (const k of Object.keys(STREETS)) if (streetLvl(k) && streetLvl(k) <= w.level) w.roads[k] = { stage: 'done' }; w.v = 4; } // roads opened before players built roads stay open
    for (const k of Object.keys(STREETS)) if (streetLvl(k) && streetLvl(k) <= w.level && !w.roads[k]) w.roads[k] = { stage: 'building', prog: 0, need: 350, since: w.t || 0, workers: {} }; // newly planned roads for levels already reached
    zoneLots(w);
    G.epoch = (w.realAt || Date.now()) - (w.t || 0) * 1000;
    require('./map').applyNames(w);
    w.residents = w.residents || {}; w.apps = w.apps || []; w.seq = w.seq || 0; w.appSeq = w.appSeq || 0;
  } catch (e) { console.error('world load failed, starting fresh:', e.message); }
  return w;
}
const saveWorld = () => { G.world.realAt = Date.now(); return JSON.stringify(G.world); };

function population() { return Object.keys(NPCS).length + G.players.size + Object.values(G.world.residents || {}).reduce((a, r) => a + (r.family || 1), 0); } // families count as 3
const levelFor = pop => { let i = 0; TOWN_LEVELS.forEach(([n], k) => { if (pop >= n) i = k; }); return i; };
// The town's level only goes up: once a street is zoned it stays, even if people leave.
function townLevel() { return TOWN_LEVELS[Math.max(G.world.level || 0, levelFor(population()))][1]; }
const levelName = i => TOWN_LEVELS[i][1];
const LEVEL_LINES = [null,
  'Bootstrap is a VILLAGE now! Mayor Briggs has surveyed new roads north and south of Main Street. Volunteers needed to build them (roads). A sawmill and a market can be built.',
  'Bootstrap is a TOWN now! The mayor has surveyed Main Street east, and more roads besides. Volunteers needed (roads). Apartments, restaurants, a theater, and maybe even a new cannery.',
  'Bootstrap is a CITY now! The mayor has surveyed a second main street south of Main, and a new neighborhood up on the hill. Volunteers needed (roads).',
  'Bootstrap is a METROPOLIS. Nobody saw this coming, least of all Old Pete. Main Street, Second Street, the hill and the highway are all surveyed to grow again (roads).'];
function checkLevel() {
  const w = G.world, want = levelFor(population());
  if (want <= (w.level || 0)) return;
  const { news } = require('./state'), H = require('./people');
  while ((w.level || 0) < want) {
    w.level = (w.level || 0) + 1;
    const blocks = require('./roads').survey(w.level), streets = [`${blocks.length} new road block${blocks.length === 1 ? '' : 's'} surveyed; volunteers needed (roads)`];
    townLog(`Bootstrap became a ${levelName(w.level)}${streets.length ? `; ${streets.join(' and ')} zoned` : ''}.`);
    news(`*** ${LEVEL_LINES[w.level] || `Bootstrap is a ${levelName(w.level)} now!`} ***`);
    for (const p of G.players.values()) H.notice(p.name, `Bootstrap grew into a ${levelName(w.level)}. ${streets.join('; ')}. Stand next to the survey stakes and type roadwork to help build them.`);
  }
}
function nextLevel() { const p = population(); return TOWN_LEVELS.find(([n]) => n > p) || null; }
const KIND_PRICE = { main: 1.25, highway: 1.1, local: .9, industrial: .9, rural: .9 };
const AREA_PRICE = { town: 1, county: .5 }; // Pine County land is cheap
// Today's price for a particular lot: the base lot price, adjusted for what kind of street it's on.
function lotPriceAt(l) { const S = STREETS[l.street]; return Math.round(lotPrice() * (KIND_PRICE[S.kind] || 1) * (AREA_PRICE[S.area] || 1)); }
// What the cheapest lot for sale costs right now (before friends' discounts).
function cheapestLot() { const free = Object.values(G.world.lots).filter(l => !l.owner && !l.foreclosed); return free.length ? Math.min(...free.map(lotPriceAt)) : lotPrice(); }
function lotPrice() { return Math.round(LOT_BASE * Math.pow(LOT_GROWTH, G.world.lotsSold)); }
function townLog(text) { const w = G.world; w.log.push({ t: w.t, text }); if (w.log.length > 30) w.log.shift(); }

function tickWorld(dt) { G.world.t += dt; require('./people').tickPeople(dt); }

module.exports = { AREA_PRICE, clock, cheapestLot, zoneLots, lotPriceAt, KIND_PRICE, TZ, dayNum, secsToMidnight, createWorld, loadWorld, saveWorld, population, townLevel, levelName, checkLevel, nextLevel, lotPrice, townLog, tickWorld };
