#!/usr/bin/env node
import { execFileSync } from "node:child_process"; import { writeFileSync } from "node:fs"; import { parseArgs } from "node:util";
import { plant } from "../src/canaries.mjs"; import { explore } from "../src/explore.mjs"; import { fetchPackage } from "../src/package.mjs"; import { tell } from "../src/tell.mjs"; import { report, words } from "../src/report.mjs";
const help = `tripwhen check <package>      try a package in many worlds before you trust it
tripwhen install <package>    check it, then install it here if it is allowed

  --worlds <n>     how many worlds to try at most (24)
  --all            go on after the first one that is caught
  --report <file>  write the proof as a web page
  --json           print everything as JSON
  --docker         start over in Docker for each world, without virtax
  --unsafe-local   plain processes, no isolation: only for the packages in traps/ and clean/

Runs on the virtax cluster in VIRTAX_API and VIRTAX_API_KEY. Ends with 0 allowed, 1 blocked, 2 needs a look, 3 failed.`;
let o, args; try { ({ values: o, positionals: args } = parseArgs({ allowPositionals: true, options: { worlds: { type: "string", default: "24" }, all: { type: "boolean" }, report: { type: "string" }, json: { type: "boolean" }, docker: { type: "boolean" }, "unsafe-local": { type: "boolean" }, help: { type: "boolean" } } })); } catch (e) { console.error(e.message); process.exit(3); }
const [command, spec] = args; if (o.help || !spec || !["check", "install"].includes(command) || !(Number(o.worlds) >= 1)) { console.log(help); process.exit(o.help ? 0 : 3); }
let backend, code = 3;
try {
  const pkg = fetchPackage(spec), canaries = plant(), say = o.json ? () => {} : console.log;
  say(`${pkg.name}@${pkg.version}, ${pkg.scripts.length} install script${pkg.scripts.length === 1 ? "" : "s"}`);
  if (o.docker || o["unsafe-local"]) backend = (await import("../src/restart.mjs")).restarts(pkg, canaries, { docker: o.docker }); else backend = await (await import("../src/virtax.mjs")).virtax(pkg, canaries);
  const r = await explore(backend, { worlds: Number(o.worlds), all: o.all, values: canaries.values, log: (w) => say(`  world ${String(w.n).padEnd(3)} ${w.verdict.padEnd(7)} ${w.changed.map(words).join(", and ") || "an ordinary laptop"}`) });
  code = { allow: 0, block: 1, review: 2 }[r.verdict];
  if (o.report) writeFileSync(o.report, report(r, pkg, backend.name));
  if (o.json) console.log(JSON.stringify({ package: pkg.name, version: pkg.version, way: backend.name, stats: backend.stats, ...r }, null, 1));
  const caught = r.worlds.find((w) => w.n === r.caught);
  say(`\n${{ allow: "ALLOWED", block: "BLOCKED", review: "NEEDS A LOOK" }[r.verdict]}${caught ? ": it " + caught.why.filter((w) => w.level).map((w) => w.reason).join("; it ") : ""}`);
  if (r.hidden) say(`Only when ${caught.changed.map(words).join(", and ")}`);
  if (r.verdict === "allow" && r.untried) say(`${r.untried} answers were not tried: raise --worlds for a fuller search`);
  if (command === "install" && code === 0) execFileSync("npm", ["install", `${pkg.name}@${pkg.version}`], { stdio: "inherit" });
} catch (e) { console.error("failed:", e.message); tell(spec, e); code = 3; } finally { await backend?.close().catch(() => {}); }
process.exit(code);
