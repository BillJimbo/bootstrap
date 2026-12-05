// Finch's General Store has supply and demand. Mabel gets a set amount of each building supply and business
// supply every day (the truck comes at midnight); as her shelves empty, her prices climb (up to +50%).
// Lumber and logs people sell her go back on the shelf, and she pays less for it when she's already overstocked.
// Gifts and clothes aren't limited.
const { G } = require('./state');
const D = require('./data');

const FULL = { lumber: 300, logs: 200, nails: 40, shingles: 30, glass: 25, groceries: 150, merchandise: 150 };
const MAX = { lumber: 600, logs: 400 }; // the most she'll store; past this she stops buying
const limited = k => FULL[k] !== undefined;
function shelves() {
  const w = G.world, d = require('./world').dayNum();
  if (!w.finch || w.finch.day !== d) {
    const old = w.finch && w.finch.left || {};
    w.finch = { day: d, left: {} };
    for (const k of Object.keys(FULL)) w.finch.left[k] = Math.max(FULL[k], MAX[k] ? Math.min(old[k] || 0, MAX[k]) : 0); // below the usual amount, the truck tops it up; above it, what's there stays
  }
  for (const k of Object.keys(FULL)) if (w.finch.left[k] == null) w.finch.left[k] = FULL[k]; // a good she started stocking today
  return w.finch.left;
}
const left = k => limited(k) ? Math.floor(shelves()[k]) : Infinity;
// Price for one more unit: base price, plus up to 50% as the shelf empties.
function priceAt(k, remaining) { const base = D.GOODS[k].p; if (!limited(k)) return base; const used = 1 - Math.max(0, Math.min(1, remaining / FULL[k])); return Math.round(base * (1 + .5 * used) * 100) / 100; }
const price = k => priceAt(k, left(k));
// Cost of buying n now (each unit at the price when it's taken off the shelf).
function costOf(k, n) { if (!limited(k)) return n * D.GOODS[k].p; let c = 0, r = shelves()[k]; for (let i = 0; i < n; i++) { c += priceAt(k, r); r--; } return Math.round(c * 100) / 100; }
function take(k, n) { if (limited(k)) shelves()[k] -= n; }
// What Mabel pays for lumber: her usual offer with a normal shelf, up to 1.5x when she's short, down to half when it's overflowing.
function buyback(k, base) { if (!limited(k)) return base; const r = shelves()[k] / FULL[k]; return Math.round(base * Math.max(.5, Math.min(1.5, 2 - r)) * 100) / 100; } // full shelf: her usual price
function sellTo(k, n) { if (limited(k)) shelves()[k] += n; }
// How many more she'll take before her storeroom is full.
const room = k => MAX[k] ? Math.max(0, MAX[k] - Math.floor(shelves()[k])) : Infinity;

module.exports = { FULL, MAX, room, limited, left, price, costOf, take, buyback, sellTo };
