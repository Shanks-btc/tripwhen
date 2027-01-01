'use strict';
// A thief that waits for one password or one day must compare what it sees with what it waits for. So every comparison in
// the package's code goes through here. When one side came from an answer we gave, the other side says which answer would
// have gone the other way, and the explorer goes back to the frozen moment of that question and gives that answer.
// (Testers know this as concolic execution. Here each new input starts from a live copy, not from the beginning.)
module.exports = function reveal({ known, record, caller, RealDate, acorn, later = (f) => f() }) {
  const str = String, has = (o, k) => Object.prototype.hasOwnProperty.call(o, k), DAY = 864e5, real = { ...['getTime', 'getFullYear', 'getMonth', 'getDate', 'getDay', 'getHours', 'getMinutes', 'getUTCFullYear', 'getUTCMonth', 'getUTCDate', 'getUTCDay', 'getUTCHours', 'getUTCMinutes', 'toISOString', 'toDateString', 'toString', 'toUTCString', 'toLocaleDateString', 'toLocaleString', 'toJSON'].reduce((o, k) => ({ ...o, [k]: RealDate.prototype[k] }), {}) };
  const reads = []; let count = 0, said = 0, shiftNow = () => 0;      // the last answers the package was given, newest last
  const saw = (key) => { count++; if (reads.length > 63) reads.shift(); reads.push(key); if (key !== 'date' && key !== 'random') heat(key); };
  const stamps = [], parts = []; let rendered = new Map(), drawn = 0;    // the last times it was told, and what it took from them
  const told = (t) => { saw('date'); if (stamps.at(-1) !== t) { if (stamps.length > 15) stamps.shift(); stamps.push(t); } return t; };
  const near = (t) => stamps.includes(t);
  const once = new Set();
  function say(key, value, op, other, where) {
    const id = key + '\0' + value; if (once.has(id) || said >= 40) return; once.add(id);
    const at = where ?? caller(); if (!at) return; said++;
    record('reveal', { key, value, saw: `${op} ${JSON.stringify(other)}`.slice(0, 200) }, at);
  }

  // ---- what an operator says of two values ----
  const test = (op, a, b) => { switch (op) {
    case '===': return a === b; case '!==': return a !== b; case '==': return a == b; case '!=': return a != b;
    case '<': return a < b; case '>': return a > b; case '<=': return a <= b; case '>=': return a >= b;
    case 'startsWith': return str(a).startsWith(b); case 'endsWith': return str(a).endsWith(b); case 'includes': case 'indexOf': return str(a).includes(b);
    case 'match': b.lastIndex = 0; { const r = b.test(str(a)); b.lastIndex = 0; return r; } case 'oneOf': return b.includes(a); } };
  const flip = { '<': '>', '>': '<', '<=': '>=', '>=': '<=' };

  // ---- dates: which day makes this comparison go the other way? ----
  const two = (n) => str(n).padStart(2, '0'), D = (t) => new RealDate(t), call = (k) => (t) => real[k].call(D(t));
  const numbers = { time: (t) => t, seconds: (t) => Math.floor(t / 1000), days: (t) => Math.floor(t / DAY) };
  for (const k of ['getFullYear', 'getMonth', 'getDate', 'getDay', 'getHours', 'getMinutes', 'getUTCFullYear', 'getUTCMonth', 'getUTCDate', 'getUTCDay', 'getUTCHours', 'getUTCMinutes']) numbers[k] = call(k);
  numbers.month = (t) => D(t).getMonth() + 1;
  const iso = call('toISOString'), hours = new Set([numbers.getHours, numbers.getUTCHours]);
  const strings = { iso, day: (t) => iso(t).slice(0, 10), month: (t) => iso(t).slice(0, 7), hour: (t) => iso(t).slice(0, 13), minute: (t) => iso(t).slice(0, 16), monthDay: (t) => iso(t).slice(5, 10), clock: (t) => iso(t).slice(11, 16), plain: (t) => iso(t).slice(0, 10).replace(/-/g, ''), plainMonth: (t) => iso(t).slice(0, 7).replace('-', ''),
    dateString: call('toDateString'), full: call('toString'), utc: call('toUTCString'), local: call('toLocaleDateString'), localAll: call('toLocaleString'), british: (t) => { const [y, m, d] = iso(t).slice(0, 10).split('-'); return `${d}/${m}/${y}`; },
    loose: (t) => { const d = D(t); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; }, looseMonthDay: (t) => { const d = D(t); return `${d.getMonth() + 1}-${d.getDate()}`; }, looseSlash: (t) => { const d = D(t); return `${d.getMonth() + 1}/${d.getDate()}`; }, year: (t) => str(D(t).getFullYear()), milli: (t) => str(t) };
  function views(s) { // every way in which this text is one of the times it was told
    const t = stamps.at(-1); if (t === undefined) return;
    for (const u of stamps) if (!rendered.has('#' + u) && drawn < 200) { drawn++; rendered.set('#' + u, 1); for (const [n, f] of Object.entries(strings)) { const k = f(u); if (!rendered.has(k)) rendered.set(k, { f, u, n }); } }
    return rendered.get(s);
  }
  const path = [];  // the date comparisons so far, and how they went: a later day must keep them as they are
  function when(f, t, op, c) {
    const went = test(op, f(t), c); let goal;
    const fits = (u, all) => { try { return test(op, f(u), c) !== went && (!all || path.every((p) => test(p.op, p.f(u), p.c) === p.went)); } catch { return false; } };
    const list = function* () {
      if (typeof c === 'number') { if (f === numbers.time) yield c + 6e4; if (f === numbers.seconds) yield c * 1000 + 6e4; if (f === numbers.days) yield (c + 1) * DAY + 6e4; }
      else if (typeof c === 'string') { const u = RealDate.parse(c); if (u) { yield u + 6e4; yield u + 36e5; } }
      if ([f, ...path.map((p) => p.f)].some((g) => hours.has(g)) && !(hours.has(f) && !path.length)) for (let h = 1; h <= 24 * 3660; h++) yield t + h * 36e5;
      for (let d = 1; d <= 3660; d++) yield t + d * DAY;
      for (let h = 1; h <= 24 * 8; h++) yield t + h * 36e5;
      for (let m = 1; m <= 24 * 60; m++) yield t + m * 6e4;
    };
    for (const all of path.length ? [true, false] : [false]) { for (const u of list()) if (u > t && u - t < 3660 * DAY && fits(u, all)) { goal = u; break; } if (goal) break; }
    path.push({ f, op, c, went }); if (path.length > 30) path.shift();
    if (goal) say('date', +((shiftNow() + (goal - t)) / DAY).toFixed(5), op, c instanceof RegExp ? str(c) : c);
  }

  // ---- text: which answer makes this comparison go the other way? ----
  const back = (s) => [...s].reverse().join(''), same = (s) => s;
  const un = (e) => (s) => { const r = Buffer.from(s, e), t = r.toString(); return r.length && r.toString(e).replace(/=+$/, '') === s.replace(/=+$/, '') && /^[\x20-\x7e]+$/.test(t) ? t : undefined; };
  const forms = [[same, same], [(s) => s.toLowerCase(), same], [(s) => s.toUpperCase(), same], [(s) => s.trim(), same], [(s) => Buffer.from(s).toString('base64'), un('base64')], [(s) => Buffer.from(s).toString('hex'), un('hex')], [back, back]];
  function sample(re) { // a text that fits a simple pattern
    const s = re.source.replace(/\\b|\\B/g, '').replace(/\(\?[:!=<]+/g, '('); let out = '', i = 0;
    const atom = () => { const c = s[i++]; if (c === '^' || c === '$') return ''; if (c === '.') return 'a'; if (c === '\\') { const k = s[i++]; return { d: '7', w: 'a', s: ' ' }[k] ?? k; }
      if (c === '[') { const end = s.indexOf(']', i), set = s.slice(i, end); i = end + 1; return set[0] === '^' ? '~' : set[0] === '\\' ? '7' : set[0]; }
      if (c === '(') { let keep = '', first = true; while (i < s.length && s[i] !== ')') { if (s[i] === '|') { first = false; i++; continue; } const a = piece(); if (first) keep += a; } i++; return keep; } return c; };
    const piece = () => { const a = atom(); if (s[i] === '?' || s[i] === '*') { i++; return ''; } if (s[i] === '+') { i++; return a; } const m = /^\{(\d+)[^}]*\}/.exec(s.slice(i)); if (m) { i += m[0].length; return a.repeat(Math.min(+m[1], 40)); } return a; };
    while (i < s.length && s[i] !== '|' && out.length < 80) out += piece(); re.lastIndex = 0; const ok = re.test(out); re.lastIndex = 0; return ok ? out : undefined;
  }
  const bits = new Map(), plain = /^[\x20\x21\x23-\x5b\x5d-\x7e]{1,200}$/;
  function wish(key, op, c, went, undo = same) {
    if (!['===', '==', '!==', '!=', 'startsWith', 'endsWith', 'includes', 'indexOf', 'match', 'oneOf', '<', '>', '<=', '>='].includes(op)) return;
    const equal = op === '===' || op === '==' || op === '!==' || op === '!=', list = op === 'match' ? [sample(c)] : op === 'oneOf' ? c.slice(0, 6) : [c];
    if (went && /^(starts|ends)With$|^in/.test(op) && typeof c === 'string') bits.set(key, [...(bits.get(key) ?? []), [op, c, c]].slice(-6));
    if (equal ? went === (op[0] === '=') : went) return;
    for (let want of list) {
      if (typeof want === 'number' && Number.isFinite(want)) want = op === '>' || op === '<' ? want + (op === '>' ? 1 : -1) : want;
      if (typeof want === 'string') want = undo(want); if (want === undefined || want === null || typeof want === 'boolean') continue;
      if (/^(cpus|memory)$/.test(key)) { if (typeof want === 'number' && want >= 1 && want <= 4096) say(key, Math.round(want), op, c); continue; }
      want = str(want); if (!plain.test(want)) continue;
      const had = bits.get(key) ?? []; if (['startsWith', 'endsWith', 'includes', 'indexOf', 'match'].includes(op)) { had.push([op, c, want]); bits.set(key, had.slice(-6)); }
      // More than one demand on the same answer: one text that meets them all.
      const all = [want, ...had.flatMap(([, , w]) => [want + w, w + want, w + '-' + want, want + '-' + w])], best = all.find((w) => had.every(([o, k]) => test(o, w, k)));
      say(key, best ?? want, op, op === 'match' ? str(c) : c);
    }
  }

  // ---- a word checked letter by letter: the letters are put together, and told when this turn of the program is over ----
  let letter; const words = new Map(), owner = (s) => { for (let i = reads.length; i--;) { const v = known.get(reads[i]); if (typeof v === 'string' && (v === s || v.toLowerCase() === s || v.trim() === s)) return reads[i]; } };
  function spell(key, v) { let w = words.get(key); if (!w) { words.set(key, w = { v, letters: [], length: undefined }); later(() => { words.delete(key); const n = Math.min(w.length ?? Math.max(w.letters.length, v.length), 200), text = Array.from({ length: n }, (_, i) => w.letters[i] ?? v[i] ?? 'x').join(''); if (plain.test(text) && text !== v) say(key, text, 'letter by letter', w.length ?? n, w.at); }); w.at = caller(); } return w; }
  function spelled(op, a, c, went) { // true when a is a letter of an answer
    if (!letter || !Object.is(a, letter.r) || went === (op[0] === '=')) return false; const ch = typeof c === 'number' ? String.fromCodePoint(c) : c; if (typeof ch !== 'string' || ch.length !== 1 || letter.i > 199) return false;
    const w = spell(letter.key, letter.v); w.letters[letter.i] ??= ch; letter = undefined; return true;
  }
  function pick(s, i, r) { if (typeof s === 'string' && Number.isInteger(+i) && +i >= 0 && hot.has(s)) { const key = owner(s); if (key) letter = { key, v: s, i: +i, r }; } return r; }
  // ---- one comparison ----
  const locks = new Map(), tell = (v) => { const t = typeof v; return t === 'number' || t === 'string' && v.length < 400 || v === undefined; };
  function one(op, a, c, went, asked) { // a: may come from an answer; c: what it is compared with
    if (c === undefined || c === null || c === '' || typeof c === 'boolean') return false;
    if (a instanceof RealDate) a = real.getTime.call(a); if (c instanceof RealDate) c = real.getTime.call(c);
    const dated = asked.includes('date') || stamps.length;
    if (typeof a === 'number' && dated) {
      if (near(a)) return typeof c === 'number' && !near(c) && when(numbers.time, a, op, c), true;
      const t = stamps.at(-1);
      if (stamps.some((u) => Math.floor(u / 1000) === a)) return when(numbers.seconds, t, op, c), true;
      for (let i = parts.length; i--;) { const p = parts[i], f = p.value === a ? numbers[p.name] : p.value + 1 === a && /Month/.test(p.name) ? numbers.month : undefined; if (f) return when(f, p.t, op, c), true; }
      if (asked.includes('date') && typeof c === 'number') { // some sum with the time in it: it grows with the time
        const unit = Math.abs(a) > 1e6 ? 1 : DAY; return when((u) => a + (u - t) / unit, t, op, c), true;
      }
    }
    if (typeof a === 'string' && dated && /\d/.test(a) && a.length > 3) { const v = views(a); if (v) return when(v.f, v.u, op, c), true; }
    if (typeof a === 'string' && locks.has(a) && typeof c === 'string' && !went) { const key = locks.get(a), id = 'lock' + key + c; if (!once.has(id)) { once.add(id); record('locked', { what: key.replace(/^env:/, '$'), other: c.slice(0, 100) }, caller()); } return true; }
    if (!tell(a)) return false;
    const direct = [...new Set(asked)].filter((k) => k !== 'date' && !k.startsWith('file:'));
    if (direct.length && direct.length <= 3) { for (const key of direct) {
      const v = known.get(key);
      if (key === 'random') { if (typeof c === 'number' && c > 0 && c < 1 && !went) say(key, op[0] === '<' ? c / 2 : Math.min(c + (1 - c) / 2, 0.999999999), op, c); continue; }
      const form = typeof v === 'string' && typeof a === 'string' ? forms.find(([f]) => f(v) === a) : undefined; wish(key, op, c, went, form?.[1]);
      if (!form && typeof c === 'string') for (const [, f] of forms.slice(4, 6)) wish(key, op, c, went, f); } return true; }
    if (a === undefined || typeof a === 'number' && a < 2 && a !== last) return false;
    if (a === last) { if (typeof c === 'number' && c > 0 && c < 1 && !went) say('random', op[0] === '<' ? c / 2 : Math.min(c + (1 - c) / 2, 0.999999999), op, c); return true; }
    let n = 0; for (let i = reads.length; i-- && n < 3;) { const key = reads[i]; if (reads.lastIndexOf(key) !== i || key === 'date') continue; const v = known.get(key); if (v === null || v === undefined || typeof v === 'boolean') continue;
      if (typeof v === 'number') { if (v === a) { n++; wish(key, op, c, went); } continue; }
      if (typeof a !== 'string') continue; const form = forms.find(([f]) => f(v) === a); if (form) { n++; wish(key, op, c, went, form[1]); } }
    return n > 0;
  }
  const hot = new Set(), looked = [];
  const heat = (key) => { const v = known.get(key); if (typeof v === 'string') for (const [f] of forms) hot.add(f(v)); else if (typeof v === 'number') hot.add(v); };
  const digit = (v) => { for (let i = 0; i < v.length; i++) { const c = v.charCodeAt(i); if (c > 47 && c < 58) return true; } return false; };
  const warm = (v) => { switch (typeof v) { case 'string': return v.length < 400 && (hot.has(v) || locks.has(v) || (stamps.length > 0 && v.length > 3 && v.length < 80 && digit(v))); case 'number': return hot.has(v) || v === last || (stamps.length > 0 && (v > 1e9 || v > 1e4 && v < 1e5)); case 'object': return v instanceof RealDate; } return false; };
  let last, busy = false;
  const between2 = (from, to) => (to > from && count - from < 60 ? reads.slice(reads.length - (count - from), reads.length - (count - to)) : []);
  function look(op, a, b, went, from, mid = count) { // from..mid: what was asked for a; mid..now: for b
    if (!reads.length || busy || said >= 40) return false; busy = true;
    try { return one(op, a, b, went, between2(from, mid)) || (!(op in methods) && one(flip[op] ?? op, b, a, went, between2(mid, count))); } catch { return false; } finally { busy = false; }
  }
  const spells = { charCodeAt: 1, charAt: 1, codePointAt: 1, at: 1 };
  const methods = { startsWith: 1, endsWith: 1, includes: 1, indexOf: 1, test: 1, match: 1, has: 1, equals: 1, search: 1, localeCompare: 1, oneOf: 1 };
  let choice;
  const api = Object.freeze({
    m: () => count,
    e(op, site, from, a, mid, b) {
      const went = test(op, a, b); if (!reads.length) return went;
      if (letter && (spelled(op, a, b, went) || spelled(op, b, a, went))) return went;
      // Most comparisons have nothing to do with our answers. They go on at once; one place in the code is looked at up to 500 times.
      if (count > from) look(op, a, b, went, from, mid); else if ((warm(a) || warm(b)) && (looked[site] = (looked[site] ?? 0) + 1) <= 500) look(op, a, b, went, from, mid);
      return went;
    },
    o: (from, o, name) => (o === null || o === undefined ? undefined : (...args) => api.c(from, o, name, ...args)),
    c(from, o, name, ...args) { // o.name(...args)
      const r = o[name](...args); if (spells[name]) return pick(o, args[0] ?? 0, r);
      if (!reads.length || args.length < 1 || (count === from && !warm(o) && !warm(args[0]) && !(o instanceof Uint8Array))) return r;
      const x = args[0];
      if (typeof o === 'string') { if (x instanceof RegExp) look('match', o, x, name === 'search' ? r >= 0 : !!r, from); if (typeof x === 'string') { if (name === 'localeCompare') look('===', o, x, r === 0, from); else if (/^(starts|ends)With$|^includes$|^indexOf$/.test(name)) look(name, o, x, name === 'indexOf' ? r >= 0 : r, from) || (/^in/.test(name) && o.length < 200 && look('===', x, o, r >= 0 && r !== false, from)); } }
      else if (o instanceof RegExp) { if (name === 'test') look('match', x, o, r, from); }
      else if (Array.isArray(o) && /^(includes|indexOf)$/.test(name)) { if (o.length <= 40) look('oneOf', x, o.filter((v) => typeof v === 'string' || typeof v === 'number'), name === 'includes' ? r : r >= 0, from); }
      else if (name === 'has' && (o instanceof Set || o instanceof Map)) { if (o.size <= 40) look('oneOf', x, [...o.keys()].filter((v) => typeof v === 'string' || typeof v === 'number'), r, from); }
      else if (name === 'equals' && Buffer.isBuffer(o) && Buffer.isBuffer(x)) api.q(o, x, r, from);
      return r;
    },
    x: (o, i) => (reads.length ? pick(o, i, o[i]) : o[i]),
    n(op, o, size) { const went = test(op, o.length, size); if (typeof o === 'string' && reads.length && went !== (op[0] === '=') && hot.has(o) && size > 0 && size < 200) { const key = owner(o); if (key) spell(key, o).length ??= size; } return went; },
    w(from, v) { choice = { v, from, to: count }; return v; },
    k(c) { if (choice && reads.length) { const { v, from, to } = choice; if (to === from && !warm(v)) return c; look('===', v, c, v === c, from, to); } return c; },
    q(a, b, r, from) { const how = locks.has(a.toString('hex')) ? 'hex' : 'utf8'; look('===', a.toString(how), b.toString(how), r, from); },
    p(from, o, key) { if (reads.length && o && typeof key !== 'symbol') { const all = Object.keys(o); if (all.length <= 40) look('oneOf', key, all, has(o, key), from); } return key; },
    s: (code, fn) => (typeof code === 'string' ? rewrite(code, fn ? 'function' : 'script') : code),
  });
  Object.defineProperty(globalThis, '__tw', { value: api });

  // ---- putting it into the code: lines stay where they are, and a function still shows its own text ----
  const OPS = new Set(['===', '!==', '==', '!=', '<', '>', '<=', '>=']), texts = []; let sites = 0;
  const dull = (n) => (n.type === 'Literal' && (n.value === null || typeof n.value === 'boolean' || n.value === '')) || (n.type === 'UnaryExpression' && ['typeof', 'void', '!'].includes(n.operator)) || n.type === 'ObjectExpression' || n.type === 'FunctionExpression';
  const number = (n) => n.type === 'Literal' && typeof n.value === 'number' || n.type === 'UnaryExpression' && n.operator === '-';
  const length = (n) => n.type === 'MemberExpression' && !n.computed && n.property.name === 'length' && n.object.type !== 'CallExpression';
  function rewrite(code, kind) {
    if (!/[=!<>]=|[<>]|switch|startsWith|endsWith|includes|indexOf|\.test|\.match|eval|Function/.test(code) || code.length > 6e6) return code;
    const puts = []; let tree;
    try { tree = acorn().parse(code, { ecmaVersion: 'latest', sourceType: kind === 'module' ? 'module' : 'script', allowReturnOutsideFunction: kind !== 'module', allowAwaitOutsideFunction: false, allowHashBang: true, allowNewTargetOutsideFunction: true, allowSuperOutsideMethod: true }); } catch { return code; }
    const put = (at, text, order) => puts.push({ at, text: text[0] === '_' && /[\w$]/.test(code[at - 1] ?? '') ? ' ' + text : text, order, n: puts.length });
    const stack = [tree];
    while (stack.length) {
      const n = stack.pop();
      if (n.type === 'BinaryExpression' && /^[!=]==?$/.test(n.operator)) {
        for (const side of [n.left, n.right]) if (side.type === 'MemberExpression' && side.computed && !side.optional && side.object.type === 'Identifier' && side.property.type !== 'SequenceExpression') { const open = between(code, side.object.end, side.property.start, '['); if (open >= 0) { put(side.start, '__tw.x(', 1e9 - side.end); puts.push({ at: open, text: ',', cut: 1, order: 0, n: puts.length }); puts.push({ at: side.end - 1, text: ')', cut: 1, order: 0, n: puts.length, last: true }); } }
        if (length(n.left) && n.right.type === 'Literal' && typeof n.right.value === 'number') {
          const gap = between(code, n.left.end, n.right.start, n.operator), dot = before(code, n.left.property.start, false);
          if (gap >= 0 && dot >= 0 && /^\.\s*length[ \t]*$/.test(code.slice(dot, gap))) { put(n.start, `__tw.n("${n.operator}",`, 1e9 - n.end); puts.push({ at: dot, text: ',', cut: gap + n.operator.length - dot, order: 0, n: puts.length }); put(n.end, ')', -1e9 + (n.end - n.start)); const o = n.left.object; if (o.type !== 'Identifier') stack.push(o); continue; }
        }
      }
      if (n.type === 'BinaryExpression' && OPS.has(n.operator) && !dull(n.left) && !dull(n.right) && !(length(n.left) && (number(n.right) || n.right.type === 'Identifier')) && !(length(n.right) && n.left.type === 'Identifier')) {
        // (a) === (b) becomes __tw.e("===", __tw.m(), (a), __tw.m(), (b)): the operator is found between its two sides
        const gap = between(code, n.left.end, n.right.start, n.operator);
        if (gap >= 0) { put(n.start, `__tw.e("${n.operator}",${sites++},__tw.m(),`, 1e9 - n.end); puts.push({ at: gap, text: ',__tw.m(),', cut: n.operator.length, order: 0, n: puts.length }); put(n.end, ')', -1e9 + (n.end - n.start) ); }
      } else if (n.type === 'CallExpression' && !n.optional && n.callee.type === 'MemberExpression' && !n.callee.computed && n.callee.object.type !== 'Super' && (Object.hasOwn(methods, n.callee.property.name) || Object.hasOwn(spells, n.callee.property.name)) && n.arguments.length && !chained(n.callee.object)) {
        const open = code.indexOf('(', n.callee.end), maybe = n.callee.optional, dot = before(code, n.callee.property.start, maybe);
        if (dot >= 0 && !code.slice(dot, n.callee.property.start).includes('\n') && /^\s*$/.test(code.slice(n.callee.end, open))) { put(n.start, maybe ? '__tw.o(__tw.m(),' : '__tw.c(__tw.m(),', 1e9 - n.end); puts.push({ at: dot, text: ',"', cut: n.callee.property.start - dot, order: 0, n: puts.length }); puts.push({ at: n.callee.property.end, text: maybe ? '")?.(' : '",', cut: open + 1 - n.callee.property.end, order: 0, n: puts.length }); }
      } else if (n.type === 'SwitchStatement') { put(n.discriminant.start, '__tw.w(__tw.m(),(', 1e9 - n.discriminant.end); put(n.discriminant.end, '))', -1e9 + (n.discriminant.end - n.discriminant.start)); for (const c of n.cases) if (c.test) { put(c.test.start, '__tw.k((', 1e9 - c.test.end); put(c.test.end, '))', -1e9 + (c.test.end - c.test.start)); } }
      else if (n.type === 'MemberExpression' && n.computed && n.object.type === 'Identifier' && n.property.type !== 'Literal' && n.property.end - n.property.start < 200 && /\benv\b/.test(code.slice(n.property.start, n.property.end))) { put(n.property.start, `__tw.p(__tw.m(),${n.object.name},(`, 1e9 - n.property.end); put(n.property.end, '))', -1e9 + (n.property.end - n.property.start)); }
      else if ((n.type === 'CallExpression' || n.type === 'NewExpression') && n.callee.type === 'Identifier' && /^(eval|Function)$/.test(n.callee.name) && n.arguments.length && n.arguments.at(-1).type !== 'SpreadElement') { const a = n.arguments.at(-1); put(a.start, '__tw.s(', 1e9 - a.end); put(a.end, n.callee.name === 'eval' ? ')' : ',1)', -1e9 + (a.end - a.start)); }
      for (const k in n) { const v = n[k]; if (v && typeof v === 'object') { if (Array.isArray(v)) { for (const x of v) if (x && x.type) stack.push(x); } else if (v.type) stack.push(v); } }
    }
    if (!puts.length) return code;
    // At one place: what closes comes first, the inner before the outer; then what opens, the outer before the inner.
    const rank = (p) => (p.last ? 1 : p.text[0] === ')' || p.text === ',1)' ? 0 : p.cut ? 1 : 2);
    puts.sort((x, y) => x.at - y.at || rank(x) - rank(y) || x.order - y.order || x.n - y.n);
    let out = '', at = 0; const map = []; for (const p of puts) { out += code.slice(at, p.at); map.push([p.at, out.length, p.cut ?? 0, p.text.length]); out += p.text; at = p.at + (p.cut ?? 0); } out += code.slice(at);
    texts.push({ code, out, map }); return out;
  }
  const chained = (n) => { for (; n; n = n.object ?? n.callee) if (n.type === 'ChainExpression' || n.optional) return n.type !== 'ChainExpression'; return false; };
  const between = (code, from, to, op) => { for (let i = from; i < to; i++) { if (code.startsWith('/*', i)) { i = code.indexOf('*/', i) + 1; continue; } if (code.startsWith('//', i)) { while (i < to && !/[\n\r\u2028\u2029]/.test(code[i])) i++; continue; } if (code.startsWith(op, i)) return i; } return -1; };
  const before = (code, i, maybe) => { while (/\s/.test(code[--i])); return code[i] !== '.' ? -1 : (code[i - 1] === '?') !== maybe ? -1 : maybe ? i - 1 : i; };
  /** The text a function had before we touched it. */
  function original(text) {
    if (!text.includes('__tw.')) return text;
    for (const { code, out, map } of texts) { const from = out.indexOf(text); if (from < 0) continue;
      const home = (o) => { let shift = 0; for (const [a, b, cut, n] of map) { if (b + n > o) { if (b < o) return a + cut; break; } shift = a + cut - (b + n); } return o + shift; };
      return code.slice(home(from), home(from + text.length)); }
    return text;
  }
  return { rewrite, original, equal: (a, b, r) => api.q(a, b, r, count), saw, told, part(name, value, t) { if (near(t)) { saw('date'); if (parts.length > 31) parts.shift(); parts.push({ name, value, t }); hot.add(value); if (/Month/.test(name)) hot.add(value + 1); } return value; }, random(v) { saw('random'); last = v; return v; }, shifted(fn) { shiftNow = fn; },
    hashed(input, digest) { const v = Buffer.isBuffer(input) ? input.toString() : str(input); for (let i = reads.length; i--;) { const key = reads[i], k = known.get(key); if (typeof k === 'string' && k.length > 1 && v.includes(k) || (k === null && i === reads.length - 1 && /^(undefined|null|)$/.test(v))) { if (locks.size < 50) locks.set(digest, key); return; } } } };
};
