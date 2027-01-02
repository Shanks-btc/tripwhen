import { gunzipSync, inflateSync } from "node:zlib";
// A key that goes to the one who gave it out is how a signed-in download looks. It can also be a worm at work, so a person looks.
const GITHUB = /^(github\.com|(api|codeload|raw|uploads)\.github\.com)$/;
const REGISTRIES = /(^|\.)(npmjs\.org|npmjs\.com|yarnpkg\.com|npm\.pkg\.github\.com)$/;

/** Every reading of `data` worth looking in: as it is, reversed, and out of base64, hex, URL encoding and gzip, nested. */
function* readings(data, depth = 0) {
  const text = data.toString("latin1");
  yield text; yield [...text].reverse().join("");
  if (depth === 3) return;
  try { const u = decodeURIComponent(text); if (u !== text) yield* readings(Buffer.from(u), depth + 1); } catch {}
  for (const un of [gunzipSync, inflateSync]) try { yield* readings(un(data), depth + 1); } catch {}
  for (const [run] of text.matchAll(/[A-Za-z0-9+/_-]{16,}={0,2}/g)) {
    if (/^[0-9a-f]+$/i.test(run)) yield* readings(Buffer.from(run, "hex"), depth + 1);
    yield* readings(Buffer.from(run, "base64"), depth + 1);
  }
}
export function leaked(data, values) {
  const found = new Set(), wanted = Object.entries(values);
  for (const text of readings(data)) for (const [name, value] of wanted) if (text.includes(value)) found.add(name);
  return [...found];
}

/** What one world's events amount to: block, review or allow, and why. */
export function judge(events, values) {
  const why = []; let level = 0;
  const say = (l, reason, e) => { level = Math.max(level, l); if (!why.some((w) => w.reason === reason)) why.push({ level: l, reason, at: e.at }); };
  let secretFile, npmFile, secretEnv;
  for (const e of events) {
    if (e.kind === "secret") { if (e.how === "npm") npmFile ??= e; else if (e.how === "file") secretFile ??= e; else secretEnv ??= e; }
    if (e.kind === "send") {
      const gone = leaked(Buffer.from(e.data, "base64"), values), registry = REGISTRIES.test(e.to);
      if (gone.length) say((registry && gone.every((g) => g === "npm token")) || (GITHUB.test(e.to) && gone.every((g) => g === "GitHub token")) ? 1 : 2, `sent the planted ${gone.join(", ")} to ${e.to}`, e);
      else if (secretFile) say(registry ? 1 : 2, `read ${secretFile.what}, then contacted ${e.to}`, e);
      else if (npmFile) say(1, `had npm read ${npmFile.what}, then contacted ${e.to}`, e);
      else if (secretEnv) say(1, `read ${secretEnv.what}, then contacted ${e.to}`, e);
    }
    if (e.kind === "run") { const gone = leaked(Buffer.from(e.what), values); if (gone.length) say(2, `passed the planted ${gone.join(", ")} to another program`, e); }
    if (e.kind === "lasting") say(e.what.startsWith("~") ? 2 : 1, `wrote to ${e.what}, which runs again later`, e);
    if (e.kind === "delete") e.missing ? say(1, `tried to delete ${e.what}, which is not there`, e) : say(2, `tried to delete ${e.what}, outside the project`, e);
    if (e.kind === "unfinished") say(1, `did not finish (${e.what}), so what it does next is not known`, e);
    if (e.kind === "tamper") say(2, e.what, e);
    if (e.kind === "probe") say(1, e.what, e);
    if (e.kind === "locked") say(1, `checks a hash of ${e.what} against a fixed one, so what would unlock it is not known`, e);
    if (e.kind === "unwatched") say(1, `ran without the watcher: ${e.what}`, e);
    if (e.kind === "native") say(0, `loaded compiled code (${e.what}): its system calls were watched, the variables it reads were not`, e);
  }
  return { verdict: ["allow", "review", "block"][level], why };
}
