// Small helpers shared by every part of the game.
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const C = (c, t) => `<span class="${c}">${t}</span>`;
const pick = a => a[Math.floor(Math.random() * a.length)];
const rf = (a, b) => a + Math.random() * (b - a);
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, '').replace(/\s+/g, ' ').trim();
const lt = s => String(s).replace(/</g, '&lt;').replace(/>/g, '&gt;'); // for help text with <placeholders>

function money(n) {
  n = Number(n) || 0;
  const a = Math.abs(n);
  let s;
  if (a >= 1e9) s = (a / 1e9).toFixed(2) + 'B';
  else if (a >= 1e6) s = (a / 1e6).toFixed(2) + 'M';
  else if (a >= 1e4) s = Math.round(a).toLocaleString('en-US');
  else s = a.toFixed(2);
  return (n < 0 ? '-$' : '$') + s;
}
const $$ = n => C('Y', money(n));

function fmtT(sec) {
  sec = Math.max(0, Math.round(sec));
  const d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${s}s`;
  return `${s}s`;
}
function bar(p, w = 10) { const f = Math.round(Math.max(0, Math.min(1, p)) * w); return '#'.repeat(f) + '-'.repeat(w - f); }
const plWord = w => /(s|x|z|ch|sh)$/.test(w) ? w + 'es' : /[^aeiou]y$/.test(w) ? w.slice(0, -1) + 'ies' : w + 's';
const plural = (n, word, many) => `${n} ${n === 1 ? word : (many || plWord(word))}`;
// "teaches at the high school" -> "teach at the high school" (for "They ..." and "I ...")
const plainVerb = s => String(s).replace(/^(\w+)/, v => v === 'does' ? 'do' : v === 'has' ? 'have' : /(ch|sh|ss|x)es$/.test(v) ? v.slice(0, -2) : v.replace(/s$/, ''));

// Highlighted command text. (It was clickable in a UI prototype; now it's just colored, for the classic terminal look.)
const A = (cmd, label, cls = 'w') => `<span class="${cls}">${label}</span>`;
module.exports = { A, esc, C, pick, rf, rnd, cap, norm, lt, money, $$, fmtT, bar, plural, plWord, plainVerb };
