// The newest packages on npm that run something when they are installed, on live copies. node lab/hunt.mjs 1/4 60
// A flag is not a finding: a person has to look first. So no flagged name is printed, only an encrypted one.
import { createHash, publicEncrypt } from "node:crypto"; import { readFileSync } from "node:fs";
import { plant } from "../src/canaries.mjs"; import { explore } from "../src/explore.mjs"; import { fetchPackage } from "../src/package.mjs"; import { words } from "../src/report.mjs"; import { virtax } from "../src/virtax.mjs";
const [part, of] = process.argv[2].split("/").map(Number), most = Number(process.argv[3]), hours = Number(process.argv[4] ?? 72), key = readFileSync(new URL("./hunt.pub", import.meta.url));
const get = async (url, headers = {}) => { for (let i = 0; ; i++) try { const r = await fetch(url, { headers, signal: AbortSignal.timeout(40_000) }); if (r.status === 404) return null; if (!r.ok) throw new Error(`${r.status} ${url}: ${(await r.text()).slice(0, 200)}`); return await r.json(); } catch (e) { if (i === 3) throw e; await new Promise((r) => setTimeout(r, 1000 * 2 ** i)); } };
const mine = (name) => createHash("sha256").update(name).digest()[0] % of === part - 1, notes = [], note = (s) => { notes.push(s); console.log(s); };
const seq = (await get("https://replicate.npmjs.com/")).update_seq; let since = seq - 400_000; const names = new Set();
while (since < seq) { const r = await get(`https://replicate.npmjs.com/registry/_changes?since=${since}&limit=10000`); if (!r?.results?.length) break; for (const c of r.results) if (!c.deleted && mine(c.id)) { names.delete(c.id); names.add(c.id); } since = r.last_seq; }
const found = [], list = [...names].reverse(); let looked = 0; note(`${list.length} packages changed lately in this part`);
await Promise.all(Array.from({ length: 24 }, async () => { for (let name; found.length < most && looked < 12_000 && (name = list[looked++]);) { const p = await get(`https://registry.npmjs.org/${name.replace("/", "%2f")}`).catch(() => null), v = p?.["dist-tags"]?.latest, s = p?.versions?.[v]?.scripts; if (!v || !s || !(s.preinstall || s.install || s.postinstall) || Date.now() - Date.parse(p.time?.[v]) > hours * 36e5) continue; found.push({ spec: `${name}@${v}`, versions: Object.keys(p.versions).length }); } }));
note(`${looked} looked at, ${found.length} are new and run something when installed`);
const count = {}, flags = []; let ms = 0, worlds = 0;
for (const { spec, versions } of found.slice(0, most)) { let b, v = "failed", r; try { const pkg = fetchPackage(spec), c = plant(); b = await virtax(pkg, c); r = await explore(b, { values: c.values, worlds: 12 }); v = r.verdict; ms += r.ms; worlds += r.worlds.length;
    const w = r.worlds.find((x) => x.n === r.caught); if (v === "block") flags.push({ spec, versions, hidden: r.hidden, when: w.changed.map(words), why: w.why.filter((x) => x.level > 1).map((x) => x.reason) });
  } catch { } finally { await b?.close().catch(() => {}); } count[v] = (count[v] ?? 0) + 1; }
note(`${JSON.stringify(count)}, ${worlds} worlds, ${(ms / 1000 / Math.max(1, found.length)).toFixed(1)} s each`);
for (const f of flags) for (const [i, piece] of (JSON.stringify(f).slice(0, 570).match(/.{1,190}/gs) ?? []).entries()) note(`flag ${flags.indexOf(f)}.${i} ${publicEncrypt({ key, oaepHash: "sha256" }, Buffer.from(piece)).toString("base64")}`);
const text = notes.join("%0A"); for (let i = 0; i < text.length && i < 30_000; i += 3500) console.log(`::notice title=Hunt ${part} of ${of}, ${i / 3500}::${text.slice(i, i + 3500)}`);
