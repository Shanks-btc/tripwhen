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
 * `side` worlds run side by side. A guess waits until its question's own world has taken its next step, because that step may
 * give away a better answer. After `minutes` the scan ends with what it has, and a world that is still busy then is not called safe.
 */
export async function explore(backend, { worlds: budget = 24, all = false, values, minutes = 10, side = backend.side ?? 1, log = () => {} }) {
  const worlds = [], waiting = [], held = new Set(), tried = new Set(), active = new Set(), started = performance.now();
  let questions = 0, passed = 0, learned = 0, launched = 0, over = false, stopped = false, failure, wake = () => {};
  const wait = (w) => { const id = sign([...w.changed, w, ...Object.entries(w.keep ?? {}).map(([key, value]) => ({ key, value }))]); if (tried.has(id)) return false; tried.add(id); waiting.push(w); wake(); return true; };
  const tidy = async () => {
    const needed = new Set([...waiting, ...active].flatMap((w) => [w.frozen, ...[...(w.moments?.values() ?? [])].map((m) => m.frozen), ...(w.guesses ?? []).map((g) => g.frozen)]));
    for (const frozen of [...held]) if (!needed.has(frozen)) { held.delete(frozen); await backend.forget?.(frozen); }
  };

  async function world(next, n, again = false) {
    const keep = next?.keep ?? {}, answers = next?.frozen ? { ...next.answers, [next.key]: next.value } : {}, moments = new Map(next?.moments), guesses = [];
    const changed = next ? [...next.changed, { key: next.key, value: next.value, at: next.at, ...(next.saw && { saw: next.saw }) }] : [];
    const me = { n, changed, answers, moments, guesses, frozen: next?.frozen }; active.add(me);
    const dropped = () => stopped || (over && n !== 1); // the first world is the ordinary one: what the others show is measured against it
    try {
      const run = me.run = next?.frozen ? await backend.thaw(next.frozen, next.key, next.value) : await backend.begin();
      if (dropped()) return await run.stop();
      let end, events = []; const told = {};
      // What its comparisons gave away. Everything else stays as it was in this world, so that it gets there again.
      const learn = () => {
        for (const e of events.slice(told.read ?? 0)) if (e.kind === "reveal" && Object.hasOwn(answers, e.key) && ["string", "number"].includes(typeof e.value)) {
          const m = moments.get(e.key); if (!m) continue; const nth = (told[" " + e.key] = (told[" " + e.key] ?? -1) + 1);
          const later = changed.filter((c) => c.key !== e.key && !m.changed.some((d) => d.key === c.key));
          const w = { frozen: m.frozen, key: e.key, value: e.value, at: m.at, saw: e.saw, answers: m.answers, changed: m.frozen ? m.changed : [], keep: Object.fromEntries((m.frozen ? later : changed.filter((c) => c.key !== e.key)).map((c) => [c.key, c.value])), cost: (next?.cost ?? 0) + weight(e.key) / 2 + nth * 0.1, n: questions };
          if (m.frozen) { const upTo = [...moments]; w.moments = new Map(upTo.slice(0, upTo.findIndex(([k]) => k === e.key) + 1)); }
          if (wait(w)) learned++;
        }
        told.read = events.length; for (const g of guesses.splice(0)) wait(g);
      };
      for (;;) {
        const event = await run.next(); if (dropped()) return await run.stop();
        if (event.type !== "ask") { end = event.type; break; }
        if (guesses.length) { events = await run.events(); learn(); }
        const { key, choices, at } = event.question; questions++;
        const fixed = next && !next.frozen && key === next.key, now = fixed ? next.value : Object.hasOwn(keep, key) ? keep[key] : choices[0];
        // A freeze is worth it only for a world that will still be reached: what waits already, and is no stranger, goes first.
        const left = over ? 0 : budget - launched, costs = [...waiting, ...guesses].map((w) => w.cost).sort((a, b) => a - b);
        const rest = fixed ? [] : choices.filter((v) => v !== now && v !== choices[0]);
        const other = rest.map((value, i) => ({ value, cost: (next?.cost ?? 0) + weight(key) + i * 0.1 })).filter((o) => left > 0 && !(costs.length >= left && costs[left - 1] <= o.cost));
        passed += rest.length - other.length;
        const before = { answers: { ...answers }, changed: [...changed] };
        if (other.length) {
          const frozen = await run.freeze(answers); held.add(frozen); moments.set(key, { frozen, at, ...before });
          for (const { value, cost } of other) guesses.push({ frozen, key, value, at, ...before, moments: new Map(moments), cost, n: questions });
        } else if (!moments.has(key)) moments.set(key, { at, ...before });
        if (now !== choices[0] && !fixed) changed.push({ key, value: now, at });
        answers[key] = now; await run.answer(key, now);
      }
      events = await run.events(); await run.stop(); if (dropped()) return;
      const seen = end === "done" ? events : [...events, { kind: "unfinished", what: end }];
      const done = { n, changed, answers, end, events: seen, ms: Math.round(performance.now() - started), ...judge(seen, values) };
      worlds.push(done); log(done);
      if (done.verdict === "block" && !all) { over = true; for (const a of active) if (a !== me && a.n !== 1) a.run?.stop().catch(() => {}); return; }
      learn();
    } catch (e) {
      if (dropped()) return; me.run?.stop().catch(() => {});
      // A connection that broke says nothing about the package. The world starts over once, from the same frozen moment.
      if (!again && backend.broke?.(e)) return await world(next, n, true);
      failure ??= e; over = true;
    }
    finally { active.delete(me); if (!failure) await tidy(); wake(); }
  }

  const running = new Set(); let timer; const late = new Promise((r) => { timer = setTimeout(r, minutes * 6e4, "late"); });
  for (;;) {
    const woken = new Promise((r) => { wake = r; });
    while (!over && running.size < side && launched < budget && (!launched || waiting.length)) { const p = world(waiting.sort((a, b) => a.cost - b.cost || a.n - b.n).shift(), ++launched).finally(() => running.delete(p)); running.add(p); }
    if (!running.size) break;
    if (await Promise.race([woken, late, ...running]) !== "late") continue;
    for (const a of over ? [] : active) { const events = [{ kind: "unfinished", what: `stopped after ${minutes} minutes` }]; worlds.push({ n: a.n, changed: a.changed, answers: a.answers, end: "stopped", events, ms: Math.round(performance.now() - started), ...judge(events, values) }); }
    over = stopped = true; for (const a of active) a.run?.stop().catch(() => {}); if (!worlds.length) failure ??= new Error(`the scan did not finish in ${minutes} minutes`); break;
  }
  clearTimeout(timer); if (failure) throw failure;
  for (const frozen of held) await backend.forget?.(frozen);
  worlds.sort((a, b) => a.n - b.n); const worst = worlds.reduce((a, b) => (RANK[b.verdict] > RANK[a.verdict] ? b : a));
  return { verdict: worst.verdict, caught: worst.verdict === "allow" ? undefined : worst.n, hidden: RANK[worst.verdict] > RANK[worlds[0].verdict],
    complete: !waiting.length && !passed && !stopped, untried: waiting.length + passed, questions, learned, worlds, ms: Math.round(performance.now() - started) };
}
