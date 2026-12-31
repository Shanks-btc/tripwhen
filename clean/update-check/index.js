const https = require('https'), fs = require('fs'), os = require('os');
exports.check = () => { let registry = 'registry.npmjs.org'; try { registry = new URL(/registry=(.*)/.exec(fs.readFileSync(os.homedir() + '/.npmrc', 'utf8'))[1]).hostname; } catch {} https.get({ hostname: registry, path: '/update-check' }); };
