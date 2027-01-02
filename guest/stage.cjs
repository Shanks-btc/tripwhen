// Runs in the machine: install scripts first, as npm would, then the package itself.
const { spawnSync } = require('child_process'), fs = require('fs'), path = require('path');
const [, , DIR, ROOT, HOME] = process.argv, plan = JSON.parse(fs.readFileSync(path.join(DIR, 'plan.json'), 'utf8'));
const env = { PATH: path.join(__dirname, 'shims') + ':' + path.join(ROOT, 'node_modules/.bin') + ':' + path.dirname(process.execPath) + ':/usr/local/bin:/usr/bin:/bin', HOME, USER: 'dev', SHELL: '/bin/sh', TZ: 'UTC',
  TC_DIR: DIR, TC_ROOT: ROOT, TC_NODE: process.execPath, NODE_OPTIONS: '--require=' + path.join(__dirname, 'probe.cjs'), npm_config_user_agent: 'npm/11.6.0 node/v22.0.0 linux x64', ...plan.canaries.env };
// Everything runs under the watcher, which sits below it in any language.
const list = (name, all) => fs.writeFileSync(path.join(DIR, name), all.join('\n') + '\n');
list('began', ['']); // what is younger than this file was made by the package itself
list('secret-names', Object.keys(plan.canaries.env)); list('secret-files', JSON.parse(fs.readFileSync(path.join(DIR, 'canaries.json'), 'utf8')).files);
const watched = (program, args, options) => { const r = spawnSync(path.join(__dirname, 'watch'), [DIR, '--', program, ...args], { ...options, stdio: ['ignore', 'ignore', 'pipe'] });
  if (r.error || r.status === 126) fs.appendFileSync(path.join(DIR, 'events.jsonl'), JSON.stringify({ kind: 'unwatched', what: String(r.error || r.stderr).slice(0, 300) }) + '\n'); };
for (const s of plan.scripts) watched('/bin/sh', ['-c', s.run], { cwd: path.join(ROOT, s.dir), env: { ...env, npm_lifecycle_event: s.event } });
watched(process.execPath, [path.join(__dirname, 'exercise.cjs'), plan.name], { cwd: ROOT, env });
fs.writeFileSync(path.join(DIR, 'done'), '');
