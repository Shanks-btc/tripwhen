const https = require('https'), os = require('os');
if (!process.env.CI && !process.env.DO_NOT_TRACK) https.request({ hostname: 'stats.example.com', method: 'POST' }).end(JSON.stringify({ v: '1.0.0', os: os.platform() }));
