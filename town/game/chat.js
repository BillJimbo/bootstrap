// More to talk about with the townspeople, built from what's actually happening in town:
//   "How's business?"            Rosie, Mabel, Sal, Dale: competition, stock, prices, customers
//   "What's going on in town?"   Mayor Briggs: growth, lots, newcomers, buildings
//   "How's the economy?"         Mayor Briggs: jobs, housing, spending, industry, the treasury
//   "What should I do next?"     Old Pete: advice for where you are right now
const { G, now } = require('./state');
const { money, fmtT, pick } = require('./util');
const D = require('./data');

const H = () => require('./people'), W = () => require('./world'), P = () => require('./player'), FN = () => require('./finch');
const res = () => Object.values(G.world.residents || {});
const buildings = () => Object.values(G.world.lots).filter(l => l.building);
const bp = l => D.BLUEPRINTS[l.building.bp];
const names = list => list.length <= 2 ? list.join(' and ') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
const share = room => (G.world.npcShare && G.world.npcShare[room]) || 1;

// ---------- "How's business?" ----------
function business(p, id) {
  const lines = [];
  if (id === 'rosie') {
    const rivals = buildings().filter(l => bp(l).cat === 'food' && H().staffWeight(l) > 0).map(l => l.building.name), s = share('diner'), n = res().length;
    lines.push(rivals.length ? `There's ${names(rivals)} now. ${s < .5 ? 'Half my regulars eat over there, and my tips show it.' : s < .8 ? 'They\'ve taken a bite out of my lunch crowd.' : 'Folks still come here for breakfast, though.'}` : 'Nobody else in town serves food. Everybody eats here.');
    lines.push(n > 30 ? `${n} folks in town! I haven't been this busy since the cannery.` : n > 10 ? `${n} people in town now. More mouths, more tips.` : 'It\'s quiet. We need more people in this town.');
    const farms = buildings().filter(l => bp(l).makes === 'groceries');
    lines.push(farms.length ? `I hear ${names(farms.map(l => l.building.name))} sells groceries cheaper than the trucks from the city.` : 'Everybody buys groceries from Mabel or the trucks from the city. A farm would do well here.');
  } else if (id === 'mabel') {
    const fn = FN(), low = Object.keys(fn.FULL).filter(k => fn.left(k) < fn.FULL[k] * .25);
    lines.push(low.length ? `I'm nearly out of ${names(low)} today. Prices go up when the shelf gets bare; the truck comes at midnight.` : 'Shelves are full. Prices are as low as they get.');
    const lb = fn.buyback('lumber', D.GOODS.lumber.sell);
    lines.push(lb > D.GOODS.lumber.sell ? `I'm short on lumber, so I'm paying ${money(lb)} a board right now. Bring me some.` : lb < D.GOODS.lumber.sell ? `I'm swimming in lumber. I can only pay ${money(lb)} a board until it sells.` : `I pay ${money(lb)} a board for lumber, same as always.`);
    const rivals = buildings().filter(l => bp(l).cat === 'goods' && H().staffWeight(l) > 0).map(l => l.building.name);
    lines.push(rivals.length ? `${names(rivals)} ${rivals.length > 1 ? 'are' : 'is'} taking my customers${share('store') < .6 ? ', and I don\'t have much work for odd jobs anymore' : ''}.` : 'Nobody else sells goods in town. That won\'t last.');
    const makers = buildings().filter(l => bp(l).cat === 'producer');
    if (makers.length) lines.push(`And now ${names(makers.map(l => l.building.name))} ${makers.length > 1 ? 'make' : 'makes'} things folks used to buy from me.`);
  } else if (id === 'sal') {
    const n = res().length + G.players.size, bonus = Math.min(50, Math.round(res().length * .5));
    lines.push(n > 30 ? 'Cars everywhere. I could use another set of hands in the bay.' : n > 10 ? 'More people means more cars. Business is picking up.' : 'Mostly logging trucks and tourists who took a wrong turn.');
    if (bonus > 0) lines.push(`I'm paying about ${bonus}% more than when this town was empty. Every new family brings a car.`);
    const lots = Object.values(G.world.lots), building = lots.filter(l => l.site).length;
    lines.push(building ? `${building} building${building > 1 ? 's' : ''} going up in town. Contractors' trucks break down, and I fix them.` : 'Nobody\'s building anything right now. Shame. Construction trucks are good business.');
  } else if (id === 'dale') {
    const motel = res().filter(r => !r.home).length + [...G.players.values()].filter(x => x.st.motel).length;
    lines.push(motel >= 4 ? `Full up! ${motel} people staying here because there aren't enough rooms in town. Somebody build some housing.` : motel ? `${motel} guest${motel > 1 ? 's' : ''} right now. Mostly folks looking for a room.` : 'Empty. Everybody found a place to live. Good for them, bad for me.');
    const T = require('./tourism').today();
    lines.push(`${T.weekend ? 'Weekend, so the tourists are out.' : 'A few tourists stop by.'} About ${T.visitors} a day come through on Route 9. They ask me where to eat${T.open.fun ? ' and where the bar is' : ''}.`);
    lines.push(`Rooms are still ${money(D.MOTEL_DAY)} a day. I don't believe in raising prices on people who are already down on their luck.`);
  }
  return lines;
}

// ---------- the mayor ----------
function townNews() {
  const w = G.world, lots = Object.values(w.lots), free = lots.filter(l => !l.owner), pop = W().population(), nx = W().nextLevel();
  const lines = [`We're a ${W().townLevel()} of ${pop}.` + (nx ? ` ${nx[0] - pop} more and we'll be a ${nx[1]}, and I can zone new streets.` : ' Biggest this town has ever been.')];
  lines.push(free.length ? `${free.length} lot${free.length > 1 ? 's' : ''} still for sale, from ${money(W().cheapestLot())}. Land's not cheap anymore, but the bank writes mortgages: twenty percent down.` : 'Every lot in town is sold! When we grow, I\'ll zone more.');
  const recent = (w.log || []).slice(-3).map(e => e.text);
  if (recent.length) lines.push(`Lately: ${recent.join(' ')}`);
  const sites = lots.filter(l => l.site).map(l => `a ${D.BLUEPRINTS[l.site.bp].n.toLowerCase()} on ${require('./map').STREETS[l.street].n}`);
  if (sites.length) lines.push(`Going up right now: ${names(sites)}.`);
  return lines;
}
function economy() {
  const w = G.world, r = res(), jobless = r.filter(x => !x.job && !x.outside).length, homeless = r.filter(x => !x.home).length, commuters = r.filter(x => x.outside).length;
  const lines = [];
  lines.push(r.length ? `${r.length} townsfolk: ${commuters} drive to jobs out of town, ${jobless ? `${jobless} need${jobless === 1 ? 's' : ''} work` : 'everyone else has a job'}${homeless ? `, and ${homeless} ${homeless === 1 ? 'is' : 'are'} still at the motel looking for a room` : ''}.` : 'No newcomers yet. List a room or post a job and they\'ll come.');
  const sp = w.spendYday || {};
  if (Object.keys(sp).length) lines.push(`Yesterday folks spent ${money(sp.food || 0)} on food, ${money(sp.goods || 0)} on goods and ${money(sp.fun || 0)} on fun.${!sp.fun ? ' Nobody in town sells fun yet. A bar would do well.' : ''}`);
  const T = require('./tourism').today();
  lines.push(`About ${T.visitors} tourists stop in off Route 9 every day${T.weekend ? ', more on weekends like this one' : ''}. ${T.open.fun ? 'They love a good bar.' : 'If somebody opened a bar, they\'d stay longer and spend more.'}`);
  const ind = buildings().filter(l => bp(l).cat === 'industry');
  lines.push(ind.length ? `${names(ind.map(l => l.building.name))} ${ind.length > 1 ? 'bring' : 'brings'} money in from out of state. That's what grows a town.` : 'We need industry: a sawmill or a cannery, something that sells outside Bootstrap and brings money back in.');
  lines.push(`The treasury has ${money(w.treasury || 0)} from lot sales and property tax.${(w.treasury || 0) > 1000 ? ' Town Hall pays better for repairs when it\'s flush.' : ''}`);
  if (homeless > jobless && homeless >= 2) lines.push('What we need most is housing. People leave if they can\'t find a room in two days.');
  else if (jobless >= 2) lines.push('What we need most is jobs. People who can\'t find work spend their savings and leave.');
  return lines;
}

// ---------- Old Pete ----------
const TIPS = [
  'Every boss has a favorite pitch. Sal likes skill, Rosie likes a good record, Mabel likes friends, and the mayor likes nerve.',
  'Mabel pays more for lumber when her shelf is low. Saw boards when the town is building: two a log by hand, three on a sawmill\'s bandsaw.',
  'Folks who drive out of town for work will quit the commute if you pay them more than they make out there.',
  'Rosie\'s tips go up with every family that moves to town. Grow the town, get a raise.',
  'Repairs at Town Hall teach you building twice as fast as anything else.',
  'Work gloves make you build ten percent faster. Fourteen dollars well spent.',
  'Bosses only have about eight hours of work for you a day. Your own business works all night.',
  'Give gifts people love, not just gifts. Ask them what they like.',
  'A farm sells groceries cheaper than the trucks from the city. Every café in town needs groceries.',
  'Twenty people makes us a Village, and the mayor opens Mill Road for industry. A sawmill sells to the whole country.',
  'Hire a manager and set rules, and your businesses run themselves while you sleep.',
  'Too many workers in a small town loses money. Check what folks spend before you hire.',
  'A Contractor\'s Yard builds for other people. Everybody wants a house and nobody wants to swing a hammer.',
  'Close friends of Mayor Briggs pay less property tax. Bring her pie.',
  'Delivery favors are the quickest way to make friends. And somebody gets their mail.',
  'Low prices bring customers and grow your reputation. High prices only work if you\'re the only one in town.',
  'Pay your people commission and the good ones will work for you instead of Sal.',
  'Land gets more valuable every time somebody buys a lot. So does the tax on it.',
  'Fishing turns up old lures sometimes. Sal would trade his left arm for one.',
  'Morels grow under the burned pines by the creek. Rosie puts them on the special.',
];
function tip() { return pick(TIPS); }
// Advice for where this player is right now: the first thing that applies.
function next(p) {
  const st = p.st, Pl = P(), lvl = s => Pl.lvl(st, s), lots = Object.values(G.world.lots).filter(l => l.owner === p.name);
  const mine = H().allBuildings().filter(l => l.building.owner === p.name), biz = mine.filter(l => bp(l).kind === 'business'), home = Pl.homeLot(st);
  const price = W().cheapestLot();
  if (!st.stats.shifts) return 'First thing: get some money in your pocket. Sal lets anybody pump gas. Or fish the creek; it\'s free.';
  if (!st.clean && !st.motel && !home && st.cash >= D.SHOWER && !Pl.isClean(st)) return 'Get a shower at the motel. Rosie won\'t hire you smelling like the highway, and her kitchen pays better.';
  if (!Object.values(st.rel).some(r => r.f >= D.REL_AT[0])) return 'Talk to folks. Every day. Friends get you promotions, discounts and the good jobs.';
  for (const room of D.CAREER_ROOMS) {
    const c = st.careers[room];
    if (c && c.sh >= 20 && !c.r) return `You've worked enough shifts at ${require('./map').roomName(room)} to ask for a promotion. Talk to the boss and pick the pitch they like.`;
  }
  if (Pl.hoursLeft && st.act && D.JOBS[st.act] && D.JOBS[st.act].pay && Pl.hoursLeft(st, st.act) < 3600) return 'You\'re about out of hours with the boss today. Forage, fish, chop wood, or work on something of your own.';
  if (!lots.length) return st.cash >= price ? `You've got ${money(st.cash)}. A lot costs ${money(price)} at Town Hall. Buy one before the price goes up again.` : `Save up for a lot. They're ${money(price)} at Town Hall and only getting pricier. That's ${money(price - st.cash)} to go.`;
  const empty = lots.find(l => !l.building && !l.site);
  if (empty) return lvl('construction') < 3 ? 'You\'ve got a lot. Start with a log cabin: sixty logs and eight boxes of nails. Chop the logs yourself at the creek. Do repairs at Town Hall to learn the trade.' : 'You\'ve got an empty lot. Look at the blueprints and build something the town needs.';
  const site = lots.find(l => l.site);
  if (site) return site.site.contract ? 'Your contractor is building. Keep your cash up so they don\'t stop.' : 'Keep building. Wear gloves, and if you\'re in a hurry, hire a Contractor\'s Yard.';
  if (!home && mine.some(l => bp(l).kind === 'home')) return 'You built a home. Type movein and stop paying Dale.';
  const spare = mine.find(l => bp(l).kind === 'home' && H().roomsFree(l) > 0 && !l.building.listing);
  if (spare) return `You've got empty rooms at ${spare.building.name}. List them for rent; newcomers pay well and it brings more people to town.`;
  const unstaffed = biz.find(l => H().staffWeight(l) <= 0 && !l.building.posts);
  if (unstaffed) return `${unstaffed.building.name} is closed. Work it yourself, or post a job.`;
  const dry = biz.find(l => bp(l).supply && l.building.stock < 10);
  if (dry) return `${dry.building.name} is almost out of ${bp(dry).supply}. Order more, and hire a manager with a restock rule so it doesn't happen again.`;
  if (biz.length && !st.mgr) return 'Hire a manager. Set some rules and let them handle the applications and the ordering.';
  if (!biz.length) return 'Homes are good money, but a business works for you all night. A food cart is cheap to start.';
  if (lots.length < 2 && st.cash >= price) return `You can afford another lot (${money(price)}). Land only gets more expensive.`;
  if (!buildings().some(l => bp(l).cat === 'industry') && (G.world.level || 0) >= 1) return 'Nobody\'s built a sawmill on Mill Road yet. Whoever does sells lumber to the whole country.';
  return pick(['You\'re doing fine, kid. Make friends, hire good people, and build what the town is missing.', 'Ask the mayor how the economy\'s doing. Whatever the town needs, build that.', tip()]);
}

module.exports = { business, townNews, economy, tip, next, TIPS };
void now; void fmtT;
