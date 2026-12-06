// The town map. Streets are squares on a grid you walk between; places (buildings, lots, the creek)
// sit on a street and you enter them. Lots become buildings when players build on them.
const { G, displayOf } = require('./state');
const { norm } = require('./util');

// The town's streets. Each entry is one BLOCK of a street (a room you walk through): st is the street it belongs
// to, no its block number (100, 200...), x/y where it sits on the map. Blocks link to the next block along the
// street and to cross streets at intersections (LINKS below). lvl: the town level that opens it (zoning).
// kind: highway (arterial), main (the town's spine), local (homes), industrial, rural (farm country).
// area: which map a street is on. Bootstrap is the town; Pine County is the farm and forest country up Highway 9,
// one long drive north of Route 9 (HIGHWAY_LEG seconds on foot). Land, rent and shoppers are thinner out there.
const STREET_INFO = {
  route9: { n: 'Route 9', ab: 'Route 9', kind: 'highway' },
  main:   { n: 'Main Street', ab: 'Main St', kind: 'main' },
  creek:  { n: 'Creek Road', ab: 'Creek Rd', kind: 'local' },
  pine:   { n: 'Pine Street', ab: 'Pine St', kind: 'local' },
  mill:   { n: 'Mill Road', ab: 'Mill Rd', kind: 'industrial' },
  cannery:{ n: 'Cannery Row', ab: 'Cannery', kind: 'industrial' },
  ridge:  { n: 'Ridge Road', ab: 'Ridge Rd', kind: 'local' },
  second: { n: 'Second Street', ab: '2nd St', kind: 'main' },
  oak:    { n: 'Oak Street', ab: 'Oak St', kind: 'local' },
  birch:  { n: 'Birch Lane', ab: 'Birch Ln', kind: 'local' },
  // Pine County
  hwy9:   { n: 'Highway 9', ab: 'Hwy 9', kind: 'highway', area: 'county', mile: true },
  farm:   { n: 'Farm Road', ab: 'Farm Rd', kind: 'rural', area: 'county' },
  logging:{ n: 'Logging Road', ab: 'Logging', kind: 'industrial', area: 'county' },
  quarry: { n: 'Quarry Road', ab: 'Quarry Rd', kind: 'industrial', area: 'county' },
};
const AREAS = {
  town:   { n: 'Bootstrap', short: 'town' },
  county: { n: 'Pine County', short: 'county', d: 'rural: land half price, rent half, few shoppers, industry runs full' },
};
const HIGHWAY_LEG = 120, PICKUP_LEG = 20; // seconds for the drive between the two maps: on foot, and in Sal's pickup
const DRIVE_BLOCK = 5; // seconds per block in Sal's pickup (on foot it's D.WALK)
const B = (st, no, x, y, d, lvl) => ({ st, no, x, y, lvl: lvl || 0, d, n: STREET_INFO[st].n, ab: STREET_INFO[st].ab, kind: STREET_INFO[st].kind, area: STREET_INFO[st].area || 'town', lab: STREET_INFO[st].mile ? `mile ${no / 100}` : null });
const STREETS = {
  route9:   B('route9', 100, 0, 2, 'Two lanes of cracked asphalt cut through the pines. Trucks blow past without slowing down. A faded sign reads WELCOME TO BOOTSTRAP, POP. {pop}.'),
  route9s:  B('route9', 200, 0, 3, 'Route 9 runs south through the pines toward the interstate, forty miles off. A billboard for a diner that closed in 1991.'),
  mainw:    B('main', 100, 1, 2, 'The old heart of town: a few brick storefronts, a traffic light that only blinks yellow, and a bench where Old Pete holds court.'),
  maine:    B('main', 200, 2, 2, 'Main Street\'s second block. Town Hall and the bank stand among empty lots, their FOR SALE signs gone gray in the sun.'),
  elm:      B('main', 300, 3, 2, 'Main Street keeps going east: new sidewalks, young elm trees and lots with a view of the ridge.', 2),
  main4:    B('main', 400, 4, 2, 'The far end of Main Street, where the sidewalk gives way to gravel and the town is still deciding what to be.', 3),
  creekrd:  B('creek', 100, 1, 1, 'A gravel road heading north into the trees, toward the sound of running water. A few overgrown lots wait for someone with ambition.'),
  creekrd2: B('creek', 200, 1, 0, 'Creek Road narrows to one lane past the creek. Old homesteads, apple trees gone wild, and room for a few more cabins.', 1),
  pine:     B('pine', 100, 2, 1, 'A fresh-graded street of red dirt and survey stakes running north from Main, lined with tall pines. The mayor calls it "the new neighborhood."', 1),
  pine2:    B('pine', 200, 2, 0, 'Pine Street ends in a gravel turnaround. Quiet, shady, and a long walk to anywhere, which is the point.', 2),
  millrd:   B('mill', 100, 1, 3, 'A wide gravel road running south from Main Street, zoned for industry. The old sawmill foundation is still here, waiting for someone with a plan.', 1),
  canrow:   B('cannery', 100, 2, 3, 'The burned-out shell of the Bootstrap Canning Co. looms over cracked loading docks. Zoned for industry, if anyone dares.', 2),
  ridge:    B('ridge', 100, 3, 1, 'A winding road up the ridge with the whole town spread out below. The lots up here cost a fortune.', 3),
  // City: a second main street south of Main, a cross street, and the start of a neighborhood up north
  second1:  B('second', 100, 1, 4, 'A broad new street parallel to Main, two blocks south. Wide enough for delivery trucks, with streetlights that actually work.', 3),
  second2:  B('second', 200, 2, 4, 'Second Street\'s busy middle: storefronts going up behind the cannery, and a crosswalk somebody already painted.', 3),
  oak1:     B('oak', 100, 3, 3, 'A short street of young oaks running south from Main Street to Second. Porches, picket fences, a basketball hoop.', 3),
  birch1:   B('birch', 100, 3, 0, 'A quiet lane on the hill behind the ridge road, with birch trees and a view of the whole valley.', 3),
  // Metropolis: everything stretches out
  main5:    B('main', 500, 5, 2, 'Main Street\'s 500 block, newer than the rest. Brick facades made to look old, and a bank of parking meters.', 4),
  main6:    B('main', 600, 6, 2, 'The east end of Main Street, where it meets the bypass. Car dealerships and a drive-through.', 4),
  second3:  B('second', 300, 3, 4, 'Second Street east of Oak: offices, a dentist, a laundromat with a line on Saturdays.', 4),
  second4:  B('second', 400, 4, 4, 'The end of Second Street, where the new subdivision begins. Every house the same, every lawn perfect.', 4),
  birch2:   B('birch', 200, 4, 0, 'Birch Lane curves along the hilltop. Big houses, bigger windows.', 4),
  ridge2:   B('ridge', 200, 4, 1, 'Ridge Road\'s 200 block winds back down toward Main Street. Switchbacks and a scenic overlook.', 4),
  creekrd3: B('creek', 300, 1, -1, 'Creek Road ends at an old logging gate. Past it, nothing but national forest.', 4),
  route9s2: B('route9', 300, 0, 4, 'Route 9 at the edge of town: a truck stop, a billboard for Bootstrap, and the long road to the interstate.', 4),
  // Pine County, up Highway 9 (its own map and grid). Open from the start; more is surveyed as Bootstrap grows.
  hwy9a:    B('hwy9', 300, 0, 2, 'Highway 9, three miles north of town. Pasture on both sides, a rusted mailbox on a post and a hand-lettered sign: EGGS $2. Bootstrap is back down the road to the south.'),
  hwy9b:    B('hwy9', 600, 0, 1, 'Highway 9 climbs into the timber. Logging trucks rumble by, and a gravel road turns off east into the woods.'),
  farmrd:   B('farm', 100, 1, 2, 'A dirt road between fence lines and hayfields, with a falling-down barn and a lot of sky. Cheap land, and nobody around to buy anything.'),
  logrd:    B('logging', 100, 1, 1, 'A gravel logging road under tall Douglas firs, rutted by trucks. Stumps, slash piles and stacked logs waiting for a mill.'),
  farmrd2:  B('farm', 200, 2, 2, 'Farm Road runs on east past an old orchard and a creek crossing, out where the power lines end.', 2),
  logrd2:   B('logging', 200, 1, 0, 'The logging road climbs to a ridge-top landing with a view over the whole county.', 2),
  hwy9c:    B('hwy9', 900, 0, 0, 'Highway 9 at mile nine: a closed weigh station, a gravel turnout and miles of forest in every direction.', 3),
  quarry:   B('quarry', 100, 2, 1, 'A rough road to an old granite quarry, full of rainwater and dragonflies. Zoned for industry.', 3),
};
// Which blocks connect, and in which direction (the reverse is added automatically).
const LINKS = [
  ['route9', 's', 'route9s'], ['route9', 'e', 'mainw'],
  ['mainw', 'e', 'maine'], ['maine', 'e', 'elm'], ['elm', 'e', 'main4'],
  ['mainw', 'n', 'creekrd'], ['creekrd', 'n', 'creekrd2'],
  ['maine', 'n', 'pine'], ['pine', 'n', 'pine2'],
  ['mainw', 's', 'millrd'], ['millrd', 'e', 'canrow'], ['maine', 's', 'canrow'],
  ['elm', 'n', 'ridge'],
  ['route9s', 'e', 'millrd'], ['route9s', 's', 'route9s2'], ['route9s2', 'e', 'second1'],
  ['millrd', 's', 'second1'], ['canrow', 's', 'second2'], ['second1', 'e', 'second2'], ['second2', 'e', 'second3'], ['second3', 'e', 'second4'],
  ['elm', 's', 'oak1'], ['oak1', 's', 'second3'],
  ['main4', 'e', 'main5'], ['main5', 'e', 'main6'],
  ['pine2', 'e', 'birch1'], ['ridge', 'n', 'birch1'], ['birch1', 'e', 'birch2'],
  ['ridge', 'e', 'ridge2'], ['main4', 'n', 'ridge2'], ['ridge2', 'n', 'birch2'],
  ['creekrd2', 'n', 'creekrd3'],
  // Highway 9 north out of town to Pine County (the long leg), and the county's own roads
  ['route9', 'n', 'hwy9a'],
  ['hwy9a', 'n', 'hwy9b'], ['hwy9b', 'n', 'hwy9c'], ['hwy9a', 'e', 'farmrd'], ['farmrd', 'e', 'farmrd2'],
  ['hwy9b', 'e', 'logrd'], ['logrd', 'n', 'logrd2'], ['logrd', 'e', 'quarry'],
];


const PLACES = {
  sals: { addr: 110, n: "Sal's Gas & Garage", street: 'route9', short: 'sals garage gas station',
    d: 'Two pumps, a one-bay garage and a hand-painted sign: SAL\'S GAS & REPAIRS — NO CREDIT. A radio plays a ballgame nobody is winning.',
    things: { pumps: 'Old mechanical pumps. The numbers roll over with a satisfying clunk.', radio: 'The home team is down nine runs in the third. Sal turns it up anyway.' } },
  motel: { addr: 130, n: 'Route 9 Motel', street: 'route9', short: 'motel',
    d: 'Six rooms, one ice machine and a VACANCY sign with a burned-out V. Dale watches a tiny TV behind the desk. Rooms are $10 a day; showers are $3.',
    things: { sign: 'ACANCY. Dale says he\'ll fix it when somebody complains. Nobody has.', tv: 'A game show. Dale knows all the answers and says them a beat too late.' } },
  diner: { addr: 110, n: "Rosie's Diner", street: 'mainw', short: 'rosies diner',
    d: 'Chrome stools, red booths patched with tape, and the smell of bacon soaked into the walls. A sign in the window: DISHWASHER WANTED. MUST BE CLEAN.',
    things: { sign: 'DISHWASHER WANTED. MUST BE CLEAN. Underlined twice.', booths: 'Somebody carved R + S into one of the tables a long time ago.' } },
  store: { addr: 125, n: "Finch's General Store", street: 'mainw', short: 'finchs general store',
    d: 'Shelves of everything: canned beans, fishing line, work boots, and lumber stacked out back. Mabel Finch has run it for forty years and remembers every debt.',
    things: { lumber: 'Pine boards, stacked and stickered out back, and a pile of logs beside them.', shelves: 'Beans, bullets, bait and birthday cards, in no particular order.' } },
  bank: { addr: 210, n: 'Bootstrap Savings & Loan', street: 'maine', short: 'bank savings loan',
    d: 'Marble floors, a brass teller cage and a vault door that has been painted shut since 1974. A sign on the counter: SAVINGS, LOANS, MORTGAGES.',
    things: { vault: 'The vault door says HALVORSEN SAFE CO. 1923. The teller says it opens. The teller is lying.', sign: 'SAVINGS 1% A DAY (SOME LIMITS APPLY). LOANS 1% A DAY. ASK ABOUT MORTGAGES.' } },
  townhall: { addr: 220, n: 'Town Hall', street: 'maine', short: 'town hall',
    d: 'A two-story brick building far too grand for a town this size, built when the cannery was booming. A plat map of every lot in town hangs on the wall.',
    things: { map: 'The plat map shows every lot in town, who owns it and what\'s on it. (lots)', plaque: 'BOOTSTRAP, FOUNDED 1911. "WE PULL OUR OWN WEIGHT."' } },
  creek: { addr: 110, n: 'Willow Creek', street: 'creekrd', short: 'willow creek', outdoor: true,
    d: 'Cold, clear water runs over smooth stones. Fallen pines lie everywhere, and the fishing is honest. People camp here for free.',
    things: { water: 'Cold enough to make you gasp. Not exactly a shower.', pines: 'Plenty of deadfall. Chop it into logs, saw the logs into boards, and you\'ll never pay for lumber again.' } },
};

// Lots start empty; the world keeps who owns them and what's on them.
const LOTS = [
  { id: 'lot1', n: 1, street: 'mainw', addr: 140 }, { id: 'lot2', n: 2, street: 'mainw', addr: 160 },
  { id: 'lot3', n: 3, street: 'maine', addr: 240 }, { id: 'lot4', n: 4, street: 'maine', addr: 260 }, { id: 'lot5', n: 5, street: 'maine', addr: 280 },
  { id: 'lot6', n: 6, street: 'creekrd', addr: 130 }, { id: 'lot7', n: 7, street: 'creekrd', addr: 150 }, { id: 'lot8', n: 8, street: 'creekrd', addr: 170 },
  { id: 'lot9', n: 9, street: 'pine', addr: 110 }, { id: 'lot10', n: 10, street: 'pine', addr: 130 }, { id: 'lot11', n: 11, street: 'pine', addr: 150 },
  { id: 'lot12', n: 12, street: 'millrd', addr: 120 }, { id: 'lot13', n: 13, street: 'millrd', addr: 160 },
  { id: 'lot14', n: 14, street: 'canrow', addr: 110 }, { id: 'lot15', n: 15, street: 'canrow', addr: 140 }, { id: 'lot16', n: 16, street: 'canrow', addr: 170 },
  { id: 'lot17', n: 17, street: 'elm', addr: 310 }, { id: 'lot18', n: 18, street: 'elm', addr: 340 }, { id: 'lot19', n: 19, street: 'elm', addr: 370 },
  { id: 'lot20', n: 20, street: 'ridge', addr: 110 }, { id: 'lot21', n: 21, street: 'ridge', addr: 140 }, { id: 'lot22', n: 22, street: 'ridge', addr: 170 },
  { id: 'lot23', n: 23, street: 'creekrd2', addr: 220 }, { id: 'lot24', n: 24, street: 'creekrd2', addr: 260 },
  { id: 'lot25', n: 25, street: 'pine2', addr: 220 }, { id: 'lot26', n: 26, street: 'pine2', addr: 250 },
  { id: 'lot27', n: 27, street: 'main4', addr: 420 }, { id: 'lot28', n: 28, street: 'main4', addr: 460 },
  { id: 'lot29', n: 29, street: 'second1', addr: 120 }, { id: 'lot30', n: 30, street: 'second1', addr: 160 },
  { id: 'lot31', n: 31, street: 'second2', addr: 220 }, { id: 'lot32', n: 32, street: 'second2', addr: 260 },
  { id: 'lot33', n: 33, street: 'oak1', addr: 110 }, { id: 'lot34', n: 34, street: 'oak1', addr: 140 },
  { id: 'lot35', n: 35, street: 'birch1', addr: 110 }, { id: 'lot36', n: 36, street: 'birch1', addr: 150 },
  { id: 'lot37', n: 37, street: 'main5', addr: 520 }, { id: 'lot38', n: 38, street: 'main5', addr: 560 },
  { id: 'lot39', n: 39, street: 'main6', addr: 620 }, { id: 'lot40', n: 40, street: 'main6', addr: 660 },
  { id: 'lot41', n: 41, street: 'second3', addr: 320 }, { id: 'lot42', n: 42, street: 'second3', addr: 360 },
  { id: 'lot43', n: 43, street: 'second4', addr: 420 }, { id: 'lot44', n: 44, street: 'second4', addr: 460 },
  { id: 'lot45', n: 45, street: 'birch2', addr: 220 }, { id: 'lot46', n: 46, street: 'birch2', addr: 260 },
  { id: 'lot47', n: 47, street: 'ridge2', addr: 220 }, { id: 'lot48', n: 48, street: 'ridge2', addr: 260 },
  { id: 'lot49', n: 49, street: 'creekrd3', addr: 320 },
  { id: 'lot50', n: 50, street: 'route9s2', addr: 320 }, { id: 'lot51', n: 51, street: 'route9s2', addr: 360 },
  // Pine County
  { id: 'lot52', n: 52, street: 'hwy9a', addr: 310 }, { id: 'lot53', n: 53, street: 'hwy9a', addr: 340 },
  { id: 'lot54', n: 54, street: 'hwy9b', addr: 610 }, { id: 'lot55', n: 55, street: 'hwy9b', addr: 640 },
  { id: 'lot56', n: 56, street: 'farmrd', addr: 110 }, { id: 'lot57', n: 57, street: 'farmrd', addr: 140 }, { id: 'lot58', n: 58, street: 'farmrd', addr: 170 },
  { id: 'lot59', n: 59, street: 'logrd', addr: 110 }, { id: 'lot60', n: 60, street: 'logrd', addr: 140 }, { id: 'lot61', n: 61, street: 'logrd', addr: 170 },
  { id: 'lot62', n: 62, street: 'farmrd2', addr: 220 }, { id: 'lot63', n: 63, street: 'farmrd2', addr: 260 },
  { id: 'lot64', n: 64, street: 'logrd2', addr: 220 }, { id: 'lot65', n: 65, street: 'logrd2', addr: 260 },
  { id: 'lot66', n: 66, street: 'hwy9c', addr: 910 }, { id: 'lot67', n: 67, street: 'hwy9c', addr: 940 },
  { id: 'lot68', n: 68, street: 'quarry', addr: 110 }, { id: 'lot69', n: 69, street: 'quarry', addr: 150 },
  // Added later (lots appear in a running town as soon as their block is open; see world.js zoneLots)
  { id: 'lot70', n: 70, street: 'creekrd2', addr: 210 }, { id: 'lot71', n: 71, street: 'creekrd2', addr: 240 },
  { id: 'lot72', n: 72, street: 'creekrd2', addr: 280 }, { id: 'lot73', n: 73, street: 'creekrd2', addr: 290 },
];
const LOT_ADDR = Object.fromEntries(LOTS.map(l => [l.id, l.addr]));


// A street exists once the town is big enough to have zoned it.
// A block exists once the town has surveyed it (its level) AND volunteers have built it (roads.js).
const zoned = id => !!STREETS[id] && (STREETS[id].lvl || 0) <= ((G.world && G.world.level) || 0) && (!STREETS[id].lvl || !!(G.world && G.world.roads && G.world.roads[id] && G.world.roads[id].stage === 'done'));
const openStreets = () => Object.keys(STREETS).filter(zoned);
const isStreet = id => zoned(id);
const lot = id => G.world.lots[id];
function streetOf(id) { return STREETS[id] ? id : PLACES[id] ? PLACES[id].street : lot(id) ? lot(id).street : null; }
// Which map a room is on: 'town' or 'county'.
const areaOf = id => { const s = streetOf(id); return s && STREETS[s] ? STREETS[s].area : 'town'; };
const crossArea = (a, b) => !!(STREETS[a] && STREETS[b] && STREETS[a].area !== STREETS[b].area);

function lotName(l) {
  if (l.building) return l.building.name;
  if (l.site) return `${displayOf(l.owner)}'s construction site (lot ${l.n})`;
  if (l.owner) return `Lot ${l.n}, owned by ${displayOf(l.owner)}`;
  return `Lot ${l.n}, for sale`;
}
function roomName(id) { return STREETS[id] ? blockName(id) : PLACES[id] ? PLACES[id].n : lot(id) ? lotName(lot(id)) : id; }
function placesOn(street) { return [...Object.keys(PLACES).filter(k => PLACES[k].street === street), ...Object.keys(G.world.lots).filter(k => lot(k).street === street)]; }

const DIRS = { n: [0, -1, 'north'], s: [0, 1, 'south'], e: [1, 0, 'east'], w: [-1, 0, 'west'] };
const OPP = { n: 's', s: 'n', e: 'w', w: 'e' };
const GRAPH = {};
for (const [a, d, b] of LINKS) { (GRAPH[a] = GRAPH[a] || {})[d] = b; (GRAPH[b] = GRAPH[b] || {})[OPP[d]] = a; }
// Blocks you can walk to from here (only ones the town has zoned).
function neighbors(street) {
  const res = {};
  for (const [d, k] of Object.entries(GRAPH[street] || {})) if (zoned(k)) res[d] = k;
  return res;
}
const linked = (a, b) => Object.values(GRAPH[a] || {}).includes(b);
const graphOf = k => GRAPH[k] || {}; // every link, built or not
// Street names players voted on replace the placeholder names.
const ABBR = { Street: 'St', Road: 'Rd', Avenue: 'Ave', Lane: 'Ln', Drive: 'Dr', Way: 'Way', Boulevard: 'Blvd', Court: 'Ct', Place: 'Pl', Trail: 'Trl', Row: 'Row', Loop: 'Loop', Hill: 'Hill', Circle: 'Cir' };
function applyNames(w = G.world) {
  const names = (w && w.streetNames) || {};
  for (const S of Object.values(STREETS)) {
    const n = names[S.st] || STREET_INFO[S.st].n;
    S.n = n; const w = n.split(' '), last = w.pop(); S.ab = names[S.st] ? `${w.join(' ').slice(0, 9)} ${ABBR[last] || last}`.trim() : STREET_INFO[S.st].ab;
  }
}
// "Main Street, 200 block" for a block; addresses like "210 Main Street" for places and lots.
const blockName = id => `${STREETS[id].n}, ${blockShort(id)}`;
const blockShort = id => STREETS[id].lab || `${STREETS[id].no} block`; // "300 block", or "mile 3" on Highway 9
function addrOf(id) {
  const st = streetOf(id); if (!st || STREETS[id]) return null;
  const n = PLACES[id] ? PLACES[id].addr : LOT_ADDR[id];
  return n ? `${n} ${STREETS[st].n}` : null;
}
function streetPath(from, to) { // streets to walk through, not counting the start
  if (from === to) return [];
  const prev = { [from]: null }, q = [from];
  while (q.length) {
    const c = q.shift();
    for (const nb of Object.values(neighbors(c))) if (!(nb in prev)) { prev[nb] = c; if (nb === to) { const path = [nb]; let x = c; while (x !== from) { path.unshift(x); x = prev[x]; } return path; } q.push(nb); }
  }
  return null;
}

// Find a place by what a player typed: "diner", "rosies", "lot 3", "3", "anns cabin", "main street"
function findRoom(w) {
  const t = norm(w);
  if (!t) return null;
  const m = t.match(/^(?:lot )?(\d+)$/);
  if (m) { const l = Object.values(G.world.lots).find(l => l.n === +m[1]); if (l) return l.id; }
  const am = t.match(/^(\d{3})\s+(.+)$/) || t.match(/^(.+?)\s+(\d{3})$/);
  if (am) { // an address or a block: "210 main", "main 300"
    const num = +(/^\d/.test(am[1]) ? am[1] : am[2]), word = /^\d/.test(am[1]) ? am[2] : am[1];
    const sts = openStreets().filter(k => norm(STREETS[k].n).startsWith(word) || norm(STREETS[k].ab).startsWith(word) || STREETS[k].st === word);
    for (const k of sts) { const hit = [...Object.keys(PLACES), ...Object.keys(G.world.lots)].find(id => streetOf(id) === k && (PLACES[id] ? PLACES[id].addr : LOT_ADDR[id]) === num); if (hit) return hit; }
    const blk = sts.find(k => STREETS[k].no === Math.floor(num / 100) * 100); if (blk) return blk;
  }
  const cands = [];
  for (const k of openStreets().sort((a, b) => STREETS[a].no - STREETS[b].no)) { const s = STREETS[k]; cands.push([k, [k, s.n, s.ab, blockName(k)]]); }
  for (const [k, p] of Object.entries(PLACES)) cands.push([k, [k, p.n, p.short]]);
  for (const l of Object.values(G.world.lots)) cands.push([l.id, [l.id, lotName(l), l.building ? l.building.name : '']]);
  if (/^(the )?(pine )?county$|^(the )?country$|^rural$/.test(t) && zoned('hwy9a')) return 'hwy9a';
  if (/^(bootstrap|town)$/.test(t)) return 'mainw';
  for (const [k, names] of cands) if (names.some(n => norm(n) === t)) return k;
  for (const [k, names] of cands) if (names.some(n => n && norm(n).includes(t))) return k;
  return null;
}

module.exports = { AREAS, HIGHWAY_LEG, PICKUP_LEG, DRIVE_BLOCK, areaOf, crossArea, blockShort, graphOf, applyNames, STREET_INFO, LINKS, linked, blockName, addrOf, LOT_ADDR, STREETS, PLACES, LOTS, DIRS, isStreet, zoned, openStreets, streetOf, roomName, lotName, placesOn, neighbors, streetPath, findRoom, lot };
