// The calls to virtax, against the SDK's own stand-in for a cluster. It shows that the calls are right, not that virtax ran.
import assert from "node:assert/strict"; import { test } from "node:test"; import { control } from "virtax/testing";
import { plant } from "../src/canaries.mjs"; import { explore } from "../src/explore.mjs"; import { fetchPackage } from "../src/package.mjs"; import { virtax } from "../src/virtax.mjs";
test("a question freezes the machine, and the other answer starts a copy with no way out", async () => {
  const canaries = plant(), polls = new Map(), stolen = JSON.stringify({ kind: "send", to: "x.example", data: Buffer.from(canaries.env.NPM_TOKEN).toString("base64") });
  let first; const cluster = await control({ exec: (e) => {
    const id = e.machine?.id ?? e.machine ?? e.id, script = e.command[2]; first ??= id;
    if (script.startsWith("n=0; while")) { const n = (polls.get(id) ?? 0) + 1; polls.set(id, n); return { code: 0, output: id === first && n === 1 ? JSON.stringify({ key: "env:CI", choices: [null, "true"], at: "x.js:1" }) : "done\n" }; }
    if (script.includes("events.jsonl")) return { code: 0, output: id === first ? "" : stolen }; return { code: 0, output: "" };
  } });
  process.env.VIRTAX_API = "https://api.virtax.example"; process.env.VIRTAX_API_KEY = "k";
  const b = await virtax(fetchPackage("traps/ci-only"), canaries);
  try { const r = await explore(b, { values: canaries.values }); assert.equal(r.verdict, "block"); assert.equal(r.hidden, true); assert.deepEqual([b.stats.starts, b.stats.frozen], [2, 1]); } finally { await b.close(); }
  const names = cluster.server.calls.map((c) => c.method); assert.equal(names.filter((n) => n === "Machine.Remove").length, 2); for (const n of ["Machine.Capture", "Machine.Create", "Machine.Remove"]) assert.ok(names.includes(n), `${n} in ${[...new Set(names)]}`);
  const made = cluster.server.calls.filter((c) => c.method === "Machine.Create"); assert.equal(made.length, 2); for (const m of made) assert.equal(m.request.devices[0].net.egress.everything, false);
  await cluster.close();
});
