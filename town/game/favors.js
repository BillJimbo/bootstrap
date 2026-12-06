// More ways to get close to the town's NPCs, besides talking:
//  - gifts: one a day each (give <item> to <name>). Everyone loves a couple of things, likes some, and hates one.
//    Some are bought, but the best ones are found (foraging, fishing) or made at home (carving, smoking, baking).
//  - favors: each NPC asks for a hand once a day ("Need a hand with anything?"): bring them something,
//    carry something to someone else, or stay and help for a while.
//  - work: bosses warm up to people who show up (+1 every 5 shifts at their place, up to 3 a day).
const { G, now, out } = require('./state');
const { esc, C, pick, money, norm, plural, fmtT } = require('./util');
const D = require('./data');
const M = require('./map');
const { relOf, addF } = require('./rel');

const day = () => require('./world').dayNum(); // the town's calendar day: resets at midnight in the town's timezone
const GIFT = { love: 8, like: 4, meh: 1, hate: -3 }, FAVOR_F = 10, WORK_EVERY = 5, WORK_MAX = 3;

const TASTES = {
  sal: { love: ['motor oil', 'old lure'], like: ['coffee', 'donuts', 'tobacco', 'smoked trout', 'six-pack'], hate: ['flowers', 'wildflowers'],
    hint: 'Me? A quart of good synthetic and a quiet afternoon. I used to collect old fishing lures, too, before the creek ate them all.',
    say: { love: 'Now that\'s a gift. You know me better than I thought.', like: 'Huh. Thanks, kid.', meh: 'Uh. Okay. Thanks, I guess.', hate: 'Flowers. For me. In a garage. ...I\'ll put \'em by the register.' } },
  rosie: { love: ['flowers', 'wildflowers', 'morels'], like: ['trout', 'crossword', 'blackberries', 'carved bird'], hate: ['tobacco'],
    hint: 'Nobody\'s brought me flowers since 1994, sugar. And if you ever find morels under the burned pines, I\'ll put them on the special.',
    say: { love: 'Oh, would you look at these. I\'m putting them right on the counter.', like: 'Well, aren\'t you sweet.', meh: 'Thank you, hon.', hate: 'Tobacco? Not in my diner, sugar. I\'ll hold onto it for Pete.' } },
  pete: { love: ['tobacco', 'arrowhead', 'carved bird'], like: ['crossword', 'coffee', 'donuts', 'cannery bottle', 'smoked trout', 'six-pack'], hate: ['motor oil'],
    hint: 'Cherry pipe tobacco, mostly. I collect arrowheads, too. Found my first one in the creek when I was eight. And I\'ve always wanted one of those little carved birds, but my hands shake too much to whittle anymore.',
    say: { love: 'Well, I\'ll be. You\'re all right, you know that?', like: 'Thank you kindly.', meh: 'That\'s... thoughtful. I suppose.', hate: 'Motor oil? What am I supposed to do with motor oil? Drink it?' } },
  hattie: { love: ['pie', 'berry pie'], like: ['flowers', 'wildflowers', 'donuts', 'coffee', 'blackberries', 'cannery bottle'], hate: ['tobacco', 'six-pack'],
    hint: 'Pie. Any pie. Homemade, if you\'re trying to get elected to something.',
    say: { love: 'PIE! This is the nicest thing anyone\'s done for this office all year!', like: 'How thoughtful! Bootstrap\'s people are its greatest resource.', meh: 'Thank you! I\'ll find a place for it.', hate: 'In a government building? Take that out of here before the council sees.' } },
  mabel: { love: ['crossword', 'cannery bottle'], like: ['flowers', 'wildflowers', 'trout', 'carved bird', 'arrowhead'], hate: ['donuts'],
    hint: 'Crosswords, in pen. And the old cannery bottles that wash up in the creek. My husband worked the line there.',
    say: { love: 'Oh. You\'ve been paying attention.', like: 'That\'s very kind of you.', meh: 'Thank you, dear.', hate: 'Rosie\'s donuts? I\'m watching my figure, dear.' } },
  doris: { love: ['crossword', 'berry pie'], like: ['coffee', 'flowers', 'wildflowers', 'carved bird', 'cannery bottle'], hate: ['trout'],
    hint: 'A crossword between customers keeps me sharp. And a homemade pie, hon. Store-bought doesn\'t count.',
    say: { love: 'Well, now. Thirty-one years and nobody\'s done that.', like: 'Aren\'t you thoughtful.', meh: 'Thank you, hon. I\'ll put it by the register.', hate: 'A fish? In a bank? Take that outside before it gets on the deposit slips.' } },
  dale: { love: ['donuts', 'smoked trout'], like: ['coffee', 'crossword', 'pie', 'berry pie', 'blackberries', 'six-pack'], hate: ['flowers', 'wildflowers'],
    hint: 'Donuts. Glazed. Or smoked trout, if anybody in this town ever learns to smoke trout.',
    say: { love: 'Oh, you beautiful person.', like: 'Hey, thanks. Seriously.', meh: 'Oh. Cool. Thanks.', hate: 'I\'m allergic to those. I\'m going to sneeze on the guest book now.' } },
};

// What each person might ask, one a day. Three kinds:
//   item:    bring { item, n }
//   deliver: carry { thing } to { to } (an NPC id, or 'resident' for a townsperson)
//   stay:    help out for { secs } where they are
const FAVORS = {
  sal: [{ item: 'lumber', n: 5, ask: 'Fence out back blew down again. Bring me 5 boards?' },
    { item: 'trout', n: 1, ask: 'There\'s a stray cat that lives under the lift. She likes trout. Don\'t tell anybody.' },
    { task: 'stay', secs: 1200, ing: 'minding the pumps while Sal tows a truck', ask: 'Logging truck\'s in the ditch on Route 9. Mind the pumps for twenty minutes while I tow it?' }],
  rosie: [{ item: 'trout', n: 2, ask: 'I\'m two trout short for the soup special. Catch me a couple?' },
    { item: 'blackberries', n: 4, ask: 'Blackberry cobbler day, and I\'m out of berries. Four handfuls from the creek?' },
    { task: 'deliver', thing: 'lunch', to: 'pete', ask: 'Pete won\'t come in for lunch, stubborn old goat. Take him this sack on Main Street?' },
    { task: 'stay', secs: 1800, clean: true, ing: 'covering the breakfast rush', ask: 'My cook called in sick and the rush is coming. Cover the counter for half an hour?' }],
  pete: [{ item: 'crossword', n: 1, ask: 'I finished my crossword book. Mabel sells them. My knees don\'t walk that far today.' },
    { item: 'lumber', n: 3, ask: 'This bench needs a new slat or three. Bring me some boards and I\'ll show you a trick.' },
    { task: 'stay', secs: 600, ing: 'listening to Pete\'s story about the cannery fire', ask: 'Sit a spell? I\'ll tell you about the night the cannery burned.' }],
  hattie: [{ item: 'glass', n: 1, ask: 'Somebody\'s baseball went through the records room window. One pane of glass, please!' },
    { item: 'lumber', n: 10, ask: 'We\'re building a stage for the Founders\' Day picnic. Could you bring ten boards?' },
    { task: 'deliver', thing: 'letter', to: 'dale', ask: 'Run this letter over to Dale at the motel? It\'s about his business license. Don\'t read it.' }],
  mabel: [{ item: 'lumber', n: 8, ask: 'The mill\'s delivery is late again. Saw me eight boards and I\'ll pay above the usual.' },
    { item: 'wildflowers', n: 1, ask: 'Would you pick some wildflowers for my husband\'s grave behind the church? The creek has the nicest ones.' },
    { task: 'deliver', thing: 'package', to: 'resident', ask: 'Somebody new in town ordered this. Would you carry it over to them?' }],
  doris: [{ item: 'coffee', n: 1, ask: 'I can\'t leave the window, hon. Would you bring me a coffee from Rosie\'s?' },
    { task: 'deliver', thing: 'letter', to: 'hattie', ask: 'The treasury statement has to get to the mayor today. Walk it next door for me?' },
    { task: 'stay', secs: 900, ing: 'rolling coins in the back room for Doris', ask: 'Somebody paid off a loan in quarters. All of it. Help me roll them for fifteen minutes?' }],
  dale: [{ item: 'glass', n: 1, ask: 'Room six has a cracked window. Again. I need one pane of glass.' },
    { item: 'coffee', n: 2, ask: 'Double shift tonight. Bring me two of Rosie\'s coffees and you\'re my favorite person.' },
    { task: 'stay', secs: 3600, ing: 'watching the motel desk while Dale naps', ask: 'Watch the desk for an hour while I nap? Nobody ever comes. Probably.' }],
};
const value = item => D.GOODS[item] ? (D.GOODS[item].p || 4) : 4;
const reward = f => f.task === 'stay' ? Math.round(f.secs / 60 * .6 + 5) : f.task === 'deliver' ? 12 : Math.round(value(f.item) * f.n * 1.2 + 5);
const qty = (n, item) => D.qtyOf(n, item); void plural;
const say = (p, id, text) => out(p, `${C('w', D.NPCS[id].n)} says, "${esc(text)}"`);
const thanks = () => pick(['You came through. I won\'t forget it.', 'Well, look at that. Thank you.', 'You\'re a lifesaver.']);
const findItem = w => { w = D.itemKey(w); if (/^(beers?|six ?packs?|sixpacks?)$/.test(w)) return 'six-pack'; const K = Object.keys(D.GOODS); return K.find(k => k === w || norm(k) === w || k === w.replace(/s$/, '') || norm(k) === w.replace(/s$/, '')) || (w && (K.find(k => k.startsWith(w)) || K.find(k => k.includes(w)))) || null; };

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
function complete(p, id, f, extra) {
  const st = p.st, r = relOf(st, id);
  r.fd = day(); r.fav = null;
  const cash = reward(f); st.cash += cash; st.stats.earned += cash; p.dirty = true;
  out(p, C('G', `Favor for ${D.NPCS[id].n} done. +${money(cash)}`) + (extra || ''));
  addF(p, id, FAVOR_F);
}

// Someone to deliver Mabel's package to: a townsperson you can actually reach (not inside a private home).
function pickResident() {
  const H = require('./people'), res = Object.values(G.world.residents || {});
  const ok = res.filter(r => { const w = H.where(r), l = G.world.lots[w]; return w === 'motel' || (l && l.building && D.BLUEPRINTS[l.building.bp].kind === 'business'); });
  return ok.length ? pick(ok) : null;
}
const recipientName = e => e.to.startsWith('r:') ? e.toName : D.NPCS[e.to].n;
const recipientWhere = e => { if (!e.to.startsWith('r:')) return M.roomName(D.NPCS[e.to].room); const r = G.world.residents[e.to.slice(2)]; return r ? M.roomName(require('./people').where(r)) : 'nowhere (they left town)'; };

// Extra lines for a talk menu: ask for a favor, or ask what they like.
function options(p, id, back) {
  const opts = [];
  if (FAVORS[id]) opts.push(['Need a hand with anything?', () => {
    const st = p.st, e = st.errand;
    if (e && e.from === id) { say(p, id, `Did you get that ${e.thing} to ${recipientName(e)} yet? Last I heard they were at ${recipientWhere(e)}.`); return; }
    if (st.helping && st.helping.id === id) { say(p, id, st.act === 'helpout' ? 'You\'re already helping me. I appreciate it.' : 'You still owe me that help. Type helpout when you\'re ready.'); return; }
    const t = todaysFavor(st, id);
    if (!t) { say(p, id, pick(['You already helped me out today. Go on, get out of here.', 'Nothing today. You\'ve done plenty.'])); return back && back(); }
    const f = t.f, r = relOf(st, id);
    if (!f.task) {
      say(p, id, f.ask); r.fav.ok = true; p.dirty = true;
      out(p, C('d', `  Favor: bring ${qty(f.n, f.item)} today, then give ${f.item} to ${id}. (you have ${st.inv[f.item] || 0})`));
      return;
    }
    if (f.task === 'deliver') {
      if (e) { say(p, id, f.ask); out(p, C('y', `  You're still carrying ${e.thing} for ${D.NPCS[e.from].n}. Deliver that first.`)); return; }
      let to = f.to, toName = null, ask = f.ask;
      if (to === 'resident') { const res = pickResident(); if (res) { to = 'r:' + res.id; toName = `${res.first} ${res.last}`; ask = ask.replace('Somebody new in town', toName); } else { to = 'rosie'; ask = 'Rosie ordered this for the diner. Would you carry it over to her?'; } }
      say(p, id, ask);
      st.errand = { from: id, to, toName, thing: f.thing, day: day() };
      st.inv[f.thing] = (st.inv[f.thing] || 0) + 1; r.fav.ok = true; p.dirty = true;
      const e2 = st.errand;
      out(p, C('d', `  ${D.NPCS[id].n} hands you the ${f.thing}. Take it to ${recipientName(e2)} (${recipientWhere(e2)}), then give ${f.thing} to ${toName ? toName.split(' ')[0].toLowerCase() : to}.`));
      return;
    }
    // stay and help
    say(p, id, f.ask);
    require('./careers').menu(p, [
      [`Sure, I'll do it. (${fmtT(f.secs)})`, () => {
        if (f.clean && !require('./player').isClean(st)) { say(p, id, 'Not smelling like that, hon. Shower first and come back.'); return; }
        st.helping = { id, secs: f.secs, ing: f.ing, clean: !!f.clean, i: r.fav.i }; r.fav.ok = true;
        st.act = 'helpout'; st.prog = 0; p.dirty = true;
        out(p, C('G', `You start ${f.ing}.`) + C('d', ` (${fmtT(f.secs)}; it keeps going if you close the page, but leaving stops it)`));
      }],
      ['Maybe later.', () => say(p, id, 'Suit yourself.')],
    ]);
  }]);
  // Conversation built from what's going on in town (chat.js).
  const CH = require('./chat'), talk = lines => { say(p, id, lines.join(' ')); if (back) back(); };
  if (['rosie', 'mabel', 'sal', 'dale'].includes(id)) opts.push(['How\'s business?', () => talk(CH.business(p, id))]);
  if (id === 'doris') { // the teller: banking from the conversation
    const run = c => () => require('./commands').run(p, c);
    opts.push(['How\'s my account?', run('bank')]); opts.push(['What are your rates?', run('rates')]);
  }
  if (id === 'hattie') { opts.push(['What\'s going on in town?', () => talk(CH.townNews())]); opts.push(['How\'s the economy?', () => talk(CH.economy())]); }
  if (id === 'pete') { opts.push(['What should I do next?', () => talk([CH.next(p)])]); opts.push(['Got any tips?', () => talk([CH.tip()])]); }
  if (TASTES[id]) opts.push(['What do you like?', () => { say(p, id, TASTES[id].hint); if (back) back(); }]);
  return opts;
}

// The help-out shift finished (called from the job loop).
function finishHelp(p) {
  const st = p.st, h = st.helping; st.helping = null; st.act = null; st.prog = 0; p.dirty = true;
  if (!h) return;
  const f = FAVORS[h.id][h.i] || { task: 'stay', secs: h.secs };
  out(p, `You finish ${h.ing}.`);
  say(p, h.id, thanks());
  complete(p, h.id, f);
}

// Hand over a delivery. Returns true if this give was about the errand.
function deliver(p, words) {
  const st = p.st, e = st.errand;
  if (!e || !words.includes(e.thing) || !(st.inv[e.thing] > 0)) return false;
  const rest = words.filter(w => w !== e.thing && w !== 'the' && w !== 'a');
  let hit = null;
  if (e.to.startsWith('r:')) {
    const r = G.world.residents[e.to.slice(2)];
    if (!r) { out(p, `${e.toName} has left town. ${D.NPCS[e.from].n} will want the ${e.thing} back.`); delete st.inv[e.thing]; st.errand = null; return true; }
    const H = require('./people');
    if (rest.some(w => w === r.first.toLowerCase() || w === r.last.toLowerCase())) hit = H.where(r) === st.room ? 'yes' : 'away';
  } else {
    const n = D.NPCS[e.to];
    if (rest.some(w => w === e.to || norm(n.n).split(' ').includes(w))) hit = n.room === st.room ? 'yes' : 'away';
  }
  if (!hit) { out(p, `That ${e.thing} is for ${recipientName(e)} (${recipientWhere(e)}).`); return true; }
  if (hit === 'away') { out(p, `${recipientName(e)} isn't here. Last seen at ${recipientWhere(e)}.`); return true; }
  st.inv[e.thing]--; if (!st.inv[e.thing]) delete st.inv[e.thing];
  st.errand = null;
  const lines = { letter: 'reads the letter and groans. "Business license renewal. Again."', package: 'tears the paper open. "Finally! I\'ve been waiting on this."', lunch: 'peeks in the sack. "Rosie\'s pickles. She knows me too well."' };
  out(p, `${esc(recipientName(e))} ${lines[e.thing] || 'takes it. "Thanks."'}`);
  if (!e.to.startsWith('r:')) addF(p, e.to, 2); // they appreciate it too
  const f = FAVORS[e.from].find(x => x.thing === e.thing) || { task: 'deliver' };
  complete(p, e.from, f, C('d', `  (${D.NPCS[e.from].n} will hear about it.)`));
  return true;
}

// give <item> to <npc>. Returns false if nobody in town is named (so give can fall back to handing a player cash).
function cmdGive(p, args) {
  const words = norm(args.replace(/\bto\b/gi, ' ')).split(' ').filter(Boolean);
  if (deliver(p, words)) return true;
  const named = Object.keys(D.NPCS).find(id => words.some(w => w === id || (w.length > 2 && norm(D.NPCS[id].n).split(' ').includes(w))));
  if (!named) return false;
  const id = named, n = D.NPCS[id];
  if (n.room !== p.st.room) { out(p, `${n.n} isn't here.`); return true; }
  const rest = words.filter(w => w !== id && !norm(n.n).split(' ').includes(w));
  if (/^\d+$/.test(rest[0] || '')) rest.shift();
  const item = findItem(rest.join(' '));
  if (!item) { out(p, `Give ${n.n} what? ${C('d', '(something from your backpack: give coffee to ' + id + ')')}`); return true; }
  const have = p.st.inv[item] || 0, st = p.st, r = relOf(st, id);
  // A favor they asked for today?
  const fav = r.fav && r.fav.day === day() && r.fav.ok && r.fd !== day() ? FAVORS[id][r.fav.i] : null;
  if (fav && !fav.task && fav.item === item) {
    if (have < fav.n) { out(p, C('y', `${n.n} asked for ${qty(fav.n, item)}. You have ${have}.`)); return true; }
    st.inv[item] -= fav.n; if (!st.inv[item]) delete st.inv[item];
    say(p, id, thanks());
    complete(p, id, fav);
    return true;
  }
  if (have < 1) { out(p, `You don't have any ${D.itemName(item)}.`); return true; }
  if (D.GOODS[item].task) { out(p, `That ${item} isn't yours to give away.`); return true; }
  if (!D.GOODS[item].gift) {
    out(p, `${n.n} looks at the ${item}, then at you. "What am I supposed to do with that?" ${C('d', '(try something they\'d like: ask "What do you like?")')}`);
    return true;
  }
  if (r.g === day() && id === 'pete') { // Pete takes as many gifts as you bring; only the first each day counts toward friendship
    const T = TASTES.pete, kind = T.love.includes(item) ? 'love' : T.like.includes(item) ? 'like' : T.hate.includes(item) ? 'hate' : 'meh';
    st.inv[item]--; if (!st.inv[item]) delete st.inv[item]; p.dirty = true;
    out(p, `You give ${n.n} ${D.GOODS[item].unit === 'pie' ? `a ${item}` : `the ${item}`}.`);
    require('./pete').tipped(p, kind, true);
    return true;
  }
  if (r.g === day()) { say(p, id, 'You already brought me something today. Save it for tomorrow.'); return true; }
  st.inv[item]--; if (!st.inv[item]) delete st.inv[item];
  const T = TASTES[id], kind = T.love.includes(item) ? 'love' : T.like.includes(item) ? 'like' : T.hate.includes(item) ? 'hate' : 'meh';
  r.g = day(); p.dirty = true;
  out(p, `You give ${n.n} ${D.GOODS[item].unit === 'pie' ? `a ${item}` : `the ${item}`}.`);
  say(p, id, T.say[kind]);
  addF(p, id, GIFT[kind]);
  if (kind === 'love') { out(p, C('G', `${n.n} loves it.`)); require('./goals').flag(p, 'loved'); } else if (kind === 'hate') out(p, C('R', `${n.n} did not want that.`));
  if (id === 'pete') require('./pete').tipped(p, kind, false);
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
  if (!FAVORS[id]) return bits.join('  ');
  const f = r.fav && r.fav.day === day() && r.fav.ok ? FAVORS[id][r.fav.i] : null;
  if (r.fd === day()) bits.push(C('G', 'favor ✓'));
  else if (st.errand && st.errand.from === id) bits.push(C('y', `favor: deliver ${st.errand.thing} to ${esc(recipientName(st.errand))}`));
  else if (st.helping && st.helping.id === id) bits.push(C('y', 'favor: helping now'));
  else if (f && !f.task) bits.push(C('y', `favor: ${f.n} ${f.item}`));
  else if (f && f.task === 'stay') bits.push(C('y', 'favor: they asked you to help out'));
  else bits.push(C('d', 'favor –'));
  return bits.join('  ');
}

module.exports = { TASTES, FAVORS, options, cmdGive, workBonus, todayTag, finishHelp };
