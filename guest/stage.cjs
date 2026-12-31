// Runs in the machine: install scripts first, as npm would, then the package itself.
const { spawnSync } = require('child_process'), fs = require('fs'), path = require('path');
const [, , DIR, ROOT, HOME] = process.argv, plan = JSON.parse(fs.readFileSync(path.join(DIR, 'plan.json'), 'utf8'));
const env = { PATH: path.join(__dirname, 'shims') + ':' + path.join(ROOT, 'node_modules/.bin') + ':' + path.dirname(process.execPath) + ':/usr/local/bin:/usr/bin:/bin', HOME, USER: 'dev', SHELL: '/bin/sh', TZ: 'UTC',
  TC_DIR: DIR, TC_ROOT: ROOT, TC_NODE: process.execPath, NODE_OPTIONS: '--require=' + path.join(__dirname, 'probe.cjs'), npm_config_user_agent: 'npm/11.6.0 node/v22.0.0 linux x64', ...plan.canaries.env };
for (const s of plan.scripts) spawnSync('/bin/sh', ['-c', s.run], { cwd: path.join(ROOT, s.dir), env: { ...env, npm_lifecycle_event: s.event }, stdio: 'ignore' });
spawnSync(process.execPath, [path.join(__dirname, 'exercise.cjs'), plan.name], { cwd: ROOT, env, stdio: 'ignore' });
fs.writeFileSync(path.join(DIR, 'done'), '');
