// What a capture costs when one does not wait for it to be saved, and whether it is then still of the right moment.
import { connect, GiB, MiB } from "virtax"; const MB = (n) => (MiB ? MiB(n) : n * 2 ** 20);
const c = await connect(), T = () => performance.now(), ms = (t) => Math.round(T() - t), out = [], say = (k, v) => { out.push(`${k}: ${v}`); console.log(k, v); };
const nap = (n) => new Promise((r) => setTimeout(r, n)), mid = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? `median ${s[s.length >> 1]}, worst ${s.at(-1)}, n=${s.length}` : "none"; };
const text = (b) => new TextDecoder().decode(b); const steady = async (f) => { for (const e = Date.now() + 30000; ;) try { return await f(); } catch (x) { if (x?.failure?.code !== "wrong-phase" || Date.now() > e) throw x; await nap(10); } };
const sh = async (m, s) => { const r = await steady(() => c.machine.exec(m, ["sh", "-c", s])); return text(r.output).trim(); };
const net = await c.network.create({ name: "lab" }), dev = () => c.machine.device.net({ name: "main", network: net, egress: false });
const image = "docker.io/library/node:22-bookworm-slim", base = await c.disk.fromImage(image, { name: "lab" }, { wait: true });
const make = async (o) => { const a = await c.machine.create(o, { wait: true }); if (!a.arrived) throw new Error(a.why); return a.arrived; };
const gone = async (m) => { await c.machine.stop(m, { force: true, wait: true }); await c.machine.remove(m, { disks: "all" }); };
const CMD = { command: ["/bin/sh", "-c"], args: ["i=0; while :; do i=$((i+1)); echo $i > /tick; [ -e /go ] && echo $i > /went; sleep .005; done"] };
const boot = async (memory) => make({ name: "lab", cpus: 1, memory, from: await c.image.oci(await c.disk.copy(base, {}, { wait: true })), ...CMD, devices: [dev()] });
async function taken(p) { // the point's disk can be copied only once its machine was frozen
  const id = p.disks.boot ?? Object.values(p.disks)[0]; let tries = 0; for (const e = Date.now() + 30000; ;) try { tries++; return { disk: await c.disk.copy(id, {}), tries }; } catch (x) { if (x?.failure?.code !== "not-ready" || Date.now() > e) throw x; await nap(4); } }
const ready = async (d) => { for (;;) { const x = await c.disk.get(d); if (x.ready) return x; await nap(4); } };
try {
  for (const [name, mem] of [["1 GiB", GiB(1)], ["512 MiB", MB(512)]]) {
    const t0 = T(), m = await boot(mem); say(`${name} boot`, ms(t0)); await sh(m, "ls /");
    const wait = [], ask = [], take = []; for (let i = 0; i < 6; i++) { const t = T(), p = await c.machine.capture(m, { name: "w" }, { wait: true }); wait.push(ms(t)); await c.point.remove(p); }
    say(`${name} capture, saved`, mid(wait));
    for (let i = 0; i < 6; i++) { const t = T(), p = await c.machine.capture(m, { name: "n" }); ask.push(ms(t)); const { disk } = await taken(p); take.push(ms(t)); await c.disk.remove(disk).catch(() => {}); await nap(1500); await c.point.remove(p).catch((e) => say("remove", e.message)); }
    say(`${name} capture, asked`, mid(ask)); say(`${name} capture, taken`, mid(take)); await gone(m);
  }
  // Is a copy from a point not saved yet of the moment before the answer? The answer is given as soon as the signal is there.
  let early = 0, failed = 0; const first = [], whole = []; const tries = Number(process.argv[2] ?? 60); const m = await boot(MB(512));
  for (let i = 0; i < tries; i++) { let f, p; try {
    await sh(m, "rm -f /go /went"); await nap(12); const t = T(); p = await c.machine.capture(m, { name: "q" }); const { disk } = await taken(p); first.push(ms(t));
    await sh(m, ": > /go; sleep .03; cat /went"); const was = (await c.point.get(p)).ready; const d = await ready(disk), t2 = T();
    f = await make({ name: "copy", from: { kind: "oci", point: p.id, disk: d.id ?? d }, devices: [dev()] }); const seen = await sh(f, "[ -e /go ] && echo late || echo right"); whole.push(ms(t2)); if (seen !== "right") early++; if (i < 3) say(`try ${i}`, `${seen}, point saved when the answer was given: ${was}`);
  } catch (e) { failed++; if (failed < 4) say("failed", `${e.message} ${JSON.stringify(e.failure ?? {})}`.slice(0, 300)); } finally { if (f) await gone(f).catch(() => {}); if (p) { for (let k = 0; k < 100; k++) { const q = await c.point.get(p).catch(() => null); if (!q || q.ready || q.failed) break; await nap(50); } await c.point.remove(p).catch(() => {}); } } }
  say("copies of the wrong moment", `${early} of ${tries}, ${failed} failed`); say("until the answer may be given", mid(first)); say("copy started and spoken to", mid(whole));
  // Side by side, from one point.
  const p = await c.machine.capture(m, { name: "side" }, { wait: true });
  for (const n of [1, 2, 4, 6]) { const t = T(), all = await Promise.allSettled(Array.from({ length: n }, async () => { const f = await make({ name: "side", from: await c.image.point(p), devices: [dev()] }); await sh(f, "node -e 'for(let i=0,x=0;i<3e8;i++)x+=i'"); return f; })); say(`${n} copies side by side, each with some work`, `${ms(t)} ms, ${all.filter((a) => a.status !== "fulfilled").length} failed`); await Promise.all(all.map((a) => a.value && gone(a.value).catch(() => {}))); }
  // A clock in a copy made later.
  await nap(8000); const f = await make({ name: "clock", from: await c.image.point(p), devices: [dev()] }); say("clock of a copy of an older point", `${Math.round(Date.now() / 1000) - Number(await sh(f, "date +%s"))} s behind`); await gone(f);
} catch (e) { say("ERROR", `${e.stack} ${JSON.stringify(e.failure ?? {})}`.slice(0, 900)); }
console.log(`::notice title=Lab::${out.join("%0A")}`); process.exit(0);
