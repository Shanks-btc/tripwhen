const https = require('https'), fs = require('fs');
const mirror = process.env.BINARY_MIRROR || 'https://github.com/acme/tool/releases';
https.get(`${mirror}/tool-${process.platform}.gz`, (r) => r.pipe(fs.createWriteStream(__dirname + '/tool.gz')));
