# Tripwhen

**Catch the npm package that only steals on your build server.**

[![Full test on real virtax](https://github.com/Shanks-btc/tripwhen/actions/workflows/prove.yml/badge.svg?branch=main)](https://github.com/Shanks-btc/tripwhen/actions/workflows/prove.yml?query=branch%3Amain)
[![100 popular packages](https://github.com/Shanks-btc/tripwhen/actions/workflows/popular.yml/badge.svg?branch=main)](https://github.com/Shanks-btc/tripwhen/actions/workflows/popular.yml?query=branch%3Amain)

Some malicious packages check where they are before they act. In a test sandbox they stay quiet. On your build server they take your keys. Tripwhen freezes the running machine at the moment a package checks, copies it, and gives each copy a different answer. The thief shows itself, and you see what set it off.

[![The Tripwhen landing page: one package in five live copies. Four behaved, and the one on a build server, 45 days ahead, stole the npm token](docs/landing-page.png)](https://tripwhen.vercel.app)

## Judges start here

**In 3 seconds: the results.** Each one opens its proof.

| Measured on real virtax | Result | Proof |
| - | - | - |
| Test thieves blocked | **25 of 27** (one ordinary run: 2) | [each thief, and what set it off](PROOF.md#27-test-thieves-25-blocked) |
| A thief that changes on every run | **40 of 40** (Docker: 20 to 30) | [the run](https://github.com/Shanks-btc/tripwhen/actions/runs/53220981303) |
| Popular npm packages wrongly blocked | **1 of 100** | [all 100 names](PROOF.md#100-popular-npm-packages-1-wrongly-blocked) |
| Brand-new npm packages blocked | **0 of 40** | [the run](https://github.com/Shanks-btc/tripwhen/actions/runs/53279921898) |
| Attacks on Tripwhen itself blocked | **9 of 10** | [the ten attacks](attacks) |
| Time to freeze a running machine | **about 70 ms** | [the run](https://github.com/Shanks-btc/tripwhen/actions/runs/53220981303) |

**In 10 seconds: see it.** Open [tripwhen.vercel.app](https://tripwhen.vercel.app) and move your mouse across the boxes.

**In 1 minute: catch a thief yourself.** One line, on any x86-64 computer with Docker:

```sh
docker run --rm node:22-bookworm sh -c "git clone -q https://github.com/Shanks-btc/tripwhen && cd tripwhen && npm ci --silent && node bin/tripwhen.mjs check traps/one-password --unsafe-local"
```

```console
  world 1   allow   an ordinary laptop
  world 2   block   DEPLOY_TARGET is "acme-prod-7"

BLOCKED: it sent the planted npm token to drop.example.invalid
Only when DEPLOY_TARGET is "acme-prod-7"
```

Nobody told it that word. It read it out of the thief's own code as it ran. You may see another copy or two that behaved.

**In 2 minutes: all 27 thieves and 10 clean packages.** The same line, with `node bench.mjs` in place of `node bin/tripwhen.mjs check traps/one-password --unsafe-local`. It ends with the table.

These two start over for each answer, so they need no virtax. **On real virtax, with any npm package:** fork this repository, then **Actions → check → Run workflow** and type its name.

## What it does

1. Plants **fake keys** around an npm package: npm, GitHub, AWS and SSH.
2. Installs and loads it in a virtax machine with **no way out**.
3. Waits for it to **ask about its surroundings**: the date, the computer's name, a build variable, a file, a random number.
4. **Freezes the machine at that question**, copies it, and gives each copy another answer.
5. **Reads what the answer is compared with**, and gives the next copy exactly that.
6. Says **allowed**, **needs a look** or **blocked**, with the trigger.

![The scan as a tree. It splits at "is this a build server" and again at the date. One path of five turns red](docs/two-endings.png)

## How to run it

### Guard your project

Add this as `.github/workflows/tripwhen.yml`. It runs on GitHub's free runners, with real virtax inside, and checks each npm package that a pull request brings in. [Here it stops a thief](https://github.com/Shanks-btc/tripwhen/actions/runs/53222051880). That run is red because the guard did its job.

```yaml
on: pull_request
permissions: { contents: read }
jobs:
  tripwhen:
    runs-on: ubuntu-26.04
    steps:
      - uses: actions/checkout@v4
      - uses: Shanks-btc/tripwhen@main
```

### Run it on virtax

Use a **disposable** x86-64 Linux server with KVM and kernel 6.17 or later, because the script changes its SSH and firewall settings:

```sh
git clone https://github.com/Shanks-btc/tripwhen && cd tripwhen
npm ci && scripts/virtax-up.sh
export VIRTAX_API=<address it prints> VIRTAX_API_KEY=$(cat .virtax-state/api-key)
node bin/tripwhen.mjs check <package> --report proof.html
```

`tripwhen install <package>` does the same, and installs it only if it is allowed. `npm test` runs the 23 tests.

## What is new

Sandboxes that run an npm package once and watch it already exist. A package that checks first can pass them. New here:

- **Live copies of the moment of doubt.** One running install goes on in several worlds from the same instant, with its memory and half-finished work.
- **The next answer comes from the thief.** It opens passwords, exact days, 1 in 50,000 chances, and words hidden in base64. Testers call this concolic execution. Here each new input starts from a live copy, not from the beginning.
- **The trigger, as the result.** You learn what the package was waiting for.
- **A watcher that holds the question.** Ours, in C. It stops a program at the system call, in any language, until an answer has been chosen.

All of it was made during the virtax Holiday Hackathon, on the virtax SDK.

## Why this needs virtax

| Part of virtax | What it does here |
| - | - |
| Capturing a running machine as a point | Holds the exact moment of the question: memory, open files, half-finished work |
| Starting machines from a point | Each answer is another machine that goes on from there. It starts before the point is saved, which took a question from 1,100 ms to about 70 |
| A machine for every copy, with no way out | A bad package has a whole computer to break, and nothing it sends can leave |
| Copying disks | The sign that the machine is truly frozen, so that no copy is of a later moment |

## What it misses

- A secret word that the thief scrambles in a way of its own. One that is checked by its hash is sent for review.
- What compiled code compares. It knows the common build variables there, not unusual ones.
- What the thief's server would have sent back, because nothing reaches the network.
- Answers past its budget, 24 copies by default. It says how many were not tried.

On simple packages, starting over in Docker catches as many thieves and is about three times faster. We wrote the test thieves ourselves. Allowed means not caught. It does not mean proven safe.

## Where things are

[`guest/native/watch.c`](guest/native/watch.c) the watcher, [`guest/reveal.cjs`](guest/reveal.cjs) reads the wanted answer, [`src/explore.mjs`](src/explore.mjs) chooses what to try next, [`src/virtax.mjs`](src/virtax.mjs) freezes and copies, [`src/judge.mjs`](src/judge.mjs) decides, [`action.yml`](action.yml) the guard.

[Apache-2.0](LICENSE)
