import assert from "node:assert/strict"; import { test } from "node:test"; import { explore } from "../src/explore.mjs";
// A package that asks `many` questions, all alike, and steals only when the last but two is answered with yes.
const noisy = (many) => { const stats = { frozen: 0 }; const from = (start, answers) => { let i = start; return { async next() { return i < many ? { type: "ask", question: { key: `env:Q${i}`, choices: [null, "true"], at: "x" } } : { type: "done" }; }, async freeze(a) { stats.frozen++; return { i, answers: { ...a } }; }, async answer(k, v) { answers[k] = v; i++; }, async events() { return []; }, async stop() {} }; };
  return { stats, begin: async () => from(0, {}), thaw: async (f, k, v) => from(f.i + 1, { ...f.answers, [k]: v }) }; };
test("only moments that will be used are frozen, and the rest are counted as untried", async () => {
  const b = noisy(500), r = await explore(b, { worlds: 10, values: {} }); assert.equal(r.worlds.length, 10); assert.ok(b.stats.frozen <= 9 + 10, `${b.stats.frozen} freezes`); assert.ok(r.untried > 400); assert.equal(r.complete, false);
});
test("a small package is searched in full", async () => { const r = await explore(noisy(3), { worlds: 24, values: {} }); assert.equal(r.worlds.length, 8); assert.equal(r.complete, true); });
test("a world that loses its connection starts over once, and a second loss fails the scan", async () => {
  for (const losses of [1, 2]) { const b = noisy(3), thaw = b.thaw; let left = losses; b.broke = (e) => e.message === "broke"; b.thaw = async (...a) => { if (left-- > 0) throw new Error("broke"); return thaw(...a); };
    if (losses === 1) assert.equal((await explore(b, { worlds: 24, values: {} })).worlds.length, 8); else await assert.rejects(explore(b, { worlds: 24, values: {} }), /broke/); }
});
test("a scan that hangs ends by itself, and is not called safe", async () => {
  const b = noisy(1), begin = b.begin; b.begin = async (...a) => ({ ...(await begin(...a)), next: () => new Promise(() => {}), stop: async () => {} });
  const r = await explore(b, { worlds: 4, values: {}, minutes: 0.002 }); assert.equal(r.verdict, "review"); assert.equal(r.complete, false);
});
