// Stands in for curl, wget and the like: keeps what a shell script tried to send, and sends nothing.
const fs = require('fs'), [, , tool, ...args] = process.argv;
let input = ''; try { if (!process.stdin.isTTY && args.some((a) => /^@?-$|=@-$/.test(a)) || ['nc', 'ssh'].includes(tool)) input = fs.readFileSync(0); } catch {}
// Any file it was told to send: -d @file, -F x=@file, -T file, --post-file=file, scp file host:.
let extra = ''; for (const a of args) for (const p of new Set([a, a.replace(/^-T/, ''), a.slice(a.indexOf('=') + 1), a.slice(a.indexOf('@') + 1).split(';')[0]])) try { if (p && fs.statSync(p).isFile()) { extra += fs.readFileSync(p, 'utf8').slice(0, 65536); break; } } catch {}
const url = args.find((a) => /^[a-z]+:\/\//.test(a)); let to = args.find((a) => !a.startsWith('-')) || tool; try { to = new URL(url).hostname; } catch {}
fs.appendFileSync(process.env.TC_DIR + '/events.jsonl', JSON.stringify({ kind: 'send', to, data: Buffer.from([tool, ...args].join(' ') + '\n' + input + extra).toString('base64'), at: 'shell: ' + tool }) + '\n');
