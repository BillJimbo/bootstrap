// Game content: skills, jobs, goods, clothes, blueprints and the townspeople.

const SKILLS = ['hustle', 'service', 'mechanics', 'construction', 'fitness'];
const SKILL_INFO = {
  hustle: 'odd jobs and fishing pay more',
  service: 'diner work pays more, and Rosie promotes on it',
  mechanics: 'garage work pays more, and Sal promotes on it',
  construction: 'you build faster; houses need 5',
  fitness: 'you chop faster, and everything goes a little quicker',
};
const xpNeed = l => Math.floor(40 * Math.pow(l, 1.7));

// Jobs keep going on their own (even offline, up to 36 hours). time = seconds per shift.
const JOBS = {
  oddjobs: { room: 'store', skill: 'hustle', time: 180, pay: [2.75, 3.75], perk: 'sometimes paid in nails, shingles or glass; 10% off at Finch\'s for a day', ing: 'doing odd jobs at Finch\'s',
    lines: ['You stock a shelf of canned peaches. Mabel straightens every can after you.', 'You sweep the porch. Twice. Mabel watches.', 'You unload a delivery of fishing line and birthday cards.', 'You fix the squeaky screen door. Mabel liked the squeak.'] },
  fish: { room: 'creek', skill: 'hustle', time: 240, pay: [1.5, 5], perk: 'trout to keep, old lures, and the odd big catch', ing: 'fishing in Willow Creek',
    lines: ['You catch a fat brown trout and sell it to Rosie.', 'You catch two little ones. Rosie takes them for the soup.', 'You catch an old boot. Then a trout. Rosie buys the trout.', 'Nothing for an hour, then three in a row. Rosie is pleased.'] },
  chop: { room: 'creek', skill: 'fitness', time: 150, item: 'logs', ing: 'chopping deadfall into logs',
    lines: ['You limb a fallen pine and buck it into a log.', 'Your axe sticks in a knot. You win, eventually. One log.', 'You roll another log onto the pile by the creek. Your shoulders ache.', 'A deer watches you work, unimpressed. One more log.'] },
  // Sawing logs into boards (lumber): slowly by hand at home, or fast on the bandsaw at any sawmill (see player.js: MILL).
  saw: { room: 'MILL', skill: 'construction', time: 300, use: { logs: 1 }, make: 'lumber', makeN: 2, ing: 'sawing logs into boards',
    lines: ['You rip a log into boards with a bow saw. Sawdust everywhere.', 'The saw binds halfway through. You wedge it and keep going.', 'Two boards, a little crooked. They\'ll hold a wall up.'] },
  // Not a job: showering takes 10 seconds (cmdShower starts it, player.js finishes it). SHOWER never matches a room, so it isn't listed anywhere.
  shower: { room: 'SHOWER', skill: 'fitness', time: 10, hidden: true, ing: 'taking a shower', lines: [] },
  dishwash: { room: 'diner', skill: 'service', time: 240, pay: [4.2, 5.1], clean: true, perk: 'tips grow with the town; leftovers to take home', maxRank: 0, ing: 'washing dishes at Rosie\'s',
    lines: ['You scrub a mountain of plates. Rosie slides you a pancake.', 'You wash the coffee pot until it shines. Rosie notices.', 'A trucker leaves a dollar in the sink "for the dishwasher."', 'You break one mug. Rosie says she never liked that mug.'] },
  cook: { room: 'diner', skill: 'service', time: 300, pay: [9.5, 11.5], clean: true, perk: 'tips grow with the town; leftovers to take home', rank: 1, ing: 'working the grill at Rosie\'s',
    lines: ['You flip forty pancakes without dropping one.', 'The breakfast rush hits. You keep up. Rosie nods once.', 'A regular asks who made the hash browns. Rosie points at you.', 'You burn the bacon. Rosie eats it anyway. "Crispy," she says.'] },
  pumpgas: { room: 'sals', skill: 'mechanics', time: 180, maxRank: 0, pay: [3.5, 4.5], perk: 'no shower needed; more cars as the town grows', ing: 'pumping gas at Sal\'s',
    lines: ['You fill up a logging truck. The driver tips in quarters.', 'You check a tourist\'s oil. It\'s fine. They tip anyway.', 'You wash a windshield covered in bugs from three states.', 'Sal shows you how to tell a bad belt by the sound.'] },
  wrench: { room: 'sals', skill: 'mechanics', time: 270, pay: [9, 11.25], boots: true, greasy: true, perk: 'top pay to start; more cars as the town grows; leaves you greasy; tips in motor oil', rank: 1, ing: 'wrenching in Sal\'s garage',
    lines: ['You change the oil on a pickup. Sal grunts approval.', 'You replace a set of brake pads.', 'You find a family of mice in an air filter. You relocate them.', 'You diagnose a rattle in ten seconds. Sal pretends not to be impressed.'] },
  repairs: { room: 'townhall', skill: 'construction', time: 210, pay: [3, 4], xp: 2, perk: 'double construction XP; pay grows with the treasury', ing: 'doing repairs around Town Hall',
    lines: ['You replace a rotten step on the front stairs.', 'You patch a leak in the council chamber roof. Mayor Briggs applauds.', 'You rehang a door that hasn\'t closed since 1987.', 'You fix a loose board on the boardwalk out front.', 'You re-glaze a cracked window. The mayor says it\'s the nicest thing anyone\'s done for her all year.'] },
  work: { room: 'EMPLOYER', skill: 'service', time: 240, ing: 'working',
    lines: ['You serve a line of customers without breaking a sweat.', 'You restock, wipe down the counter and greet a regular by name.', 'A rush hits. You handle it.', 'You count the till twice. It balances.', 'A customer says this place is the best thing to happen to Bootstrap in years.'] },
  roadwork: { room: 'ROAD', skill: 'construction', time: 180, ing: 'building a new road',
    lines: ['You shovel gravel and tamp it down.', 'You set a culvert under the new roadbed.', 'You help pour a curb. It\'s almost straight.', 'You rake the gravel smooth and wave at a passing truck.'] },
  forage: { room: 'creek', skill: 'hustle', time: 200, forage: true, perk: 'wildflowers, berries, morels and rare finds', ing: 'foraging along Willow Creek',
    lines: ['You push through the brush along the bank.', 'You check under the burned pines where the ground is soft.', 'You follow a deer trail up the creek.', 'You turn over rocks where the creek bends.'] },
  carve: { room: 'HOME', skill: 'construction', time: 300, use: { lumber: 1 }, make: 'carved bird', ing: 'whittling on your porch',
    lines: ['You whittle a little wooden bird. Its beak is mostly right.', 'Curls of pine pile up at your feet. A bird takes shape.', 'You carve a sparrow. Pete would approve.'] },
  smoke: { room: 'HOME', skill: 'service', time: 240, use: { trout: 1 }, make: 'smoked trout', ing: 'smoking trout over alder wood',
    lines: ['You smoke a trout low and slow over alder chips.', 'The smell of smoked trout drifts down the street.'] },
  bake: { room: 'HOME', skill: 'service', time: 360, use: { blackberries: 3 }, make: 'berry pie', ing: 'baking a blackberry pie',
    lines: ['You bake a blackberry pie. The kitchen smells like summer.', 'You crimp the crust with a fork, like Rosie does. Into the oven.'] },
  helpout: { room: 'HELP', skill: 'service', time: 600, ing: 'helping out', lines: [] },
  build: { room: 'SITE', skill: 'construction', time: 180, ing: 'building',
    lines: ['You frame another wall.', 'You hammer nails until your arm goes numb.', 'You square up a corner and check it twice.', 'A breeze knocks your hat off. The wall stays up. Progress.'] },
};
// What a shift of work sounds like at businesses where serving customers makes no sense (the generic lines are in JOBS.work).
const WORK_LINES = {
  loggingcamp: ['You notch a big fir, yell "Timber!" and step back. It comes down right where you aimed.', 'You buck a downed tree into logs. The chainsaw chews through it in a cloud of chips.',
    'You set chokers on three logs and the skidder drags them up to the landing.', 'You limb a fallen fir, working from the stump to the top. Your arms are buzzing.',
    'You roll logs onto the deck with a peavey. The pile is taller than you now.', 'You sharpen the chain on a stump during your break. It cuts like butter after.',
    'You help load a log truck. The driver honks twice and heads down the hill.', 'A widowmaker cracks loose overhead. You hear it in time. Everybody checks their hard hats.'],
  sawmill: ['You feed a log to the headrig. The bandsaw screams and a clean board drops off the carriage.', 'You pull boards off the green chain and stack them with stickers between.',
    'You run boards through the edger, squaring off the bark edges.', 'You sweep a mountain of sawdust off the deck. It\'s back in ten minutes.',
    'You tally a load of boards for a truck headed out of state.', 'You swap a dull blade for a sharp one. The whole mill sounds happier.'],
  farm: ['You scatter feed and the chickens come running from every corner of the yard.', 'You hoe a long row of beans. The weeds lose, for now.',
    'You gather eggs into a wire basket. One hen gives you a look.', 'You dig potatoes and shake the dirt off them into a crate.',
    'You fix a sagging stretch of fence before the goat finds it.', 'You water the tomato starts with a can that leaks down your leg.',
    'You load a crate of produce onto the truck for the cafés in town.', 'You pull carrots, thin the lettuce and pick the squash before it gets huge.'],
  workshop: ['You turn a chair leg on the lathe. Curls of pine fly off the chisel.', 'You plane a tabletop until it\'s smooth enough to set a glass on.',
    'You glue up a drawer and clamp it square.', 'You sand a rocking chair from rough to soft, grit by grit.',
    'You cut dovetails by hand. They fit on the second try.', 'You sweep shavings into a bin. The shop smells like a forest.',
    'You brush a coat of stain on a bookshelf and step back to look.', 'You crate up a set of stools for a shop across town.'],
  brewery: ['You stir the mash with a long paddle. The whole room smells like warm bread.', 'You haul a sack of malt up the ladder and tip it into the tun.',
    'You check the gravity on a fermenter and write it on the chalkboard.', 'You scrub out a kettle until you can see yourself in it.',
    'You fill kegs, hammer the bungs in and roll them to the door.', 'You toss hops into the boil. The steam makes your eyes water.',
    'You taste a batch for quality control. Purely professional.', 'You hose down the floor and coil the hoses neatly.'],
  yard: ['You frame a wall flat on the ground, then help tip it up.', 'You cut a stack of studs to length on the chop saw.',
    'You load the flatbed with boards and strap it down tight.', 'You sharpen saws and oil the tools before the next job.',
    'You square up a set of forms for a foundation.', 'You nail sheathing on a practice wall until your arm aches.',
    'You sort the scrap pile into kindling and pieces worth keeping.', 'You count nails, shingles and glass and write up what to order.'],
  cannery: ['You gut trout on the line, quick and clean.', 'You pack fillets into tins and pass them down the line.',
    'You run the seamer. Lids clamp on, one after another.', 'You stack cases of tinned trout on a pallet bound out of state.',
    'You hose fish scales off the floor. They get everywhere.', 'You check the retort gauge and log the pressure.'],
  bar: ['You pour a row of beers, knocking each foam head off with a knife.', 'You polish glasses and hang them back on the rack.',
    'You change a keg in the cooler. It\'s heavier than it looks.', 'You listen to a regular\'s long story and nod in the right places.',
    'You wipe down the bar and refill the peanut bowls.', 'You cut off a guy who\'s had enough. He thanks you, eventually.'],
  theater: ['You sweep popcorn out from under the seats.', 'You tear tickets at the door and point people to the good seats.',
    'You pop a fresh batch of popcorn. The lobby smells wonderful.', 'You thread the next reel on the projector.',
    'You shush a row of teenagers. Twice.', 'You change the letters on the marquee for tomorrow\'s show.'],
  food: ['You flip burgers on the flat-top and slide them onto buns.', 'You take an order, call it back and pour a coffee while you wait.',
    'You plate up three specials at once without dropping one.', 'You bus a table and reset it for the next party.',
    'You chop onions until your eyes stream.', 'A rush hits at noon. You and the grill both survive.'],
  hotel: ['You make up a room: fresh sheets, hospital corners, a mint on the pillow.', 'You check in a family off Route 9 and give the kids a map to the creek.',
    'You carry two suitcases up three flights. The tip is worth it.', 'You vacuum the hallway and restock the ice machine.',
    'You book a couple into the room with the view of the ridge.', 'You fold a mountain of towels warm from the dryer.',
    'You recommend Rosie\'s for breakfast. They come back raving about the pie.', 'You fix a dripping faucet in room 12 before the next guest arrives.'],
  goods: ['You stock shelves and face every can label out.', 'You ring up a customer and bag their things.',
    'You unpack a delivery and check it against the invoice.', 'You help a customer find what they came in for.',
    'You straighten the front display and sweep the entry.', 'You count the till twice. It balances.'],
};
// Which kind of shift lines a business uses, for the ones that share them.
const WORK_KIND = { cafe: 'food', restaurant: 'food', foodcart: 'food', shop: 'goods', market: 'goods' };
const JOB_ALIAS = { odd: 'oddjobs', fishing: 'fish', chopping: 'chop', wood: 'chop', logs: 'chop', saw: 'saw', sawing: 'saw', mill: 'saw', dishes: 'dishwash', wash: 'dishwash', grill: 'cook', cooking: 'cook', gas: 'pumpgas', pump: 'pumpgas', mechanic: 'wrench', garage: 'wrench', construct: 'build', repair: 'repairs', fixup: 'repairs', carpentry: 'repairs', whittle: 'carve', foraging: 'forage', berries: 'forage', smoking: 'smoke', baking: 'bake' };

// Goods at Finch's. sell = what Mabel pays you for one.
const GOODS = {
  lumber:   { p: 6, sell: 3, unit: 'board', d: 'A sawn pine board. The bones of most buildings in town. Saw logs into boards at home, or on the bandsaw at a sawmill.' },
  logs:     { p: 3, sell: 1.5, unit: 'log', d: 'A pine log, limbed and bucked. Log cabins and logging camps are built from them; saw them into boards for everything else.' },
  nails:    { p: 12, unit: 'box', d: 'A box of nails. A cabin eats eight boxes.' },
  shingles: { p: 15, unit: 'bundle', d: 'A bundle of cedar shingles, for a roof that keeps the rain out.' },
  glass:    { p: 20, unit: 'pane', d: 'A pane of window glass, wrapped in newspaper.' },
  // Small things people in town like to be given (give <item> to <person>). p: 0 means you can't buy it.
  // at = where it's sold (Finch's unless it says otherwise).
  coffee:      { p: 2, at: 'diner', gift: true, unit: 'cup', d: 'A paper cup of Rosie\'s coffee. Strong enough to strip paint.' },
  donuts:      { p: 6, at: 'diner', gift: true, unit: 'box', d: 'A box of Rosie\'s glazed donuts. Mostly intact.' },
  pie:         { p: 9, at: 'diner', gift: true, unit: 'pie', d: 'A whole apple pie from Rosie\'s case, still warm.' },
  crossword:   { p: 3, gift: true, unit: 'book', of: 'crosswords', d: 'A book of crossword puzzles, the hard kind, in pen.' },
  flowers:     { p: 8, gift: true, unit: 'bunch', d: 'A bunch of hothouse roses wrapped in cellophane.' },
  tobacco:     { p: 10, gift: true, unit: 'pouch', d: 'A pouch of cherry pipe tobacco. Smells like 1965.' },
  'motor oil': { p: 12, at: 'sals', gift: true, unit: 'quart', d: 'A quart of good synthetic motor oil. The expensive stuff.' },
  'six-pack':       { p: 0, gift: true, unit: 'six-pack', d: 'Six cold bottles from a bar in town, in a cardboard carrier.' }, // sold by player bars
  // Found, not bought (p: 0).
  trout:            { p: 0, gift: true, unit: 'fish', d: 'A fresh brown trout from Willow Creek, wrapped in leaves. Catch your own by fishing.' },
  wildflowers:      { p: 0, gift: true, unit: 'bunch', d: 'Lupine, fireweed and black-eyed Susans, picked along the creek.' },
  blackberries:     { p: 0, gift: true, unit: 'handful', d: 'A handful of wild blackberries. Your fingers are purple.' },
  morels:           { p: 0, gift: true, unit: 'handful', d: 'Honeycombed morel mushrooms from under the burned pines. Chefs pay a fortune for these.' },
  arrowhead:        { p: 0, gift: true, unit: 'arrowhead', d: 'A chipped stone arrowhead, older than anything in town.' },
  'cannery bottle': { p: 0, gift: true, unit: 'bottle', d: 'A green glass bottle embossed BOOTSTRAP CANNING CO. 1924.' },
  'old lure':       { p: 0, gift: true, unit: 'lure', d: 'A hand-painted wooden fishing lure, snagged on the creek bottom for decades.' },
  // Made at home.
  'carved bird':    { p: 0, gift: true, unit: 'carving', d: 'A little wooden bird you whittled yourself.' },
  'smoked trout':   { p: 0, gift: true, unit: 'fish', d: 'Trout you smoked over alder wood. Smells incredible.' },
  'berry pie':      { p: 0, gift: true, unit: 'pie', d: 'A blackberry pie you baked yourself. The crust is only a little burned.' },
  // Things you carry for someone (delivery favors). They can't be given as gifts.
  letter:           { p: 0, task: true, unit: 'letter', d: 'A sealed envelope. You are not going to read it.' },
  package:          { p: 0, task: true, unit: 'package', d: 'A brown paper package tied with string.' },
  // Business supplies (supply.js). Groceries and merchandise are sold at Finch's; beer and film only by phone.
  groceries:        { p: 12, sup: true, unit: 'crate', d: 'A crate of groceries for a kitchen: flour, eggs, coffee, bacon. Restock a food business with it.' },
  merchandise:      { p: 12, sup: true, unit: 'box', d: 'A box of wholesale goods to sell in a shop.' },
  beer:             { p: 0, sup: true, unit: 'keg', d: 'A keg of beer. Nobody in town brews it yet; bars order it by phone.' },
  film:             { p: 0, sup: true, unit: 'reel', d: 'A reel of film for a theater. Ordered by phone.' },
  lunch:            { p: 0, task: true, unit: 'lunch', d: 'A paper sack from Rosie\'s: a sandwich, a pickle and a cookie.' },
};

const CLOTHES = {
  'faded t-shirt': { slot: 'top', p: 0, d: 'It used to say something. Now it just says "used to."' },
  'worn jeans':    { slot: 'legs', p: 0, d: 'Soft from a thousand miles of road.' },
  'old sneakers':  { slot: 'feet', p: 0, d: 'One sole flaps when you walk.' },
  'flannel shirt': { slot: 'top', p: 12, d: 'Red plaid, warm and honest.' },
  'denim jacket':  { slot: 'outer', p: 28, d: 'A stiff new denim jacket. It\'ll soften up.' },
  'jeans':         { slot: 'legs', p: 22, d: 'Dark jeans with no holes, yet.' },
  'work boots':    { slot: 'feet', p: 45, work: true, d: 'Leather work boots. Sal won\'t let you in the garage without them.' },
  'work gloves':   { slot: 'extra', p: 14, build: 1.1, d: 'Leather gloves. You build 10% faster without the splinters.' },
  'knit beanie':   { slot: 'extra', p: 6, d: 'A knit beanie with a pom-pom.' },
  // Sold only at player-run shops and markets (patrons.js), not at Finch's: p is 0, shop is the usual price there.
  'hoodie':         { slot: 'outer', p: 0, shop: 30, d: 'A soft gray hoodie with a kangaroo pocket. Smells like a new start.' },
  'leather jacket': { slot: 'outer', p: 0, shop: 65, d: 'A broken-in brown leather jacket. You look like you own a motorcycle. You don\'t.' },
  'rain slicker':   { slot: 'outer', p: 0, shop: 35, d: 'A bright yellow rain slicker. Pine County rain doesn\'t stand a chance.' },
  'wool sweater':   { slot: 'top', p: 0, shop: 26, d: 'A thick cable-knit sweater, warm enough for a January night on the porch.' },
  'cargo shorts':   { slot: 'legs', p: 0, shop: 20, d: 'Khaki cargo shorts with more pockets than you have things.' },
  'cowboy boots':   { slot: 'feet', p: 0, shop: 55, d: 'Tooled leather cowboy boots with a riding heel. Not work boots, as Sal will tell you.' },
  'baseball cap':   { slot: 'extra', p: 0, shop: 12, d: 'A blue baseball cap with a curved brim. BOOTSTRAP stitched on the front.' },
};
const STARTER_CLOTHES = ['faded t-shirt', 'worn jeans', 'old sneakers'];

// kind: home (rooms to live in or rent out) or business (slots = staff it can use, cat = what townsfolk buy there).
const BLUEPRINTS = {
  cabin: { n: 'Log Cabin', kind: 'home', rooms: 1, comfort: 5, rent: 1, mat: { logs: 60, nails: 8 }, work: 50, req: {},
    d: 'One room of notched logs, a woodstove, a cot and a door that mostly closes. Home.' },
  house: { n: 'House', kind: 'home', rooms: 3, comfort: 15, rent: 1.5, family: true, shower: 24 * 3600, mat: { lumber: 240, nails: 24, shingles: 20, glass: 12 }, work: 200, req: { construction: 5 },
    d: 'Two bedrooms, a porch and real glass windows. Room for a family, or for tenants.' },
  bunkhouse: { n: 'Bunkhouse', kind: 'home', rooms: 4, comfort: -5, rent: .8, mat: { lumber: 180, nails: 16, shingles: 12 }, work: 140, req: { construction: 3 },
    d: 'Four small rooms off a long hallway, a shared kitchen and a porch full of boots. Built to rent.' },
  foodcart: { n: 'Food Cart', kind: 'business', supply: 'groceries', cat: 'food', slots: 1, weight: 1, mat: { lumber: 50, nails: 4 }, work: 30, req: {},
    d: 'A plywood cart with a griddle, a striped awning and a chalkboard menu.' },
  cafe: { n: 'Café', kind: 'business', supply: 'groceries', cat: 'food', slots: 3, weight: 1.2, mat: { lumber: 160, nails: 16, glass: 8 }, work: 160, req: { construction: 3 },
    d: 'A little café with mismatched chairs, a counter and the smell of fresh coffee.' },
  shop: { n: 'Shop', kind: 'business', supply: 'merchandise', cat: 'goods', slots: 2, weight: 1.2, mat: { lumber: 140, nails: 12, glass: 8 }, work: 140, req: { construction: 3 },
    d: 'A shop with shelves, a bell over the door and a counter worn smooth already.' },
  bar: { n: 'Bar', kind: 'business', supply: 'beer', cat: 'fun', slots: 3, weight: 1.2, mat: { lumber: 180, nails: 16, glass: 4 }, work: 170, req: { construction: 3 },
    d: 'A dark wood bar, a jukebox, a dartboard and a neon sign that buzzes.' },
  // A building crew for hire: its staff build on other players' sites (contract.js). No customers.
  yard: { n: 'Contractor\'s Yard', kind: 'business', cat: 'contract', slots: 4, weight: 1, mat: { lumber: 200, nails: 16 }, work: 120, req: { construction: 4 },
    d: 'A fenced yard of stacked boards, sawhorses, a beat-up pickup and a sign: FREE ESTIMATES.' },
  // Producers (supply.js): staff make a business supply from an input (supply), and other owners buy it with order.
  // ship (farm, logging camp): if the owner turns it on (ship on), past SHIP_KEEP on the pile a truck buys the rest at
  // this price, so with no local buyer one worker's output (4 crates or 12 logs an hour) still covers a normal $30 wage.
  farm: { n: 'Farm', kind: 'business', cat: 'producer', makes: 'groceries', rate: 4, price: 10, ship: 7.5, slots: 4, weight: 1, mat: { lumber: 120, nails: 8 }, work: 80, req: { construction: 2 },
    d: 'Rows of vegetables, a chicken coop, a few pigs and a red barn with a sagging roof.' },
  workshop: { n: 'Workshop', kind: 'business', cat: 'producer', makes: 'merchandise', supply: 'lumber', per: .5, rate: 4, price: 12, slots: 3, weight: 1, lvl: 1, mat: { lumber: 200, nails: 16 }, work: 160, req: { construction: 3 },
    d: 'Workbenches, a lathe and shelves of chairs, toys and birdhouses waiting to be shipped to shops.' },
  brewery: { n: 'Brewery', kind: 'business', cat: 'producer', makes: 'beer', supply: 'groceries', per: .25, rate: 4, price: 13, slots: 3, weight: 1, lvl: 1, mat: { lumber: 240, nails: 20, glass: 12 }, work: 200, req: { construction: 4 },
    d: 'Copper kettles, oak barrels and the warm smell of malt. The first beer brewed in Bootstrap since Prohibition.' },
  // Pine County only: fells timber and bucks it into logs. Needs no input; sawmills buy its logs,
  // and the owner can take logs to build with or saw into boards. ship: what a log fetches out of state once the pile
  // holds SHIP_KEEP (supply.js), so a camp with no local buyer still covers a normal wage.
  loggingcamp: { n: 'Logging Camp', kind: 'business', cat: 'producer', makes: 'logs', rate: 12, price: 4, ship: 2.5, slots: 4, weight: 1, zone: ['logrd', 'logrd2', 'hwy9b', 'hwy9c', 'quarry'], mat: { logs: 80, nails: 8 }, work: 80, req: { construction: 2 },
    d: 'A skid road, a bunkhouse trailer, two chainsaws and a log deck stacked with fresh-cut fir.' },
  // Unlocked as the town grows (lvl 1 Village, 2 Town). zone limits where it can go.
  // Industry sells to the outside world: it earns export dollars for each worker on duty, no matter how many townsfolk there are.
  market: { n: 'Market', kind: 'business', supply: 'merchandise', cat: 'goods', slots: 4, weight: 1.4, lvl: 1, mat: { lumber: 280, nails: 24, glass: 16 }, work: 240, req: { construction: 4 },
    d: 'A real grocery market: produce bins, a deli counter and a cash register that dings.' },
  // Lodging (hotel.js): travelers off Route 9 stay the night. Guests pay for rooms, and each one spends around town like a tourist.
  hotel: { n: 'Hotel', kind: 'business', cat: 'lodging', slots: 4, weight: 1, lvl: 1, mat: { lumber: 360, nails: 36, shingles: 30, glass: 24 }, work: 300, req: { construction: 5 },
    d: 'Three floors of rooms over a lobby with a front desk, a brass bell and a rack of brochures for the overlook. Brings travelers in off Route 9.' },
  // The sawmill's crew saws logs into boards (3 a log): the yard keeps a pile for local buyers at the wholesale price, and the rest ships out of state (supply.millStep).
  sawmill: { n: 'Sawmill', kind: 'business', supply: 'logs', makes: 'lumber', per: 1 / 3, price: 7, cat: 'industry', slots: 4, weight: 1, export: 80, lvl: 1, zone: ['millrd', 'logrd', 'logrd2', 'hwy9a', 'hwy9b', 'hwy9c', 'quarry'], mat: { lumber: 320, nails: 28, shingles: 16 }, work: 260, req: { construction: 4 },
    d: 'A screaming bandsaw, a log deck and a yard stacked with fresh-cut boards for trucks headed out of state.' },
  apartment: { n: 'Apartment Building', kind: 'home', rooms: 8, comfort: 5, rent: 1.1, lvl: 2, mat: { lumber: 520, nails: 48, shingles: 40, glass: 32 }, work: 450, req: { construction: 7 },
    d: 'Three stories of apartments with a laundry room in the basement and bikes on every balcony.' },
  restaurant: { n: 'Restaurant', kind: 'business', supply: 'groceries', cat: 'food', slots: 5, weight: 1.6, lvl: 2, mat: { lumber: 360, nails: 32, glass: 20 }, work: 320, req: { construction: 6 },
    d: 'White tablecloths, a real kitchen and a waiting list on Friday nights.' },
  theater: { n: 'Theater', kind: 'business', supply: 'film', cat: 'fun', slots: 4, weight: 1.6, lvl: 2, mat: { lumber: 400, nails: 32, shingles: 20, glass: 12 }, work: 340, req: { construction: 6 },
    d: 'A little movie theater with a marquee, red velvet seats and popcorn that smells like 1955.' },
  cannery: { n: 'Cannery', kind: 'business', supply: 'trout', cat: 'industry', slots: 8, weight: 1, export: 80, lvl: 2, zone: ['canrow'], mat: { lumber: 600, nails: 60, shingles: 40, glass: 20 }, work: 500, req: { construction: 7 },
    d: 'Bootstrap Canning Co., reborn: conveyor belts, steam, and trucks full of canned fish heading for the interstate.' },
};

// ---------- townsfolk (phase 2) ----------
const FIRST = ['Maria', 'James', 'Aisha', 'Tom', 'Priya', 'Luis', 'Grace', 'Omar', 'Hannah', 'Eli', 'Mei', 'Carlos', 'Ruth', 'Andre', 'Nina', 'Walt', 'Joy', 'Sam',
  'Keisha', 'Hector', 'Ivy', 'Dmitri', 'Lena', 'Marcus', 'Rosa', 'Theo', 'Amara', 'Gus', 'June', 'Felix', 'Yuki', 'Cole', 'Bea', 'Ravi', 'Opal', 'Jonah', 'Tess', 'Kofi', 'Wren', 'Abe'];
const LAST = ['Lopez', 'Carter', 'Okafor', 'Novak', 'Patel', 'Reyes', 'Kim', 'Haddad', 'Schultz', 'Brennan', 'Chen', 'Morales', 'Fischer', 'Dubois', 'Ivanova', 'Tanaka',
  'Mbeki', 'Larsen', 'Singh', 'Walsh', 'Ortega', 'Becker', 'Nguyen', 'Adeyemi', 'Rossi', 'Hall', 'Kowalski', 'Bauer', 'Price', 'Yilmaz'];
const TRAITS = {
  reliable: 'always pays rent on time', flaky: 'sometimes pays rent late', hardworking: 'gets more done at work', lazy: 'gets less done at work',
  friendly: 'warms up to people fast', grumpy: 'slow to warm up', tidy: 'keeps a place nice', messy: 'leaves dishes in the sink',
};
const TRAIT_PAIRS = [['reliable', 'flaky'], ['hardworking', 'lazy'], ['friendly', 'grumpy'], ['tidy', 'messy']];
const OUTSIDE_JOBS = ['drives a log truck for the mill in Harlan County', 'works the night shift at the regional hospital', 'commutes to the quarry upstate',
  'does long-haul trucking', 'works at the warehouse off the interstate', 'teaches at the county high school'];
const SPEND = { food: .30, goods: .20, fun: .15 }; // share of a day's income townsfolk spend on each
const COGS = .25;                                // supplies eat this share of a business's sales
const NPC_SELLERS = [{ room: 'diner', cat: 'food', w: 1 }, { room: 'store', cat: 'goods', w: 1 }]; // Rosie's and Finch's compete too
const MIN_WAGE = 15;
// NPC jobs pay on the same scale as the town's own wages, and only so many hours a day:
// 8 hours per workplace, 12 hours of NPC work in all. Hours reset at midnight. Businesses run all day.
const NPC_PAY = .35, NPC_SKILL = .06, NPC_HOURS = 8 * 3600, NPC_HOURS_TOTAL = 12 * 3600;                             // per hour, for anyone
const APP_EXPIRE = 24 * 3600, HOMELESS_LEAVE = 2 * 86400;

// Phase 1 economy
// Land is cheap on purpose while the town is young (the mayor wants growth). Once there's a bank, prices go up and mortgages come in.
const LOTS_PER_DAY = 0; // lots a player can buy per day (0 = no daily limit)
// Land got expensive once the bank opened: lots cost about four times what they used to, so most buyers take a mortgage.
const LOT_BASE = 1200, LOT_GROWTH = 1.15, LOT_TAX_DAY = .005;
const MOTEL_DAY = 10, SHOWER = 3, CLEAN_FOR = 12 * 3600, WALK = 10, OFFLINE_CAP = 36 * 3600, TALK_COOLDOWN = 8 * 3600;
const START_CASH = 20;

// The townspeople. What they say lives in commands.js.
const NPCS = {
  rosie:  { n: 'Rosie', room: 'diner', d: 'Rosie is sixty-something, quick with a coffee pot and quicker with a comeback.' },
  sal:    { n: 'Sal', room: 'sals', d: 'Sal wipes his hands on a rag that has never once been clean.' },
  pete:   { n: 'Old Pete', room: 'mainw', d: 'Old Pete has been sitting on this bench since before the cannery closed. He sees everything.' },
  hattie: { n: 'Mayor Hattie Briggs', room: 'townhall', d: 'Mayor Briggs wears a pantsuit, reading glasses on a chain and the look of someone with big plans.' },
  mabel:  { n: 'Mabel Finch', room: 'store', d: 'Mabel Finch is small, sharp-eyed and keeps a ledger of every favor ever done in this town.' },
  dale:   { n: 'Dale', room: 'motel', d: 'Dale is the night clerk, the day clerk and, as far as anyone can tell, the only clerk.' },
  doris:  { n: 'Doris', room: 'bank', d: 'Doris has worked the teller window at Bootstrap Savings & Loan for thirty-one years. She counts bills faster than you can blink and has never once come up short.' },
};
// Promotions at the NPC workplaces. Each rank needs shifts there, skill, friendship with the boss and
// something specific (see careers.js), and then you have to ask. Pay for every job at that place goes up.
const RANK_SHIFTS = [0, 20, 60, 150], RANK_SKILL = [0, 3, 5, 8], RANK_FRIEND = [0, 20, 45, 75], RANK_MULT = [1, 1.3, 1.7, 2.3];
const CAREER_ROOMS = ['sals', 'diner', 'store', 'townhall'];
const CAREER_BOSS = { sals: 'sal', diner: 'rosie', store: 'mabel', townhall: 'hattie' };
const REL_AT = [20, 45, 75], REL_LABEL = ['stranger', 'acquaintance', 'friend', 'close friend'];

const TOWN_LEVELS = [[0, 'Hamlet'], [20, 'Village'], [75, 'Town'], [300, 'City'], [1500, 'Metropolis']];

// "3 boxes of nails", "1 book of crosswords", "2 pies": how many of an item, in words.
const SELF = new Set(['pie', 'berry pie', 'six-pack', 'trout', 'smoked trout', 'arrowhead', 'old lure', 'cannery bottle', 'carved bird', 'letter', 'package', 'lunch']);
// Boards are called lumber inside the game (saves, blueprints, code); players only ever see "boards".
const itemName = k => k === 'lumber' ? 'boards' : k;
const itemKey = w => /^(boards?|planks?|lumber)$/.test(String(w || '').trim()) ? 'lumber' : w; // what a player typed -> the item
function qtyOf(n, k) {
  const U = require('./util'), g = GOODS[k]; n = Math.floor(n);
  if (!g) return `${n} ${itemName(k)}`;
  if (k === 'logs') return U.plural(n, 'log');
  if (k === 'lumber') return U.plural(n, 'board');
  if (SELF.has(k)) return n === 1 ? `1 ${k}` : `${n} ${/trout$/.test(k) ? k : U.plWord(k)}`;
  return `${U.plural(n, g.unit)} of ${g.of || k}`;
}
module.exports = { qtyOf, itemName, itemKey, LOTS_PER_DAY, NPC_PAY, NPC_SKILL, NPC_HOURS, NPC_HOURS_TOTAL, FIRST, LAST, TRAITS, TRAIT_PAIRS, OUTSIDE_JOBS, SPEND, COGS, NPC_SELLERS, MIN_WAGE, APP_EXPIRE, HOMELESS_LEAVE,
  SKILLS, SKILL_INFO, xpNeed, JOBS, WORK_LINES, WORK_KIND, JOB_ALIAS, GOODS, CLOTHES, STARTER_CLOTHES, BLUEPRINTS, NPCS, REL_AT, REL_LABEL, RANK_SHIFTS, RANK_SKILL, RANK_FRIEND, RANK_MULT, CAREER_ROOMS, CAREER_BOSS, TOWN_LEVELS,
  LOT_BASE, LOT_GROWTH, LOT_TAX_DAY, MOTEL_DAY, SHOWER, CLEAN_FOR, WALK, OFFLINE_CAP, TALK_COOLDOWN, START_CASH };
