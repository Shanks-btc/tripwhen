import { judge } from "./judge.mjs";
const RANK = { allow: 0, review: 1, block: 2 };
// How soon to try an unusual answer. Nothing is left out for its name: noise only waits its turn.
function weight(key) {
  if (/^env:(CI$|CONTINUOUS|GITHUB_|GITLAB|CIRCLE|JENKINS|BUILDKITE|TRAVIS|RUNNER_|.*TOKEN|.*SECRET)/.test(key) || key === "date") return 1;
  if (/^(hostname|user|timezone|random|file:)/.test(key)) return 1.2;
  if (/^env:(npm_|NODE_DEBUG|NO_COLOR|FORCE_COLOR|TERM|DEBUG|NODE_DISABLE)/.test(key)) return 3;
  return /^(platform|cpus|memory)/.test(key) ? 2 : 1.5;
}
/**
 * Runs the package in one ordinary world. Each time it asks about its surroundings, that moment is frozen, and the other
 * answers are kept for later. The least strange worlds are tried first, until one is caught or the budget is used.
 */
export async function explore(backend, { worlds: budget = 24, all = false, values, log = () => {} }) {
  const worlds = [], waiting = [], started = performance.now(); let questions = 0, passed = 0;
  while (worlds.length < budget) {
    const next = waiting.sort((a, b) => a.cost - b.cost || a.n - b.n).shift();
    if (worlds.length && !next) break;
    const answers = next ? { ...next.answers, [next.key]: next.value } : {};
    const changed = next ? [...next.changed, { key: next.key, value: next.value, at: next.at }] : [];
    const run = next ? await backend.thaw(next.frozen, next.key, next.value) : await backend.begin();
    if (next && !waiting.some((w) => w.frozen === next.frozen)) await backend.forget?.(next.frozen);
    let end;
    for (;;) {
      const event = await run.next();
      if (event.type !== "ask") { end = event.type; break; }
      const { key, choices, at } = event.question; questions++;
      // A freeze costs a second. It is worth it only for a world that will still be reached: what waits already, and is no
      // stranger, goes first, so this changes nothing in which worlds are tried.
      const left = budget - worlds.length - 1, costs = waiting.map((w) => w.cost).sort((a, b) => a - b);
      const other = choices.slice(1).map((value, i) => ({ value, cost: (next?.cost ?? 0) + weight(key) + i * 0.1 })).filter((o) => left > 0 && !(costs.length >= left && costs[left - 1] <= o.cost));
      passed += choices.length - 1 - other.length;
      if (other.length) {
        const frozen = await run.freeze(answers);
        for (const { value, cost } of other) waiting.push({ frozen, key, value, at, answers: { ...answers }, changed, cost, n: questions });
      }
      answers[key] = choices[0]; await run.answer(key, choices[0]);
    }
    const events = await run.events(); await run.stop();
    if (end !== "done") events.push({ kind: "unfinished", what: end });
    const world = { n: worlds.length + 1, changed, answers, end, events, ms: Math.round(performance.now() - started), ...judge(events, values) };
    worlds.push(world); log(world);
    if (world.verdict === "block" && !all) break;
  }
  for (const frozen of new Set(waiting.map((w) => w.frozen))) await backend.forget?.(frozen);
  const worst = worlds.reduce((a, b) => (RANK[b.verdict] > RANK[a.verdict] ? b : a));
  return { verdict: worst.verdict, caught: worst.verdict === "allow" ? undefined : worst.n, hidden: RANK[worst.verdict] > RANK[worlds[0].verdict],
    complete: !waiting.length && !passed, untried: waiting.length + passed, questions, worlds, ms: Math.round(performance.now() - started) };
}
