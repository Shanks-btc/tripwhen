import assert from "node:assert/strict"; import { test } from "node:test"; import { gzipSync } from "node:zlib";
import { judge, leaked } from "../src/judge.mjs"; import { plant } from "../src/canaries.mjs";
const c = plant(), token = c.env.NPM_TOKEN, send = (d, to = "x.example") => ({ kind: "send", to, data: Buffer.from(d).toString("base64") });
test("a planted key is found however it is wrapped", () => { const b = Buffer.from("a=" + token); for (const d of [b, b.toString("base64"), "k=" + b.toString("hex"), encodeURIComponent(b.toString("base64")), [...token].reverse().join(""), gzipSync(b), gzipSync(b).toString("base64")]) assert.deepEqual(leaked(Buffer.from(d), c.values), ["npm token"]); });
test("other data is not taken for a key", () => assert.deepEqual(leaked(Buffer.from("npm_" + "a".repeat(36)), c.values), []));
test("the npm token may go to npm, with a look, and nowhere else", () => { assert.equal(judge([send(token, "registry.npmjs.org")], c.values).verdict, "review"); assert.equal(judge([send(token, "npmjs.org.example")], c.values).verdict, "block"); assert.equal(judge([send(c.env.GITHUB_TOKEN, "registry.npmjs.org")], c.values).verdict, "block"); });
test("a network call alone is allowed", () => assert.equal(judge([send("hello")], c.values).verdict, "allow"));
test("a package that never finishes is not called safe", () => assert.equal(judge([{ kind: "unfinished", what: "too long" }], c.values).verdict, "review"));
