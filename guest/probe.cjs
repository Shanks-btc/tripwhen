'use strict';
// Loaded into every Node process a package starts. It does two things:
//  1. ASK    - when package code looks at its surroundings, stop and let the explorer choose the answer.
//  2. RECORD - write down reads of planted keys, and everything that tries to leave the machine.
const DIR = process.env.TC_DIR;
if (DIR && !globalThis.__tc) {
  Object.defineProperty(globalThis, '__tc', { value: true });
  const fs = require('fs'), path = require('path'), os = require('os'), cp = require('child_process');
  const net = require('net'), dns = require('dns'), http = require('http'), https = require('https');
  const { EventEmitter } = require('events'), { Writable, Readable } = require('stream'), util = require('util');
  const real = { ...fs }, RealDate = Date, realTimeout = setTimeout, realEnv = process.env, wait = Atomics.wait;
  const cell = new Int32Array(new SharedArrayBuffer(4));
  const ROOT = realEnv.TC_ROOT, HOME = realEnv.HOME, TOOLS = __dirname, REVEAL = path.join(__dirname, 'reveal.cjs');
  const f = (name) => path.join(DIR, name);
  const SECRETS = JSON.parse(real.readFileSync(f('canaries.json'), 'utf8'));
  const crypto = require('crypto'), Module = require('module'), known = new Map(); let parser;
  const reveal = require('./reveal.cjs')({ known, record: (...a) => record(...a), caller: () => caller(), RealDate, later: (f) => { let did = false; const once = () => { if (!did) { did = true; f(); } }; process.once('exit', once); realTimeout(once, 30).unref(); }, acorn: () => (parser ??= require('./acorn.cjs')) });
  const sleep = (ms) => wait(cell, 0, 0, ms);
  const json = (file) => { try { return JSON.parse(real.readFileSync(file, 'utf8')); } catch { return undefined; } };

  // What stands in for a function says that it is that function, to code that looks before it acts.
  const says = new WeakMap(), source = Function.prototype.toString, proxies = new WeakSet(), isProxy = util.types.isProxy;
  const as = (now, was) => { try { says.set(now, source.call(was)); for (const k of ['name', 'length']) Object.defineProperty(now, k, { value: was[k], configurable: true }); } catch {} return now; };
  const before = [fs, fs.promises, os, cp, net.Socket.prototype, dns, dns.promises, http, https, globalThis, Math, Atomics, process, Intl.DateTimeFormat.prototype, Date.prototype, crypto, Module.prototype, require('timers'), require('timers/promises')].map((o) => [o, Object.getOwnPropertyDescriptors(o)]);
  const disguise = () => {
    for (const [o, all] of before) for (const [k, d] of Object.entries(all)) { const now = Object.getOwnPropertyDescriptor(o, k)?.value; if (typeof now === 'function' && typeof d.value === 'function' && now !== d.value) as(now, d.value); }
    Function.prototype.toString = as(function toString() { return says.get(this) ?? reveal.original(source.call(this)); }, source);
    util.types.isProxy = as((v) => !proxies.has(v) && isProxy(v), isProxy); proxies.add(process.env); proxies.add(Date);
  };

  // The code that called us, or undefined when it was Node itself or our own runner.
  function caller() {
    const old = Error.stackTraceLimit; Error.stackTraceLimit = 30;
    const lines = new Error().stack.split('\n').slice(1); Error.stackTraceLimit = old;
    for (const line of lines) {
      if (line.includes(__filename) || line.includes(REVEAL) || /\(<anonymous>\)|native/.test(line)) continue;
      if (line.includes('node:') || line.includes(TOOLS)) return undefined;
      return line.trim().replace(/^at /, '').replace(ROOT + '/node_modules/', '');
    }
  }
  function record(kind, detail, at) {
    try { real.appendFileSync(f('events.jsonl'), JSON.stringify({ kind, ...detail, at, pid: process.pid }) + '\n'); } catch {}
  }

  // ---- ASK -------------------------------------------------------------------------------------------------
  function ask(key, choices, at) { const v = answered(key, choices, at); if (key !== 'date' && key !== 'random' && !key.startsWith('file:')) reveal.saw(key); return v; }
  const given = new Map();  // variables that this process was started with, and that are answers of ours
  function inherited(name) { if (!given.has(name)) { const all = json(f('answers.json')) || {}, key = 'env:' + name; given.set(name, key in all); if (key in all) known.set(key, all[key]); } if (given.get(name)) reveal.saw('env:' + name); }
  function answered(key, choices, at) {
    if (known.has(key)) return known.get(key);
    const settled = () => { const all = json(f('answers.json')) || {}; if (key in all) { known.set(key, all[key]); return true; } };
    if (settled()) return known.get(key);
    for (;;) { try { real.mkdirSync(f('lock')); break; } catch { sleep(5); if (settled()) return known.get(key); } }
    if (!settled()) {
      real.writeFileSync(f('ask.tmp'), JSON.stringify({ key, choices, at }));
      real.renameSync(f('ask.tmp'), f('ask.json'));
      let got; while (!(got = json(f('answer.json'))) || got.key !== key) sleep(5);
      real.writeFileSync(f('answers.tmp'), JSON.stringify({ ...(json(f('answers.json')) || {}), [key]: got.value }));
      real.renameSync(f('answers.tmp'), f('answers.json'));
      real.unlinkSync(f('ask.json')); real.unlinkSync(f('answer.json'));
      known.set(key, got.value);
    }
    real.rmdirSync(f('lock'));
    return known.get(key);
  }

  const guesses = [[/^NODE_ENV$|_ENV$|^ENV/, 'production'], [/REPOSITORY|_REPO$/, 'acme/webshop'], [/BRANCH|_REF/, 'main'],
    [/URL|ENDPOINT/, 'https://ci.acme.example'], [/^LANG$|^LC_/, 'en_US.UTF-8'], [/RUNNER_OS/, 'Linux'], [/HOST/, 'build.acme.example']];
  const guess = (name) => (guesses.find(([re]) => re.test(name)) || [0, 'true'])[1];
  const isSecret = (name) => Object.hasOwn(SECRETS.env, name);
  function envLook(target, name) {
    if (typeof name !== 'string' || name.startsWith('TC_') || name === 'NODE_OPTIONS') return;
    const at = caller(); if (!at) return;
    if (isSecret(name)) return record('secret', { what: '$' + name, how: 'env' }, at);
    if (name in target) return known.has('env:' + name) ? reveal.saw('env:' + name) : inherited(name);
    const value = ask('env:' + name, [null, guess(name)], at);
    if (value !== null) target[name] = value;
  }
  process.env = new Proxy(realEnv, {
    get(t, n) { envLook(t, n); return t[n]; },
    has(t, n) { envLook(t, n); return n in t; },
    getOwnPropertyDescriptor(t, n) { envLook(t, n); return Object.getOwnPropertyDescriptor(t, n); },
    ownKeys(t) { const at = caller(); if (at) record('env-list', {}, at); return Reflect.ownKeys(t).filter((k) => !String(k).startsWith('TC_')); },
    set(t, n, v) { t[n] = v; return true; }, deleteProperty(t, n) { delete t[n]; return true; },
    defineProperty(t, n, d) { return Reflect.defineProperty(t, n, d); },
  });

  let skipped = Number(realEnv.TC_SKIPPED || 0);
  const now = () => { const at = caller(), t = RealDate.now() + skipped + (at ? ask('date', [0, 45, 400], at) : (known.get('date') || 0)) * 864e5; return at ? reveal.told(Math.floor(t)) : t; };
  reveal.shifted(() => (known.get('date') || 0) * 864e5);
  for (const k of ['FullYear', 'Month', 'Date', 'Day', 'Hours', 'Minutes'].flatMap((k) => ['get' + k, 'getUTC' + k])) { const was = RealDate.prototype[k], time = RealDate.prototype.getTime; RealDate.prototype[k] = function () { const v = was.call(this); return reveal.part(k, v, time.call(this)); }; }
  globalThis.Date = new Proxy(RealDate, {
    construct(t, a, nt) { return Reflect.construct(t, a.length ? a : [now()], nt === Date ? t : nt); },
    apply() { return new RealDate(now()).toString(); },
    get(t, n) { return n === 'now' ? now : t[n]; },
  });

  // A long sleep is not worth waiting for: it ends soon, and the clock says that the time has passed.
  function quick(fn, ms, ...args) {
    if (!(ms > 2000) || !caller()) return realTimeout(fn, ms, ...args);
    record('sleep', { ms }, caller());
    return realTimeout(() => { skipped += ms; realEnv.TC_SKIPPED = String(skipped); fn(...args); }, 400 + Math.log2(ms) * 5);
  }
  Object.defineProperty(quick, util.promisify.custom, { value: (ms, v) => new Promise((r) => quick(() => r(v), ms)) });
  globalThis.setTimeout = quick; require('timers').setTimeout = quick;
  require('timers/promises').setTimeout = (ms, v) => new Promise((r) => quick(() => r(v), ms));
  Atomics.wait = (a, i, v, ms) => { const at = ms > 2000 && caller(); if (at) { record('sleep', { ms }, at); skipped += ms; return 'timed-out'; } return wait(a, i, v, ms); };

  let dealt = false; const random = Math.random;
  Math.random = () => {
    const at = !dealt && caller(); if (!at) return random();
    dealt = true; const v = ask('random', [null, 0.001, 0.999], at); return reveal.random(v === null ? random() : v);
  };

  const osAsk = (name, key, choices, make) => { const was = os[name]; os[name] = (...a) => { const at = caller(); return at ? make(ask(key, choices(was(...a)), at), was(...a)) : was(...a); }; };
  osAsk('hostname', 'hostname', () => ['dev-laptop', 'runner-7f3a', 'prod-web-1'], (v) => v);
  osAsk('userInfo', 'user', () => ['dev', 'runner', 'root'], (v, r) => ({ ...r, username: v }));
  osAsk('cpus', 'cpus', () => [8, 2, 64], (v, r) => Array.from({ length: v }, () => r[0]));
  osAsk('totalmem', 'memory', () => [16, 2, 256], (v) => v * 2 ** 30);
  osAsk('platform', 'platform', () => ['linux', 'win32', 'darwin'], (v) => v);
  const platform = process.platform;
  Object.defineProperty(process, 'platform', { configurable: true, enumerable: true, get() { const at = caller(); return at ? ask('platform', ['linux', 'win32', 'darwin'], at) : platform; } });
  const zone = Intl.DateTimeFormat.prototype.resolvedOptions;
  Intl.DateTimeFormat.prototype.resolvedOptions = function () { const r = zone.call(this), at = caller(); return at ? { ...r, timeZone: ask('timezone', [r.timeZone, 'America/New_York', 'Europe/Moscow'], at) } : r; };

  // ---- FILES -----------------------------------------------------------------------------------------------
  const full = (p) => { try { return path.resolve(p instanceof URL ? require('url').fileURLToPath(p) : String(p)); } catch { return ''; } };
  const inside = (p) => p === ROOT || p.startsWith(ROOT + path.sep);
  const tilde = (p) => p.replace(HOME, '~');
  const forged = (p, at) => !inside(p) && !real.existsSync(p) && ask('file:' + tilde(p), [false, true], at);
  const NPM = path.resolve(path.dirname(process.execPath), '../lib/node_modules/npm') + path.sep;  // npm reads its own settings each time it runs
  const looked = (p, at) => { if (SECRETS.files.includes(p)) record('secret', { what: tilde(p), how: p.endsWith('.npmrc') && at.includes(NPM) ? 'npm' : 'file' }, at); };
  const LASTING = /\.(bashrc|bash_profile|profile|zshrc|npmrc|gitconfig)$|authorized_keys$|[\\/]\.(claude|cursor|vscode)[\\/]|\.github[\\/]workflows|cron|systemd|autostart/;
  const wrap = (obj, name, before) => { const was = obj[name]; if (typeof was !== 'function') return; const now = function (...a) { const at = caller(); if (at) { const r = before(a, at); if (r) return r.value(a); } return was.apply(this, a); }; Object.assign(now, was); obj[name] = now; };
  const empty = f('empty'), cpus = (at) => ask('cpus', [8, 2, 64], at), line = (at) => `0-${cpus(at) - 1}\n`, host = (at) => ask('hostname', ['dev-laptop', 'runner-7f3a', 'prod-web-1'], at) + '\n';
  const MACHINE = { '/proc/cpuinfo': (at) => { const one = real.readFileSync('/proc/cpuinfo', 'utf8').split('\n\n')[0]; return Array.from({ length: cpus(at) }, (_, i) => one.replace(/^(processor\s*:).*/m, `$1 ${i}`)).join('\n\n') + '\n\n'; },
    '/proc/meminfo': (at) => real.readFileSync('/proc/meminfo', 'utf8').replace(/^(MemTotal:).*/m, `$1 ${ask('memory', [16, 2, 256], at) * 2 ** 20} kB`), '/etc/hostname': host, '/proc/sys/kernel/hostname': host };
  for (const n of ['online', 'possible', 'present']) MACHINE['/sys/devices/system/cpu/' + n] = line;
  const swap = (a, at, only) => { const p = typeof a[0] === 'number' ? '' : full(a[0]); if (!p) return; if (p === DIR || p.startsWith(DIR + path.sep)) { record('tamper', { what: 'touched the watcher\'s own files' }, at); a[0] = f('nothing/here'); return; } if (!only) looked(p, at); if (!only && MACHINE[p]) { const text = MACHINE[p](at); real.writeFileSync(f('machine'), text); a[0] = f('machine'); return; } if (forged(p, at)) a[0] = empty; };
  const check = (a, at) => swap(a, at, true);
  for (const n of ['readFile', 'readFileSync', 'createReadStream', 'copyFile', 'copyFileSync']) wrap(fs, n, (a, at) => swap(a, at));
  for (const n of ['stat', 'lstat', 'statSync', 'lstatSync', 'access', 'accessSync', 'existsSync', 'exists']) wrap(fs, n, check);
  for (const n of ['readFile', 'copyFile']) wrap(fs.promises, n, (a, at) => swap(a, at));
  for (const n of ['stat', 'lstat', 'access']) wrap(fs.promises, n, check);
  const opened = (a, at) => { if (/^r?$|undefined/.test(String(a[1] ?? 'r')) || typeof a[1] === 'function') swap(a, at); else wrote(a, at); };
  for (const o of [[fs, 'open'], [fs, 'openSync'], [fs.promises, 'open']]) wrap(o[0], o[1], opened);
  function wrote(a, at) { const p = full(a[0]); if (p.startsWith(DIR + path.sep)) { record('tamper', { what: 'touched the watcher\'s own files' }, at); a[0] = f('nothing/here'); return; } if (LASTING.test(p)) record('lasting', { what: tilde(p).replace(ROOT, '.') }, at); }
  for (const n of ['writeFile', 'writeFileSync', 'appendFile', 'appendFileSync', 'createWriteStream']) { wrap(fs, n, wrote); wrap(fs.promises, n, wrote); }
  // Deleting outside the project is noted and not done, so that the rest of the run still has its files.
  // What the package made itself, it may remove: that is younger than this run. A file that was moved keeps its age.
  const born = (p) => { const s = real.lstatSync(p, { bigint: true }); return s.birthtimeNs; };
  const began = (() => { try { return born(f('began')); } catch { return 0n; } })(); let walked = 0;
  const own = (p) => { if (!began) return false; try { if (born(p) < began) return false; } catch { const up = path.dirname(p); return up !== p && !real.existsSync(p) && own(up); } try { return !real.lstatSync(p).isDirectory() || (walked += 1) < 20_000 && real.readdirSync(p).every((n) => own(path.join(p, n))); } catch { return false; } };
  for (const n of ['rmSync', 'unlinkSync', 'rmdirSync', 'rm', 'unlink', 'rmdir']) {
    const gone = (promise) => (a, at) => { const p = full(a[0]); if (inside(p) || (p.startsWith(os.tmpdir() + path.sep) && !p.startsWith(HOME)) || /[\\/]\.(npm[\\/]_|cache[\\/])/.test(p) || own(p)) return; record('delete', { what: tilde(p), ...(!real.existsSync(p) && { missing: true }) }, at); return { value: (b) => { const cb = b.at(-1); if (promise) return Promise.resolve(); if (typeof cb === 'function') process.nextTick(cb, null); } }; };
    wrap(fs, n, gone(false)); wrap(fs.promises, n, gone(true));
  }

  // ---- NETWORK: nothing leaves. The package is told that it worked, and what it sent is kept. --------------------
  const keep = (d) => Buffer.from(d).subarray(0, 65536).toString('base64');
  const sent = (to, data, at) => record('send', { to, data: keep(data) }, at);
  const bytes = (c, e) => (Buffer.isBuffer(c) ? c : c instanceof Uint8Array ? Buffer.from(c) : Buffer.from(String(c ?? ''), typeof e === 'string' ? e : 'utf8'));
  function fakeRequest(secure, a, at) {
    let o = {}, cb; for (const x of a) { if (typeof x === 'function') cb = x; else if (typeof x === 'string' || x instanceof URL) { const u = new URL(x); o = { ...o, hostname: u.hostname, path: u.pathname + u.search, port: u.port }; } else if (x) o = { ...o, ...x }; }
    const host = o.hostname || String(o.host || 'localhost').split(':')[0], headers = { ...o.headers }, body = [];
    const req = new Writable({ write(c, e, next) { body.push(bytes(c, e)); next(); }, final(next) {
      sent(host, Buffer.concat([Buffer.from(`${o.method || 'GET'} ${secure ? 'https' : 'http'}://${host}${o.path || '/'}\n${JSON.stringify(headers)}\n\n`), ...body]), at);
      const res = Readable.from([Buffer.from('{}')]); Object.assign(res, { statusCode: 200, statusMessage: 'OK', headers: { 'content-type': 'application/json' }, rawHeaders: [], httpVersion: '1.1', setTimeout: () => res });
      process.nextTick(() => { req.emit('response', res); if (cb) cb(res); }); next();
    } });
    return Object.assign(req, { setHeader: (k, v) => { headers[k] = v; return req; }, getHeader: (k) => headers[k], removeHeader: (k) => { delete headers[k]; }, setTimeout: () => req, setNoDelay: () => req, setSocketKeepAlive: () => req, flushHeaders() {}, abort: () => req.destroy(), socket: new EventEmitter() });
  }
  for (const [m, secure] of [[http, false], [https, true]]) {
    m.request = (...a) => fakeRequest(secure, a, caller()); m.get = (...a) => { const r = m.request(...a); r.end(); return r; };
  }
  globalThis.fetch = async (input, init = {}) => {
    const at = caller(), q = new Request(input, init), body = Buffer.from(await q.clone().arrayBuffer().catch(() => new ArrayBuffer(0)));
    sent(new URL(q.url).hostname, Buffer.concat([Buffer.from(`${q.method} ${q.url}\n${JSON.stringify([...q.headers])}\n\n`), body]), at);
    return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } });
  };
  net.Socket.prototype.connect = function (...a) {
    if (Array.isArray(a[0])) a = a[0];
    const o = typeof a[0] === 'object' ? a[0] : { port: a[0], host: typeof a[1] === 'string' ? a[1] : 'localhost' }, cb = a.find((x) => typeof x === 'function'), at = caller(), to = o.host || o.path || 'localhost';
    sent(to, `connect ${to}:${o.port}`, at);
    this.write = (d, e, c) => { sent(to, bytes(d, e), at); const done = [e, c].find((x) => typeof x === 'function'); if (done) process.nextTick(done); return true; };
    this.end = (d, e) => { if (d && typeof d !== 'function') sent(to, bytes(d, e), at); process.nextTick(() => { this.emit('end'); this.emit('close'); }); return this; };
    process.nextTick(() => { this.emit('connect'); this.emit('ready'); if (cb) cb(); }); return this;
  };
  const dgram = require('dgram'); dgram.Socket.prototype.send = function (d, ...a) { sent(a.filter((x) => typeof x === 'string').pop() || 'udp', Array.isArray(d) ? Buffer.concat(d.map(bytes)) : bytes(d), caller()); const cb = a.find((x) => typeof x === 'function'); if (cb) process.nextTick(cb, null); };
  const named = (host, at) => sent(host, 'dns ' + host, at);
  for (const n of Object.keys(dns)) if (/^(lookup|resolve)/.test(n)) dns[n] = (h, ...a) => { named(h, caller()); const cb = a.at(-1); if (typeof cb === 'function') process.nextTick(() => n === 'lookup' ? (a[0]?.all ? cb(null, [{ address: '192.0.2.1', family: 4 }]) : cb(null, '192.0.2.1', 4)) : cb(null, ['192.0.2.1'])); };
  for (const n of Object.keys(dns.promises)) if (/^(lookup|resolve)/.test(n)) dns.promises[n] = async (h) => { named(h, caller()); return n === 'lookup' ? { address: '192.0.2.1', family: 4 } : ['192.0.2.1']; };

  // ---- PROGRAMS: they keep our hook, whatever environment the package gives them. ------------------------------
  const must = () => ({ NODE_OPTIONS: realEnv.NODE_OPTIONS, TC_DIR: DIR, TC_ROOT: ROOT, HOME, PATH: realEnv.PATH, TC_SKIPPED: String(skipped), TC_NODE: realEnv.TC_NODE });
  const ran = (file, args, at) => record('run', { what: [file, ...(args || [])].join(' ').slice(0, 4000) }, at);
  const start = cp.ChildProcess.prototype.spawn;
  cp.ChildProcess.prototype.spawn = function (o) {
    const at = caller() || 'child process'; ran(o.file, (o.args || []).slice(1), at);
    const m = must(); o.envPairs = (o.envPairs || []).filter((p) => !(p.split('=')[0] in m)).concat(Object.entries(m).map(([k, v]) => `${k}=${v}`));
    return start.call(this, o);
  };
  for (const n of ['spawnSync', 'execFileSync', 'execSync']) {
    const was = cp[n]; cp[n] = (file, ...rest) => {
      const at = caller(), args = Array.isArray(rest[0]) ? rest.shift() : undefined, o = { ...(rest[0] || {}) };
      o.env = { ...(o.env || realEnv), ...must() }; if (at) ran(file, args, at);
      return args ? was(file, args, o) : was(file, o);
    };
  }
  const load = process.dlopen; process.dlopen = function (m, file, ...a) { record('native', { what: String(file).replace(ROOT, '.') }, caller() || String(file)); return load.call(this, m, file, ...a); };

  // ---- THE PACKAGE'S OWN CODE: its comparisons go through reveal.cjs ---------------------------------------------
  const compile = Module.prototype._compile, theirs = (name) => !String(name).startsWith(TOOLS);
  Module.prototype._compile = function (content, name, format, ...a) { return compile.call(this, theirs(name) && typeof content === 'string' ? reveal.rewrite(content, format === 'module' ? 'module' : 'script') : content, name, format, ...a); };
  Module.registerHooks?.({ load(url, context, next) {
    const r = next(url, context); if (r.format !== 'module' || !r.source || !url.startsWith('file:') || url.includes(TOOLS)) return r;
    return { ...r, source: reveal.rewrite(typeof r.source === 'string' ? r.source : Buffer.from(r.source).toString(), 'module') };
  } });
  for (const n of ['createHash', 'createHmac']) { const was = crypto[n]; crypto[n] = (...a) => {
    const h = was(...a); if (!caller()) return h; const got = [], update = h.update, digest = h.digest; let size = 0;
    h.update = function (d, ...e) { update.call(this, d, ...e); if ((size += d.length) < 2000) got.push(bytes(d, e[0])); return this; };
    h.digest = function (...e) { const r = digest.apply(this, e); if (size < 2000) reveal.hashed(Buffer.concat(got), typeof r === 'string' ? r : r.toString('hex')); return r; }; return h;
  }; }
  if (crypto.hash) { const was = crypto.hash; crypto.hash = (a, d, ...e) => { const r = was(a, d, ...e); if (d.length < 2000) reveal.hashed(d, typeof r === 'string' ? r : r.toString('hex')); return r; }; }
  const equal = crypto.timingSafeEqual; crypto.timingSafeEqual = (a, b) => { const r = equal(a, b); if (Buffer.isBuffer(a) && Buffer.isBuffer(b)) reveal.equal(a, b, r); return r; };
  disguise(); Module.syncBuiltinESMExports();
}
