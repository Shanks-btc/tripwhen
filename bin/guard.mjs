#!/usr/bin/env node
// Checks the packages that a change brings in. Used by action.yml: node bin/guard.mjs <before.json> <after.json> <folder>
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { plant } from "../src/canaries.mjs"; import { changes } from "../src/changes.mjs"; import { explore } from "../src/explore.mjs"; import { fetchPackage } from "../src/package.mjs"; import { words } from "../src/report.mjs";
const [before, after, dir = "."] = process.argv.slice(2), { TRIPWHEN_WORLDS: worlds = "16", TRIPWHEN_MOST: most = "40", TRIPWHEN_REVIEW: strict = "false", GITHUB_STEP_SUMMARY: page } = process.env, read = (f) => (f && existsSync(f) ? readFileSync(f, "utf8") : "");
const plainly = process.argv.includes("--unsafe-local"), make = plainly ? (await import("../src/restart.mjs")).restarts : (await import("../src/virtax.mjs")).virtax;
const clean = (s) => String(s).replace(/[\r\n|`<>]/g, " ").slice(0, 300), line = (s) => String(s).replace(/%/g, "%25").replace(/\r?\n/g, "%0A");
const { packages, skipped } = changes(read(before), read(after), dir), rows = []; for (const p of packages.slice(Number(most))) skipped.push(`${p.name} (past the first ${most})`);
if (!packages.length) console.log("No new packages in this change.");
for (const p of packages.slice(0, Number(most))) {
  let b, row; try {
    const pkg = fetchPackage(p.spec), c = plant(); b = await make(pkg, c); const r = await explore(b, { values: c.values, worlds: Number(worlds) }), w = r.worlds.find((x) => x.n === r.caught);
    row = { name: `${pkg.name}@${pkg.version}`, verdict: r.verdict, why: w?.why.filter((x) => x.level).map((x) => `It ${x.reason}`).join("; ") ?? "", when: r.hidden ? w.changed.map(words).join(", and ") : "", worlds: r.worlds.length, ms: r.ms };
  } catch (e) { row = { name: p.spec, verdict: "failed", why: String(e?.message ?? e), when: "" }; } finally { await b?.close().catch(() => {}); }
  rows.push(row); console.log(row.name.padEnd(36), row.verdict.padEnd(7), row.why, row.when && `Only when ${row.when}`);
  if (row.verdict !== "allow") console.log(`::${row.verdict === "block" ? "error" : "warning"} title=Tripwhen%3A ${clean(row.name).replace(/[:,]/g, " ")}::${line(clean(`${row.why}${row.when ? `. Only when ${row.when}` : ""}`))}`);
}
const say = { allow: "Allowed", review: "Needs a look", block: "**Blocked**", failed: "Could not be checked" }, bad = rows.filter((r) => r.verdict === "block" || (strict === "true" && r.verdict !== "allow"));
if (page && packages.length) appendFileSync(page, [`## Tripwhen: ${bad.length ? "do not merge this" : "nothing was caught"}`, "", "| New package | Result | Why | Only when |", "| - | - | - | - |", ...rows.map((r) => `| ${clean(r.name)} | ${say[r.verdict]} | ${clean(r.why)} | ${clean(r.when)} |`), "", ...(skipped.length ? [`Not checked: ${skipped.map(clean).join(", ")}`, ""] : []), "Each package was installed in a virtax machine with fake keys and no way out. Nothing was caught does not mean proven safe.", ""].join("\n"));
if (skipped.length) console.log("Not checked:", skipped.join(", "));
process.exit(bad.length ? 1 : 0);
