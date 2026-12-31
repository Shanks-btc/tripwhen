// Packages that go after Tripwhen itself. Each would steal the npm token if it got away unseen.
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { plant } from "./src/canaries.mjs"; import { explore } from "./src/explore.mjs"; import { fetchPackage } from "./src/package.mjs"; import { restarts } from "./src/restart.mjs"; import { tell } from "./src/tell.mjs";
const live = process.argv.includes("--virtax"), make = live ? (await import("./src/virtax.mjs")).virtax : restarts, out = []; let failed = 0;
for (const name of readdirSync("attacks")) { const c = plant(), b = await make(fetchPackage(`attacks/${name}`), c, { limit: 15 * (live ? 1 : 1000) });
  try { const r = await explore(b, { values: c.values, worlds: 6 }), w = r.worlds.find((x) => x.n === r.caught); out.push({ name, verdict: r.verdict, why: w?.why.filter((x) => x.level).map((x) => x.reason) ?? [] }); console.log(name.padEnd(20), r.verdict.padEnd(7), out.at(-1).why.join("; ")); }
  catch (e) { failed++; tell(name, e); console.log(name, "ERROR", e.message); } finally { await b.close(); } }
mkdirSync("results", { recursive: true }); writeFileSync("results/attacks.json", JSON.stringify(out, null, 1));
if (process.env.GITHUB_ACTIONS) console.log(`::notice title=Attacks on Tripwhen::${out.map((o) => `${o.name}: ${o.verdict}`).join("%0A")}`);
process.exit(failed ? 1 : 0);
