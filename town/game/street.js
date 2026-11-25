// Street views: a close-up of one street, block by block, with every building drawn in ASCII art in address
// order, its name and who owns it underneath. `street` draws the block you're on; `street <name>` draws a whole
// street (every open block); `street county` style names work too. Cells wrap to fit the player's screen.
const { G, out, displayOf } = require('./state');
const { esc, C, norm } = require('./util');
const D = require('./data');
const M = require('./map');

const W = 16; // every drawing is padded to this width, and bottom-aligned on the sidewalk
const art = s => s.replace(/^\n/, '').replace(/\n\s*$/, '').split('\n');
const ART = {
  // ---- player buildings ----
  cabin: art(String.raw`
      ,--.
     /    \
    /______\
    | [] _ |
    |____|_|`),
  house: art(String.raw`
     ____||_
    /       \
   /_________\
   | []  [] |
   | []  [] |
   |___[]___|`),
  bunkhouse: art(String.raw`
  ____________
 /____________\
 |[] [] [] [] |
 |[] [] [] [] |
 |____[]______|`),
  apartment: art(String.raw`
   _________
  |[] [] [] |
  |[] [] [] |
  |[] [] [] |
  |[] [] [] |
  |___[]____|`),
  foodcart: art(String.raw`
   /\/\/\/\/\
   |  EATS  |
   |________|
   |  ____  |
   |_|____|_|
    O      O`),
  cafe: art(String.raw`
   __________
  | C A F E  |
  |~~~~~~~~~~|
  | [] _  [] |
  |___| |____|`),
  shop: art(String.raw`
   __________
  |   SHOP   |
  |----------|
  | ## _  ## |
  |___| |____|`),
  bar: art(String.raw`
   __________
  | * BAR *  |
  |----------|
  | o  _   o |
  |___| |____|`),
  yard: art(String.raw`
  +-+-+-+-+-+-+
  | FREE EST. |
  |  ==   __  |
  |  ==  |oo| |
  +-+-+-+-+-+-+`),
  farm: art(String.raw`
      /\
     /  \  ,,,
    /____\ ,,,
    | [] | ,,,
    |_/\_| ,,,`),
  workshop: art(String.raw`
   _/|_/|_/|_
  | WORKSHOP |
  | []    [] |
  |____[]____|`),
  brewery: art(String.raw`
    __      _
   (  )    | |
  _|  |____| |_
  |  BREWERY  |
  |__[]__()___|`),
  loggingcamp: art(String.raw`
    /\    /\
   /  \  /  \
  /____\/____\
     ||  == ==
  ___||_=====`),
  market: art(String.raw`
  ____________
 |   MARKET   |
 |/\/\/\/\/\/\|
 | []  __  [] |
 |____|  |____|`),
  sawmill: art(String.raw`
   ___     ~~
  |   |_____||_
  |  SAWMILL   |
  | [] ====  []|
  |___====_____|`),
  restaurant: art(String.raw`
  ____________
 | RESTAURANT |
 |~~~~~~~~~~~~|
 | [] [] [] []|
 |_____||_____|`),
  theater: art(String.raw`
   ___________
  |* MOVIES  *|
  |*~~~~~~~~~*|
  |  [ NOW ]  |
  |____| |____|`),
  cannery: art(String.raw`
  _|_|___ ~~~
 |  CANNERY  |
 |[] [] [] []|
 |[] [] [] []|
 |___====____|`),
  // ---- lots ----
  site: art(String.raw`
    |\
    | \___
    |  ||   []
   /#\ ||  [][]
  /###\||_[][][]`),
  forsale: art(String.raw`
     ______
    | FOR  |
    | SALE |
  ,,|______|,,
     ''  ''`),
  sold: art(String.raw`
     ______
    | SOLD |
    |______|
  ,,   ||   ,,`),
  foreclosed: art(String.raw`
     ______
    |BANK  |
    | OWNED|
    |______|
  ,,   ||   ,,`),
  // ---- the town's own places ----
  sals: art(String.raw`
  ___________
 | SAL'S GAS |
 |___________|
  []  []  |==|
 _||__||__|__|`),
  motel: art(String.raw`
   _________
  | MOTEL   |
  | ACANCY  |
  |[] [] [] |
  |[]_[]_[]_|`),
  diner: art(String.raw`
  ____________
 ( ROSIE'S    )
 |~~~~~~~~~~~~|
 | [] [] [] []|
 |_____||_____|`),
  store: art(String.raw`
  ____________
 | FINCH'S    |
 | GENERAL    |
 | [] __  []  |
 |___|  |_____|`),
  bank: art(String.raw`
     ______
   _/ BANK \_
  |_|_|_|_|_|
  | | | | | |
  |_|_|_|_|_|`),
  townhall: art(String.raw`
       ^
      /_\
   __/___\__
  |TOWN HALL|
  | || || | |
  |_||_||_|_|`),
  creek: art(String.raw`
   /\    /\
  /  \  /  \
 /    \/    \
  ~~~~~~~~~~~~
  ~ ~ ~ ~ ~ ~`),
};
// What the town's own places say under their drawing.
const PLACE_NOTE = { sals: 'gas, pickups', motel: 'rooms $10/day', diner: 'food and pie', store: 'supplies', bank: 'savings, loans', townhall: 'lots, the mayor', creek: 'free camping' };
const whole = n => '$' + Math.round(n).toLocaleString('en-US'); // cells are narrow: no cents

// One cell: { art: [lines], cls: color for the drawing, label: [[text, cls], ...] }
function cellFor(p, id) {
  const H = require('./people');
  const here = p.st.room === id, mark = here ? '*' : '';
  if (M.PLACES[id]) {
    const P = M.PLACES[id];
    return { art: ART[id] || ART.forsale, cls: 'w', label: [[String(P.addr), 'd'], [P.n + mark, here ? 'Y' : 'w'], [PLACE_NOTE[id] || '', 'd']] };
  }
  const l = M.lot(id), addr = String(M.LOT_ADDR[id] || '');
  if (l.building) {
    const b = l.building, bp = D.BLUEPRINTS[b.bp];
    let note;
    if (!b.owner) note = [`bank owned, ${whole(l.foreclosed || 0)}`, 'y'];
    else if (bp.kind === 'home') { const free = H.roomsFree(l); note = [`${displayOf(b.owner)}${free && b.listing ? `, ${free} for rent` : ''}`, free && b.listing ? 'G' : 'd']; }
    else { const on = bp.cat === 'producer' || bp.cat === 'industry' || bp.cat === 'contract' ? H.staffWeight(l) > 0 : H.sellWeight(l) > 0; note = [`${displayOf(b.owner)}, ${on ? 'open' : 'closed'}`, on ? 'G' : 'd']; }
    return { art: ART[b.bp] || ART.shop, cls: bp.kind === 'home' ? 'y' : 'c', label: [[addr, 'd'], [b.name + mark, here ? 'Y' : 'w'], note] };
  }
  if (l.site) return { art: ART.site, cls: 'Y', label: [[addr, 'd'], [`Lot ${l.n} ${D.BLUEPRINTS[l.site.bp].n.toLowerCase()}${mark}`, here ? 'Y' : 'w'], [`${displayOf(l.owner)}, ${Math.floor(l.site.prog / l.site.need * 100)}% built`, 'y']] };
  if (l.foreclosed && !l.owner) return { art: ART.foreclosed, cls: 'y', label: [[addr, 'd'], [`Lot ${l.n}${mark}`, here ? 'Y' : 'w'], [`bank owned, ${whole(l.foreclosed)}`, 'y']] };
  if (l.owner) return { art: ART.sold, cls: 'd', label: [[addr, 'd'], [`Lot ${l.n}${mark}`, here ? 'Y' : 'w'], [`${displayOf(l.owner)}, empty`, 'd']] };
  return { art: ART.forsale, cls: 'G', label: [[addr, 'd'], [`Lot ${l.n}${mark}`, here ? 'Y' : 'w'], [`for sale, ${whole(require('./world').lotPriceAt(l))}`, 'G']] };
}

const fit = (s, n) => s.length > n ? s.slice(0, n - 1) + '…' : s.padEnd(n);
// Draw a row of cells side by side, bottom-aligned, with a sidewalk under them and labels below.
function drawRow(p, cells) {
  const h = Math.max(...cells.map(c => c.art.length)), gap = ' ';
  for (let i = 0; i < h; i++) out(p, '  ' + cells.map(c => { const line = c.art[i - (h - c.art.length)]; return C(c.cls, esc(fit(line === undefined ? '' : line, W))); }).join(gap).replace(/\s+$/, ''));
  out(p, '  ' + C('d', '▔'.repeat(cells.length * (W + gap.length) - gap.length)));
  for (let k = 0; k < 3; k++) out(p, '  ' + cells.map(c => { const [t, cls] = c.label[k] || ['', 'd']; return C(cls, esc(fit(t, W))); }).join(gap).replace(/\s+$/, ''));
}
// One block: its name, then its places in address order, wrapped to the screen.
function drawBlock(p, k) {
  const ids = M.placesOn(k).sort((a, b) => ((M.PLACES[a] || {}).addr || M.LOT_ADDR[a] || 0) - ((M.PLACES[b] || {}).addr || M.LOT_ADDR[b] || 0));
  const S = M.STREETS[k], you = M.streetOf(p.st.room) === k;
  out(p, C(you ? 'Y' : 'C', esc(M.blockName(k))) + C('d', `  ·  ${M.AREAS[S.area].n}${you ? '  ·  you are here' : ''}`));
  if (!ids.length) { out(p, C('d', '  Just road here: ' + S.d.replace('{pop}', require('./world').population()))); out(p, ''); return; }
  const per = Math.max(1, Math.floor((((p.conn && p.conn.cols) || 120) - 1) / (W + 1)));
  for (let i = 0; i < ids.length; i += per) { drawRow(p, ids.slice(i, i + per).map(id => cellFor(p, id))); out(p, ''); }
}

function cmdStreet(p, args) {
  const w = norm(args);
  let blocks;
  if (!w || w === 'here') blocks = [M.streetOf(p.st.room)];
  else {
    const open = M.openStreets(), area = /^(the )?(pine )?county$/.test(w) ? 'county' : /^(town|bootstrap)$/.test(w) ? 'town' : null;
    if (area) blocks = open.filter(k => M.STREETS[k].area === area);
    else {
      // a street by name ("main", "creek road", "hwy 9") gives every open block of it; a block ("main 200") or place gives that block
      const st = open.map(k => M.STREETS[k]).find(S => [S.n, S.ab, S.st].some(n => norm(n) === w || norm(n).startsWith(w)));
      if (st && !/\b\d{3}\b/.test(w)) blocks = open.filter(k => M.STREETS[k].st === st.st);
      else { const r = M.findRoom(args); blocks = r ? [M.streetOf(r)] : []; }
    }
  }
  const order = Object.keys(M.STREET_INFO); // streets in map order (Route 9 and Main first; Highway 9 first in the county), then by block
  blocks = [...new Set((blocks || []).filter(Boolean))].sort((a, b) => order.indexOf(M.STREETS[a].st) - order.indexOf(M.STREETS[b].st) || M.STREETS[a].no - M.STREETS[b].no);
  if (!blocks.length) { out(p, `There's no street called "${esc(args)}". ${C('d', '(map shows them all)')}`); return; }
  for (const k of blocks) drawBlock(p, k);
  out(p, C('d', blocks.length === 1 && !w ? 'street <name> draws a whole street (street main, street county). goto <address> walks there.'.replace(/</g, '&lt;').replace(/>/g, '&gt;') : 'goto <address> walks there; street alone draws the block you\'re on.'.replace(/</g, '&lt;').replace(/>/g, '&gt;')));
}

module.exports = { cmdStreet, ART, W, cellFor };
