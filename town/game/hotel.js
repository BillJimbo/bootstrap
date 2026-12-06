// Hotels: travelers on Route 9 who'd stay the night if Bootstrap had somewhere good to sleep. Each night a number of
// them want rooms (more as the town grows, more on weekends). Open hotels in town split them by the usual draw (staff,
// price, reputation, ads), but a hotel only has as many rooms made up as its staff can keep: ROOMS a worker.
// Guests pay the room rate to the owner, and every guest is also a tourist in town for a day and a half, spending at
// the bars, restaurants and shops (tourism.js counts them), so a hotel brings business to everyone.
const { G } = require('./state');
const D = require('./data');
const H = () => require('./people');

const GUESTS = 40, LEVEL = 15, ROOMS = 12, RATE = 120, STAY = 1.5, WEEKEND = 1.4;
const isHotel = l => !!(l && l.building && D.BLUEPRINTS[l.building.bp].cat === 'lodging');

// Travelers wanting a room tonight.
function demand() { return Math.round((GUESTS + LEVEL * (G.world.level || 0)) * (require('./tourism').weekend() ? WEEKEND : 1)); }
// Rooms a hotel can have ready: ROOMS for each worker on duty (staff weight without the blueprint's multiplier).
function rooms(l) { return Math.floor(ROOMS * H().staffWeight(l) / (D.BLUEPRINTS[l.building.bp].weight || 1)); }

// Tonight's guests at each open hotel: demand shared by draw, each capped at its rooms, leftovers going to hotels with space.
function tonight() {
  const open = H().allBuildings().filter(l => isHotel(l)).map(l => ({ l, w: H().sellWeight(l), cap: rooms(l), guests: 0 })).filter(h => h.w > 0 && h.cap > 0);
  let left = demand();
  for (let pass = 0; pass < 4 && left > 0; pass++) {
    const room = open.filter(h => h.guests < h.cap), tw = room.reduce((a, h) => a + h.w, 0); if (!tw) break;
    let given = 0;
    for (const h of room) { const g = Math.min(h.cap - h.guests, left * h.w / tw); h.guests += g; given += g; }
    left -= given; if (given < .01) break;
  }
  for (const h of open) h.guests = Math.floor(h.guests);
  return open;
}
// Tourists added by hotel guests (only hotels in town count: county hotels are off the beaten path).
function visitors() { return Math.round(tonight().filter(h => !H().inCounty(h.l)).reduce((a, h) => a + h.guests, 0) * STAY); }
// What a room costs at this hotel's price setting.
const rate = l => RATE * H().PRICE[H().bdata(l).price].rev;

// Called from the townsfolk tick: room money for the time that passed (days = fraction of a day).
function step(days) {
  for (const h of tonight()) {
    const b = H().bdata(h.l), rev = h.guests * rate(h.l) * days, owner = H().ownerOf(h.l);
    b.guests = h.guests; b.rooms = h.cap;
    if (rev <= 0) continue;
    H().payCommission(h.l, rev, H().staffWeight(h.l));
    b.day.rev += rev;
    if (owner) { owner.st.cash += rev; owner.dirty = true; owner.st.stats.sales = (owner.st.stats.sales || 0) + rev; }
  }
  for (const l of H().allBuildings()) if (isHotel(l) && H().sellWeight(l) <= 0) { const b = H().bdata(l); b.guests = 0; b.rooms = 0; }
}
// One line for the building's look.
function line(l) {
  const b = H().bdata(l), cap = rooms(l), g = b.guests || 0, C = require('./util').C, money = n => '$' + Math.round(n).toLocaleString('en-US');
  if (!cap) return `${C('y', 'No rooms made up:')} nobody's on duty, so travelers drive on by. ${C('d', `(each worker keeps ${ROOMS} rooms ready)`)}`;
  return `Tonight: ${C('w', `${g} of ${cap} rooms`)} booked at ${C('w', money(rate(l)))} a night, about ${C('w', money(g * rate(l)))} a day. ${C('d', `(${demand()} travelers want a room in Bootstrap tonight; each worker keeps ${ROOMS} rooms ready; guests also spend around town)`)}`;
}

module.exports = { isHotel, demand, rooms, tonight, visitors, step, line, rate, GUESTS, LEVEL, ROOMS, RATE, STAY };
