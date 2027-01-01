// The calls to virtax, against the SDK's own stand-in for a cluster. It shows that the calls are right, not that virtax ran.
import assert from "node:assert/strict"; import { test } from "node:test"; import { control } from "virtax/testing";
import { plant } from "../src/canaries.mjs"; import { explore } from "../src/explore.mjs"; import { fetchPackage } from "../src/package.mjs"; import { virtax } from "../src/virtax.mjs";
for (const late of [false, true]) test(late ? "a copy that is not at its question fails the scan, and is never called safe" : "a question freezes the machine, and the other answer starts a copy with no way out", async () => {
  const canaries = plant(), polls = new Map(), stolen = JSON.stringify({ kind: "send", to: "x.example", data: Buffer.from(canaries.env.NPM_TOKEN).toString("base64") });
  let first; const cluster = await control({ exec: (e) => {
    const id = e.machine?.id ?? e.machine ?? e.id, script = e.command[2]; if (script.includes("tar -xzf")) first ??= id; // the machine that the package is put in
    if (script.startsWith("n=0; while")) { const n = (polls.get(id) ?? 0) + 1; polls.set(id, n); return { code: 0, output: id === first && n === 1 ? JSON.stringify({ key: "env:CI", choices: [null, "true"], at: "x.js:1" }) : "done\n" }; }
    if (script.startsWith("[ ! -e /tc/answer.json ] && cat")) return { code: 0, output: JSON.stringify({ key: late ? "date" : "env:CI" }) };
    if (script.includes("events.jsonl")) return { code: 0, output: id === first ? "" : stolen }; return { code: 0, output: "" };
  } });
  process.env.VIRTAX_API = "https://api.virtax.example"; process.env.VIRTAX_API_KEY = "k";
  const b = await virtax(fetchPackage("traps/ci-only"), canaries);
  if (late) { await assert.rejects(explore(b, { values: canaries.values }), /not at the question/); await b.close(); return cluster.close(); }
  try { const r = await explore(b, { values: canaries.values }); assert.equal(r.verdict, "block"); assert.equal(r.hidden, true); assert.deepEqual([b.stats.starts, b.stats.frozen], [2, 1]); } finally { await b.close(); }
  const names = cluster.server.calls.map((c) => c.method); assert.equal(names.filter((n) => n === "Machine.Remove").length, 3); for (const n of ["Machine.Capture", "Machine.Create", "Machine.Remove"]) assert.ok(names.includes(n), `${n} in ${[...new Set(names)]}`);
  const made = cluster.server.calls.filter((c) => c.method === "Machine.Create"); assert.equal(made.length, 3, "one that waits for scans, the package's own, and its copy"); const run = made[0].request.start.oci.inside.run; assert.ok(run.command.length && run.args.length, "an image adds its own arguments to a command without any");
  for (const m of made) assert.equal(m.request.devices[0].net.egress.everything, false);
  await cluster.close();
});
test("the image is fetched once, and copied for every scan after that", async () => {
  const cluster = await control({ exec: (e) => ({ code: 0, output: e.command[2].startsWith("n=0; while") ? "done\n" : "" }) }), canaries = plant();
  for (let i = 0; i < 2; i++) { const b = await virtax(fetchPackage("clean/plain-math"), canaries); try { assert.equal((await explore(b, { values: canaries.values })).verdict, "allow"); } finally { await b.close(); } }
  assert.equal(cluster.server.calls.filter((c) => c.method === "Disk.FromImage").length, 1); await cluster.close();
});
test("a machine held still for a capture is asked again, and other refusals are not", async () => {
  const { steady } = await import("../src/virtax.mjs"), refuse = (phase) => Object.assign(new Error("no"), { failure: { code: "wrong-phase", phase } }); let n = 0;
  assert.equal(await steady(async () => { if (n++ < 3) throw refuse("paused"); return "in"; }, { pause: 1 }), "in"); assert.equal(n, 4);
  await assert.rejects(steady(async () => { throw refuse("stopped"); }, { pause: 1 })); await assert.rejects(steady(async () => { throw refuse("paused"); }, { patience: 5, pause: 1 }));
});
