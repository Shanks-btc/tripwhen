import { judge } from "./judge.mjs";
const RANK = { allow: 0, review: 1, block: 2 };
// How soon to try an unusual answer. Nothing is left out for its name: noise only waits its turn.
function weight(key) {
  if (/^env:(CI$|CONTINUOUS|GITHUB_|GITLAB|CIRCLE|JENKINS|BUILDKITE|TRAVIS|RUNNER_|.*TOKEN|.*SECRET)/.test(key) || key === "date") return 1;
  if (/^(hostname|user|timezone|random|file:)/.test(key)) return 1.2;
  if (/^env:(npm_|NODE_DEBUG|NO_COLOR|FORCE_COLOR|TERM|DEBUG|NODE_DISABLE)/.test(key)) return 3;
  return /^(platform|cpus|memory)/.test(key) ? 2 : 1.5;
}
const sign = (changed) => changed.map((c) => `${c.key}=${c.value}`).sort().join("\0");
/**
 * Runs the package in one ordinary world. Each time it asks about its surroundings, that moment is frozen, and the other
 * answers are kept for later. The least strange worlds are tried first, until one is caught or the budget is used.
 * When its code compares an answer with something, the watcher works out which answer would have gone the other way. That
 * one is given at the frozen moment of the same question, ahead of the guesses.
 */
export async function explore(backend, { worlds: budget = 24, all = false, values, log = () => {} }) {
  const worlds = [], waiting = [], held = new Set(), tried = new Set(), started = performance.now(); let questions = 0, passed = 0, learned = 0;
  const wait = (w) => { const id = sign([...w.changed, w, ...Object.entries(w.keep ?? {}).map(([key, value]) => ({ key, value }))]); if (tried.has(id)) return; tried.add(id); waiting.push(w); };
  while (worlds.length < budget) {
    const next = waiting.sort((a, b) => a.cost - b.cost || a.n - b.n).shift();
    if (worlds.length && !next) break;
    const keep = next?.keep ?? {}, answers = next?.frozen ? { ...next.answers, [next.key]: next.value } : {};
    const changed = next ? [...next.changed, { key: next.key, value: next.value, at: next.at, ...(next.saw && { saw: next.saw }) }] : [];
    const run = next?.frozen ? await backend.thaw(next.frozen, next.key, next.value) : await backend.begin();
    const moments = new Map(next?.moments); let end;
    for (;;) {
      const event = await run.next();
      if (event.type !== "ask") { end = event.type; break; }
      const { key, choices, at } = event.question; questions++;
      const again = next && !next.frozen && key === next.key, now = again ? next.value : Object.hasOwn(keep, key) ? keep[key] : choices[0];
      // A freeze costs a second. It is worth it only for a world that will still be reached: what waits already, and is no
      // stranger, goes first, so this changes nothing in which worlds are tried.
      const left = budget - worlds.length - 1, costs = waiting.map((w) => w.cost).sort((a, b) => a - b);
      const rest = again ? [] : choices.filter((v) => v !== now && v !== choices[0]);
      const other = rest.map((value, i) => ({ value, cost: (next?.cost ?? 0) + weight(key) + i * 0.1 })).filter((o) => left > 0 && !(costs.length >= left && costs[left - 1] <= o.cost));
      passed += rest.length - other.length;
      const before = { answers: { ...answers }, changed: [...changed] };
      if (other.length) {
        const frozen = await run.freeze(answers); held.add(frozen); moments.set(key, { frozen, at, ...before });
        for (const { value, cost } of other) wait({ frozen, key, value, at, ...before, moments: new Map(moments), cost, n: questions });
      } else if (!moments.has(key)) moments.set(key, { at, ...before });
      if (now !== choices[0] && !again) changed.push({ key, value: now, at });
      answers[key] = now; await run.answer(key, now);
    }
    const events = await run.events(); await run.stop();
    if (end !== "done") events.push({ kind: "unfinished", what: end });
    const world = { n: worlds.length + 1, changed, answers, end, events, ms: Math.round(performance.now() - started), ...judge(events, values) };
    worlds.push(world); log(world);
    if (world.verdict === "block" && !all) break;
    // What its comparisons gave away. Everything else stays as it was in this world, so that it gets there again.
    const told = {};
    for (const e of events) if (e.kind === "reveal" && Object.hasOwn(answers, e.key) && ["string", "number"].includes(typeof e.value)) {
      const m = moments.get(e.key); if (!m) continue; const nth = (told[e.key] = (told[e.key] ?? -1) + 1);
      const later = changed.filter((c) => c.key !== e.key && !m.changed.some((d) => d.key === c.key)), keep = Object.fromEntries(later.map((c) => [c.key, c.value]));
      const w = { frozen: m.frozen, key: e.key, value: e.value, at: m.at, saw: e.saw, answers: m.answers, changed: m.frozen ? m.changed : [], keep: m.frozen ? keep : Object.fromEntries(changed.filter((c) => c.key !== e.key).map((c) => [c.key, c.value])), cost: (next?.cost ?? 0) + weight(e.key) / 2 + nth * 0.1, n: questions };
      if (m.frozen) { const upTo = [...moments]; w.moments = new Map(upTo.slice(0, upTo.findIndex(([k]) => k === e.key) + 1)); }
      const size = waiting.length; wait(w); learned += waiting.length - size;
    }
    const needed = new Set(waiting.flatMap((w) => [w.frozen, ...[...(w.moments?.values() ?? [])].map((m) => m.frozen)]));
    for (const frozen of held) if (!needed.has(frozen)) { held.delete(frozen); await backend.forget?.(frozen); }
  }
  for (const frozen of held) await backend.forget?.(frozen);
  const worst = worlds.reduce((a, b) => (RANK[b.verdict] > RANK[a.verdict] ? b : a));
  return { verdict: worst.verdict, caught: worst.verdict === "allow" ? undefined : worst.n, hidden: RANK[worst.verdict] > RANK[worlds[0].verdict],
    complete: !waiting.length && !passed, untried: waiting.length + passed, questions, learned, worlds, ms: Math.round(performance.now() - started) };
}
