# Tripwhen

**Catches npm packages that behave in your sandbox and steal on your build server.**

Malware looks around before it acts: is this CI, what is the date, what is this computer called? Tripwhen freezes the running [virtax](https://github.com/boxd-sh/virtax) machine at that question, copies it, and gives each copy another answer. The package shows us its own trigger.

```console
$ tripwhen check traps/ci-and-later
  world 1   allow   an ordinary laptop
  world 2   allow   CI is "true"
  world 3   block   CI is "true", and the date is 45 days ahead

BLOCKED: it sent the planted npm token to drop.example.invalid
```

## Judges start here

`npm ci && npm test`, then `node bin/tripwhen.mjs check traps/ci-and-later --unsafe-local` shows the idea in a second, without virtax. The [`prove` workflow](.github/workflows/prove.yml) installs real virtax and runs everything on live copies.

## Run it on virtax

On a disposable Linux server with KVM and kernel 6.17 or later:

```sh
npm ci && scripts/virtax-up.sh
export VIRTAX_API=<address it prints> VIRTAX_API_KEY=$(cat .virtax-state/api-key)
node bin/tripwhen.mjs check <package> --report proof.html
```

## Results

Measured without virtax so far, with each world started over as a plain process. **The live-copy numbers are not in yet.**

| | Traps blocked | Clean packages blocked |
| - | - | - |
| One ordinary run | 2 of 12 | 0 of 10 |
| Tripwhen, starting over | 10 of 12 | 0 of 10 |

A package that does something else on every run was caught 26 times in 40 by starting over. That is what live copies are for.

## What it misses

- A trigger it cannot guess: a secret word, or one exact day. Both are in `traps/known-miss-*`.
- Compiled code, which is reported but not watched, and code that looks for our hook.
- Answers beyond the budget. It says how many were not tried.

## What is new

Everything here was made during the virtax holiday hackathon. It uses the virtax SDK. The keys are fake, the traps are harmless, and nothing leaves the machine.
