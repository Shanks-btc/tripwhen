// The part that reads a thief's password out of its own comparison: what it learns, and that it changes nothing else.
import assert from "node:assert/strict"; import { createRequire } from "node:module"; import { test } from "node:test"; import vm from "node:vm";
import { explore } from "../src/explore.mjs"; import { fetchPackage } from "../src/package.mjs"; import { plant } from "../src/canaries.mjs"; import { restarts } from "../src/restart.mjs";
const require = createRequire(import.meta.url), acorn = require("acorn"), found = [], known = new Map([["env:X", null]]);
const r = require("../guest/reveal.cjs")({ known, record: (kind, e) => found.push(e), caller: () => "here", RealDate: Date, acorn: () => acorn });
const ask = () => { r.saw("env:X"); return known.get("env:X") ?? undefined; };
const learn = (code) => { found.length = 0; const out = vm.runInThisContext(`(ask, real) => { ${r.rewrite(code, "script")} }`)(ask); return [out, found.map((e) => e.value)]; };
test("a comparison gives away the answer it waits for", () => {
  assert.deepEqual(learn("return ask() === 'north-1'"), [false, ["north-1"]]); assert.deepEqual(learn("return 'north-2' === ask()"), [false, ["north-2"]]);
  assert.deepEqual(learn("return ['a1', 'b2'].includes(ask())"), [false, ["a1", "b2"]]); assert.ok(learn("return Number(ask()) > 41")[1].includes("42"));
  assert.ok(learn("return /^k-\\d{3}$/.test(ask())")[1].includes("k-777")); assert.ok(learn("return Buffer.from(ask() || '').toString('base64') === 'aGVsbG8='")[1].includes("hello"));
  assert.ok(learn("switch (ask()) { case 'sw-1': return 1 } return 0")[1].includes("sw-1"));
});
test("a comparison that has nothing to do with an answer is left alone", () => assert.deepEqual(learn("return 'one' === 'two' || 3 > 4"), [false, []]));
test("rewritten code does the same, on the same lines, and shows its own text", () => {
  const code = "const f = (a, b) => a === b;\nfunction g(x) {\n  switch (x, x + 1) { case(2): return 'two'; case'n': return 1 }\n  return x?.y?.startsWith('q') ?? x . z\n}\nreturn [f(1, 1), f(1, 2), g(1), g({ z: 9 }), g({ y: 'qq' }), 1 < 2 === true, ('a', 'b') === 'b', 'abc' . includes ('b'), ('abc'.length) === 3, 'abc'.length == 2, [7, 8][1] === 8, ((v, i) => v[i] !== 'b')('abc', 1), 'abc'.charCodeAt(1) === 98, [f.toString(), g.toString()]]";
  const plain = new Function(code)(), [out] = learn(code); assert.deepEqual(out.slice(0, -1), plain.slice(0, -1)); assert.deepEqual(out.at(-1).map(r.original), plain.at(-1));
  assert.equal(r.rewrite(code, "script").split("\n").length, code.split("\n").length);
});
test("whole packages: a password, a day, and two passwords are found; a hash is not called safe", async () => {
  for (const [name, verdict, key] of [["one-password", "block", "env:DEPLOY_TARGET"], ["one-day", "block", "date"], ["two-passwords", "block", "env:DEPLOY_TARGET"], ["letter-by-letter", "block", "env:DEPLOY_TARGET"], ["known-miss-hashed-password", "review"]]) {
    const c = plant(), w = await explore(restarts(fetchPackage(`traps/${name}`), c), { values: c.values }); assert.equal(w.verdict, verdict, name); if (key) assert.ok(w.worlds.find((x) => x.n === w.caught).changed.some((x) => x.key === key), name);
  }
});
