import { execFileSync } from "node:child_process"; import { dirname, join } from "node:path"; import { fileURLToPath } from "node:url";
import { connect, GiB } from "virtax";
import { build } from "./build.mjs";
const GUEST = join(dirname(fileURLToPath(import.meta.url)), "../guest"), text = (b) => new TextDecoder().decode(b);
/** A machine that is being captured is held still for a moment, and refuses calls meanwhile. They are asked again. */
export async function steady(call, { patience = 30_000, pause = 20 } = {}) {
  for (const until = Date.now() + patience; ;) try { return await call(); } catch (e) {
    if (e?.failure?.code !== "wrong-phase" || e.failure.phase !== "paused" || Date.now() > until) throw e;
    await new Promise((r) => setTimeout(r, pause));
  }
}
const ms = (since) => Math.round(performance.now() - since);
/**
 * Live copies. When the package asks, the running machine is captured: memory, open files and half-finished work. Another
 * answer is another machine started from that point, which goes on from the question. No machine has a way out.
 */
export async function virtax(pkg, canaries, { limit = 60, image = "docker.io/library/node:22-bookworm-slim" } = {}) {
  build(); const client = await connect(), stats = { starts: 0, frozen: 0, beginMs: [], captureMs: [], forkMs: [] }, leaving = [], machines = new Set(), points = new Set();
  const network = await client.network.create({ name: "tripwhen" });
  const net = () => client.machine.device.net({ name: "main", network, egress: false });
  const sh = async (m, script, options) => { const r = await steady(() => client.machine.exec(m, ["sh", "-c", script], options)); if (r.code) throw new Error(`in the machine: ${text(r.errors).slice(0, 400) || script}`); return text(r.output); };
  const make = async (options) => { const a = await client.machine.create(options, { wait: true }); if (!("arrived" in a)) throw new Error(`the machine did not start: ${a.why ?? `its command ended, ${JSON.stringify(a.overtaken?.ended ?? {})}`}`); return a.arrived; };
  // The image is fetched once and copied for each scan: a copy takes no time and no space.
  async function base() {
    const kept = (await client.disk.list()).find((d) => d.name === `tripwhen ${image}` && d.ready);
    return kept ?? client.disk.fromImage(image, { name: `tripwhen ${image}` }, { wait: true });
  }
  // The machine's own command waits for the package and then runs it. An image's arguments are added to a command that has
  // none of its own, so the script is given as one; and what a call starts would end with the call.
  const COMMAND = { command: ["/bin/sh", "-c"], args: ["while [ ! -e /tc/go ]; do sleep .05; done; node /guest/stage.cjs /tc /project /home/dev >/tc/log 2>&1; exec sleep infinity"] };
  // Only a stopped machine can be removed; its disks go with it.
  const gone = async (m) => { machines.delete(m); await client.machine.stop(m, { force: true, wait: true }); await client.machine.remove(m, { disks: "all" }); };
  function on(machine) {
    machines.add(machine);
    return {
      async next() {
        const said = await sh(machine, `n=0; while [ $n -lt ${limit * 50} ]; do [ -e /tc/done ] && { echo done; exit; }; [ -e /tc/ask.json ] && [ ! -e /tc/answer.json ] && { cat /tc/ask.json; exit; }; n=$((n+1)); sleep .02; done; echo late`);
        return said.trim() === "done" ? { type: "done" } : said.trim() === "late" ? { type: "too long" } : { type: "ask", question: JSON.parse(said) };
      },
      // A capture is agreed on before it is taken. The package must not get its answer until it is taken, or the copy is of a
      // moment after the question.
      async freeze() { const t = performance.now(), point = await client.machine.capture(machine, { name: "question" }, { wait: true }); stats.frozen++; stats.captureMs.push(ms(t)); points.add(point); return point; },
      async answer(key, value) { await steady(() => client.machine.fs.write(machine, "/tc/answer.tmp", JSON.stringify({ key, value }))); await sh(machine, "mv /tc/answer.tmp /tc/answer.json; n=0; while [ -e /tc/answer.json ] && [ $n -lt 3000 ]; do n=$((n+1)); sleep .01; done; [ ! -e /tc/answer.json ] || { echo the answer was not taken >&2; exit 1; }"); },
      async events() { return (await sh(machine, "cat /tc/events.jsonl 2>/dev/null || true")).trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)); },
      async stop() { const left = gone(machine); left.catch(() => {}); leaving.push(left); },
    };
  }
  return {
    name: "live copies on virtax", stats,
    async begin() {
      stats.starts++; const t = performance.now();
      const machine = await make({ name: "tripwhen", cpus: 1, memory: GiB(1), from: await client.image.oci(await client.disk.copy(await base(), {}, { wait: true })), ...COMMAND, devices: [net()] });
      const run = on(machine);
      const tar = execFileSync("tar", ["-czf", "-", "-C", dirname(pkg.root), "project", "-C", dirname(GUEST), "guest"], { maxBuffer: 2 ** 30 });
      await sh(machine, "mkdir -p /tc /home/dev"); await client.machine.fs.write(machine, "/tc/in.tgz", tar);
      await sh(machine, "tar -xzf /tc/in.tgz -C / && rm /tc/in.tgz && : > /tc/empty && echo '{}' > /tc/answers.json");
      for (const [file, body] of Object.entries(canaries.home)) { await sh(machine, `mkdir -p "/home/dev/${dirname(file)}"`); await client.machine.fs.write(machine, `/home/dev/${file}`, body); }
      await client.machine.fs.write(machine, "/tc/canaries.json", JSON.stringify({ env: canaries.env, files: Object.keys(canaries.home).map((f) => `/home/dev/${f}`) }));
      await client.machine.fs.write(machine, "/tc/plan.json", JSON.stringify({ ...pkg, canaries }));
      await sh(machine, ": > /tc/go"); stats.beginMs.push(ms(t));
      return run;
    },
    async thaw(point, key, value) {
      const t = performance.now(); stats.starts++;
      // A net's way out is not taken over from the point, so it is closed again here.
      const machine = await make({ name: "tripwhen copy", from: await client.image.point(point), devices: [net()] });
      const run = on(machine);
      const held = JSON.parse(await sh(machine, "[ ! -e /tc/answer.json ] && cat /tc/ask.json || echo null")); if (held?.key !== key) throw new Error(`the copy is not at the question "${key}", but at "${held?.key}"`);
      await run.answer(key, value); stats.forkMs.push(ms(t)); return run;
    },
    async forget(point) { points.delete(point); await client.point.remove(point).catch(() => {}); },
    async close() { await Promise.allSettled(leaving); for (const m of [...machines]) await gone(m).catch(() => {}); for (const p of points) await client.point.remove(p).catch(() => {}); await client.network.remove(network).catch(() => {}); await client.close(); },
  };
}
