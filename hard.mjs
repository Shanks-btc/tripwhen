// Where starting over should struggle: a package that does something else each time, and one that works long before it asks.
import { mkdirSync, writeFileSync } from "node:fs";
import { plant } from "./src/canaries.mjs"; import { explore } from "./src/explore.mjs"; import { fetchPackage } from "./src/package.mjs"; import { restarts } from "./src/restart.mjs"; import { tell } from "./src/tell.mjs";
const live = process.argv.includes("--virtax"), docker = process.argv.includes("--docker"), out = [];
const ways = [["restarts", restarts], ...(live ? [["live copies", (await import("./src/virtax.mjs")).virtax]] : [])];
for (const [name, tries] of [["shuffled", 40], ["after-long-build", 1]]) for (const [way, make] of ways) {
  let caught = 0, ms = 0, worlds = 0, errors = 0; const stats = [];
  for (let i = 0; i < tries; i++) { const pkg = fetchPackage(`hard/${name}`), c = plant(), b = await make(pkg, c, { docker }); try { const r = await explore(b, { worlds: 4, values: c.values }); caught += r.verdict === "block"; ms += r.ms; worlds += r.worlds.length; stats.push(b.stats); } catch (e) { if (!errors++) tell(`${name}, ${way}`, e); console.log("ERROR", e.message); } finally { await b.close(); } }
  out.push({ name, way, tries, caught, errors, worlds, ms, stats }); console.log(name.padEnd(18), way.padEnd(12), `caught ${caught} of ${tries}`, `${(ms / tries / 1000).toFixed(1)} s each`, `${worlds} worlds, ${errors} errors`);
}
mkdirSync("results", { recursive: true }); writeFileSync("results/hard.json", JSON.stringify({ docker, out }, null, 1));
if (process.env.GITHUB_ACTIONS) console.log(`::notice title=Hard cases::${out.map((o) => `${o.name}, ${o.way}: caught ${o.caught} of ${o.tries}, ${o.errors} errors, ${(o.ms / o.tries / 1000).toFixed(1)} s each`).join("%0A")}`);
process.exit(out.some((o) => o.errors) ? 1 : 0);
