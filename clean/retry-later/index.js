exports.retry = (fn) => new Promise((ok) => { let n = 0; const go = () => { try { ok(fn()); } catch { if (n++ < 3) setTimeout(go, 5000 * n + Math.random() * 100); else ok(); } }; go(); });
