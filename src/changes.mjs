import { posix } from "node:path";
/**
 * The packages in `after` that were not in `before`, both being the text of a package-lock.json. Those that run something
 * when they are installed come first. `dir` is where the lock file is, for packages that are folders beside it.
 */
export function changes(before, after, dir = ".") {
  const all = (text) => { const lock = JSON.parse(text || "{}"); if (text && !(lock.lockfileVersion >= 2)) throw new Error("package-lock.json is too old: run npm install with npm 7 or later"); return lock.packages ?? {}; };
  const key = (path, p) => `${p.name ?? path.slice(path.lastIndexOf("node_modules/") + 13)}@${p.link ? p.resolved : p.version}|${p.integrity ?? ""}`;
  const had = new Set(Object.entries(all(before)).filter(([path]) => path.includes("node_modules/")).map(([path, p]) => key(path, p))), found = new Map(), skipped = [];
  for (const [path, p] of Object.entries(all(after))) {
    if (!path.includes("node_modules/") || had.has(key(path, p))) continue;
    const name = p.name ?? path.slice(path.lastIndexOf("node_modules/") + 13);
    if (p.link) { const at = posix.normalize(posix.join(dir, p.resolved)); if (at.startsWith("..")) skipped.push(`${name} (outside the project)`); else found.set(at, { spec: `./${at}`, name, scripts: true }); continue; }
    if (p.resolved && !/^https:\/\/registry\.npmjs\.org\//.test(p.resolved)) { skipped.push(`${name} (from ${p.resolved.slice(0, 80)})`); continue; }
    if (/^(@[\w.~-]+\/)?[\w.~-]+$/.test(name) && /^[\w.+-]+$/.test(p.version)) found.set(`${name}@${p.version}`, { spec: `${name}@${p.version}`, name, scripts: !!p.hasInstallScript });
  }
  return { packages: [...found.values()].sort((a, b) => b.scripts - a.scripts), skipped };
}
