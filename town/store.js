// Player storage. Uses Postgres (Neon) when DATABASE_URL is set, otherwise a local JSON file in ./data.
const fs = require('fs');
const path = require('path');

async function postgresStore(url) {
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: url, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : true, max: 5 });
  await pool.query(`create table if not exists players(
    name text primary key,
    display text not null,
    pass text not null,
    tok text,
    save text,
    networth double precision not null default 0,
    updated timestamptz not null default now())`);
  await pool.query('create index if not exists players_tok on players(tok)');
  await pool.query('create table if not exists meta(k text primary key, v text)');
  return {
    kind: 'Postgres',
    async get(name) { return (await pool.query('select * from players where name=$1', [name])).rows[0] || null; },
    async byTok(tok) { return (await pool.query('select * from players where tok=$1', [tok])).rows[0] || null; },
    async put(p) {
      await pool.query(`insert into players(name,display,pass,tok,save,networth,updated) values($1,$2,$3,$4,$5,$6,now())
        on conflict(name) do update set display=$2,pass=$3,tok=$4,save=$5,networth=$6,updated=now()`,
        [p.name, p.display, p.pass, p.tok || null, p.save || null, p.networth || 0]);
    },
    async top(n) { return (await pool.query('select name,display,networth from players order by networth desc limit $1', [n])).rows; },
    async all() { return (await pool.query('select * from players')).rows; },
    async getMeta(k) { const r = (await pool.query('select v from meta where k=$1', [k])).rows[0]; return r ? r.v : null; },
    async putMeta(k, v) { await pool.query('insert into meta(k,v) values($1,$2) on conflict(k) do update set v=$2', [k, v]); },
    async close() { await pool.end(); },
  };
}

function fileStore(dir) {
  const file = path.join(dir, 'players.json'), metaFile = path.join(dir, 'meta.json');
  fs.mkdirSync(dir, { recursive: true });
  let db = {};
  try { db = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { db = {}; }
  let timer = null;
  const write = () => {
    timer = null;
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db));
    fs.renameSync(tmp, file);
  };
  return {
    kind: 'local file ' + path.relative(process.cwd(), file),
    async get(name) { return db[name] ? { ...db[name] } : null; },
    async byTok(tok) { const p = Object.values(db).find(x => x.tok === tok); return p ? { ...p } : null; },
    async put(p) { db[p.name] = { ...p }; if (!timer) timer = setTimeout(write, 500); },
    async top(n) { return Object.values(db).sort((a, b) => (b.networth || 0) - (a.networth || 0)).slice(0, n); },
    async all() { return Object.values(db).map(p => ({ ...p })); },
    async getMeta(k) { try { return JSON.parse(fs.readFileSync(metaFile, 'utf8'))[k] ?? null; } catch (e) { return null; } },
    async putMeta(k, v) {
      let m = {}; try { m = JSON.parse(fs.readFileSync(metaFile, 'utf8')); } catch (e) {}
      m[k] = v; fs.writeFileSync(metaFile + '.tmp', JSON.stringify(m)); fs.renameSync(metaFile + '.tmp', metaFile);
    },
    async close() { if (timer) { clearTimeout(timer); write(); } },
  };
}

module.exports = async function openStore() {
  if (process.env.DATABASE_URL) return postgresStore(process.env.DATABASE_URL);
  return fileStore(path.join(__dirname, 'data'));
};
