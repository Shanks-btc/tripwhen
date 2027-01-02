import { spawn } from "node:child_process"; import { randomUUID } from "node:crypto";
import { cpSync, existsSync, mkdtempSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { cpus, tmpdir } from "node:os"; import { dirname, join } from "node:path"; import { fileURLToPath } from "node:url";
import { build } from "./build.mjs";
const GUEST = join(dirname(fileURLToPath(import.meta.url)), "../guest"), nap = (ms) => new Promise((r) => setTimeout(r, ms));
/**
 * The comparison: no live copies. Every other answer means starting over and running up to the same question again.
 * `docker` runs each world in a container without a network; without it they are plain processes, for our own traps only.
 */
export function restarts(pkg, canaries, { docker = false, limit = 60_000 } = {}) {
  build(); const stats = { starts: 0, frozen: 0 };
  async function run(answers) {
    stats.starts++;
    const top = mkdtempSync(join(tmpdir(), "world-")), at = (n) => join(top, "tc", n), home = join(top, "home");
    mkdirSync(join(top, "tc")); cpSync(pkg.root, join(top, "project"), { recursive: true }); cpSync(GUEST, join(top, "guest"), { recursive: true });
    for (const [file, text] of Object.entries(canaries.home)) { mkdirSync(dirname(join(home, file)), { recursive: true }); writeFileSync(join(home, file), text); }
    const base = docker ? "/w" : top;
    writeFileSync(at("empty"), ""); writeFileSync(at("answers.json"), JSON.stringify(answers));
    writeFileSync(at("plan.json"), JSON.stringify({ ...pkg, canaries })); writeFileSync(at("canaries.json"), JSON.stringify({ env: canaries.env, files: Object.keys(canaries.home).map((f) => `${base}/home/${f}`) }));
    const args = [`${base}/guest/stage.cjs`, `${base}/tc`, `${base}/project`, `${base}/home`], id = "world-" + randomUUID();
    const child = docker ? spawn("docker", ["run", "--rm", "--name", id, "--network", "none", "--user", `${process.getuid()}`, "-v", `${top}:/w`, "node:22-bookworm-slim", "node", ...args], { stdio: "ignore" })
      : spawn(process.execPath, args, { stdio: "ignore", detached: true });
    const until = Date.now() + limit; let over = false; child.on("exit", () => { over = true; }); child.on("error", () => { over = true; });
    return {
      async next() {
        for (;;) {
          if (existsSync(at("done"))) return { type: "done" };
          if (existsSync(at("ask.json")) && !existsSync(at("answer.json"))) try { return { type: "ask", question: JSON.parse(readFileSync(at("ask.json"), "utf8")) }; } catch {}
          if (over && !existsSync(at("done"))) return { type: "ended early" };
          if (Date.now() > until) return { type: "too long" };
          await nap(4);
        }
      },
      async freeze(known) { stats.frozen++; return { answers: { ...known } }; },
      async answer(key, value) { writeFileSync(at("answer.tmp"), JSON.stringify({ key, value })); renameSync(at("answer.tmp"), at("answer.json")); while (existsSync(at("answer.json"))) await nap(2); },
      async events() { return existsSync(at("events.jsonl")) ? readFileSync(at("events.jsonl"), "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : []; },
      async stop() { if (docker) spawn("docker", ["rm", "-f", id], { stdio: "ignore" }); else try { process.kill(-child.pid, "SIGKILL"); } catch {} await nap(5); try { rmSync(top, { recursive: true, force: true, maxRetries: 3 }); } catch {} },
    };
  }
  return { name: docker ? "docker restarts" : "process restarts", stats, side: Math.max(1, Math.min(4, cpus().length)), begin: () => run({}), thaw: (frozen, key, value) => run({ ...frozen.answers, [key]: value }), async close() {} };
}
