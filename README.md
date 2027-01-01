# Tripwhen

**Catches npm packages that behave in your sandbox and steal on your build server.**

**[See a real scan replayed: tripwhen.vercel.app](https://tripwhen.vercel.app)**

Malware looks around before it acts: is this CI, what is the date, what is this computer called? Tripwhen freezes the running [virtax](https://github.com/boxd-sh/virtax) machine at that question, copies it, and gives each copy another answer. The package shows us its own trigger.

```console
$ tripwhen check traps/ci-and-later
  world 1   allow   an ordinary laptop
  world 2   allow   CI is "true"
  world 3   block   CI is "true", and the date is 45 days ahead

BLOCKED: it sent the planted npm token to drop.example.invalid
```

## Judges start here

`npm ci && npm test`, then `node bin/tripwhen.mjs check traps/ci-and-later --unsafe-local` shows the idea in a second, without virtax (Linux on x86-64). [`docs/example.html`](docs/example.html) is the proof it writes. The [`prove` workflow](.github/workflows/prove.yml) installs real virtax and runs everything on live copies. In a fork, **Actions → check → Run workflow** gives a verdict on any npm package by name, on real virtax.

## Run it on virtax

On a disposable x86-64 Linux server with KVM, kernel 6.17 or later and a C compiler:

```sh
npm ci && scripts/virtax-up.sh
export VIRTAX_API=<address it prints> VIRTAX_API_KEY=$(cat .virtax-state/api-key)
node bin/tripwhen.mjs check <package> --report proof.html
```

## Results

On real virtax, on GitHub's free runners ([run](https://github.com/Shanks-btc/tripwhen/actions/runs/53160340103)):

| | One ordinary run | Starting over in Docker | Live copies on virtax |
| - | - | - | - |
| Traps blocked | 2 of 16 | 14 of 16 | 14 of 16 |
| Clean packages blocked | 0 of 10 | 0 of 10 | 0 of 10 |
| A package that acts differently every run | | 24 of 40 | **40 of 40** |
| 8 s of work before the question | | 16.7 s | **11.8 s** |

On simple packages, starting over catches as many and is four times faster: a copy takes 0.4 s to freeze and 0.3 s to start. A live copy goes on from the same moment; a restart may take another path. Each got four tries a package; starting over would catch more with more. We wrote the traps ourselves.

Real packages, by name ([run](https://github.com/Shanks-btc/tripwhen/actions/runs/53160344533)): chalk, express, axios, husky, core-js, sharp and bcrypt are allowed. esbuild needs a look: on an unusual system it fetches with the npm token. It took 5 s for axios and 91 s for esbuild, which asks 790 questions.

## How it works

- `guest/native/watch.c` sits below every program the package starts, in any language, and stops it at the system calls that matter. It answers for the clock, the computer's name and missing files, and it is the whole network: every connection ends there and is read.
- `guest/probe.cjs` asks inside Node, where a variable or a date never becomes a system call.
- `src/explore.mjs` chooses which answers to try, on machines that virtax copies while they run.

## Attack it

`node attacks.mjs --virtax` runs ten packages that kill, blind, avoid or outwait the watcher. Before `watch.c` none was blocked. Now nine are, on virtax too, and the one that stalls needs a look.

## What it misses

- A trigger it cannot guess: a secret word, or one exact day (`traps/known-miss-*`).
- The variables that compiled code reads, unless they are well-known ones.
- What the server would have sent back: nothing reaches the network.
- Answers beyond the budget. It says how many were not tried.

## What is new

Everything here was made during the virtax holiday hackathon. It uses the virtax SDK. The keys are fake, the traps are harmless, and nothing leaves the machine.
