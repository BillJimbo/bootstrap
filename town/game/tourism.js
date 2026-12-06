// Tourists: people driving Route 9 stop in Bootstrap and spend outside money. A baseline comes through every day;
// every open bar, theater, restaurant, café or shop draws more. Weekends (town calendar) are busier. They spend on
// fun, food and goods, shared out exactly like townsfolk spending (staff on duty, price, reputation, ads).
// No bar open means tourists don't spend on fun at all.
const { G } = require('./state');
const D = require('./data');

// A bigger town is a better-known stop: every town level adds LEVEL visitors a day.
const BASE = 45, LEVEL = 15, PER = { fun: 10, food: 6, goods: 4 }, SPEND = { fun: 30, food: 40, goods: 15 }, WEEKEND = 1.4;
const H = () => require('./people');
function weekend() { const d = require('./world').dayNum(); const dow = new Date(d * 86400000).getUTCDay(); return dow === 0 || dow === 6; }
// Today's tourists: how many, and what they'd spend per day in each category.
function today() {
  let visitors = BASE + LEVEL * (G.world.level || 0);
  const open = { fun: 0, food: 0, goods: 0 };
  for (const l of H().allBuildings()) {
    const bp = D.BLUEPRINTS[l.building.bp];
    if (bp.kind !== 'business' || !PER[bp.cat] || H().sellWeight(l) <= 0 || H().inCounty(l)) continue; // tourists stop in town, not out in the county
    open[bp.cat]++; visitors += PER[bp.cat];
  }
  if (Object.values(G.world.lots).some(l => l.street === 'ridge')) visitors += 10; // the overlook on Ridge Road
  const w = weekend(); if (w) visitors *= WEEKEND;
  const guests = require('./hotel').visitors(); visitors += guests; // hotel guests stay over and spend like tourists (already counted for weekends)
  visitors = Math.round(visitors);
  const spend = {}; for (const c of Object.keys(SPEND)) spend[c] = visitors * SPEND[c];
  return { visitors, spend, weekend: w, open, guests };
}

module.exports = { today, weekend, SPEND, BASE, LEVEL, PER };
