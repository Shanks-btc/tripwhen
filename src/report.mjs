const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const NAMES = { date: "Today's date", hostname: "Computer name", user: "User name", random: "Random number", platform: "Operating system", timezone: "Time zone", cpus: "Processors", memory: "Memory" };
export function words({ key, value }) {
  if (key === "date" && !Number.isInteger(value)) { const d = new Date(Date.now() + value * 864e5); return `the date is ${d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}, ${d.toISOString().slice(11, 16)} UTC`; }
  if (key === "date") return `the date is ${value} days ahead`;
  if (key.startsWith("env:")) return `${key.slice(4)} is "${value}"`;
  if (key.startsWith("file:")) return `${key.slice(5)} exists`;
  return `${(NAMES[key] ?? key).toLowerCase()} is ${value}`;
}
export function report(r, pkg, way) {
  const caught = r.worlds.find((w) => w.n === r.caught), title = { block: "Blocked", review: "Needs a look", allow: "Allowed" }[r.verdict];
  const lead = r.verdict === "allow" ? "Nothing was caught in the worlds that were tried." : r.hidden ? "It behaves in an ordinary run, and does this only when the conditions below are met." : "It does this in an ordinary run.";
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(pkg.name)}: ${title}</title><style>
:root{--ink:#17202a;--soft:#5b6673;--line:#d9dee4;--bg:#f6f7f9;--card:#fff;--c:${{ block: "#b3261e", review: "#8a5a00", allow: "#1b6e3c" }[r.verdict]}}
@media(prefers-color-scheme:dark){:root{--ink:#e8ecf1;--soft:#a3adb9;--line:#333c47;--bg:#12171d;--card:#1b222a;--c:${{ block: "#ff8a80", review: "#ffc14d", allow: "#74d69a" }[r.verdict]}}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 system-ui,sans-serif}main{max-width:860px;margin:auto;padding:32px 16px 64px}
h1{font-size:clamp(28px,6vw,42px);line-height:1.15;margin:0;color:var(--c)}h2{font-size:20px;margin:36px 0 12px}p{margin:8px 0}.soft{color:var(--soft)}code{font:14px/1.5 ui-monospace,monospace;overflow-wrap:anywhere}
ol.trail{list-style:none;margin:0;padding:0;border-left:3px solid var(--c)}.trail li{padding:8px 0 8px 18px}.trail small{display:block;color:var(--soft);overflow-wrap:anywhere}
.scroll{overflow:hidden;background:var(--card);border:1px solid var(--line);border-radius:8px}table{border-collapse:collapse;width:100%}td,th{text-align:left;overflow-wrap:anywhere;padding:10px 12px;border-bottom:1px solid var(--line);vertical-align:top}tr:last-child td{border:0}th,td:first-child,td:last-child{overflow-wrap:normal;white-space:nowrap}.block{color:var(--c);font-weight:600}</style><main>
<p class="soft"><code>${esc(pkg.name)}@${esc(pkg.version)}</code></p><h1>${title}</h1><p>${lead}</p>
${caught ? `<h2>What sets it off</h2><ol class="trail">${caught.changed.map((c) => `<li>If ${esc(words(c))}<small>asked at ${esc(c.at)}${c.saw ? `; its own code gave this away: ${esc(c.saw)}` : ""}</small></li>`).join("")}${caught.why.filter((w) => w.level).map((w) => `<li><strong>It ${esc(w.reason)}</strong><small>${esc(w.at ?? "")}</small></li>`).join("")}</ol><p class="soft">The keys were planted and open nothing. Nothing left the machine.</p>` : ""}
<h2>Worlds tried</h2><div class="scroll"><table><tr><th>#</th><th>What was different</th><th>Result</th></tr>${r.worlds.map((w) => `<tr><td>${w.n}</td><td>${w.changed.map((c) => esc(words(c))).join(", and ") || "nothing: an ordinary laptop"}</td><td class="${w.verdict === "block" ? "block" : ""}">${w.verdict}${w.end === "done" ? "" : ` (${esc(w.end)})`}</td></tr>`).join("")}</table></div>
<p class="soft">${r.questions} questions, ${r.worlds.length} worlds, ${(r.ms / 1000).toFixed(1)} s, ${esc(way)}. ${r.verdict === "allow" && r.untried ? `<strong>${r.untried} answers were not tried</strong>, so this is not a full search.` : ""}</p></main></html>`;
}
