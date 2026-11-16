// More ways to get close to the town's NPCs, besides talking:
//  - gifts: one a day each (give <item> to <name>). Everyone loves one thing, likes a few, and hates one.
//  - favors: each NPC asks for a hand once a day ("Need a hand with anything?"). Bring what they asked for.
//  - work: bosses warm up to people who show up (+1 every 5 shifts at their place, up to 3 a day).
const { now, out } = require('./state');
const { esc, C, pick, money, norm, plural } = require('./util');
const D = require('./data');
const { relOf, addF } = require('./rel');

const DAY = 86400, day = () => Math.floor(now() / DAY);
const GIFT = { love: 8, like: 4, meh: 1, hate: -3 }, FAVOR_F = 10, WORK_EVERY = 5, WORK_MAX = 3;

const TASTES = {
  sal: { love: ['motor oil'], like: ['coffee', 'donuts', 'tobacco'], hate: ['flowers'],
    hint: 'Me? Give me a quart of good synthetic and a quiet afternoon. And coffee. Always coffee.',
    say: { love: 'Full synthetic? You shouldn\'t have. No, really, this stuff\'s expensive.', like: 'Huh. Thanks, kid.', meh: 'Uh. Okay. Thanks, I guess.', hate: 'Flowers. For me. In a garage. ...I\'ll put \'em by the register.' } },
  rosie: { love: ['flowers'], like: ['trout', 'coffee', 'crossword'], hate: ['pie'],
    hint: 'Nobody\'s brought me flowers since 1994, sugar. And a fresh trout never goes to waste in my kitchen.',
    say: { love: 'Oh, would you look at these. I\'m putting them on the counter where everybody can see.', like: 'Well, aren\'t you sweet.', meh: 'Thank you, hon.', hate: 'A store-bought pie. In MY diner. I\'ll pretend I didn\'t see that.' } },
  pete: { love: ['tobacco'], like: ['crossword', 'coffee', 'donuts'], hate: ['motor oil'],
    hint: 'Cherry pipe tobacco. Haven\'t had any since Mabel\'s husband passed. He used to sneak me a pouch.',
    say: { love: 'Cherry. Now that takes me back. You\'re all right, you know that?', like: 'Well, I\'ll be. Thank you kindly.', meh: 'That\'s... thoughtful. I suppose.', hate: 'Motor oil? What am I supposed to do with motor oil? Drink it?' } },
  hattie: { love: ['pie'], like: ['flowers', 'donuts', 'coffee'], hate: ['tobacco'],
    hint: 'Pie. Any pie. I tell the council meetings are about the budget, but they\'re about pie.',
    say: { love: 'PIE! This is the nicest thing anyone\'s done for this office all year!', like: 'How thoughtful! Bootstrap\'s people are its greatest resource.', meh: 'Thank you! I\'ll find a place for it.', hate: 'Tobacco? This is a smoke-free government building, I\'ll have you know.' } },
  mabel: { love: ['crossword'], like: ['flowers', 'trout', 'coffee'], hate: ['donuts'],
    hint: 'Crosswords. In pen. My husband and I did one every night for forty years.',
    say: { love: 'Oh. The hard ones, too. You\'ve been paying attention.', like: 'That\'s very kind of you.', meh: 'Thank you, dear.', hate: 'Donuts. I sold you those. I know what\'s in them.' } },
  dale: { love: ['donuts'], like: ['coffee', 'crossword', 'pie'], hate: ['flowers'],
    hint: 'Donuts. Glazed. The night shift is long and the ice machine doesn\'t make ice.',
    say: { love: 'Glazed? Oh, you beautiful person.', like: 'Hey, thanks. Seriously.', meh: 'Oh. Cool. Thanks.', hate: 'I\'m allergic to those. I\'m going to sneeze on the guest book now.' } },
};

// What each person might ask for, one at a time. reward is cash on top of the friendship.
const FAVORS = {
  sal: [{ item: 'lumber', n: 5, ask: 'Fence out back blew down again. Bring me 5 boards of lumber?' },
    { item: 'trout', n: 1, ask: 'There\'s a stray cat that lives under the lift. She likes trout. Don\'t tell anybody.' },
    { item: 'shingles', n: 2, ask: 'Garage roof leaks right over the good toolbox. Two bundles of shingles would do it.' }],
  rosie: [{ item: 'trout', n: 2, ask: 'I\'m two trout short for the soup special. Catch me a couple?' },
    { item: 'lumber', n: 8, ask: 'Booth four\'s bench finally gave out. Eight boards of lumber and I\'ll get it fixed.' },
    { item: 'coffee', n: 3, ask: 'My coffee machine\'s on the fritz. Run over to Mabel\'s and bring back three cups?' }],
  pete: [{ item: 'crossword', n: 1, ask: 'I finished my crossword book. Mabel sells them. My knees don\'t walk that far today.' },
    { item: 'lumber', n: 3, ask: 'This bench needs a new slat or three. Bring me some lumber and I\'ll show you a trick.' },
    { item: 'trout', n: 1, ask: 'I used to catch my own supper at the creek. Bring an old man a trout?' }],
  hattie: [{ item: 'glass', n: 1, ask: 'Somebody\'s baseball went through the records room window. One pane of glass, please!' },
    { item: 'lumber', n: 10, ask: 'We\'re building a stage for the Founders\' Day picnic. Could you bring ten boards of lumber?' },
    { item: 'nails', n: 2, ask: 'The bulletin board fell off the wall again. Two boxes of nails ought to hold it forever.' }],
  mabel: [{ item: 'lumber', n: 8, ask: 'The mill\'s delivery is late again. Chop me eight boards and I\'ll pay above the usual.' },
    { item: 'trout', n: 1, ask: 'I haven\'t had fresh trout since my husband passed. He always caught one on Sundays.' },
    { item: 'flowers', n: 1, ask: 'Would you put flowers on my husband\'s grave behind the church? I\'ll pay you back.' }],
  dale: [{ item: 'glass', n: 1, ask: 'Room six has a cracked window. Again. I need one pane of glass.' },
    { item: 'shingles', n: 1, ask: 'The motel sign keeps losing shingles off the little roof. One bundle?' },
    { item: 'coffee', n: 2, ask: 'Double shift tonight. Bring me two coffees and you\'re my favorite person.' }],
};
const value = item => D.GOODS[item] ? (D.GOODS[item].p || 4) : 4;
const reward = f => Math.round(value(f.item) * f.n * 1.2 + 5);
const qty = (n, item) => item === 'trout' ? `${n} trout` : `${plural(n, D.GOODS[item].unit)} of ${item}`;
const say = (p, id, text) => out(p, `${C('w', D.NPCS[id].n)} says, "${esc(text)}"`);

// Today's favor for this person: the one you agreed to, or a fresh pick (changes each day).
function todaysFavor(st, id) {
  const r = relOf(st, id), list = FAVORS[id];
  if (!list) return null;
  if (r.fd === day()) return null; // already helped today
  if (r.fav && r.fav.day === day()) return { f: list[r.fav.i], accepted: r.fav.ok };
  const i = (day() + id.length + Object.keys(st.rel).length) % list.length;
  r.fav = { i, day: day(), ok: false };
  return { f: list[i], accepted: false };
}

// Extra lines for a talk menu: ask for a favor, or ask what they like.
function options(p, id, back) {
  const opts = [];
  if (FAVORS[id]) opts.push(['Need a hand with anything?', () => {
    const t = todaysFavor(p.st, id);
    if (!t) { say(p, id, pick(['You already helped me out today. Go on, get out of here.', 'Nothing today. You\'ve done plenty.'])); return back && back(); }
    say(p, id, t.f.ask);
    relOf(p.st, id).fav.ok = true; p.dirty = true;
    out(p, C('d', `  Favor: bring ${qty(t.f.n, t.f.item)} today, then give ${t.f.item} to ${id}. (you have ${p.st.inv[t.f.item] || 0})`));
  }]);
  if (TASTES[id]) opts.push(['What do you like?', () => { say(p, id, TASTES[id].hint); if (back) back(); }]);
  return opts;
}

// give <item> to <npc>. Returns false if no NPC is named (so give can fall back to handing a player cash).
function cmdGive(p, args) {
  const words = norm(args.replace(/\bto\b/gi, ' ')).split(' ').filter(Boolean);
  const named = Object.keys(D.NPCS).find(id => words.some(w => w === id || (w.length > 2 && norm(D.NPCS[id].n).split(' ').includes(w))));
  if (!named) return false;
  const id = named, n = D.NPCS[id];
  if (n.room !== p.st.room) { out(p, `${n.n} isn't here.`); return true; }
  const rest = words.filter(w => w !== id && !norm(n.n).split(' ').includes(w));
  let q = 1; if (/^\d+$/.test(rest[0] || '')) q = Math.max(1, Math.min(99, parseInt(rest.shift(), 10)));
  const w = rest.join(' ');
  const item = Object.keys(D.GOODS).find(k => k === w || k === w.replace(/s$/, '') || (w && k.startsWith(w)));
  if (!item) { out(p, `Give ${n.n} what? ${C('d', '(something from your backpack: give coffee to ' + id + ')')}`); return true; }
  const have = p.st.inv[item] || 0, st = p.st, r = relOf(st, id);
  // A favor they asked for today?
  const t = r.fav && r.fav.day === day() && r.fav.ok && r.fd !== day() ? FAVORS[id][r.fav.i] : null;
  if (t && t.item === item) {
    if (have < t.n) { out(p, C('y', `${n.n} asked for ${qty(t.n, item)}. You have ${have}.`)); return true; }
    st.inv[item] -= t.n; if (!st.inv[item]) delete st.inv[item];
    r.fd = day(); r.fav = null;
    const cash = reward(t); st.cash += cash; st.stats.earned += cash;
    say(p, id, pick(['You came through. I won\'t forget it.', 'Well, look at that. Thank you.', 'You\'re a lifesaver.']));
    out(p, C('G', `Favor done. +${money(cash)}`));
    addF(p, id, FAVOR_F); p.dirty = true;
    return true;
  }
  if (have < 1) { out(p, `You don't have any ${item}.`); return true; }
  if (!D.GOODS[item].gift && !(t && t.item === item)) {
    out(p, `${n.n} looks at the ${item}, then at you. "What am I supposed to do with that?" ${C('d', '(gifts: coffee, crossword, donuts, flowers, pie, tobacco, motor oil, trout; or ask "Need a hand with anything?")')}`);
    return true;
  }
  if (r.g === day()) { say(p, id, 'You already brought me something today. Save it for tomorrow.'); return true; }
  st.inv[item]--; if (!st.inv[item]) delete st.inv[item];
  const T = TASTES[id], kind = T.love.includes(item) ? 'love' : T.like.includes(item) ? 'like' : T.hate.includes(item) ? 'hate' : 'meh';
  r.g = day(); p.dirty = true;
  out(p, `You give ${n.n} ${D.GOODS[item].unit === 'pie' ? 'a pie' : `the ${item}`}.`);
  say(p, id, T.say[kind]);
  addF(p, id, GIFT[kind]);
  if (kind === 'love') { out(p, C('G', `${n.n} loves it.`)); require('./goals').flag(p, 'loved'); } else if (kind === 'hate') out(p, C('R', `${n.n} did not want that.`));
  return true;
}

// Bosses notice who shows up: +1 friendship every 5 shifts at their place, up to 3 a day.
function workBonus(p, id) {
  const r = relOf(p.st, id);
  r.ws = (r.ws || 0) + 1;
  if (r.ws % WORK_EVERY) return;
  if (r.wd !== day()) { r.wd = day(); r.wn = 0; }
  if (r.wn >= WORK_MAX) return;
  r.wn++; addF(p, id, 1);
  out(p, C('d', `${D.NPCS[id].n} noticed how hard you've been working. (+friendship)`));
}

// One-line status for the friends list: whether you've given a gift or done a favor today.
function todayTag(st, id) {
  const r = st.rel[id] || {}, bits = [];
  bits.push(r.g === day() ? C('G', 'gift ✓') : C('d', 'gift –'));
  if (FAVORS[id]) bits.push(r.fd === day() ? C('G', 'favor ✓') : r.fav && r.fav.day === day() && r.fav.ok ? C('y', `favor: ${r.fav ? FAVORS[id][r.fav.i].n + ' ' + FAVORS[id][r.fav.i].item : ''}`) : C('d', 'favor –'));
  return bits.join('  ');
}

module.exports = { TASTES, FAVORS, options, cmdGive, workBonus, todayTag };
