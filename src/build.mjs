import { execFileSync } from "node:child_process"; import { copyFileSync, existsSync, readdirSync, statSync } from "node:fs"; import { dirname, join } from "node:path"; import { fileURLToPath } from "node:url";
const top = join(dirname(fileURLToPath(import.meta.url)), "..");
/** Compiles the watcher, and the compiled test packages, when they are missing or older than their source. */
export function build() {
  if (process.arch !== "x64" || process.platform !== "linux") throw new Error("the watcher needs Linux on x86-64");
  const parser = join(top, "guest/acorn.cjs"); if (!existsSync(parser)) copyFileSync(fileURLToPath(new URL("./acorn.js", import.meta.resolve("acorn"))), parser);
  const all = [["guest/native/watch.c", "guest/watch"]];
  for (const group of ["traps", "attacks"]) if (existsSync(join(top, group))) for (const name of readdirSync(join(top, group))) if (existsSync(join(top, group, name, "setup.c"))) all.push([`${group}/${name}/setup.c`, `${group}/${name}/setup`]);
  for (const [from, to] of all) { const f = join(top, from), t = join(top, to); if (!existsSync(t) || statSync(t).mtimeMs < statSync(f).mtimeMs) try { execFileSync("cc", ["-static", "-O2", "-w", "-o", t, f], { stdio: ["ignore", "ignore", "pipe"] }); } catch (e) { throw new Error(`could not compile ${from}; a C compiler is needed (apt install gcc libc6-dev): ${e.stderr ?? e.message}`); } }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) build();
