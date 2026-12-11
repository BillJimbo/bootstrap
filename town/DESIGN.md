# Bootstrap: design

A command-line MUD and idle game about growing a town from nothing. There is **one shared town for all players**, and everything anyone does affects everybody.

This is a living document. Update it as the game changes.

## Core idea

- One town lives on the server. Every building, NPC, job and dollar in it is shared.
- Players arrive as hitchhikers with almost nothing, work their way up, and grow the town by building housing, businesses and industry.
- NPCs move into player-built housing, work at player-built businesses and spend their wages around town. That spending is where every business's revenue comes from.
- The town keeps running when nobody is online. Active players do better; idle players still progress.
- A fresh start: the old Bootstrap City game and its saves are retired (kept in `../index.html` and `../online` as a backup).

## Starting out

- A trucker drops you on **Route 9** with a backpack and $20.
- The starting town has about 9 places and 6 NPCs:
  - Route 9 (arrivals), Sal's Gas & Garage, the Route 9 Motel
  - Main Street, Rosie's Diner, Finch's General Store, Old Pete's bench
  - Town Hall (Mayor Hattie Briggs: lots, town stats, later voting)
  - Creek Road and Willow Creek (free camping, fishing, firewood and lumber)
- **NPCs kept from the old game:** Rosie, Sal and Old Pete. New: Mayor Hattie Briggs, Mabel Finch (store), Dale (motel).
- About 8 empty lots. Each becomes a real place on the map once built on.
- The map starts at about 3×3 squares and grows only when players build.

## Building

1. Buy a lot at Town Hall. The money goes to the town treasury. Lots get pricier as more are sold.
2. Pick a blueprint and bring the materials (buy them, or gather your own: chop lumber at the creek).
3. Build it. Early on, construction is a job you do yourself, taking real hours. Later you can hire crews.

| Type | Buildings |
|---|---|
| Housing | Cabin → house → duplex → apartment building |
| Businesses | Food cart, café, bar, laundromat, workshop, shops |
| Industry | Farm, sawmill, cannery, factory, rail depot (sells outside the town, bringing in new money) |
| Services | School, clinic, sheriff, park (keep residents happy) |

## People

Newcomers arrive on Route 9, more when the town has empty housing, open jobs, happy residents and a good reputation.

Each has a name, skills (labor, service, trade, office), an expected wage, savings, traits (reliable, messy, ambitious, troublemaker), happiness, and memories of players.

- **Housing:** list a vacancy and set the rent. Applications come in; `approve` or `reject`. Good tenants pay on time; bad ones fall behind or damage the place.
- **Jobs:** post a job and set the wage. Applicants show up; `hire` them. Underpaid staff quit or go to a rival.
- **Spending:** residents spend wages on rent, food, goods and fun. Businesses compete for it on price, quality, reputation and staffing.
- **Managers:** at first you approve every tenant and hire every worker yourself. Later, hire a property manager or business manager who follows rules you set (minimum reliability, rent level, wage and skill).

## Players working for players

- Owners post jobs; they show on the Town Hall job board and in the building.
- Players and NPCs apply the same way (`apply cook at anns cafe`) and appear in one applicant list.
- A hired player works shifts at the building like any job, and it keeps running while they're away.
- **Pay is per shift**, straight from the owner's cash. No-shows cost nothing. If the owner can't pay, the worker is warned and can quit, and the owner's reputation with job seekers drops.
- Player skill makes them better than a new NPC. Owners can promote a player to manager with real authority (approving tenants, hiring).
- Workers can quit any time; owners can fire. No hiring without consent. A town minimum wage stops $0.01 alt-account farming (later voted on by the council).
- Later: partnerships (co-owning a building), contracts ("build me a duplex for $5,000"), and shares in player companies.

## Growth

Industry brings outside money → wages → newcomers → housing and shops → more jobs.

**Hamlet → Village → Town → City → Metropolis.** Each level unlocks blueprints and zones a new street, adding squares and lots to the map. Bigger towns need services, or happiness drops: crime, fires, people leaving.

The **treasury** is funded by lot sales, property tax and sales tax. Later, players vote on spending: mayoral elections, zoning, town politics.

## Time and idle play

- The town simulation advances in steps. When Render wakes the server, it replays the missed time quickly.
- Players keep working while offline for up to 36 hours.
- Event bonuses refresh instead of stacking and are capped (the old x81 lemonade bug).

## What carries over from the old game

- **Kept:** jobs and promotions (at real buildings), friendship and romance (including people who move in), clothes, taxes and bills, chat, `who`, `tell`.
- **Later, once the town is big enough:** cars, the stock market (perhaps player companies), fancy homes.
- **Retired:** the big city map, its other NPCs, businesses as abstract location counts.

## Architecture

- Server-only Node.js project, split into modules (`game/map.js`, `data.js`, `world.js`, `player.js`, `commands.js`, `server.js`). No more single HTML file.
- One world state plus one state per player, all in server memory, saved to Postgres (Neon) or a local file.
- "Single-player" means running a private server locally.

## Phases

| Phase | Adds | Status |
|---|---|---|
| 1. Foundation | New codebase, shared town saved to the database, small map, hitchhiker start, Rosie/Sal/Pete and other NPCs, starter jobs, camping and the motel, chat, buying lots, building your own cabin or house | **done** (playable) |
| 2. People | Newcomers arrive; tenants apply and pay rent; job postings and hiring (NPCs and players); residents spend; businesses compete | **done** (playable) |
| 3. Managing | Property and business managers with rules; player managers; wages, quitting, poaching; promotions and titles; minimum wage; business strategy from the old game | **done** (first pass) |
| 4. Growth | Industry and outside money, town levels, new streets, more blueprints | **done** (first pass) |
| 5. A living town | Services and happiness, town events, the treasury | |
| 6. Politics | Mayor, town council, votes, zoning | |

## Promotions at NPC jobs (added after phase 2)

Sal's, Rosie's, Finch's and Town Hall each have a 4-rank ladder (`game/careers.js`). A rank needs shifts at that place (20/60/150), skill (3/5/8), friendship with the boss (20/45/75) and one boss-specific thing, then you ask through a dialogue menu and pitch (record, skill, friendship or bold). Each boss has a favorite pitch, which always works; others are a gamble with a 1-day cooldown (2 days and lost friendship for bold). Pay at that place rises 30%/70%/130%. At Sal's and Rosie's the job follows your rank: you pump gas (or wash dishes) until promoted, then you wrench (or cook) and can't go back. Players who could already wrench or cook were carried over as Mechanic or Line Cook.

| Place | Ladder | Specific needs | Likes |
|---|---|---|---|
| Sal's | Gas Jockey → Mechanic → Head Mechanic → Garage Partner | boots; gloves; own a building | skill |
| Rosie's | Dishwasher → Line Cook → Shift Lead → Diner Manager | real shoes; a bed (motel or home); a jacket | record |
| Finch's | Stock Kid → Clerk → Buyer → Assistant Manager | clean; fitness 3; own home | friend |
| Town Hall | Handyman → Town Carpenter → Building Inspector → Public Works Director | gloves; built something; population 20 | bold |

## Friendship with NPCs (added after phase 2)

Besides talking (every 8 hours), there are three more ways to get close (`game/favors.js`):
- **Gifts:** one a day per person (`give <item> to <name>`). Gifts are sold at Finch's (coffee, crossword, donuts, flowers, pie, tobacco, motor oil) or caught (trout, 15% of fishing shifts). Each person loves one (+8), likes some (+4), hates one (-3); anything else is +1. "What do you like?" in conversation gives a hint.
- **Favors:** each NPC asks for something once a day ("Need a hand with anything?"): lumber, glass, trout, coffee... Bringing it gives +10 friendship and a little cash.
- **Work:** bosses give +1 friendship every 5 shifts at their place, up to 3 a day.

**Perks** (`perks` in game). Friend = 45, close friend = 75:

| Person | Friend | Close friend |
|---|---|---|
| Mabel | 10% off at Finch's | buys lumber at $4 instead of $3 |
| Dale | motel $8/day, showers $2 | motel $6/day, showers free |
| Rosie | 10% more pay at the diner | a notice about every newcomer (skills, wage, traits) |
| Sal | 25% more mechanics XP | build 10% faster |
| Mayor Briggs | lots 5% cheaper | property tax 10% lower |
| Pete | tips about what the town is missing | construction XP each talk |

## Polish (added after phase 2)

- **Bulletin board** at Town Hall: `pin <message>` (one card per player, 120 characters, 3 days), `bulletin` reads it from anywhere, `unpin`. Admins: `admin unpin <player>`.
- **Goals:** an optional list (`goals`) of 13 things to aim for, from a first shower to earning $1,000, with small one-time cash rewards ($3 to $50). It never pops up uninvited; you get one line when you finish one. Players from before goals existed got credit, without cash, for what they'd already done.
- **Alerts:** tells, notices, promotions and admin announcements put an unread count in the tab title while the tab is in the background. `sound on` (a browser setting) adds a soft ping.

## Found, made and task favors (added after phase 2)

- **Shops:** Rosie's counter sells coffee, donuts and pie; Sal's shelf sells motor oil; Finch's keeps building supplies, crosswords, flowers, tobacco and clothes.
- **Foraging** (`forage` at Willow Creek) turns up wildflowers, blackberries, morels, and rarely an arrowhead or an old cannery bottle. Fishing sometimes snags an old lure (3%).
- **Home crafts** (need your own home): `carve` (lumber into a carved bird), `smoke` (trout into smoked trout), `bake` (3 blackberries into a berry pie). They run like jobs.
- **Task favors:** besides "bring me X", NPCs ask you to carry something (Hattie's letter to Dale, Rosie's lunch for Pete, Mabel's package to a newcomer) or to stay and help (Pete's story 10m, Sal's pumps 20m, Rosie's rush 30m, Dale's desk 1h). Staying runs as the `helpout` job; leaving stops it, and `helpout` resumes it.
- Each NPC now loves something you can find or make: Sal the old lure, Rosie wildflowers and morels, Pete arrowheads and carved birds, Hattie berry pie, Mabel cannery bottles, Dale smoked trout.

## Phase 3 and 4 details

**Growth (phase 4).** The town levels up by population (Village 20, Town 75, City 300) and never goes back down. Each level zones streets with new lots: Village opens Pine Street (homes) and Mill Road (industry); Town opens Cannery Row (industry) and Elm Street; City opens Ridge Road. New blueprints unlock by level: market and sawmill (Village); apartment, restaurant, theater and cannery (Town). Industry (sawmill on Mill Road, cannery on Cannery Row) sells out of state: about $70 or $80 an hour per worker on duty, whatever the town's size. That outside money is what lets the town outgrow its own spending.

**Managing (phase 3).** Inside a business: `price low|normal|high` (more customers or more per sale), `advertise` (a day of +50% customers), `upgrade` (one more staff slot, twice). Each business has a reputation (0 to 100) that rises when it's staffed and fairly priced and falls when it's closed. Staff: `promote <name>` (Senior, then Lead: +15% weight and +15% pay each), `raise <name> <wage>`, `offer <townsperson> <wage>` to hire someone away from another owner; too low and they counter with their number, which `match <name>` (or offering that much) accepts within 10 minutes. Townsfolk also look around on their own and apply for jobs paying 15%+ more (30%+ if they're happy), and underpaid staff are unhappy. `manager <name>` makes one of your staff your manager: a townsperson answers townsfolk applications by your `rules` (tenants: any/reliable/working; staff: any/reliable/hardworking; minimum skill; maximum wage) for +$10/hr and sends one daily report; a player manager can see and answer your applications themselves.

**Balance.** Townsfolk now hope for about $25 to $45 an hour, supplies cost 25% of sales, and `biz` shows what the town spent on food, goods and fun yesterday. In a 25-person village a café with one worker makes about $1,100 a day, a shop about $500, a sawmill with a few workers $1,200 to $1,700; a bar with three workers loses money. Staff to match the town.

## Contracting (added after phase 4)

A **Contractor's Yard** (construction 4; 100 lumber, 8 nails) is a business whose staff build for other players. The owner sets `rate <$>` per unit of construction work (a cabin is 50 units, a house 200, an apartment 450). A player standing on their own site types `contract <yard>` (or `contract none`); `contractors` lists every yard. The yard's NPC crew works contracted sites on its own (about 15 units an hour each, more for hardworking and high-labor crew), even offline, splitting time across jobs. The yard owner and players employed at the yard can `build` on contracted sites too; employees are paid their wage per shift by the yard owner. The site owner pays the rate for every unit the yard puts in (their own work stays free); if they can't pay, the crew stops and both get a notice, and it resumes once they have money. The finished building belongs to the site owner.

## Supplies (added after contracting)

The hidden 25% "supplies" cut is gone. Each business has a stockroom (`game/supply.js`); every sale uses stock and an empty stockroom closes the business. One unit covers about $50 of sales ($25 of lumber for a sawmill, $30 of trout for a cannery).

| Business | Supply | Local (Finch's) | Phone |
|---|---|---|---|
| food cart, café, restaurant | groceries | $12 | $16 |
| shop, market | merchandise | $12 | $16 |
| bar | beer | none yet | $15 |
| theater | film | none yet | $15 |
| sawmill | logs | $3 (or chop them) | $5 |
| cannery | trout | none (fish for it) | $9 |

Owners buy locally and carry it in (`stock` unloads it), or `order <n>` by phone inside the business (delivered in 2 hours). `stock` shows what's left and how long it lasts. A townsperson manager with `rules restock <n>` phones in an order whenever stock drops below n. Player managers can order and restock for the owner. Existing businesses got 30 units to start.

**Producers** close the loop. A farm (any time) makes groceries from nothing but labor; a workshop (Village) turns lumber into merchandise; a brewery (Village) turns groceries into beer. Each worker makes about 4 units an hour into the producer's storeroom (up to 600). The owner sets `wholesale <price>` (defaults: groceries $10, merchandise $12, beer $13, all under the phone price) and can `take <n>` to carry goods to their own businesses. Other owners' `order <n>` buys from the cheapest producers in town first, as much as each has ready, if they beat the phone (delivered in 30 minutes), and phones in the rest, or `order <n> from <name>` / `order <n> phone`. Managers restocking by rule buy the same way. `suppliers` lists every producer. If it all sells, a worker earns the owner about $240/day at a farm, $144 at a workshop and $288 at a brewery; producing more than the town buys loses money.

## NPC jobs vs. player businesses (rebalance)

NPC jobs used to pay ten times the town's own wages. Now:
- **NPC pay is on the town's scale:** about $21-47/hr to start, $40-90 mid-game, $100-220 at the top (cook). Skill adds 6% a level instead of 10%.
- **NPC jobs have daily hours:** 8 hours at each workplace and 12 hours of NPC work in all, reset at midnight. The boss sends you home ("That's enough for today, kid."). `jobs` shows what's left. Businesses run all day.
- **Back to work after midnight:** when the daily hours run out, the job picks back up on its own after midnight if you're still there (within the 36-hour offline limit). `stop` cancels it. The status bar shows the town time, and `time` shows when midnight resets happen and how many NPC hours you have left.
- **Walking queues a job:** typing a job while you walk (`goto rosie`, then `dishwash`) starts it when you arrive.
- **Commission:** `post job <wage> [n] +10%` gives player staff on shift a share of sales (split by how much they pull in), paid by the owner. Townsfolk just take the wage.
- **Owners on duty count 1.5x** and raise their business's reputation faster.

## NPC businesses: supply and demand

- **Finch's has limited daily stock** (`game/finch.js`): 300 lumber, 40 nails, 30 shingles, 25 glass, 150 groceries, 150 merchandise, restocked at midnight. Gifts and clothes are unlimited. Prices climb as the shelf empties, up to +50%; `shop` shows what's left today. Once it's sold out, players need a producer or the phone.
- **Mabel's buy-back follows her shelf:** her usual $3 for lumber with a normal shelf, up to $4.50 when she's short, down to half when she's swamped. Lumber sold to her goes back on the shelf; she stores at most 600 boards and stops buying past that. Anything over 300 carries over day to day; below 300, the midnight truck tops her up to 300.
- **Rosie's and Finch's lose customers to strong competition:** their share of townsfolk spending drops 10% for every worker's worth of player competition in the same line, down to 30%. Jobs there pay less as they lose customers (down to 72%), and Rosie and Mabel say so.

## Land prices now, and the bank later

**Now:** land is expensive, to push players toward mortgages. Lots start at $1,200 (four times the old $300) and rise 15% with each lot sold, so a Main Street lot in a town that has sold 10 costs about $6,000 and a Pine County lot about $2,200. `lots` and Mayor Briggs point buyers at `buy lot <n> mortgage` (20% down, the bank lends the rest; total loans can't pass 80% of property value). Property tax still follows today's land price, so existing owners' taxes rose with it.

**Property tax** is 0.5% a day of what a property is worth (`propertyValue` in player.js): the land at today's lot price (or what was paid, if more) plus the building (materials at Finch's base prices, $3 per unit of work, and upgrades; a site counts the work done so far). An empty lot starts at about $1.50 a day, a cabin $3.70, a café $7, a sawmill $12, an apartment building $21. Tax rises as the town sells more land. `stats` shows total value and daily tax.

**The bank (built):** Bootstrap Savings & Loan on East Main Street (`game/bank.js`), run by the town until a player buys it (`buy bank`, $20,000 + $500 per resident).
- Savings (`deposit`, `withdraw`) earn 0.2% a day.
- Loans (`borrow`, up to half your property's value less what you owe) cost 1% a day; 5% of the balance (at least $5) is paid every day from cash, then savings. `repay` pays more.
- Mortgages: `buy lot <n> mortgage` at Town Hall, 20% down, up to 80% of property value in total.
- Three days of payments behind: the bank forecloses on your most valuable property; 80% of its value comes off the loan. A town bank puts it up for sale at Town Hall (90% of value, building included; `buy lot <n>`); a player's bank takes it.
- A player-owned bank lends from the owner's cash, collects payments, pays savers' interest, and sets `rates <savings%> <loan%>`. With the town running it, payments go to the treasury.
- Land prices haven't gone up yet; that's the next step once the bank's been tried.

**Later:**  (a player-built building or a town service once Bootstrap is big enough). Then:
- Lot prices go up a lot (a higher base, steeper growth with each lot sold), so most players can't pay cash.
- **Mortgages:** borrow most of a lot's price (or a building's materials) and pay it back daily with interest. Missed payments mean late fees, then the bank takes the property back and sells it.
- Possibly savings with interest, and loans for businesses.
- The mayor's lines change from "encourage growth" to talking about the bank.

## Streets as blocks (prototype, streets branch)

Streets are lines of blocks instead of grid squares (`game/map.js`). Each block is a room ("Main Street, 200 block") linked to the next block along the street and to cross streets at intersections. Places and lots have addresses (Rosie's is 110 Main Street; `goto 210 main` works). Street kinds: Route 9 (highway), Main Street (main), Creek Road / Pine Street / Ridge Road (local), Mill Road / Cannery Row (industrial). Land is priced by street kind: Main Street 1.25x, Route 9 1.1x, local and industrial 0.9x. **Players build new roads** (`game/roads.js`): each town level has Mayor Briggs survey the planned blocks for that level (Village: Creek Road 200, a new street north of Main 200, a new street south of Main 100; Town: Main 300, Pine 200, Cannery; City: Main 400, Ridge, Second Street 100-200, Oak Street, Birch Lane 100; Metropolis: Main 500-600, Second 300-400, Birch 200, Ridge 200, Creek 300, Route 9 300). Route 9 also connects to Mill Road and Second Street. A town already past a level gets newly planned blocks for it surveyed when it loads. Volunteers stand on the block next to the survey stakes and type `roadwork` (a job: 350 units of work per block, about 12 hours for one new volunteer, construction XP and the mayor's friendship, no pay). A block that extends an existing street opens when built. The first block of a new street goes to a one-day naming vote (`propose <name>`, `vote <name>`; most votes wins, ties go to the earliest proposal, no proposals means the default name), then opens with its lots. `roads` shows every project. Saves from before this keep the streets they already had open. The map draws streets as lines (═ highway and Main Street, ─ the rest). Old ids are kept (mainw is Main 100, maine Main 200, elm Main 300), so saves carry over. Later: cars and a town bus to cross a bigger town faster.

## Pine County (the rural map)

Bootstrap has a second map: **Pine County**, the farm and forest country up Highway 9. Each street has an `area` (`town` or `county`) in `game/map.js`, and the two maps have separate grids. Highway 9 leaves north from Route 9's 100 block. That link is one long leg: 2 minutes on foot, 20 seconds in **Sal's used pickup** (`buy pickup` at Sal's, $2,500; `st.pickup`). The pickup also drives every block in 5 seconds instead of 10 (`M.DRIVE_BLOCK`), so owners drive everywhere. It runs on gas (`st.gas`, in `player.js`): a 10-gallon tank, 0.02 gallons a block and 0.3 for the Highway 9 drive, so a full tank is about 500 blocks. Gas is $2.50 a gallon at Sal's (`fill up`, `refuel` or `buy gas`; Sal pumps only what you can pay for), `gauge` shows the tank anywhere, and `stats` and the status bar show it while driving. `drive off` (or `park`) leaves it parked so you walk and save gas, and `drive on` switches back; the Tab menu in 3D has the same switch. A warning comes at 20% and again when the truck runs dry; with an empty tank every trip is on foot again. A new pickup comes with a full tank, and pickups bought before gas existed got one too. In 3D you're in the truck while you travel, and it stays parked on the street where you get out; other players see your truck while you drive. `goto` routes across the two maps, so `goto farm road` from Main Street walks to Route 9, takes the highway and keeps going. `goto county` goes to Highway 9, mile 3. `map` shows the map you're on and draws the highway exit (▲ Pine County / ▼ Bootstrap) in the next square. `map county` and `map town` show either one from anywhere. Highway 9 blocks are named by mile ("Highway 9, mile 3").

Open from the start: Highway 9 miles 3 and 6, Farm Road 100 and Logging Road 100 (lots 52-61). Surveyed at Town: Farm Road 200 and Logging Road 200. Surveyed at City: Highway 9 mile 9 and Quarry Road (a new street, so it gets a naming vote). Volunteers build them like town roads.

County economics (constants in `world.js` AREA_PRICE and `people.js` COUNTY): land costs half (lot prices take an extra 0.5x), tenants pay at most half the rent they'd pay in town (`rentMax`), and shops, bars and food places get a quarter of the foot traffic (`sellWeight`) and draw no tourists. Industry (exports per worker) and producers (selling to other owners) are unaffected. The sawmill can go on Mill Road or on the county's Logging Road, Highway 9 and Quarry Road. New producer: the **Logging Camp** (county only: Logging Road, Highway 9 mile 6+, Quarry Road). It makes 6 boards of lumber per worker-hour from nothing, sells wholesale at $7 (the phone price is $8), and its owner can `take` boards to build with.

## Street views

`street` (also `view`, `block`, `map street`) draws a close-up of the block you're on (`game/street.js`): every building and lot in address order, drawn in ASCII art (one drawing per blueprint, plus construction sites, lots for sale, sold and bank-owned lots, and the town's own places: Sal's, the motel, Rosie's, Finch's, the bank, Town Hall, Willow Creek), standing on a sidewalk, with the address, name and owner underneath. Businesses show open or closed, and homes show rooms for rent. `street <name>` draws every open block of that street (`street main`, `street hwy 9`); `street main 200` or a place name draws that one block; `street county` or `street town` draws a whole map. Cells are 16 characters wide and wrap to the player's screen, so phones get two per row.

## The 3D view (secret)

`threedee` (not in help or tab completion) turns the top of the screen into a 3D view of the map you're on; the text log stays underneath. `threedee` again (or `threedee off`) goes back to text. It started as phase 1 of three (a walkable town) and now has interiors and an actions menu, with the goal of the whole game being playable from 3D.

- The server stays in charge. `game/threed.js` sends the browser a scene (open blocks with their grid spots and links, every place on them with its model, name and status, and where you are, including any trip in progress), and resends it whenever it changes. The browser (three.js r128 from cdnjs, loaded only when you turn it on) draws it.
- Walking turns into ordinary commands. Moving around inside a block is free and only on your screen. Walking past the end of a block sends `north`/`south`/`east`/`west`, and the avatar walks along the road for as long as the game's trip takes (10s a block, 2 minutes up Highway 9). Bumping into a building or lot sends `goto <it>`; walking while inside sends `out`. So a 3D player can't do anything a text player can't, and both see the same town.
- Each blueprint and town place has a simple box model, lit windows when it's open, and a floating label with its name and owner or price. Places alternate sides of the street in address order, leaving a gap where a cross street comes in. Pine County is its own scene, reached by walking off the end of Route 9.
- Controls: W/S or the up/down arrows walk, A/D or left/right turn, drag to turn, scroll to zoom. E uses whatever you're standing next to; clicking a person or thing does the same. Tab opens the actions menu. Enter switches to typing a command (Esc, or sending it, goes back to walking). Desktop only for now: no touch controls.
- **Interiors.** Going into a building swaps the town for a room you walk around in (lots, construction sites, farms, logging camps, yards and Willow Creek are open-air instead). The server sends what's in the room (`room()` in `threed.js`): people (town NPCs, townsfolk working or visiting, other players), things for sale (Finch's shelves with today's prices and stock, Rosie's counter, Sal's shelf and the pickup, a player business's menu, blueprints on your own empty lot), jobs that can be done there, things to look at, and what the room offers (bank teller, motel desk, Town Hall clerk, your business's office, your home). Each comes with the commands it supports, and the browser lays the room out by kind (diner booths, store shelves, bank teller cage, bar stools, theater seats, machines, a bed at home) and turns them into buttons. Actions that need a number or a name (deposit, buy some, pin a card) ask for it in a box. Walking out the door sends `out`.
- **The actions menu (Tab)** covers everything that isn't tied to a room: stats, backpack, jobs, goals, map, who, friends, skills, wardrobe, notices, businesses, go home, go to (anywhere), say, shout, ask Old Pete, stop, help. The goal is for the whole game to be playable from the 3D view; anything not covered yet can still be typed (Enter).
- **Other players, live.** A 3D player's browser reports where its avatar stands (`pos`, a few times a second while moving, every 3 seconds while still; memory only, never saved). Every 200ms each 3D player gets the other online players on the same map, or in the same room when inside (`others` in `threed.js`): 3D players exactly where they stand, text players walking a block part way along the road, and other text players standing on their block. Avatars glide to each new spot with a name tag, dressed in what that player is wearing (each clothing item has a look: the faded t-shirt's short sleeves, red flannel, a denim jacket worn open over the shirt, light or dark jeans, sneakers or tall work boots, leather gloves, a red beanie with a pom-pom; anything new gets a color of its own), arms and legs swinging as they walk, and they re-dress when the outfit changes, and walking up to one (E or a click) gives Look, Wave, Say, Tell and Send cash.
- **Scale.** A person is about 3.3 units tall (1.8 m), so a unit is about half a meter. Buildings are drawn at twice their model size (`K`), blocks are 140 units apart, roads 14 wide, the pickup at 1.5x, and trees are bigger to match; interiors were already sized to people.
- **Working animations.** Every job has a looping pose and a tool in the right hand: hammer (build, repairs), broom (odd jobs), rod (fishing), axe overhead (chopping), shovel (road work), sponge (dishes), spatula (the grill), gas nozzle (pumping gas), wrench (the garage), knife (carving), a hand saw (sawing logs), spoon (smoking trout, baking), arms up under the water (showering), bending down (foraging), busy hands (working at a business, helping out). Starting a job inside steps you onto its spot. Other players' jobs come with their live spot (`a` in `others`), so you see them working too; text players working in your room stand at that job's spot. Walking still swings arms and legs.
- Later phases: townsfolk walking around and chat bubbles (2); day and night from the game clock, better models, the drive up Highway 9, and touch controls (3).

## Tourism

Tourists come in on Route 9 every day (`game/tourism.js`): 45 by default, 15 more for each town level (Village 60, Town 75, City 90), plus 10 for each open bar or theater, 6 for each open restaurant, café or food cart, 4 for each open shop or market, 10 more once Ridge Road (the overlook) is open, and 40% more on weekends (town calendar). (Raised from 30 base and 8/5/3 per business, with no level bonus, so a staffed bar can carry a worker paid around the clock: on the live Village, a stocked Creek Breaker with one $41/hr worker went from about $720 a day to about $1,400.) Each spends about $30 on fun, $40 on food and $15 on goods, added to townsfolk spending and shared the same way. With no bar open, they don't spend on fun. In a Hamlet with a bar, café and food cart (one hired worker each), the bar makes about $1,250 a day, the café $700 and the cart $560. `town` and `biz` show tourist numbers; the mayor and Dale talk about them.

## Home types

Homes now differ: **house** (3 rooms) tenants are happiest (+15 mood), pay up to 50% more per room, and it's the only home **families** rent; living in your own house makes a shower last 24 hours. **Bunkhouse** (4 rooms) is cheap and cramped: -5 mood, tenants pay 20% less. **Cabin** +5 mood; **apartment** +5 mood, 10% more rent. About 1 in 4 newcomers is a family of three: more savings, they pay 30% more, spend 50% more around town, and count as 3 people toward the town's population.

## Phase 1 details

- **Arrival:** Route 9, $20, a backpack, a faded t-shirt, worn jeans, old sneakers.
- **Jobs:** odd jobs at Finch's (hustle), fishing at the creek (hustle), chopping lumber at the creek (fitness, pays in lumber), washing dishes and later cooking at Rosie's (service; needs a shower), pumping gas and later wrenching at Sal's (mechanics; wrenching needs work boots), doing repairs at Town Hall (construction; type repairs, or oddjobs while there), building on your own lot (construction).
- **Getting clean:** a $3 shower at the motel, free with a $10/day room, or free at your own cabin. Rosie won't hire you without one.
- **Store:** lumber, nails, shingles, glass, and a few clothes (flannel, denim jacket, jeans, work boots, work gloves, beanie). Mabel buys lumber back.
- **Lots:** 8 to start. Price starts at $1,200 (originally $300) and rises 15% with every lot sold. Property tax of 0.5% of the price a day goes to the treasury.
- **Blueprints:** cabin (40 lumber, 4 boxes of nails, about 2.5 hours of work), house (120 lumber, 12 nails, 10 shingles, 6 glass, about 10 hours; needs construction 5).
- **Your home:** the first building you finish becomes your home: free showers, and a place that's yours. Name it with `rename`.
- **Town:** `town` shows population, level, treasury and lots. The Route 9 sign shows the real population.
- **Multiplayer:** who, say, emote, tell, shout, send (same place), top.

## Phase 2 details

- **Newcomers** arrive on Route 9 when there are listed rooms or open jobs (about one every few hours early on). Each has a name, skills (service, labor, trade), up to two traits, savings, and either a job out of town ($40–60/hr) or a need for local work. They stay at the motel while looking and leave after 2 days without a home, after a day of misery, or when broke.
- **New blueprints:** bunkhouse (4 rooms, built to rent; construction 3), food cart (1 staff), café (3), shop (2, goods), bar (3, fun). Houses now have 3 rooms.
- **Renting:** `list room <rent/day>` in your home. Newcomers apply if rent is at most 15% of their daily income. `apps`, `approve`, `reject`, `tenants`, `evict`. Rent is paid every minute, even offline; flaky tenants pay late.
- **Businesses:** sales come from townsfolk spending 30% of income on food, 20% on goods and 15% on fun, split among open businesses by staff on duty (Rosie's and Finch's compete). Supplies cost 30% of sales. A business is open only while someone works: the owner (`work`), NPC staff (always on), or player staff on shift.
- **Hiring:** `post job <wage> [n]` (minimum $15/hr), `board`, `apply <business>`, `approve`, `staff`, `fire`, `resign`. NPC staff are paid every minute; player staff per shift. Unpaid NPCs quit after 8 hours.
- **Warnings (from the AI playtests):** a business warns half a day before it runs out of supplies (from its recent pace), and staff are sent home unpaid while it's closed for lack of stock. The boss and landlord hear when a townsperson is miserable enough to leave. The whole town hears 12 hours before a roomless newcomer leaves. Someone with a job in town stays on at the motel instead of leaving. Walking away from your own business with nobody else on duty warns that it closes. Applications that can't happen anymore (the house filled up, they found a place or took a job) disappear.
- **Talking:** a townsperson's menu stays open after an answer until you leave or talk to someone else, and `talk sal 2` picks an option in one go. A bare number with no conversation says so.
- **Suggestion box:** `suggest <category> <idea>` (blueprints, features, jobs, balance, bugs, story, other; up to 10 a day, 500 characters). Ideas are kept in the meta table like bans, so a town wipe keeps them. Online admins see each one as it comes in; `admin suggestions [category] [all]` lists them, and `admin suggestions done/undo/delete <n>` manages them.
- **Customers at player businesses** (`game/patrons.js`): every food cart, café, restaurant, bar, theater, shop and market has a `menu` for players. Food places start with a hot meal ($8) plus coffee, donuts and pie to go; bars a cold beer ($4) and six-packs to go ($10); theaters a movie ticket and popcorn; shops and markets flowers, tobacco and crosswords. `buy <item or number>` (or `eat` / `drink`) works only while someone is serving (staff or a player on duty, or the owner in the room) and the place has stock: each sale uses about the item's default price / $50 of supply (a six-pack is a fifth of a keg). The money goes to the owner and counts in the day's sales; an owner helps themself free (it still uses stock). Eating gives **well fed** (+10% pay from town jobs for 4 hours); a drink or a show gives **relaxed** (+10% XP from everything for 4 hours); buying again tops it back up, and `stats` shows them. `buy a round` treats every player in the room, the staff and 3 regulars to the cheapest thing served on the spot: everyone there gets the perk, staff get +3 mood, and the first round a customer buys each day gives the place +2 reputation (a round with 3+ players makes the news). `tip <name> <$1-100>` tips a townsperson on staff (their cash, and up to +10 mood; the owner gets a notice) or a player on duty (their cash). Owners write the menu: `menu add <name> <price>` (up to 8 items, $1 to $100; a new name is served on the spot with the place's perk; to-go goods are limited to the place's kind), `menu price <n> <price>`, `menu remove <n>`, `menu reset`. Shops sell only to-go goods.
- **Demolish:** `demolish` (or `teardown`), standing on your own building or construction site, says what you'd lose and asks for `demolish confirm`. The lot stays yours, empty. A salvage crew pays 25% of the blueprint's materials (and upgrade lumber) at Finch's prices, or 50% for an unfinished site. Tenants go back to looking, staff (townsfolk and players) lose the job, your manager is dropped if they worked there, stock and deliveries on the way are lost, and sites a demolished contractor's yard was building lose their crew. The bank refuses if your loan would be more than 80% of what your property is worth without the building.
- **Ask Old Pete:** `ask <question>` (or `ask pete <question>`), from anywhere on Main Street (out on the street, not inside a building), sends the question to Claude Haiku 5.5 at low effort, answered in Pete's voice (`game/pete.js`). Pete is the game's guide: he keeps the gruff old-timer voice but talks openly about the game, players, skills and strategy, names exact commands (shown in white), and gives specific feedback from the asker's snapshot: what's working, what's losing money, and the best next move, with real numbers. He points players at each other (who's hiring, who sells what, who's online, rooms for rent). When his answer involves something to do, he ends with a DO: line; the game checks those against real commands and shows them under his words as a dim (try: ...) hint. His briefing is built from the game itself when the server starts: every help page, `jobs` and `blueprints` as a new player sees them, careers, the townspeople's tastes and perks, goods, supplies and key numbers, plus the player-facing sections of this file. So it updates with every deploy. Each question also carries the town's state (every player business with its owner, address, open or closed and whether it's hiring; players online and what they're doing; the five richest players; rooms for rent) and the asker's situation (cash, skills, jobs, friendships, how each of their buildings is doing, next goals), and Pete remembers the last 3 questions for follow-ups. Pete answers 5 questions a day for free; after that he wants a gift first. He takes as many gifts a day as you bring (only the first counts toward friendship), and each buys more questions: 10 for something he loves, 5 for a like, 2 for anything else, none for motor oil. Once you're his friend (45), he answers without gifts. Nobody but admins gets more than 25 a day (admins have no limit at all), and failed questions don't count. `ask sal`, `ask for a raise` and plain `ask pete` keep their old meanings. Needs `ANTHROPIC_API_KEY` on the server; without it Pete is asleep. `admin pete` shows whether he's on and today's token use; `admin pete briefing` shows what he knows.
- **Balance check:** with ~13 townsfolk, a food cart with one NPC worker clears about $236/day; a full bunkhouse brings $600/day in rent.
- **Private homes:** only the owner and invited players can enter (`invite`, `uninvite`, `knock`). Businesses are open to everyone.
- **Notices:** applications, hires, quits, unpaid wages and daily summaries go to `notices` and show on login.

## Notes from phase 1

- Lots are limited to 2 per player while the town is small.

## Logs and boards, showers, the bank teller (from the suggestion box)

**Wood comes in two stages now.** Chopping at Willow Creek gives **logs** (one a shift), not boards. Logs build the **log cabin** (60 logs, 8 nails; it was 80 boards) and the **logging camp** (80 logs, 8 nails). Everything else is still built from **lumber**, which is now always sawn boards. `saw` turns logs into boards: by hand at your own home (5 minutes a log, 2 boards), or on the bandsaw at any finished **sawmill** (2 minutes a log, 3 boards; someone else's mill charges $1 a log, paid to its owner, `MILL_FEE` in player.js). Finch's sells logs ($3, 200 a day, she stores up to 400) next to lumber, and Mabel buys both back (logs $1.50, boards $3). **Logging camps make logs** (wholesale price $4; the phone sells logs at $5), and **sawmills now run on logs** instead of lumber, so the loop is logging camp to sawmill. Workshops still use lumber (from Finch's or the phone). When this shipped, a sawmill's stock of lumber and a logging camp's lumber on hand simply became logs; boards in players' packs stayed boards.

**Showers take 10 seconds.** `shower` at the motel or in a home you own (not a business) starts a 10-second shower (`st.act = 'shower'`, the hidden `shower` entry in `D.JOBS`); you're clean, and the motel's $3 is paid, when it finishes. Walking off early means no shower and no charge. In 3D, the motel and every home have a glass **shower stall** by the left wall: walk up and press E to shower, you step in, raise your arms and scrub while water runs, and you step out when you're clean. Other players see it too.

**Doris, the bank teller.** Bootstrap Savings & Loan has a teller now, Doris (`talk doris`). She talks about your account (a loan you're behind on, your savings, the rates), and her conversation has "How's my account?" and "What are your rates?". She takes gifts (loves crosswords and berry pie; hates trout, in her bank) and asks a favor a day like the others. In 3D she stands behind the teller cage, and walking up to her offers My account, Deposit, Withdraw and Repay directly.

**Buying from logging camps and sawmills.** Anyone standing in a logging camp, sawmill or other producer (farm, workshop, brewery) can `buy <n>` straight off its pile at the owner's wholesale price (`buy 10 logs`, `buy 20 boards`, `buy all`); the money goes to the owner, who gets a notice. Owners carry their own goods out with `take` instead. In 3D the pile shows as an item with Buy buttons (and Take and the wholesale price for the owner). **The sawmill's crew now saws logs into boards** (3 a log, at the pace their exports use logs, `supply.millStep`): while the yard holds fewer than 100 boards (`MILL_KEEP`), a third of what's sawn stacks there for local buyers and the rest ships out of state as before; once it's full, everything ships. Export money is the same $25 a log for what ships, so filling the yard costs an owner a third of their export income for a while, and every board sold locally earns the wholesale price instead (default $7, set with `wholesale`). Sawmills also show in `suppliers`, so a workshop's `order` buys lumber from the cheapest mill in town when it beats the phone's $8.

**The logging camp, up close.** In 3D a logging camp is a working landing: a dirt clearing, two stacked log decks, a loaded log truck, the crew's bunkhouse trailer, a chopping block with an axe in it, a chainsaw and gas cans on a stump, stumps and slash piles, a FALLING TREES sign and a wall of firs. Anyone working there swings an axe (and at a sawmill, a saw) instead of the generic busy hands. Shifts at logging camps and sawmills have their own lines (`D.WORK_LINES`): felling, bucking, setting chokers, loading trucks; feeding the headrig, pulling the green chain.

**Depositing goods into your businesses.** `deposit [<n>] [<item>]` inside a business puts what you're carrying into it (`deposit logs`, `deposit 20 boards`, or plain `deposit` for everything it takes; `stock` does the same). The goods it sells go on its pile, for `buy` and `order` at your wholesale price: logs at a logging camp, boards at a sawmill, groceries at a farm, merchandise at a workshop, beer at a brewery. Only the owner can stock the pile, which holds up to 600, and deposited goods only sell to players; they never ship out of state, so you can't turn store-bought boards into export money. The supplies it runs on go in its stockroom (the owner or a manager): logs at a sawmill, trout at the cannery, lumber at a workshop, groceries at a brewery or restaurant. At the bank, `deposit` is still for cash. In 3D the owner's pile item gets "Put your … on the pile" buttons, and the room desk offers to haul supplies into the stockroom.

**Character looks** (`game/looks.js`). A new character answers four questions before arriving (a number or a name each): hair length (bald, buzzed, short, medium, long), skin color (8 shades), hair color (12, from black to blue and pink) and clothing color (13). They're kept in `st.look`; players from before this have the old look (short dark brown hair, light skin, gray shirt) until they change it. `appearance` (or `mirror`, `haircut long`, `dye blonde`) at the Route 9 Motel or in a home you own opens a mirror menu to change any of the four, free; `appearance hair long` changes one thing directly. Elsewhere it just describes you. `look me` and `look <player>` mention it. In 3D the hair is drawn at its length and color (long hair falls past the shoulders and shows under a beanie), skin color shows on the face and arms, and the clothing color is your shirt's color; jackets, jeans and boots keep their own. Other players see your look too. The motel and home desks have a "Look in the mirror" button.

**Clothes at player shops.** Shops and markets players run now sell clothes Finch's doesn't carry (`shop` price in `D.CLOTHES`, `p: 0` so Mabel never lists them): hoodie ($30), leather jacket ($65), rain slicker ($35), wool sweater ($26), cargo shorts ($20), cowboy boots ($55; not work boots, so Sal still says no) and baseball cap ($12). New shops start with the hoodie, cap and sweater on the menu, and existing shops got them added once if their menu had room. Owners rack the others with `menu add <name> <price>` and set prices like anything else. Buying one puts it in your wardrobe (and on, if that slot only had what you arrived in); you can't buy a second. Each uses a little merchandise stock and the money goes to the owner. In 3D they show on whoever wears them: hoods down the back of the hoodie and slicker, a brim on the cap, bare knees under the shorts.

**Savings: 1% a day, with a cap.** The town's bank now pays 1% a day on savings (it was 0.2%; loans are still 1%). No single account can earn more than 0.5% of what the whole server is worth in a day (`SAVE_CAP` in bank.js): every player's net worth added up, the saver's own included, recounted once a minute. So $200k saved on a $300k server earns $1,500 a day, not $2,000; small accounts get the full 1%. `bank`, `deposit`, `rates`, Doris and the sign by the door all show it, and `bank` says when you've hit the cap. A player who buys the bank still sets their own rates, and the cap applies there too.

**Logging rebalanced.** Logging camps couldn't pay their crews: a worker cut 6 logs an hour, worth $24 at the default $4, against townsfolk wages of $30 and up. Now a camp worker cuts 12 logs an hour (about $48 at $4), and sawmills use more logs to match: each mill worker turns 5 logs an hour into exports (a log covers $16 of exports, down from $25) and exports pay $80 per worker-hour (up from $70), so a mill buying logs at $4 still clears its wages. One camp worker keeps two or three mill workers supplied. While a mill's yard is filling, its boards sell locally at the wholesale price or ship out at about $5.33 each.

**Logging camps ship out of state.** A camp keeps up to 100 logs on its pile for town buyers (sawmills ordering, players buying); whatever the crew cuts past that goes on a truck out of state at $2.50 a log (`ship` on the blueprint, `SHIP_KEEP` in supply.js), paid to the owner as sales. That's about $30 an hour per regular worker, roughly a normal wage, so a camp with no local buyer no longer sinks, while a sawmill paying $4–4.99 is still far better. Only what the crew cuts ships: logs deposited on the pile, or already piled past 100, stay there for town buyers, so chopping or buying logs to ship isn't a way to make money.

**Custom interiors (starting with Sal's).** A place can now have its own 3D scene (`SCENES` in index.html): it draws its own props and says where its clerk, goods, jobs, things and desk go, and which way you face at each job spot. Places without one keep the generic room. **Sal's Gas & Garage** is the first: an open-air asphalt lot with Sal behind the counter window of a cinderblock shop (oil shelf, register, radio, SAL'S GAS & REPAIRS — NO CREDIT), two pumps under a red-trimmed canopy with a customer's car at the pump (pumpgas puts you at the pump, nozzle in hand, facing the car), a one-bay garage with a car up on the lift, a toolbox, tires and a workbench (wrench puts you under the lift), the used pickup out front with a FOR SALE sign, the motor oil on a rack by the shop, a GAS $2.50 sign by the road, an air pump and a trash can.

**Road work in 3D.** Every road being built shows on the map (`projects` in the scene): a gravel bed running out from the block it starts at to the planned block, paved as far as the volunteers have got, survey stakes with orange tops down both sides, striped barricades at the start, cones and a steamroller at the paving front, a gravel pile and a dump truck beside it, and a ROAD WORK sign with the percentage and how many volunteers have worked it (or that it's built and needs a name). On the block next to the stakes there's a roadwork spot: walk up and press E to volunteer, and working it stands you there with a shovel, facing the new road; other volunteers stand there too. Buildings leave a gap on the side a planned road leaves from, and trees stay off planned blocks.

**Steady work for contractor's yards.** A yard's crew used to sit idle (and cost wages) whenever nobody was building. Now, each minute, the crew works, in order: (1) jobs players hired it for, at the yard's rate; (2) the town's new road, if one is being built and the treasury can pay: the town pays the yard's rate up to $3 a unit (`ROAD_RATE`), and the work counts toward the road with the yard's owner credited; (3) otherwise jobs out of state at 85% of that (`OUT_SHARE`, about $2.55 a unit), so a crew member doing 15 units an hour covers a normal wage. The yard's look says what the crew is doing.

**Upgrades take construction work.** `upgrade` still costs cash and lumber up front, but now it starts a job (`l.building.reno`, 60 units for the first, 120 for the second) instead of adding the staff slot instantly. Build it yourself (`build`, standing in the business), let a yard do it (`contract <yard>` in the business; you pay its rate as it works), or both. The business stays open while it's done, and the new slot opens when it finishes. `upgrade` again shows how far along it is.

**Every kind of business has its own shift.** Working a shift at a farm, workshop, brewery, contractor's yard, cannery, bar, theater, café or shop now prints lines about that work (`D.WORK_LINES`, keyed by blueprint; cafés, restaurants and food carts share `food`, shops and markets share `goods` via `D.WORK_KIND`). In 3D the worker's pose and tool match (`WORK_POSE` in index.html): hoeing at a farm, planing at a workshop, stirring the mash with a paddle at a brewery, hammering at a yard, filleting at a cannery, polishing glasses at a bar, sweeping at a theater, flipping at a grill in food places, carrying boxes in shops.

**Every place has its own interior.** `SCENES` in index.html now covers Rosie's, Finch's, the bank, Town Hall, the motel and Willow Creek, and every blueprint: homes (log walls in a cabin, bunks in a bunkhouse, a TV and couch in an apartment; each with a kitchen where you bake and smoke, a rocking chair for whittling, sawhorses for sawing and a mirror), cafés and restaurants, shops and markets, the bar, the theater, the workshop, brewery and cannery, and the farm, yard, sawmill and food cart (now outdoors). A scene draws its own furniture and says where the counter staff, things for sale, jobs, things to look at, the desk and guests go; the generic decorations and counter are skipped when a scene exists (`keepDeco` keeps them, as at the creek). Props come from `Pr` (shelves, tables, chairs, beds, logs, board stacks and so on). Nothing tall goes against the front wall: the camera sits behind you by the door.

**Long hair covers the back of the head.** Medium and long hair add a shell over the back half of the head, down to where the hair hangs, so there's no bald spot between the cap and the hair.

**Hotels bring tourists.** A new blueprint (Village level, 4 staff, 360 boards, 36 nails, 30 shingles, 24 glass, construction 5) in a new category, `lodging` (hotel.js). Each night `40 + 15 × town level` travelers (×1.4 on weekends) want a room in Bootstrap. Open hotels split them by the usual draw (staff, price, reputation, ads), but each hotel can only have 12 rooms ready per worker on duty; travelers a full hotel can't take go to the others or drive on. Guests pay $120 a night (price low/high change it like any business: ×0.8 / ×1.3) straight to the owner. Every guest also counts as 1.5 tourists in tourism.js, so they spend at the town's bars, restaurants and shops. With 3 staff at $40/hr a hotel fills 36 rooms, takes $4,320 a day and nets about $1,440; its guests bring other businesses about $4,600 a day. Hotels out in Pine County draw fewer guests (like county shops) and don't add tourists. The hotel's look shows tonight's bookings; `town` shows how many tourists are hotel guests. In 3D: a three-story building with a canopy and a rooftop sign, and a lobby with the front desk, key cubbies, elevators, a staircase, a fireplace lounge, a luggage cart and a chandelier.

**Players see "boards", never "lumber".** The item is still `lumber` inside (saves, blueprints, supply keys). `D.itemName` turns it into "boards" for display and `D.itemKey` turns what players type (board, boards, plank, lumber) into the item, in buying, selling, giving, trading, ordering and taking. `qtyOf` says "5 boards".

**Phones in 3D, and list panels.** On a touch screen the 3D view shows a joystick in the bottom-left corner: push up or down to walk, left or right to turn, as far as you push it (`stick` in index.html feeds the same movement as W/S/A/D). One finger drags to look and taps people and things; two fingers pinch to zoom. The "what's in front of you" hint becomes a big tap button beside the stick, so tapping it does what E does. The HUD, banner and Actions button are shortened to fit. The list commands now also hand a 3D player a panel of buttons (`panel()` in threed.js, sent as `{t:'panel'}`): `apps` (approve or turn down each), `staff` (change pay, promote, make manager, let go), `tenants` (evict), `board` (apply, resign), `wardrobe` (wear, take off) and `menu` (buy each item; the owner also gets change price, take off, add and reset). After a command that changes an open panel, the server quietly re-runs the list (`REFRESH` in commands.js, with the player's text output muted) so the panel stays current; closing it tells the server to stop. The Tab menu gained My staff, My tenants, Applications and Job board. Later the same went for `roads` (vote for a name, propose one, go help build), `contractors` (hire one from your own site, or let them go), `suppliers` (order from a particular seller, by phone, or the cheapest) and `rules` (your manager's rules as toggles). Townsfolk working at someone else's business get a Tip button, other players a Give an item button, and owned businesses get Manager rules (and Set my rate at a contractor's yard). Then `bulletin` (pin, replace or take down your card at Town Hall), a Sell an item button on other players (`sell 2 trout for 20 to <player>` now works as well as the old order), and in your own business an Offer a townsperson a job button plus a Match button for any counteroffer waiting on you. Everything except typing free text (names, messages, amounts) can now be done from 3D.

**Farms get the same safety net, and big orders split.** Janet's farm sat on 141 crates and never sold one, while a food cart bought about 1,100 crates a day by phone at $16: an order only used a producer that could fill all of it. Now `order` and managers' restocking (`sources()` in supply.js) take what the cheapest producers have ready and phone in only the rest, so a farm sells its whole pile into any big order. Farms can also ship like logging camps: $7.50 a crate (`ship` on the blueprint), about $30 an hour per worker, so a farm with no local buyer covers a normal wage.

**Shipping out of state is the owner's choice.** Farms and logging camps no longer ship on their own. `ship on` in one you own keeps 100 on the pile for town buyers and trucks the rest of what the crew makes out of state ($7.50 a crate, $2.50 a log); `ship off` keeps everything on the pile, up to 600, after which the crew has nothing to do. It starts off for every farm and camp, existing ones included (`b.shipOut`). The owner's pile item in 3D has a button for it, and `stock` says which way it's set.
