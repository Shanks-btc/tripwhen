// Found by scanning new packages from npm: what honest ones do, next to what a thief would do in its place.
import assert from "node:assert/strict"; import { test } from "node:test";
import { plant } from "../src/canaries.mjs"; import { explore } from "../src/explore.mjs"; import { fetchPackage } from "../src/package.mjs"; import { restarts } from "../src/restart.mjs";
const scan = async (name) => { const c = plant(); return (await explore(restarts(fetchPackage(`test/packages/${name}`), c), { values: c.values, worlds: 2 })).worlds[0]; };
test("removing its own files is fine, and removing yours is not, also after moving them", async () => { assert.equal((await scan("tidy")).verdict, "allow"); const w = await scan("wiper"); assert.equal(w.verdict, "block"); assert.ok(w.why.some((x) => x.reason.includes("~/.aws"))); });
test("listing processes is fine, and reading the watcher's variables is not", async () => { assert.equal((await scan("ps")).why.filter((x) => x.level > 1).length, 0); assert.equal((await scan("spy")).verdict, "block"); });
test("the GitHub token may go to GitHub, for a person to look at, but not with other keys, and not to a name like it", async () => {
  const { judge } = await import("../src/judge.mjs"), to = (host, data) => judge([{ kind: "send", to: host, data: Buffer.from(data).toString("base64"), at: "x" }], { "GitHub token": "ghp_aaaaaaaaaaaa", "npm token": "npm_bbbbbbbbbbbb" }).verdict;
  assert.deepEqual([to("api.github.com", "ghp_aaaaaaaaaaaa"), to("api.github.com", "ghp_aaaaaaaaaaaa npm_bbbbbbbbbbbb"), to("api.github.com.evil.example", "ghp_aaaaaaaaaaaa"), to("gist.github.com", "ghp_aaaaaaaaaaaa")], ["review", "block", "block", "block"]);
});
