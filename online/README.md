# Bootstrap City Online

The multiplayer version of Bootstrap City. One server runs the city; everyone plays through the same command-line page in their browser.

- Each player's game runs on the server, so saves can't be edited in the browser console.
- Progress is worked out when a player logs in (up to 36 hours away), so the server can sleep.
- Saves go to a local file while testing, or to Postgres (Neon) when `DATABASE_URL` is set.

## Run it on your Mac

```bash
cd online
npm install
npm start
```

Open http://localhost:3000. Open a second tab (or a private window) to log in as a second player. Friends on your Wi-Fi can use the "On your Wi-Fi" address the server prints.

Local saves are in `online/data/players.json`. Delete that file to wipe every player.

## Put it online for free (Render + Neon)

### 1. Make a free database on Neon
1. Sign up at https://neon.tech and create a project (any name, any region near you).
2. On the project dashboard, click **Connect** and copy the connection string. It looks like
   `postgresql://user:password@ep-something.neon.tech/neondb?sslmode=require`.
   Keep it private: it's the key to your players' saves.

### 2. Put the code on GitHub
1. Create a new repository on https://github.com (private is fine).
2. Upload the whole `idle-mud` folder to it (the single-player game, plus this `online` folder).
   Don't upload `online/node_modules` or `online/data`; the `.gitignore` already skips them.

### 3. Create the server on Render
1. Sign up at https://render.com with your GitHub account.
2. **New → Web Service**, pick your repository.
3. Fill in:
   - **Root Directory:** `online`
   - **Runtime:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Instance Type:** Free
4. Under **Environment Variables**, add `DATABASE_URL` and paste the Neon connection string.
5. Click **Create Web Service**. After a minute or two you'll get a link like `https://bootstrap-city.onrender.com`. Share it.

On the free plan the server sleeps after 15 minutes with nobody connected. The next visitor waits up to a minute while it wakes, then everyone's progress is caught up when they log in.

## Updating the game

The game itself lives in the single-player `../index.html`. After changing it:

```bash
cd online
npm run sync
```

That copies it into `game/core.js`. Push to GitHub and Render redeploys on its own. Players are saved before the server restarts.

## Commands added for multiplayer

| Command | What it does |
|---|---|
| `who` | everyone online, their title, and where they are |
| `say <message>` | talk to players in the same place |
| `emote <action>` | act something out for the room |
| `tell <player> <message>` | a private message |
| `shout <message>` | talk to the whole city |
| `send <player> <amount>` | hand cash to a player in the same place |
| `top` | the richest players, online or not |
| `logout` | log out on this device |

`look` also lists **Players here**, and you see players arrive and leave.

## The shared stock market

Every player trades the same six stocks. Prices drift every 2 minutes, earnings surprises hit everyone at once, and big orders move the price: buying pushes it up, selling pushes it down. Big orders also fill at a worse average price, so buying and selling straight away always loses money. Thin stocks like MEME move easily, and big ones like PEAR barely move. The market is saved with the players, so it survives restarts.

## Files

| File | What it is |
|---|---|
| `server.js` | the web server, logins, and the multiplayer commands |
| `store.js` | saving players to a local file or Postgres |
| `game/core.js` | the game, generated from `../index.html` by `npm run sync` |
| `public/index.html` | the terminal page players see |
| `tools/sync.js` | copies the single-player game in, with small multiplayer hooks |
