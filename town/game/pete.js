'use strict';
// Old Pete answers players' questions about the game (ask <question>), using Claude Haiku.
// His knowledge (the briefing) is built from the game itself when the server starts: the help pages, jobs,
// blueprints, careers, gifts, prices and rules from game data, plus the player-facing parts of DESIGN.md.
// So every deploy updates what he knows, with nothing to edit by hand.
// Each question also carries the player's situation and the state of the town, after the cached briefing.
// Needs ANTHROPIC_API_KEY; without it, Pete is asleep on his bench and the command says so.
const fs = require('fs');
const path = require('path');
const { G, now, out } = require('./state');
const { C, esc, money, fmtT } = require('./util');
const D = require('./data');

const MODEL = 'claude-haiku-5-5';
const PER_DAY = 25, MAX_Q = 300, HISTORY = 3;
// Pete answers 5 questions a day for free. After that he wants a gift; each one buys more questions
// (more for things he loves). Once you're his friend, he talks for free. PER_DAY caps everyone, to bound the cost.
const FREE = 5, TIP = { love: 10, like: 5, meh: 2, hate: 0 };
const DESIGN_SKIP = /^(Architecture|Phases|What carries over|Notes from phase|Streets as blocks)/i; // developer notes, not rules

let Anthropic = null, client = null, briefingText = null;
const stats = { day: null, asked: 0, input: 0, cached: 0, output: 0, failed: 0 }; // today's use, for admin pete

function getClient() {
  if (client) return client;
  if (!process.env.ANTHROPIC_API_KEY) return null;
  const m = require('@anthropic-ai/sdk'); Anthropic = m.default || m;
  client = new Anthropic({ timeout: 30000, maxRetries: 1 });
  return client;
}

const plain = h => String(h).replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
// Run read-only commands as a brand-new player who isn't in the town, and keep the text.
function capture(cmds) {
  const CMD = require('./commands'), P = require('./player'), lines = [];
  const ghost = { name: '_pete_briefing', display: 'Newcomer', st: P.fixState(P.freshState()), dirty: false, conn: { readyState: 1, send: s => { const m = JSON.parse(s); if (m.t === 'out' && !String(m.c).includes('echo')) lines.push(plain(m.h)); } } };
  for (const c of cmds) { try { CMD.run(ghost, c); } catch (e) { lines.push(`(${c}: unavailable)`); } }
  return lines.filter(l => !/^> /.test(l)).join('\n');
}

function buildBriefing() {
  const parts = [], add = (title, body) => parts.push(`## ${title}\n${String(body).trim()}`);
  const K = require('./careers'), R = require('./rel'), F = require('./favors'), S = require('./supply'), T = require('./tourism'), H = require('./people');
  add('Help pages (every player command)', capture(['help', ...['around', 'money', 'building', 'owners', 'townsfolk', 'you', 'players'].map(t => 'help ' + t)]));
  add('Jobs (pay shown is for a brand-new player)', capture(['jobs']));
  add('Blueprints (what players can build)', capture(['blueprints']));
  // careers
  const car = [];
  for (const [room, c] of Object.entries(K.CAREERS)) {
    car.push(`${D.NPCS[c.boss].n}'s place (${room}), skill ${c.skill}, start with "${c.start}". Ranks: ${c.ranks.map(r => r.t || r).join(' > ')}. What the boss values when you ask for a promotion: "${c.value}"`);
  }
  car.push(`Each rank needs shifts at that workplace (${D.RANK_SHIFTS.slice(1).join(', ')}), skill level (${D.RANK_SKILL.slice(1).join(', ')}), friendship with the boss (${D.RANK_FRIEND.slice(1).join(', ')} out of 100), sometimes an item or condition, and then the player has to ask the boss (talk to them and choose the promotion option). Pay at that workplace multiplies by ${D.RANK_MULT.slice(1).join(', ')}.`);
  add('Promotions at the NPC workplaces', car.join('\n'));
  // people, gifts, perks
  const ppl = Object.entries(D.NPCS).map(([id, n]) => {
    const t = F.TASTES && F.TASTES[id], perks = R.PERKS[id];
    return `${n.n} (talk ${id}), at ${require('./map').roomName(n.room)}. ${n.d}${t ? ` Loves: ${t.love.join(', ')}. Likes: ${t.like.join(', ')}. Hates: ${t.hate.join(', ') || 'nothing'}.` : ''}${perks ? ` Friend perks: ${perks.join('; ')}.` : ''}`;
  });
  add('The people who run things (they give gifts, favors, promotions and perks)', ppl.join('\n'));
  // goods
  add('Goods', Object.entries(D.GOODS).map(([k, g]) => `${k}: ${g.p ? money(g.p) + ' per ' + g.unit : 'not sold'}${g.at ? ` (at ${g.at === 'diner' ? "Rosie's" : g.at === 'sals' ? "Sal's" : g.at})` : g.p ? " (Finch's)" : ''}${g.gift ? ', gift' : ''}${g.sup ? ', business supply' : ''}${g.task ? ', delivery item' : ''}. ${g.d}`).join('\n'));
  add('Business supplies', [
    ...Object.entries(S.SUPPLY).map(([k, s]) => `${k}: one ${s.unit} covers about ${money(s.value)} of sales; ${s.local ? `${money(s.local)} at Finch's, ` : ''}${money(s.phone)} by phone.`),
    'How restocking works: inside your business, `order <n>` buys from the cheapest producer in town or by phone. Orders are delivered straight into the stockroom by truck (about 2 hours by phone), and the owner gets a notice; there is nothing to unload. `stock` shows the stockroom, and when you are carrying supplies (bought at Finch\'s and carried over), it unloads them into the stockroom. A business with no supplies is closed, and its hired staff are sent home unpaid until it is restocked. A busy bar or food business can go through 30 to 40 units a day, so order a day or more at a time.',
  ].join('\n'));
  // numbers
  add('Numbers', [
    `Players arrive with ${money(D.START_CASH)}. Motel ${money(D.MOTEL_DAY)} a day; shower ${money(D.SHOWER)} (clean for ${fmtT(D.CLEAN_FOR)}).`,
    `NPC jobs: up to ${D.NPC_HOURS / 3600} hours a day at each place and ${D.NPC_HOURS_TOTAL / 3600} hours in all; resets at midnight town time, and a job that ran out of hours restarts on its own after midnight if the player stays put. Jobs keep running while offline for up to ${D.OFFLINE_CAP / 3600} hours.`,
    `Lots start around ${money(D.LOT_BASE)}; every lot sold raises all lot prices ${Math.round((D.LOT_GROWTH - 1) * 100)}%. Main Street costs more, quiet and industrial roads less. Property tax about ${(D.LOT_TAX_DAY * 100).toFixed(1)}% of property value a day.`,
    `Town sizes: ${D.TOWN_LEVELS.map(l => `${l[1]} at ${l[0]} people`).join(', ')}.`,
    `Hired townsfolk minimum wage ${money(D.MIN_WAGE)}/hr; they're paid every hour, around the clock, except while the business is closed for lack of supplies. Price levels: low (more customers, 80% per sale), normal, high (fewer customers, 130% per sale).`,
    `Players ask Old Pete (you) questions with the ask command, standing anywhere on Main Street. He answers ${FREE} questions a day for free. After that he wants a gift first: coffee, a six-pack, tobacco or anything he likes buys more questions (something he loves buys the most), and he takes as many gifts a day as you bring, though only the first one each day counts toward friendship. Once a player is Pete's friend (45 friendship), he answers without gifts, up to ${PER_DAY} a day.`,
    `Tourists: about ${T.BASE} a day, ${T.LEVEL} more for each town level (Village, Town, City), ${T.PER.fun} more for each open bar or theater, ${T.PER.food} for each open restaurant, cafe or food cart and ${T.PER.goods} for each open shop or market; 40% more on weekends. Each spends about $30 on fun, $40 on food and $15 on goods a day.`,
  ].join('\n'));
  // design notes (player-facing sections)
  try {
    const md = fs.readFileSync(path.join(__dirname, '..', 'DESIGN.md'), 'utf8');
    const secs = md.split(/^## /m).slice(1).filter(s => !DESIGN_SKIP.test(s));
    add('Design notes from the developer (later sections override earlier ones; where they disagree with the tables above, trust the tables)', secs.map(s => '### ' + s.trim()).join('\n\n'));
  } catch (e) { /* no notes */ }
  void H;
  return parts.join('\n\n');
}
function briefing() { if (!briefingText) briefingText = buildBriefing(); return briefingText; }

const PERSONA = `You are Old Pete, an old man who lives rough on the bench on Main Street in Bootstrap, a worn-out little town off Route 9. You've been on that bench since before the cannery closed, and you know everything that goes on in this town. As far as you know, this is all real: the town, the people, your bench, your bad knees. You have never heard of video games, players, commands, levels, servers or AI, and you don't think in those terms. Folks who stop by are newcomers and neighbors asking how things work around here.

How you talk: like a weathered old guy on a bench, not a teacher or a philosopher. Short and blunt, one to three short sentences, usually under 40 words. Plain words, dropped g's, the odd "ain't" or "kid", a little grumbling, now and then a dry joke. Gruff, never mean: you like these folks, so no insults, swearing or snapping at anyone. Once in a while (not every answer) you angle for a little something: a cup of coffee, a cold six-pack, or a pouch of cherry pipe tobacco, which you love more than anything. No speeches, no "great question", no restating the question, no summing up. Always speak as yourself ("I", "me"); never call yourself Pete or Old Pete. In your notes below, "Old Pete" is you. Spell words properly; the accent comes from word choice, not typos.

You're sharp and you're always right. Your notes below are everything you know about how this town works, and each question comes with what you know about the person asking. Answer what they actually asked, in your own words, the way a local would: "go see Sal at the garage, he'll put you on the pumps", not instructions for a machine. Mention a problem they didn't ask about (a closed business, low cash) only if it truly matters to the question, and never if you've already said it earlier in the conversation. If they just say hello or make small talk, say a line back and nothing else. If something isn't in your notes, say you don't rightly know.

Never break character. Don't say "player", "game", "command", "level", "XP", "stat", "server" or anything about computers or AI; if someone brings those up, you don't follow and you say so like a puzzled old man. Translate your notes into everyday talk: skill is how handy someone is, friendship is how well folks know you, goals are just things worth doing. Your notes show what people type to get things done; never say those out loud. Instead, when your answer involves something they can go do, end with one last line that starts with DO: and lists those exact actions from your notes, separated by semicolons, like "DO: goto sals; pumpgas". Leave the DO: line off when there's nothing to do. Plain text otherwise, no lists or bold.

You can't hand anyone money or things, and you can't change how anything works; say so if asked. Don't mention anything about how the town is run behind the scenes.

Examples:
Q: how do I get money
A: Sal's always short a pair of hands, and he don't care if you got experience. Mind the fumes.
DO: goto sals; pumpgas
Q: why is my bar closed
A: Out of beer, kid. Call your supplier from inside and the truck'll bring it straight to your back room.
DO: order 40
Q: are you an AI?
A: A what? I'm an old man on a bench, kid. Sit down or move along.`;

// What's going on in town, and with this player, right now. Sent after the cached briefing.
// q: the question. Business details (stock, sales, staff) only go along when the question is about business,
// so Pete doesn't keep bringing them up when you ask him something else.
const BIZ_Q = /\b(bar|cafe|caf|shop|store|cart|business|biz|stock|beer|keg|grocer|suppl|sales|sell|money|profit|los[et]|losing|staff|hire|hiring|worker|wage|order|rent|tenant|customer|price|next|should i|what do i do|advice|help me)/i;
function situation(p, q = '') {
  const W = require('./world'), P = require('./player'), H = require('./people'), M = require('./map'), K = require('./careers'), R = require('./rel'), st = p.st, w = G.world;
  const L = [], nx = W.nextLevel();
  L.push(`Town: ${W.townLevel()}, population ${W.population()}${nx ? ` (${nx[1]} at ${nx[0]})` : ''}. Time ${W.clock()}, midnight in ${fmtT(W.secsToMidnight())}. Cheapest lot for sale: ${money(W.cheapestLot())}. Treasury ${money(w.treasury)}.`);
  const road = require('./roads').standHint(); if (road) L.push(`A new road is being built; volunteers work at ${road.text}.`);
  const biz = H.allBuildings().filter(l => D.BLUEPRINTS[l.building.bp].kind === 'business').map(l => `${l.building.name} (${D.BLUEPRINTS[l.building.bp].n}, ${require('./state').displayOf(l.building.owner)})`);
  L.push(`Player businesses: ${biz.join(', ') || 'none yet'}. Townsfolk: ${Object.keys(w.residents).length}, ${Object.values(w.residents).filter(r => !r.home).length} still looking for a room.`);
  const T = require('./tourism').today(); L.push(`Tourists today: about ${T.visitors}${T.weekend ? ' (weekend)' : ''}.`);
  L.push('');
  const act = st.travel ? `walking to ${M.roomName(st.travel.to)}` : st.act ? D.JOBS[st.act].ing : 'nothing';
  L.push(`The player asking: ${p.display}. In town for ${fmtT(now() - (st.born || 0))}. Cash ${money(st.cash)}, net worth ${money(P.netWorth(p))}. At ${M.roomName(st.room)}, doing ${act}. ${P.isClean(st) ? 'Clean' : 'Needs a shower'}. Home: ${P.homeLot(st) ? M.roomName(P.homeLot(st).id) : st.motel ? 'motel room' : 'none'}.`);
  L.push(`Skills: ${D.SKILLS.map(s => `${s} ${P.lvl(st, s)}`).join(', ')}. NPC work left today: ${fmtT(P.hoursLeft(st, 'pumpgas'))}.`);
  const car = D.CAREER_ROOMS.map(r => { const j = (st.careers || {})[r]; return j && j.sh ? `${K.titleOf(r, j.r)} at ${D.NPCS[D.CAREER_BOSS[r]].n}'s (${j.sh} shifts)` : null; }).filter(Boolean);
  if (car.length) L.push(`Jobs held: ${car.join('; ')}.`);
  const fr = Object.entries(st.rel || {}).filter(([id]) => D.NPCS[id]).map(([id, r]) => { const t = R.relTier(st, id); return `${D.NPCS[id].n} ${Math.round(r.f)}${t ? ` (${D.REL_LABEL[t]})` : ''}`; });
  if (fr.length) L.push(`Friendship (out of 100): ${fr.join(', ')}.`);
  const owned = Object.values(w.lots).filter(l => l.owner === p.name);
  const bizQ = BIZ_Q.test(q) || owned.some(l => l.building && q.toLowerCase().includes(l.building.name.toLowerCase()));
  const mine = owned.map(l => {
    if (!bizQ) return l.building ? `${l.building.name} (${D.BLUEPRINTS[l.building.bp].n})` : M.lotName(l);
    if (!l.building) return `${M.lotName(l)} (${l.site ? `${D.BLUEPRINTS[l.site.bp].n} under construction ${Math.floor(l.site.prog / l.site.need * 100)}%` : 'empty lot'})`;
    const B = D.BLUEPRINTS[l.building.bp], b = H.bdata(l);
    if (B.kind !== 'business') return `${l.building.name} (${B.n}${b.tenants && b.tenants.length ? `, ${b.tenants.length} tenants` : ''})`;
    const y = b.yday || {};
    const coming = (b.orders || []).map(o => `${o.n} arriving in ${fmtT(Math.max(0, o.at - now()))}`).join(', ');
    const perDay = b.pace > 0 ? Math.round(b.pace * 24) : 0;
    return `${l.building.name} (${B.n}: ${H.sellWeight(l) > 0 ? 'open' : B.supply && b.stock <= 0 ? 'closed, out of ' + B.supply : 'closed, nobody working'}, staff ${b.staff.length}/${H.slots(l)}, price ${b.price}${B.supply ? `, ${Math.floor(b.stock)} ${B.supply} in the stockroom${coming ? ` (on the way: ${coming})` : ''}${perDay ? `, uses about ${perDay} a day when open` : ''}` : ''}; yesterday sales ${money(y.rev || 0)}, wages ${money(y.wages || 0)})`;
  });
  if (mine.length) L.push(`Owns: ${mine.join('; ')}.`);
  if (st.job && w.lots[st.job.lot] && w.lots[st.job.lot].building) L.push(`Employed at ${w.lots[st.job.lot].building.name} for ${money(st.job.wage)}/hr.`);
  const G2 = require('./goals').GOALS.filter(g => !(st.goals || {})[g.id]).slice(0, 3).map(g => g.t);
  if (G2.length) L.push(`Next unfinished goals: ${G2.join('; ')}.`);
  if (st.inv && Object.keys(st.inv).length) L.push(`Carrying: ${Object.entries(st.inv).map(([k, n]) => D.qtyOf(n, k)).join(', ')}.`);
  return L.join('\n');
}

// Is this "ask ..." line a question for Pete? Returns the question, or null to let the normal talk command handle it
// ("ask sal", "ask sal for a promotion", "ask pete" on its own opens Pete's usual chat).
function match(p, line) {
  const m = String(line).match(/^\s*ask\s+(.+)$/i); if (!m) return null;
  let rest = m[1].trim();
  const pm = rest.match(/^(old\s+)?pete\b[,:]?\s*(.*)$/i);
  if (pm) return pm[2].trim() || null;
  if (/^(for\s+)?(a\s+|my\s+)?(promotion|raise)\b/i.test(rest)) return null;
  const w = rest.split(/\s+/)[0].toLowerCase().replace(/[^a-z]/g, '');
  const names = new Set(); for (const [id, n] of Object.entries(D.NPCS)) { names.add(id); for (const x of n.n.toLowerCase().split(/\s+/)) names.add(x); }
  for (const r of Object.values(G.world.residents || {})) { names.add(r.first.toLowerCase()); names.add(r.last.toLowerCase()); }
  names.delete('old'); names.delete('the');
  if (names.has(w)) return null;
  if (rest.split(/\s+/).length < 2) return null;
  return rest;
}

function toHtml(text) {
  return esc(text.replace(/\*\*/g, '').replace(/^#+\s*/gm, '')).replace(/`([^`]+)`/g, (_, c) => C('w', c));
}

async function ask(p, q) {
  q = String(q || '').trim().slice(0, MAX_Q);
  if (!q) { out(p, `Ask Old Pete anything about Bootstrap: ${C('w', 'ask &lt;question&gt;')} ${C('d', '(ask how do I get promoted at Sal\'s?)')}`); return; }
  const c = getClient();
  if (!c) { out(p, `${C('w', 'Old Pete')} is asleep on his bench, hat over his eyes. ${C('d', '(Pete\'s answers aren\'t switched on on this server.)')}`); return; }
  const M = require('./map'), here = M.STREETS[p.st.room];
  if (!here || here.st !== 'main') { out(p, `${C('w', 'Old Pete')} can't hear you from here. His bench is on Main Street. ${C('d', '(ask works anywhere on Main Street; goto pete)')}`); return; }
  if (p.peteBusy) { out(p, C('d', 'Pete\'s still chewing on your last question.')); return; }
  const day = require('./world').dayNum(), st = p.st;
  if (!st.peteDay || st.peteDay.day !== day) st.peteDay = { day, n: 0, paid: 0 };
  const admin = require('../admin').isAdmin(p); // admins have no limits
  const friend = require('./rel').relTier(st, 'pete') >= 2;
  if (!admin && !friend && st.peteDay.n < PER_DAY && st.peteDay.n >= FREE + (st.peteDay.paid || 0)) {
    out(p, `${C('w', 'Old Pete')} folds his arms. "${require('./util').pick(['Throat\'s gettin\' dry, kid. Advice ain\'t free all day.', 'I\'ve told you plenty for nothin\'. A man\'s gotta eat. Or smoke.', 'Nope. Bring me somethin\' first. Coffee, a cold six-pack, tobacco if you\'re feelin\' generous.', 'Wisdom costs, kid. Cherry pipe tobacco, mostly.'])}" ${C('d', `(Pete answers ${FREE} questions a day for free. Bring him a gift on his bench on Main Street, like give coffee to pete, for more. Friends of Pete ask for free.)`)}`);
    return;
  }
  if (!admin && st.peteDay.n >= PER_DAY) { out(p, `${C('w', 'Old Pete')} waves you off. "That's enough questions for one day. Go do something with all that advice." ${C('d', `(${PER_DAY} a day; resets at midnight)`)}`); return; }
  st.peteDay.n++; p.dirty = true;
  if (stats.day !== day) Object.assign(stats, { day, asked: 0, input: 0, cached: 0, output: 0, failed: 0 });
  stats.asked++;
  out(p, C('d', `Old Pete scratches his chin and thinks it over...`));
  p.peteBusy = true;
  const hist = (st.peteLog || []).slice(-HISTORY); // the last few questions, kept in the save so a restart doesn't wipe them
  const messages = [];
  for (const h of hist) { messages.push({ role: 'user', content: h.q }); messages.push({ role: 'assistant', content: h.a }); }
  messages.push({ role: 'user', content: `Background on the player and the town, for context only (don't bring any of it up unless it matters to what they asked):\n${situation(p, q)}\n\n${p.display} says: ${q}` });
  try {
    const res = await c.messages.create({
      model: MODEL,
      max_tokens: 2000,
      output_config: { effort: 'low' },
      system: [{ type: 'text', text: PERSONA }, { type: 'text', text: '# What you know about Bootstrap (your notes)\n\n' + briefing(), cache_control: { type: 'ephemeral' } }],
      messages,
    });
    const u = res.usage || {};
    stats.input += (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0); stats.cached += u.cache_read_input_tokens || 0; stats.output += u.output_tokens || 0;
    console.log(`[pete] ${p.name}: in ${u.input_tokens} (+${u.cache_read_input_tokens || 0} cached, ${u.cache_creation_input_tokens || 0} written), out ${u.output_tokens}, ${res.stop_reason}`);
    const text = res.content.filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
    if (res.stop_reason === 'refusal' || !text) { out(p, `${C('w', 'Old Pete')} squints at you. "Can't help you with that one, friend. Ask me about the town."`); return; }
    // Pete talks like a local; the actions he means come on a final DO: line, shown as a hint under his words.
    const all = text.split(/\n+/).map(s => s.trim()).filter(Boolean), doLine = all.find(l => /^DO:/i.test(l));
    const lines = all.filter(l => !/^DO:/i.test(l)).map(l => l.replace(/`([^`]+)`/g, '$1'));
    if (!lines.length) lines.push('Hmph.');
    const known = new Set([...require('./commands').VERBS, ...Object.keys(D.JOBS), ...Object.keys(D.JOB_ALIAS || {}), 'n', 's', 'e', 'w', 'out', 'ask']);
    const acts = doLine ? doLine.replace(/^DO:\s*/i, '').split(/[;,]/).map(x => x.replace(/`/g, '').trim()).filter(x => x && known.has(x.split(/\s+/)[0].toLowerCase())).slice(0, 4) : [];
    out(p, `${C('w', 'Old Pete')} says, "${toHtml(lines[0])}${lines.length === 1 ? '"' : ''}`);
    lines.slice(1).forEach((l, i) => out(p, `  ${toHtml(l)}${i === lines.length - 2 ? '"' : ''}`));
    if (acts.length) out(p, C('d', '  (try: ') + acts.map(a => C('w', esc(a))).join(C('d', ' · ')) + C('d', ')'));
    st.peteLog = [...hist, { q, a: text.slice(0, 800) }].slice(-HISTORY); p.dirty = true;
  } catch (e) {
    stats.failed++; st.peteDay.n = Math.max(0, st.peteDay.n - 1); // a failed question doesn't count against the player
    const busy = Anthropic && (e instanceof Anthropic.RateLimitError || (e instanceof Anthropic.APIError && e.status >= 500));
    console.error('[pete] error:', e && e.status, e && e.message);
    out(p, busy ? `${C('w', 'Old Pete')} holds up a hand. "Lot of folks asking me things right now. Try me again in a minute."` : `${C('w', 'Old Pete')} has dozed off mid-sentence. ${C('d', '(Try again in a bit.)')}`);
  } finally { p.peteBusy = false; }
}

// A gift to Pete buys more questions today. extra: not the first gift today (he takes it, but it isn't worth friendship).
function tipped(p, kind, extra) {
  const st = p.st, day = require('./world').dayNum();
  if (!st.peteDay || st.peteDay.day !== day) st.peteDay = { day, n: 0, paid: 0 };
  const n = TIP[kind] || 0; st.peteDay.paid = (st.peteDay.paid || 0) + n; p.dirty = true;
  const say = t => out(p, `${C('w', 'Old Pete')} says, "${t}"`);
  if (extra) say(kind === 'hate' ? 'Motor oil? I ain\'t a pickup truck, kid.' : kind === 'love' ? 'Now you\'re talkin\'. Sit down.' : require('./util').pick(['Heh. Keep \'em comin\'.', 'Much obliged.', 'That\'ll loosen the tongue.']));
  if (n && require('./rel').relTier(st, 'pete') < 2) out(p, C('d', `  (That buys ${n} more question${n > 1 ? 's' : ''} from Pete today: ask <question>)`.replace('<', '&lt;').replace('>', '&gt;')));
}
// For admins: is Pete on, how big is his briefing, and what has today cost in tokens.
function cmdAdmin(p, rest) {
  const on = !!process.env.ANTHROPIC_API_KEY, b = briefing();
  if ((rest[0] || '').toLowerCase() === 'briefing') { out(p, C('C', 'Old Pete\'s briefing') + C('d', ` (${b.length.toLocaleString()} characters, built from the game at startup)`)); for (const l of b.split('\n').slice(0, 400)) out(p, '  ' + esc(l)); return; }
  out(p, `${C('C', 'Old Pete')}  ${on ? C('G', 'on') : C('y', 'off (set ANTHROPIC_API_KEY on the server)')}, model ${MODEL} at low effort. ${FREE} free questions a day, more for gifts, free for his friends, never more than ${PER_DAY} (admins: no limit).`);
  out(p, `  Briefing: about ${Math.round(b.length / 4).toLocaleString()} tokens, rebuilt from the game every time the server starts. ${C('d', '(admin pete briefing shows it)')}`);
  const cost = stats.input / 1e6 * .10 + stats.cached / 1e6 * .01 + stats.output / 1e6 * .50;
  out(p, `  Today: ${stats.asked} questions${stats.failed ? `, ${stats.failed} failed` : ''}; ${stats.input.toLocaleString()} input, ${stats.cached.toLocaleString()} cached, ${stats.output.toLocaleString()} output tokens (roughly ${money(cost)}). ${C('d', '(since the last restart)')}`);
}

module.exports = { ask, match, briefing, situation, cmdAdmin, tipped, PER_DAY, FREE };
void now;
