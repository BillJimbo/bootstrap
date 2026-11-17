// The town map. Streets are squares on a grid you walk between; places (buildings, lots, the creek)
// sit on a street and you enter them. Lots become buildings when players build on them.
const { G, displayOf } = require('./state');
const { norm } = require('./util');

const STREETS = {
  route9:  { n: 'Route 9', ab: 'Route 9', x: 0, y: 1,
    d: 'Two lanes of cracked asphalt cut through the pines. Trucks blow past without slowing down. A faded sign reads WELCOME TO BOOTSTRAP, POP. {pop}.' },
  mainw:   { n: 'Main Street', ab: 'Main St', x: 1, y: 1,
    d: 'The old heart of town: a few brick storefronts, a traffic light that only blinks yellow, and a bench where Old Pete holds court.' },
  maine:   { n: 'East Main Street', ab: 'E Main', x: 2, y: 1,
    d: 'Main Street runs out of buildings here. Town Hall stands alone among empty lots, their FOR SALE signs gone gray in the sun.' },
  creekrd: { n: 'Creek Road', ab: 'Creek Rd', x: 1, y: 0,
    d: 'A gravel road heading north into the trees, toward the sound of running water. A few overgrown lots wait for someone with ambition.' },
  // Zoned as the town grows: lvl is the town level that opens them (1 Village, 2 Town, 3 City).
  pine:    { n: 'Pine Street', ab: 'Pine St', x: 2, y: 0, lvl: 1,
    d: 'A fresh-graded street of red dirt and survey stakes, lined with tall pines. The mayor calls it "the new neighborhood."' },
  millrd:  { n: 'Mill Road', ab: 'Mill Rd', x: 1, y: 2, lvl: 1,
    d: 'A wide gravel road south of Main Street, zoned for industry. The old sawmill foundation is still here, waiting for someone with a plan.' },
  canrow:  { n: 'Cannery Row', ab: 'Cannery', x: 2, y: 2, lvl: 2,
    d: 'The burned-out shell of the Bootstrap Canning Co. looms over cracked loading docks. Zoned for industry, if anyone dares.' },
  elm:     { n: 'Elm Street', ab: 'Elm St', x: 3, y: 1, lvl: 2,
    d: 'Main Street keeps going east now: new sidewalks, young elm trees and lots with a view of the ridge.' },
  ridge:   { n: 'Ridge Road', ab: 'Ridge Rd', x: 3, y: 0, lvl: 3,
    d: 'A winding road up the ridge with the whole town spread out below. The lots up here cost a fortune.' },
};

const PLACES = {
  sals: { n: "Sal's Gas & Garage", street: 'route9', short: 'sals garage gas station',
    d: 'Two pumps, a one-bay garage and a hand-painted sign: SAL\'S GAS & REPAIRS — NO CREDIT. A radio plays a ballgame nobody is winning.',
    things: { pumps: 'Old mechanical pumps. The numbers roll over with a satisfying clunk.', radio: 'The home team is down nine runs in the third. Sal turns it up anyway.' } },
  motel: { n: 'Route 9 Motel', street: 'route9', short: 'motel',
    d: 'Six rooms, one ice machine and a VACANCY sign with a burned-out V. Dale watches a tiny TV behind the desk. Rooms are $10 a day; showers are $3.',
    things: { sign: 'ACANCY. Dale says he\'ll fix it when somebody complains. Nobody has.', tv: 'A game show. Dale knows all the answers and says them a beat too late.' } },
  diner: { n: "Rosie's Diner", street: 'mainw', short: 'rosies diner',
    d: 'Chrome stools, red booths patched with tape, and the smell of bacon soaked into the walls. A sign in the window: DISHWASHER WANTED. MUST BE CLEAN.',
    things: { sign: 'DISHWASHER WANTED. MUST BE CLEAN. Underlined twice.', booths: 'Somebody carved R + S into one of the tables a long time ago.' } },
  store: { n: "Finch's General Store", street: 'mainw', short: 'finchs general store',
    d: 'Shelves of everything: canned beans, fishing line, work boots, and lumber stacked out back. Mabel Finch has run it for forty years and remembers every debt.',
    things: { lumber: 'Pine boards, stacked and stickered out back. Six dollars apiece.', shelves: 'Beans, bullets, bait and birthday cards, in no particular order.' } },
  bank: { n: 'Bootstrap Savings & Loan', street: 'maine', short: 'bank savings loan',
    d: 'Marble floors, a brass teller cage and a vault door that has been painted shut since 1974. A sign on the counter: SAVINGS, LOANS, MORTGAGES.',
    things: { vault: 'The vault door says HALVORSEN SAFE CO. 1923. The teller says it opens. The teller is lying.', sign: 'SAVINGS 0.2% A DAY. LOANS 1% A DAY. ASK ABOUT MORTGAGES.' } },
  townhall: { n: 'Town Hall', street: 'maine', short: 'town hall',
    d: 'A two-story brick building far too grand for a town this size, built when the cannery was booming. A plat map of every lot in town hangs on the wall.',
    things: { map: 'The plat map shows every lot in town, who owns it and what\'s on it. (lots)', plaque: 'BOOTSTRAP, FOUNDED 1911. "WE PULL OUR OWN WEIGHT."' } },
  creek: { n: 'Willow Creek', street: 'creekrd', short: 'willow creek', outdoor: true,
    d: 'Cold, clear water runs over smooth stones. Fallen pines lie everywhere, and the fishing is honest. People camp here for free.',
    things: { water: 'Cold enough to make you gasp. Not exactly a shower.', pines: 'Plenty of deadfall. Chop it into lumber and you\'ll never pay for a board again.' } },
};

// Lots start empty; the world keeps who owns them and what's on them.
const LOTS = [
  { id: 'lot1', n: 1, street: 'mainw' }, { id: 'lot2', n: 2, street: 'mainw' },
  { id: 'lot3', n: 3, street: 'maine' }, { id: 'lot4', n: 4, street: 'maine' }, { id: 'lot5', n: 5, street: 'maine' },
  { id: 'lot6', n: 6, street: 'creekrd' }, { id: 'lot7', n: 7, street: 'creekrd' }, { id: 'lot8', n: 8, street: 'creekrd' },
  { id: 'lot9', n: 9, street: 'pine' }, { id: 'lot10', n: 10, street: 'pine' }, { id: 'lot11', n: 11, street: 'pine' },
  { id: 'lot12', n: 12, street: 'millrd' }, { id: 'lot13', n: 13, street: 'millrd' },
  { id: 'lot14', n: 14, street: 'canrow' }, { id: 'lot15', n: 15, street: 'canrow' }, { id: 'lot16', n: 16, street: 'canrow' },
  { id: 'lot17', n: 17, street: 'elm' }, { id: 'lot18', n: 18, street: 'elm' }, { id: 'lot19', n: 19, street: 'elm' },
  { id: 'lot20', n: 20, street: 'ridge' }, { id: 'lot21', n: 21, street: 'ridge' }, { id: 'lot22', n: 22, street: 'ridge' },
];

// A street exists once the town is big enough to have zoned it.
const zoned = id => !!STREETS[id] && (STREETS[id].lvl || 0) <= ((G.world && G.world.level) || 0);
const openStreets = () => Object.keys(STREETS).filter(zoned);
const isStreet = id => zoned(id);
const lot = id => G.world.lots[id];
function streetOf(id) { return STREETS[id] ? id : PLACES[id] ? PLACES[id].street : lot(id) ? lot(id).street : null; }

function lotName(l) {
  if (l.building) return l.building.name;
  if (l.site) return `${displayOf(l.owner)}'s construction site (lot ${l.n})`;
  if (l.owner) return `Lot ${l.n}, owned by ${displayOf(l.owner)}`;
  return `Lot ${l.n} (for sale)`;
}
function roomName(id) { return STREETS[id] ? STREETS[id].n : PLACES[id] ? PLACES[id].n : lot(id) ? lotName(lot(id)) : id; }
function placesOn(street) { return [...Object.keys(PLACES).filter(k => PLACES[k].street === street), ...Object.keys(G.world.lots).filter(k => lot(k).street === street)]; }

const DIRS = { n: [0, -1, 'north'], s: [0, 1, 'south'], e: [1, 0, 'east'], w: [-1, 0, 'west'] };
function neighbors(street) {
  const s = STREETS[street], res = {};
  for (const [d, [dx, dy]] of Object.entries(DIRS)) {
    const k = openStreets().find(k => STREETS[k].x === s.x + dx && STREETS[k].y === s.y + dy);
    if (k) res[d] = k;
  }
  return res;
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
  const cands = [];
  for (const k of openStreets()) { const s = STREETS[k]; cands.push([k, [k, s.n, s.ab]]); }
  for (const [k, p] of Object.entries(PLACES)) cands.push([k, [k, p.n, p.short]]);
  for (const l of Object.values(G.world.lots)) cands.push([l.id, [l.id, lotName(l), l.building ? l.building.name : '']]);
  for (const [k, names] of cands) if (names.some(n => norm(n) === t)) return k;
  for (const [k, names] of cands) if (names.some(n => n && norm(n).includes(t))) return k;
  return null;
}

module.exports = { STREETS, PLACES, LOTS, DIRS, isStreet, zoned, openStreets, streetOf, roomName, lotName, placesOn, neighbors, streetPath, findRoom, lot };
