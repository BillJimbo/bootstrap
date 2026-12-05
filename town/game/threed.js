// The secret 3D view ("threedee"). The browser draws the town in 3D; the server only describes it. Walking in 3D
// sends the same commands a typing player would (north, goto lot12, out), so the server stays the one source of
// truth and a 3D player and a text player share one world. This file builds the description (a "scene") of the
// map you're on and sends it whenever it changes.
const { G, send, out, displayOf } = require('./state');
const { C } = require('./util');
const D = require('./data');
const M = require('./map');

// What one place looks like: which model to draw, its name and a status line.
function placeInfo(id) {
  const H = require('./people');
  if (M.PLACES[id]) { const P = M.PLACES[id]; return { id, addr: P.addr, model: id, name: P.n, note: '', go: `goto ${id}` }; }
  const l = M.lot(id), base = { id, addr: M.LOT_ADDR[id], n: l.n, go: `goto ${id}` };
  if (l.building) {
    const b = l.building, bp = D.BLUEPRINTS[b.bp];
    const on = !b.owner ? false : bp.kind === 'home' ? true : (bp.cat === 'producer' || bp.cat === 'industry' || bp.cat === 'contract') ? H.staffWeight(l) > 0 : H.sellWeight(l) > 0;
    return { ...base, model: b.bp, cat: bp.kind === 'home' ? 'home' : bp.cat, name: b.name, note: !b.owner ? 'bank owned' : bp.kind === 'home' ? displayOf(b.owner) : `${displayOf(b.owner)}, ${on ? 'open' : 'closed'}`, on };
  }
  if (l.site) return { ...base, model: 'site', name: `Lot ${l.n}: ${D.BLUEPRINTS[l.site.bp].n}`, note: `${displayOf(l.owner)}, ${Math.floor(l.site.prog / l.site.need * 100)}% built` };
  if (l.foreclosed && !l.owner) return { ...base, model: 'forsale', name: `Lot ${l.n}`, note: 'bank owned' };
  if (l.owner) return { ...base, model: 'sold', name: `Lot ${l.n}`, note: `${displayOf(l.owner)}, empty` };
  return { ...base, model: 'forsale', name: `Lot ${l.n}`, note: `for sale, $${Math.round(require('./world').lotPriceAt(l)).toLocaleString('en-US')}` };
}

// The map the player is on: open blocks with their grid spots and links, the places on each, and where the player is.
function scene(p) {
  const st = p.st, area = M.areaOf(st.room), here = M.streetOf(st.room);
  const blocks = M.openStreets().filter(k => M.STREETS[k].area === area).map(k => {
    const S = M.STREETS[k], links = {}, away = {};
    for (const [d, nb] of Object.entries(M.neighbors(k))) if (M.STREETS[nb].area === area) links[d] = nb; else away[d] = { id: nb, to: M.AREAS[M.STREETS[nb].area].n, road: M.STREETS[nb].n };
    return { id: k, st: S.st, x: S.x, y: S.y, name: M.blockName(k), kind: S.kind, links, away, places: M.placesOn(k).map(placeInfo).sort((a, b) => a.addr - b.addr) };
  });
  let travel = null;
  if (st.travel) {
    const tr = st.travel, next = tr.path[tr.i];
    if (M.isStreet(st.room) && next && M.isStreet(next)) travel = { from: st.room, to: next, left: Math.max(0, tr.left), step: require('./player').stepCost(st.room, next, st), dest: M.roomName(tr.to) };
  }
  return { area, areaName: M.AREAS[area].n, room: st.room, block: here, inside: M.isStreet(st.room) ? null : st.room, insideName: M.isStreet(st.room) ? null : M.roomName(st.room), travel, pickup: !!st.pickup, me: p.display, blocks };
}

// Called after every command and every tick: send the scene if anything in it changed (travel time aside).
function push(p) {
  if (!p.threed || !p.conn) return;
  const s = scene(p), key = JSON.stringify({ ...s, travel: s.travel && { ...s.travel, left: 0 } });
  if (key === p.lastScene) return;
  p.lastScene = key; send(p, { t: 'scene', s });
}

function cmd(p, args) {
  const off = /^(off|stop|exit|quit|2d|text)$/i.test(String(args || '').trim());
  if (off || p.threed) {
    p.threed = false; p.lastScene = null; send(p, { t: 'threed', on: false });
    out(p, C('d', 'The world goes flat again.'));
    return;
  }
  p.threed = true; p.lastScene = null; send(p, { t: 'threed', on: true });
  out(p, C('M', 'The world folds out into three dimensions.') + C('d', ' W/S or ↑/↓ to walk, A/D or ←/→ to turn, drag to look around. Walk to the end of a block to go to the next one, and up to a door to go in. Enter types a command; Esc goes back to walking. threedee again turns it off.'));
  push(p);
}

module.exports = { cmd, push, scene };
