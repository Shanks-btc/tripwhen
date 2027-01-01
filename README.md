# Tripwhen

**Catch the npm package that only steals on your build server.**

Some malicious packages check where they are before they act. In a test sandbox they stay quiet. On your build server they take your keys. Tripwhen freezes the running machine at the moment a package checks, copies it, and gives each copy a different answer. The thief shows itself, and you see what set it off.

**[Open it live](https://tripwhen.vercel.app)**, a replay of a real scan, no sign-in. [See that scan run on real virtax](https://github.com/Shanks-btc/tripwhen/actions/runs/53160344533).

![Five live copies of one package. Four behaved. The one told it was on a build server, 45 days ahead, stole the npm token](docs/five-copies.png)

- **It finds what hides.** On a package that acts differently every run, live copies caught it 40 times out of 40. Starting over in Docker caught it 24.
- **It names the trigger.** Not only "blocked", but "only when CI is true, and the date is 45 days ahead".
- **It works below any language.** Our own watcher, in C, sits under every program the package starts.
- **Nothing gets out.** The keys are fake, and every connection ends inside the machine.

## Judges start here

| Try this | What you will see | Time |
| - | - | - |
| Open the [live page](https://tripwhen.vercel.app) and move your mouse across the boxes | One package in five copies. Four stay shut, one opens and a key falls out | 10 seconds |
| Press **Replay** on that page | The scan, step by step: two questions, five copies, one thief | 15 seconds |
| Open the [check run](https://github.com/Shanks-btc/tripwhen/actions/runs/53160344533) | Real packages and our test thieves, judged on real virtax | 1 minute |
| Run the three commands in [How to run it](#how-to-run-it) | A thief caught on your own Linux machine, without virtax | 1 minute |
| Fork it, then **Actions → check → Run workflow** | Type any npm package and get a verdict from live copies on real virtax | a few minutes |

## What it does

1. Takes an npm package and **plants fake keys** around it: npm, GitHub, AWS and SSH.
2. Installs and loads it in a virtax machine with **no way out**.
3. Waits for it to **ask about its surroundings**: the date, the computer's name, a build variable, a file, a random number.
4. **Freezes the machine at that question**, copies it, and gives each copy another answer.
5. Watches what every copy does, then says **allowed**, **needs a look** or **blocked**, with the trigger.

`tripwhen install <package>` does the same, and installs it only if it is allowed.

![The scan as a tree. It splits at "is this a build server" and again at the date. One path of five turns red](docs/two-endings.png)

## How to run it

**In a minute, without virtax.** Linux on x86-64, Node 22 or later, and a C compiler. This mode starts over for each answer, and is only for our own harmless test thieves:

```sh
git clone https://github.com/Shanks-btc/tripwhen
cd tripwhen && npm ci
node bin/tripwhen.mjs check traps/shell-later --unsafe-local
```

```console
  world 1   allow   an ordinary laptop
  world 2   allow   CI is "true"
  world 3   allow   the date is 45 days ahead
  world 4   allow   the date is 400 days ahead
  world 5   block   CI is "true", and the date is 45 days ahead

BLOCKED: it read ~/.npmrc, then contacted 203.0.113.9; it sent the planted npm token to 203.0.113.9
Only when CI is "true", and the date is 45 days ahead
```

`npm test` runs the 11 tests.

### Run it on virtax

The real thing, for any package. Use a **disposable** x86-64 Linux server with KVM and kernel 6.17 or later, because the script changes its SSH and firewall settings:

```sh
npm ci && scripts/virtax-up.sh
export VIRTAX_API=<address it prints> VIRTAX_API_KEY=$(cat .virtax-state/api-key)
node bin/tripwhen.mjs check <package> --report proof.html
```

## What is new

Sandboxes that run an npm package once and watch it already exist. A package that checks first can pass them. What is new here:

- **Live copies of the moment of doubt.** One running install goes on in several worlds from the same instant, with its memory and half-finished work.
- **The trigger, as the result.** You learn what the package was waiting for.
- **A watcher that holds the question.** It stops a program at the system call, in any language, until an answer has been chosen.

All of it was made during the virtax Holiday Hackathon, on the virtax SDK.

## Why this needs virtax

| Part of virtax | What it does here |
| - | - |
| Capturing a running machine as a point | Holds the exact moment of the question: memory, open files, half-finished work |
| Starting machines from a point | Each answer is another machine that goes on from there, not a new run |
| A machine of its own for every copy | A bad package has a whole computer to break, and it is thrown away |
| A network with no way out | Nothing the package sends can leave, in any copy |
| Copying disks | The Node image is fetched once, then copied for each scan |

**What we learned**

- A capture is agreed on before it is taken. We answered the package too early, and live copies fell from 40 to 31 of 40. Now we wait, and every copy must prove that it is still at the question.
- A new machine does not take "no way out" over from its point. Each copy has to be closed again.
- A machine refuses calls while it is being captured. We ask again until it answers.

## Cases you can try

| Package | Answer | What it shows |
| - | - | - |
| [`traps/ci-and-later`](traps/ci-and-later) | **Blocked** | Steals only on a build server, and only after a date |
| [`traps/shell-later`](traps/shell-later) | **Blocked** | The same trick through a shell script and Perl, with no JavaScript to watch |
| [`traps/compiled-ci`](traps/compiled-ci) | **Blocked** | A compiled program that looks for GitHub Actions |
| [`attacks/under-the-hook`](attacks/under-the-hook) | **Blocked** | Goes around our hook in Node. The watcher below still sees it |
| [`clean/update-check`](clean/update-check) | **Needs a look** | Harmless, but it reads the npm settings and calls npm, so a person should decide |
| [`traps/known-miss-password`](traps/known-miss-password) | **Allowed**, wrongly | Waits for a secret word. We cannot guess it, and we left it in |

## Measured, not guessed

On real virtax, on GitHub's free runners ([the run](https://github.com/Shanks-btc/tripwhen/actions/runs/53160340103)):

| | One ordinary run | Starting over in Docker | Live copies on virtax |
| - | - | - | - |
| Test thieves blocked | 2 of 16 | 14 of 16 | 14 of 16 |
| Clean packages blocked | 0 of 10 | 0 of 10 | 0 of 10 |
| A package that acts differently every run | | 24 of 40 | **40 of 40** |
| 8 seconds of work before the question | | 16.7 s | **11.8 s** |
| Time for all 26 packages | 10.6 s | **28.3 s** | 109.7 s |

On simple packages Docker catches as many and is about four times faster. Each way got four tries a package, and Docker would catch more with more. We wrote the thieves ourselves.

Real packages ([the run](https://github.com/Shanks-btc/tripwhen/actions/runs/53160344533)): chalk, express, axios, husky, core-js, sharp and bcrypt are **allowed**. esbuild **needs a look**: told it is on Windows or a Mac, it contacts npm with the npm token.

## We attacked it

`node attacks.mjs --virtax` runs [ten packages](attacks) that kill, blind, avoid or outwait the watcher. Before the watcher, none was blocked. Now **nine are blocked**, and the one that stalls is sent for review.

## What it misses

- A trigger it cannot guess: a secret word, or one exact day.
- Unusual variables read by compiled code. It knows the common ones.
- What the thief's server would have sent back, because nothing reaches the network.
- Answers past its budget, 24 copies by default. It says how many were not tried.

Allowed means not caught. It does not mean proven safe.

## Where things are

| File | Its job |
| - | - |
| [`guest/native/watch.c`](guest/native/watch.c) | The watcher: ptrace and seccomp, below every program |
| [`guest/probe.cjs`](guest/probe.cjs) | Asks inside Node, where a date never becomes a system call |
| [`src/explore.mjs`](src/explore.mjs) | Chooses which answers to try next |
| [`src/virtax.mjs`](src/virtax.mjs) | Freezes and copies the machines |
| [`src/judge.mjs`](src/judge.mjs) | Turns what happened into a verdict |
| [`docs/example.html`](docs/example.html) | The proof page a scan writes |
