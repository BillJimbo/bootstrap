# Bootstrap

A shared-world, command-line MUD and idle game. You hitch a ride into a dying small town with $20, and everyone builds it back up together. See [DESIGN.md](DESIGN.md) for the plan and what each phase adds.

## Run it on your Mac

```bash
cd town
npm install
npm start
```

To be an admin locally, start it with your name: `ADMINS=bill npm start`.

Open http://localhost:3000. To play as a second person in the same browser, open http://127.0.0.1:3000 (the browser keeps a separate login per address). Friends on your Wi-Fi can use the "On your Wi-Fi" address the server prints.

The town and every player are saved in `town/data/`. Delete that folder (with the server stopped) to start a brand-new town.

## Put it online for free (Render + Neon)

1. **Neon:** create a free project at https://neon.tech and copy its connection string (`postgresql://...`). Keep it private.
2. **GitHub:** put the whole `idle-mud` folder in a repository. The `.gitignore` already skips `node_modules` and `data`.
3. **Render:** New → Web Service, pick the repository, then:
   - Root Directory: `town`
   - Build Command: `npm install`
   - Start Command: `npm start`
   - Instance Type: Free
   - Environment variable `DATABASE_URL` = the Neon connection string
   - Environment variable `ADMINS` = your character name (several: `bill,ann`)
   - Optional: `ANTHROPIC_API_KEY` = an Anthropic API key, which turns on Old Pete's answers (`ask <question>`). Without it, Pete stays asleep.
   - Optional: `TOWN_TZ` = the timezone for the town's midnight, when gifts and favors reset (default `America/Los_Angeles`)
   - Health Check Path: `/health`
4. Share the link Render gives you.

The free server sleeps after 15 minutes with nobody connected. When someone visits, it wakes in under a minute and replays the time it missed, so the town keeps moving.

## Running the town (admins)

Admins type `admin` in the game for the full list. The main ones:

| Command | What it does |
|---|---|
| `admin players` | everyone, online or not, with cash and last seen |
| `admin give <player> <amount>` | fix someone's cash after a bug (negative takes it away) |
| `admin announce <msg>` | e.g. "restarting in 5 minutes" |
| `admin kick` / `ban` / `unban <player>` | deal with trouble; bans survive restarts and wipes |
| `admin password <player>` | forgot their password: gives a temporary one to pass on privately |
| `admin reset <player> confirm` | start one player over; their lots go back on sale |
| `admin backup` / `backups` / `restore <n> confirm` | snapshots of the whole town (the newest 5 are kept) |
| `admin wipe confirm` | brand-new town for everyone; accounts stay |

Reset, restore and wipe save a backup first, so they can be undone with `admin restore`. Players change their own password with `password`.

## How the code is organized

| File | What it does |
|---|---|
| `server.js` | web server, logins, the clock, saving |
| `admin.js` | admin commands, bans and backups |
| `store.js` | saves to Postgres (when `DATABASE_URL` is set) or a local file |
| `game/state.js` | the shared state: the town and all players; sending messages |
| `game/map.js` | streets, places and lots on both maps (Bootstrap and Pine County); finding routes |
| `game/street.js` | street views: each block drawn building by building in ASCII art |
| `game/looks.js` | how players look: hair, skin and shirt color, asked at signup and changed at a mirror (`appearance`) |
| `game/threed.js` | the secret 3D view (`threedee`): describes the map you're on, and what's in the room you're in (people, things for sale, jobs, actions) for the browser to draw as clickable things |
| `game/data.js` | content: jobs, goods, clothes, blueprints, townspeople, prices |
| `game/world.js` | the town: lots, treasury, population, level |
| `game/player.js` | a player's state, and walking, working and bills over time |
| `game/commands.js` | everything a player can type |
| `game/cmd2.js`, `game/people.js` | townsfolk, renting and hiring |
| `game/careers.js`, `game/rel.js` | promotions at NPC jobs, and friendship and its perks |
| `game/favors.js` | gifts and favors for the NPCs |
| `game/chat.js` | what NPCs say about business, the town and the economy; Pete's advice |
| `game/supply.js` | business stockrooms, phone orders and producers |
| `game/tourism.js` | tourists off Route 9 who spend at businesses |
| `game/hotel.js` | hotels: overnight travelers who pay for rooms and spend around town |
| `game/roads.js` | new roads: surveyed by level, built by volunteers, named by vote |
| `game/patrons.js` | players as customers at player businesses: menus, eat/drink perks, rounds, tips |
| `game/trade.js` | giving items to players and safe trades (sell ... to ... for ..., accept) |
| `game/bank.js` | Bootstrap Savings & Loan: savings, loans, mortgages, foreclosure |
| `game/finch.js` | Finch's daily stock and prices |
| `game/contract.js` | Contractor's Yards and building contracts |
| `game/manage.js` | running a business: price, ads, upgrades, promotions, poaching, managers |
| `game/goals.js`, `game/bulletin.js` | the goals list and the Town Hall bulletin board |
| `public/index.html` | the terminal page players see |

The old Bootstrap City game is still in `../index.html` (single-player) and `../online` (its multiplayer version), as a backup.
