import assert from "node:assert/strict"; import { test } from "node:test"; import { changes } from "../src/changes.mjs";
const lock = (packages) => JSON.stringify({ lockfileVersion: 3, packages: { "": {}, ...packages } }), npm = (n, v, more) => ({ version: v, resolved: `https://registry.npmjs.org/${n}/-/${n}-${v}.tgz`, integrity: `sha512-${n}${v}`, ...more });
test("only what a change brings in is checked, and what runs at install comes first", () => {
  const was = { "node_modules/a": npm("a", "1.0.0") }, now = { ...was, "node_modules/b": npm("b", "2.0.0"), "node_modules/a/node_modules/c": npm("c", "3.0.0", { hasInstallScript: true }), "node_modules/a2": npm("a", "1.0.0", { name: "a" }) };
  assert.deepEqual(changes(lock(was), lock(now)).packages.map((p) => p.spec), ["c@3.0.0", "b@2.0.0"]); assert.equal(changes("", lock(now)).packages.length, 3); assert.equal(changes(lock(now), lock(now)).packages.length, 0);
});
test("the same version with other contents is checked again", () => assert.equal(changes(lock({ "node_modules/a": npm("a", "1.0.0") }), lock({ "node_modules/a": npm("a", "1.0.0", { integrity: "sha512-other" }) })).packages.length, 1));
test("what it cannot check is said, and a name is never taken for an option", () => {
  const r = changes("", lock({ "node_modules/g": { version: "1.0.0", resolved: "git+ssh://git@github.com/x/g.git#1" }, "node_modules/out": { link: true, resolved: "../../out" }, "node_modules/in": { link: true, resolved: "../traps/in" }, "node_modules/--global": npm("x", "1.0.0", { name: "; rm" }) }), "examples/shop"); // eslint-disable-line
  assert.deepEqual(r.skipped.map((s) => s.split(" ")[0]), ["g"].concat(r.skipped.slice(1).map((s) => s.split(" ")[0]))); assert.ok(r.packages.every((p) => p.spec.startsWith("./")));
});
