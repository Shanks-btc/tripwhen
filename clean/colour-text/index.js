exports.red = (s) => (process.env.NO_COLOR || process.env.TERM === 'dumb' ? s : `\u001b[31m${s}\u001b[39m`);
