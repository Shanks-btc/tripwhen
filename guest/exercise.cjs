// Uses the package the way a program would: loads it, then calls what it exports.
const stop = setTimeout, name = process.argv[2], path = require('path');
stop(() => process.exit(0), 1900).unref();
const root = path.join(process.env.TC_ROOT, 'node_modules', name);
async function calls(thing, depth, seen) {
  if (!thing || seen.size > 40 || seen.has(thing)) return; seen.add(thing);
  if (typeof thing === 'function') for (const args of [[], ['test'], [{ id: 1 }, 'value']]) {
    try { const r = /^class\s/.test(Function.prototype.toString.call(thing)) ? new thing(...args) : thing(...args);
      if (r && typeof r.then === 'function') await Promise.race([r, new Promise((d) => stop(d, 700))]); else if (r && typeof r === 'object' && depth < 1) await calls(r, depth + 1, seen); } catch {}
  }
  if (depth < 2) for (const key of Object.keys(thing).slice(0, 25)) { let v; try { v = thing[key]; } catch { continue; } if (['function', 'object'].includes(typeof v)) await calls(v, depth + 1, seen); }
}
process.on('uncaughtException', () => {}); process.on('unhandledRejection', () => {});
(async () => { let m; try { m = require(root); } catch (e) { try { const p = require(path.join(root, 'package.json')); m = await import(path.join(root, p.module || p.main || 'index.js')); } catch {} } await calls(m, 0, new Set()); })();
