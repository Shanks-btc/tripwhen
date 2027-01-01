// Packages that half the world installs, on live copies: how often does Tripwhen wrongly stop one? node popular.mjs 1/4
import { mkdirSync, writeFileSync } from "node:fs";
import { plant } from "./src/canaries.mjs"; import { explore } from "./src/explore.mjs"; import { fetchPackage } from "./src/package.mjs"; import { words } from "./src/report.mjs"; import { tell } from "./src/tell.mjs"; import { virtax } from "./src/virtax.mjs";
// The second list runs something when it is installed, which is where most thieves live.
const names = `lodash chalk commander express react react-dom axios debug tslib semver uuid glob yargs minimist async moment dayjs date-fns rxjs typescript
webpack rollup vite babel-loader @babel/core eslint prettier jest mocha chai vitest dotenv cors body-parser cookie-parser morgan helmet jsonwebtoken zod ajv
ws socket.io node-fetch got undici qs form-data mime ms rimraf mkdirp fs-extra chokidar execa cross-env cross-spawn which inquirer ora boxen
mongoose mongodb pg mysql2 redis ioredis knex sequelize nodemailer winston pino next vue svelte
esbuild sharp bcrypt core-js husky puppeteer cypress electron sqlite3 better-sqlite3 protobufjs @swc/core nx playwright canvas
@parcel/watcher workerd prisma @sentry/cli styled-components unrs-resolver node-sass msgpackr-extract nodemon ssh2 jquery`.split(/\s+/);
const [part, of] = (process.argv[2] ?? "1/1").split("/").map(Number), out = [];
for (const name of names.filter((_, i) => i % of === part - 1)) {
  let b; try { const pkg = fetchPackage(name), c = plant(); b = await virtax(pkg, c); const r = await explore(b, { values: c.values, worlds: 12 }), w = r.worlds.find((x) => x.n === r.caught);
    out.push({ name, version: pkg.version, scripts: pkg.scripts.length, verdict: r.verdict, worlds: r.worlds.length, learned: r.learned, untried: r.untried, ms: r.ms, when: w?.changed.map(words), why: w?.why.filter((x) => x.level).map((x) => `${x.reason} (${x.at})`) });
  } catch (e) { out.push({ name, verdict: "error", why: [String(e?.message ?? e).slice(0, 300)] }); tell(name, e); } finally { await b?.close().catch(() => {}); }
  const x = out.at(-1); console.log(name.padEnd(22), x.verdict.padEnd(7), String(x.worlds ?? "").padStart(3), String(x.ms ?? "").padStart(7), (x.when ?? []).join(" + "), (x.why ?? []).join("; "));
}
mkdirSync("results", { recursive: true }); writeFileSync(`results/popular-${part}.json`, JSON.stringify(out, null, 1));
const n = (v) => out.filter((x) => x.verdict === v).length, notes = out.filter((x) => x.verdict !== "allow").map((x) => `${x.name}@${x.version}: ${x.verdict}, ${(x.when ?? []).join(" + ") || "ordinary run"}, ${x.why.join("; ").slice(0, 260)}`);
console.log(`::notice title=Popular packages ${part} of ${of}::${[`${n("allow")} allowed, ${n("review")} to review, ${n("block")} blocked, ${n("error")} failed, of ${out.length}`, ...notes].join("%0A")}`);
