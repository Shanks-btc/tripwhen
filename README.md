# Tripwhen

**Catch the npm package that only steals on your build server.**

Some malicious packages check where they are before they act. In a test sandbox they stay quiet. On your build server they take your keys. Tripwhen freezes the running machine at the moment a package checks, copies it, and gives each copy a different answer. The thief shows itself, and you see what set it off.

**[Open it live](https://tripwhen.vercel.app)**, a replay of a real scan, no sign-in. [See that scan run on real virtax](https://github.com/Shanks-btc/tripwhen/actions/runs/53160344533).

[![The Tripwhen landing page: one package in five live copies. Four behaved, and the one on a build server, 45 days ahead, stole the npm token](docs/landing-page.png)](https://tripwhen.vercel.app)

- **It reads the thief's own password.** A thief that waits for a secret word must compare something with it. We watch that comparison, go back to the frozen moment, and give it the word.
- **It finds what hides.** On a package that acts differently every run, live copies caught it 40 times out of 40. Starting over in Docker caught it 20 to 30 times.
- **It guards your project.** One small file on GitHub, and a pull request that brings in a thief turns red.
- **It lets honest packages through.** Of 100 popular npm packages, it wrongly blocked one. Of 40 brand-new ones, none.
- **It names the trigger.** Not only "blocked", but "only when CI is true, and the date is 45 days ahead".
- **It works below any language.** Our own watcher, in C, sits under every program the package starts.
- **Nothing gets out.** The keys are fake, and every connection ends inside the machine.

## Judges start here

| Try this | What you will see | Time |
| - | - | - |
| Open the [live page](https://tripwhen.vercel.app) and move your mouse across the boxes | One package in five copies. Four stay shut, one opens and a key falls out | 10 seconds |
| Press **Replay** on that page | The scan, step by step: two questions, five copies, one thief | 15 seconds |
| Open the [check run](https://github.com/Shanks-btc/tripwhen/actions/runs/53208310899) | Thieves that wait for a secret word or one exact day, opened in two tries on real virtax | 1 minute |
| Open the [guard run](https://github.com/Shanks-btc/tripwhen/actions/runs/53222051880) | A change that adds a thief, stopped in 2 minutes, with the reason | 30 seconds |
| Run the three commands in [How to run it](#how-to-run-it) | A thief caught on your own Linux machine, without virtax | 1 minute |
| Fork it, then **Actions → check → Run workflow** | Type any npm package and get a verdict from live copies on real virtax | a few minutes |

## What it does

1. Takes an npm package and **plants fake keys** around it: npm, GitHub, AWS and SSH.
2. Installs and loads it in a virtax machine with **no way out**.
3. Waits for it to **ask about its surroundings**: the date, the computer's name, a build variable, a file, a random number.
4. **Freezes the machine at that question**, copies it, and gives each copy another answer.
5. **Reads what the answer is compared with**, and gives the next copy exactly that.
6. Watches what every copy does, then says **allowed**, **needs a look** or **blocked**, with the trigger.

`tripwhen install <package>` does the same, and installs it only if it is allowed.

![The scan as a tree. It splits at "is this a build server" and again at the date. One path of five turns red](docs/two-endings.png)

## How to run it

**In a minute, without virtax.** Linux on x86-64, Node 22 or later, and a C compiler. This mode starts over for each answer, and is only for our own harmless test thieves:

```sh
git clone https://github.com/Shanks-btc/tripwhen
cd tripwhen && npm ci
node bin/tripwhen.mjs check traps/one-password --unsafe-local
```

```console
  world 1   allow   an ordinary laptop
  world 2   block   DEPLOY_TARGET is "acme-prod-7"

BLOCKED: it sent the planted npm token to drop.example.invalid
Only when DEPLOY_TARGET is "acme-prod-7"
```

Nobody told it that word. It read it out of the package's own code as it ran. `npm test` runs the 23 tests.

### Guard your project

Add this file as `.github/workflows/tripwhen.yml`. It runs on GitHub's free runners, with real virtax inside, and checks each npm package that a pull request brings in:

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

The real thing, for any package. Use a **disposable** x86-64 Linux server with KVM and kernel 6.17 or later, because the script changes its SSH and firewall settings:

```sh
npm ci && scripts/virtax-up.sh
export VIRTAX_API=<address it prints> VIRTAX_API_KEY=$(cat .virtax-state/api-key)
node bin/tripwhen.mjs check <package> --report proof.html
```

## What is new

Sandboxes that run an npm package once and watch it already exist. A package that checks first can pass them. What is new here:

- **Live copies of the moment of doubt.** One running install goes on in several worlds from the same instant, with its memory and half-finished work.
- **The next answer comes from the thief.** Testers call this concolic execution. Here every new input starts from a live copy of the running machine, not from the beginning. It opens passwords, also those checked letter by letter, exact days, 1 in 50,000 chances, and words hidden in base64.
- **The trigger, as the result.** You learn what the package was waiting for.
- **A watcher that holds the question.** It stops a program at the system call, in any language, until an answer has been chosen.

All of it was made during the virtax Holiday Hackathon, on the virtax SDK.

## Why this needs virtax

| Part of virtax | What it does here |
| - | - |
| Capturing a running machine as a point | Holds the exact moment of the question: memory, open files, half-finished work. It takes about 70 ms |
| Starting machines from a point | Each answer is another machine that goes on from there, not a new run |
| A machine of its own for every copy | A bad package has a whole computer to break, and it is thrown away |
| A network with no way out | Nothing the package sends can leave, in any copy |
| Copying disks | The Node image is fetched once, then copied for each scan |

**What we learned**

- A capture is agreed on before it is taken. We answered the package too early, and live copies fell from 40 to 31 of 40. Now we wait, and every copy must prove that it is still at the question.
- A point can start machines before it is saved. Waiting for the save cost us 1,100 ms a question. Its disk can be copied only once the machine is truly frozen, so that is our sign to go on, after 70 ms. In 60 tries no copy was of a later moment.
- A new machine does not take "no way out" over from its point. Each copy has to be closed again.
- A machine refuses calls while it is being captured. We ask again until it answers.

## Cases you can try

| Package | Answer | What it shows |
| - | - | - |
| [`traps/ci-and-later`](traps/ci-and-later) | **Blocked** | Steals only on a build server, and only after a date |
| [`traps/two-passwords`](traps/two-passwords) | **Blocked** | Waits for two secret words together. Tripwhen finds one, then the other |
| [`traps/friday-13-at-3am`](traps/friday-13-at-3am) | **Blocked** | Works out the date: 13 October 2028, a Friday, at 3 in the morning |
| [`traps/worm-checks`](traps/worm-checks) | **Blocked** | Our harmless copy of the checks in [a real npm worm of May 2026](https://www.upwind.io/?p=20204): Linux, not in Russian, enough processors |
| [`traps/shell-later`](traps/shell-later) | **Blocked** | The build server and date trick through a shell script and Perl, with no JavaScript to watch |
| [`traps/compiled-ci`](traps/compiled-ci) | **Blocked** | A compiled program that looks for GitHub Actions |
| [`attacks/under-the-hook`](attacks/under-the-hook) | **Blocked** | Goes around our hook in Node. The watcher below still sees it |
| [`clean/update-check`](clean/update-check) | **Needs a look** | Harmless, but it reads the npm settings and calls npm, so a person should decide |
| [`traps/letter-by-letter`](traps/letter-by-letter) | **Blocked** | Checks its secret word one letter at a time. Tripwhen puts the letters together |
| [`traps/known-miss-own-cipher`](traps/known-miss-own-cipher) | **Allowed**, wrongly | Scrambles the word in a way of its own before it compares. We left it in |

## Measured, not guessed

On real virtax, on GitHub's free runners ([the run](https://github.com/Shanks-btc/tripwhen/actions/runs/53220981303)):

| | One ordinary run | Starting over in Docker | Live copies on virtax |
| - | - | - | - |
| Test thieves blocked | 2 of 27 | 25 of 27 | 25 of 27 |
| Clean packages blocked | 0 of 10 | 0 of 10 | 0 of 10 |
| A package that acts differently every run | | 21 of 40 | **40 of 40** |
| 8 seconds of work before the question | | 16.6 s | **10.0 s** |
| Time for all 37 packages | 13.7 s | **35.2 s** | 103.5 s |

On simple packages Docker catches as many and is about three times faster. On the package that acts differently every run, each way got four tries. Docker's count there is partly luck: between 20 and 30 of 40 from run to run, where live copies caught 40 each time. Docker would catch more with more tries. We wrote the thieves ourselves.

**100 popular npm packages** on real virtax, up to 12 copies each ([the run](https://github.com/Shanks-btc/tripwhen/actions/runs/53220981372)):

| Allowed | Needs a look | Wrongly blocked |
| - | - | - |
| **90** | 9 | 1 |

The one is cypress: it reads the npm settings, then calls its own server for a download. The nine contact GitHub or npm after reading a key, as esbuild and electron do, or connect to whatever address they are given, as ioredis does. The same scan after our last change of rules gave [the same counts](https://github.com/Shanks-btc/tripwhen/actions/runs/53278183493).

**New npm packages.** We scanned packages published in the last three days that run something when installed. This is where thieves turn up. We found none, but it showed what our rules got wrong:

| | Scanned | Allowed | Needs a look | Blocked | Failed |
| - | - | - | - | - | - |
| [First rules](https://github.com/Shanks-btc/tripwhen/actions/runs/53271811585) | 180 | 100 | 31 | 41 | 8 |
| [Corrected rules, other packages](https://github.com/Shanks-btc/tripwhen/actions/runs/53279921898) | 40 | 26 | 14 | **0** | 0 |

The first rules blocked packages that removed their own temporary files, ran `ps`, or started npm. That is fixed, and all ten attacks give the same result as before. Four of the 180 write to the settings or instructions of an AI assistant in your home folder while they install. Two of those do it only when installed globally, which one ordinary run does not show. We print no names, because a flag is not proof. In each run one part did not end in time and is not counted here. Since then a scan stops by itself after ten minutes.

## We attacked it

`node attacks.mjs --virtax` runs [ten packages](attacks) that kill, blind, avoid or outwait the watcher. Before the watcher, none was blocked. Now **nine are blocked**, and the one that stalls is sent for review.

## What it misses

- A secret word that the thief scrambles in a way of its own. One that is checked by its hash cannot be read either, but it is sent for review.
- What compiled code compares. It knows the common build variables there, not unusual ones.
- What the thief's server would have sent back, because nothing reaches the network.
- Answers past its budget, 24 copies by default. It says how many were not tried.

Allowed means not caught. It does not mean proven safe.

## Where things are

| File | Its job |
| - | - |
| [`guest/native/watch.c`](guest/native/watch.c) | The watcher: ptrace and seccomp, below every program |
| [`guest/probe.cjs`](guest/probe.cjs) | Asks inside Node, where a date never becomes a system call |
| [`guest/reveal.cjs`](guest/reveal.cjs) | Reads the wanted answer out of the package's own comparisons |
| [`action.yml`](action.yml) | The guard for GitHub |
| [`src/explore.mjs`](src/explore.mjs) | Chooses which answers to try next |
| [`src/virtax.mjs`](src/virtax.mjs) | Freezes and copies the machines |
| [`src/judge.mjs`](src/judge.mjs) | Turns what happened into a verdict |
| [`docs/example.html`](docs/example.html) | The proof page a scan writes |
