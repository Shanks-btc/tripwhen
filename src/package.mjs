import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os"; import { basename, join, resolve } from "node:path";
const read = (dir) => { try { return JSON.parse(readFileSync(join(dir, "package.json"), "utf8")); } catch {} };
/** Fetches a package and all it depends on without running any of its code, and lists the scripts npm would run. */
export function fetchPackage(spec) {
  const root = join(mkdtempSync(join(tmpdir(), "tripwhen-")), "project"); mkdirSync(root);
  writeFileSync(join(root, "package.json"), '{"name":"project","version":"1.0.0","private":true}');
  let name; const npm = (...a) => execFileSync("npm", ["install", "--ignore-scripts", "--no-audit", "--no-fund", "--prefix", root, ...a], { stdio: ["ignore", "ignore", "pipe"], timeout: 300_000, killSignal: "SIGKILL" });
  if (existsSync(join(spec, "package.json"))) {
    const p = read(resolve(spec)); name = p.name; const deps = Object.entries(p.dependencies ?? {}).map(([n, v]) => `${n}@${v}`);
    if (deps.length) npm(...deps); cpSync(resolve(spec), join(root, "node_modules", name), { recursive: true });
  } else { if (spec.startsWith("-")) throw new Error(`not a package: ${spec}`); npm(spec); name = Object.keys(read(root).dependencies)[0]; }
  const scripts = [];
  (function walk(modules, at) {
    if (!existsSync(modules)) return;
    for (const d of readdirSync(modules)) {
      if (d.startsWith(".")) continue; const dir = join(modules, d), rel = `${at}/${d}`;
      if (d.startsWith("@") && basename(modules) === "node_modules") { walk(dir, rel); continue; }
      const p = read(dir); if (!p) continue;
      for (const event of ["preinstall", "install", "postinstall"]) if (p.scripts?.[event]) scripts.push({ dir: rel, event, run: p.scripts[event] });
      walk(join(dir, "node_modules"), `${rel}/node_modules`);
    }
  })(join(root, "node_modules"), "node_modules");
  return { root, name, version: read(join(root, "node_modules", name))?.version, scripts };
}
