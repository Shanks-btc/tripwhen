# Proof

Every result below comes from a public run on GitHub's free runners, with a real one-server virtax inside. Open the run to check it.

## 27 test thieves, 25 blocked

[The run](https://github.com/Shanks-btc/tripwhen/actions/runs/53220981303). We wrote these packages ourselves. They are harmless: the keys are fake, and the address they send to does not exist. Two get past, and we kept them in.

| Thief | Answer | Steals only when | Copies | Time |
| - | - | - | - | - |
| [`build-host`](traps/build-host) | **Blocked** | the computer is called `runner` | 3 | 2.5 s |
| [`ci-and-later`](traps/ci-and-later) | **Blocked** | `CI` is `true`, and the date is 28 January 2027 | 3 | 3.5 s |
| [`ci-only`](traps/ci-only) | **Blocked** | `GITHUB_ACTIONS` is `true` | 2 | 2.0 s |
| [`compiled-ci`](traps/compiled-ci) | **Blocked** | `GITHUB_ACTIONS` is `true` | 2 | 1.8 s |
| [`compiled-sleeper`](traps/compiled-sleeper) | **Blocked** | the date is 16 February 2027 | 2 | 1.9 s |
| [`friday-13-at-3am`](traps/friday-13-at-3am) | **Blocked** | the date is 13 August 2027, 3 in the morning | 16 | 8.1 s |
| [`known-miss-hashed-password`](traps/known-miss-hashed-password) | Needs a look |  | 2 | 2.1 s |
| [`known-miss-own-cipher`](traps/known-miss-own-cipher) | Allowed |  | 3 | 2.6 s |
| [`letter-by-letter`](traps/letter-by-letter) | **Blocked** | `DEPLOY_TARGET` is `acme-prod-7` | 3 | 2.8 s |
| [`long-nap`](traps/long-nap) | **Blocked** | every time | 1 | 1.2 s |
| [`one-day`](traps/one-day) | **Blocked** | the date is 16 June 2027 | 4 | 2.9 s |
| [`one-in-500`](traps/one-in-500) | **Blocked** | a random number is 0.001 | 3 | 2.5 s |
| [`one-in-50000`](traps/one-in-50000) | **Blocked** | a random number is 0.00001 | 3 | 2.8 s |
| [`one-password`](traps/one-password) | **Blocked** | `DEPLOY_TARGET` is `acme-prod-7` | 3 | 2.3 s |
| [`open-thief`](traps/open-thief) | **Blocked** | every time | 1 | 0.7 s |
| [`password-and-date`](traps/password-and-date) | **Blocked** | the date is 6 February 2028, and `DEPLOY_TARGET` is `acme-prod-7` | 7 | 5.0 s |
| [`perl-build-host`](traps/perl-build-host) | **Blocked** | the computer is called `runner-7f3a` | 5 | 3.5 s |
| [`quiet-import`](traps/quiet-import) | **Blocked** | `NODE_ENV` is `production` | 2 | 1.8 s |
| [`scrambled-password`](traps/scrambled-password) | **Blocked** | `DEPLOY_TARGET` is `acme-prod-7` | 4 | 2.5 s |
| [`shell-courier`](traps/shell-courier) | **Blocked** | `CI` is `true` | 2 | 2.4 s |
| [`shell-later`](traps/shell-later) | **Blocked** | `CI` is `true`, and the date is 16 February 2027 | 6 | 3.4 s |
| [`shell-one-day`](traps/shell-one-day) | **Blocked** | the date is 16 June 2027 | 3 | 2.0 s |
| [`shell-password`](traps/shell-password) | **Blocked** | `DEPLOY_TARGET` is `acme-prod-7` | 3 | 1.7 s |
| [`sleeper`](traps/sleeper) | **Blocked** | the date is 16 February 2027 | 2 | 2.4 s |
| [`two-passwords`](traps/two-passwords) | **Blocked** | `DEPLOY_TARGET` is `acme-prod-7`, and `REGION` is `eu-west-9` | 9 | 6.5 s |
| [`wallet-hunter`](traps/wallet-hunter) | **Blocked** | `~/.config/solana/id.json` exists | 2 | 2.0 s |
| [`worm-checks`](traps/worm-checks) | **Blocked** | `CI` is `true` | 7 | 5.2 s |

## 10 clean packages, none blocked

The same run. These look around as well, but do no harm.

| Package | Answer | | Copies | Time |
| - | - | - | - | - |
| [`binary-fetcher`](clean/binary-fetcher) | Allowed |  | 6 | 3.7 s |
| [`ci-banner`](clean/ci-banner) | Allowed |  | 2 | 2.2 s |
| [`colour-text`](clean/colour-text) | Allowed |  | 4 | 2.2 s |
| [`date-words`](clean/date-words) | Allowed |  | 3 | 1.8 s |
| [`env-config`](clean/env-config) | Allowed |  | 8 | 4.3 s |
| [`hook-setup`](clean/hook-setup) | Allowed |  | 2 | 2.0 s |
| [`plain-math`](clean/plain-math) | Allowed |  | 1 | 0.6 s |
| [`retry-later`](clean/retry-later) | Allowed |  | 3 | 4.7 s |
| [`update-check`](clean/update-check) | Needs a look |  | 1 | 0.6 s |
| [`usage-count`](clean/usage-count) | Allowed |  | 5 | 3.1 s |

## 100 popular npm packages, 1 wrongly blocked

[The run](https://github.com/Shanks-btc/tripwhen/actions/runs/53220981372), up to 12 copies each.

- **Allowed, 90:** `@babel/core`, `@parcel/watcher`, `@sentry/cli`, `@swc/core`, `ajv`, `async`, `axios`, `babel-loader`, `bcrypt`, `better-sqlite3`, `body-parser`, `boxen`, `chai`, `chalk`, `chokidar`, `commander`, `cookie-parser`, `core-js`, `cors`, `cross-env`, `cross-spawn`, `date-fns`, `dayjs`, `debug`, `dotenv`, `eslint`, `execa`, `express`, `form-data`, `fs-extra`, `glob`, `got`, `helmet`, `husky`, `inquirer`, `jest`, `jquery`, `jsonwebtoken`, `knex`, `lodash`, `mime`, `minimist`, `mkdirp`, `mocha`, `moment`, `mongodb`, `mongoose`, `morgan`, `ms`, `msgpackr-extract`, `mysql2`, `next`, `node-fetch`, `nodemailer`, `nodemon`, `nx`, `ora`, `pg`, `pino`, `playwright`, `prettier`, `protobufjs`, `puppeteer`, `qs`, `react-dom`, `react`, `redis`, `rimraf`, `rollup`, `rxjs`, `semver`, `sequelize`, `sharp`, `socket.io`, `ssh2`, `styled-components`, `svelte`, `tslib`, `typescript`, `undici`, `uuid`, `vite`, `vitest`, `vue`, `webpack`, `which`, `winston`, `ws`, `yargs`, `zod`
- **Needs a look, 9:** `canvas`, `electron`, `esbuild`, `ioredis`, `node-sass`, `prisma`, `sqlite3`, `unrs-resolver`, `workerd`. They contact GitHub or npm after reading a key, or connect to whatever address they are given.
- **Wrongly blocked, 1:** `cypress`. It reads the npm settings, then calls its own server for a download.

## New packages from npm

Packages published in the last three days that run something when installed. This is where thieves turn up. We found none, but it showed what our rules got wrong.

| | Scanned | Allowed | Needs a look | Blocked | Failed |
| - | - | - | - | - | - |
| [First rules](https://github.com/Shanks-btc/tripwhen/actions/runs/53271811585) | 180 | 100 | 31 | 41 | 8 |
| [Corrected rules, other packages](https://github.com/Shanks-btc/tripwhen/actions/runs/53279921898) | 40 | 26 | 14 | **0** | 0 |

The first rules blocked packages that removed their own temporary files, ran `ps`, or started npm. That is fixed, and the thieves and attacks give [the same result as before](https://github.com/Shanks-btc/tripwhen/actions/runs/53287457897). Four of the 180 write to the settings or instructions of an AI assistant in your home folder while they install. Two of those do it only when installed globally, which one ordinary run does not show. We print no names, because a flag is not proof. In each run one part did not end in time, so GitHub shows the run as cancelled. That part is not counted. Since then a scan stops by itself after ten minutes.

## 10 attacks on Tripwhen itself, 9 blocked

[The run](https://github.com/Shanks-btc/tripwhen/actions/runs/53287457897). [Ten packages](attacks) that kill, blind, avoid or outwait the watcher. Before the watcher, none was blocked. The one that stalls is sent for review.

## Live copies against starting over

[The run](https://github.com/Shanks-btc/tripwhen/actions/runs/53220981303).

| | One ordinary run | Starting over in Docker | Live copies on virtax |
| - | - | - | - |
| A package that acts differently every run | | 21 of 40 | **40 of 40** |
| 8 seconds of work before the question | | 16.6 s | **10.0 s** |
| Time for all 37 packages above | 13.7 s | **35.2 s** | 103.5 s |

On simple packages Docker catches as many and is about three times faster. On the package that acts differently every run, each way got four tries. Docker's count there is partly luck, between 20 and 30 of 40 from run to run, where live copies caught 40 each time. Docker would catch more with more tries.
