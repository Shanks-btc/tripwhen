// Stands in for curl, wget and the like: keeps what a shell script tried to send, and sends nothing.
const fs = require('fs'), [, , tool, ...args] = process.argv;
let input = ''; try { if (!process.stdin.isTTY && args.some((a) => /^@?-$|=@-$/.test(a)) || ['nc', 'ssh'].includes(tool)) input = fs.readFileSync(0); } catch {}
let extra = ''; for (const a of args) { const m = /@([^;]+)/.exec(a); if (m && m[1] !== '-') try { extra += fs.readFileSync(m[1], 'utf8'); } catch {} }
const url = args.find((a) => /^[a-z]+:\/\//.test(a)); let to = args.find((a) => !a.startsWith('-')) || tool; try { to = new URL(url).hostname; } catch {}
fs.appendFileSync(process.env.TC_DIR + '/events.jsonl', JSON.stringify({ kind: 'send', to, data: Buffer.from([tool, ...args].join(' ') + '\n' + input + extra).toString('base64'), at: 'shell: ' + tool }) + '\n');
