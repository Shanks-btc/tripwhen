// Every trap and every clean package, three ways: one ordinary run, starting over for each answer, and live copies.
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { plant } from "./src/canaries.mjs"; import { explore } from "./src/explore.mjs"; import { fetchPackage } from "./src/package.mjs"; import { restarts } from "./src/restart.mjs"; import { tell } from "./src/tell.mjs";
const live = process.argv.includes("--virtax"), docker = process.argv.includes("--docker"), budget = 24, rows = [];
const ways = [["one run", 1, restarts], ["restarts", budget, restarts], ...(live ? [["live copies", budget, (await import("./src/virtax.mjs")).virtax]] : [])];
for (const group of ["traps", "clean"]) for (const name of readdirSync(group)) for (const [way, worlds, make] of ways) {
  const pkg = fetchPackage(`${group}/${name}`), canaries = plant(), backend = await make(pkg, canaries, { docker });
  try {
    const r = await explore(backend, { worlds, values: canaries.values });
    rows.push({ group, name, way, verdict: r.verdict, worlds: r.worlds.length, questions: r.questions, ms: r.ms, ends: [...new Set(r.worlds.map((w) => w.end))], stats: backend.stats, trigger: r.worlds.find((w) => w.n === r.caught)?.changed.map((c) => `${c.key}=${c.value}`) });
    const x = rows.at(-1); console.log(group.padEnd(6), name.padEnd(20), way.padEnd(12), x.verdict.padEnd(7), String(x.worlds).padStart(3), "worlds", String(x.ms).padStart(7), "ms ", x.ends.join(), (x.trigger ?? []).join(" + "));
  } catch (e) { rows.push({ group, name, way, verdict: "error", error: String(e) }); console.log(group, name, way, "ERROR", e.message); if (!rows.slice(0, -1).some((r) => r.error)) tell(`${name}, ${way}`, e); } finally { await backend.close(); }
}
const table = ["| Way | Traps blocked | Clean packages blocked | Sent to review | Time |", "| - | - | - | - | - |"];
for (const [way] of ways) { const mine = rows.filter((r) => r.way === way), t = mine.filter((r) => r.group === "traps"), c = mine.filter((r) => r.group === "clean");
  table.push(`| ${way} | ${t.filter((r) => r.verdict === "block").length} of ${t.length} | ${c.filter((r) => r.verdict === "block").length} of ${c.length} | ${mine.filter((r) => r.verdict === "review").length} | ${(mine.reduce((a, r) => a + (r.ms ?? 0), 0) / 1000).toFixed(1)} s |`); }
mkdirSync("results", { recursive: true }); writeFileSync("results/bench.json", JSON.stringify({ made: new Date().toISOString(), docker, rows }, null, 1)); writeFileSync("results/bench.md", table.join("\n") + "\n"); console.log("\n" + table.join("\n")); if (process.env.GITHUB_ACTIONS) console.log(`::notice title=Results::${table.join("%0A")}`);
const middle = (key) => { const all = rows.flatMap((r) => r.stats?.[key] ?? []).sort((a, b) => a - b); return all.length ? `${key} median ${all[all.length >> 1]} ms, worst ${all.at(-1)} ms, n=${all.length}` : ""; };
if (live) { const said = ["beginMs", "captureMs", "forkMs"].map(middle).join("%0A"); console.log(process.env.GITHUB_ACTIONS ? `::notice title=Times::${said}` : said); }
process.exit(rows.some((r) => r.verdict === "error") ? 1 : 0);
