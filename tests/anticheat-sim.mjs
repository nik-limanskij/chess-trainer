/**
 * Симулятор атак читера (без ударов по живому API).
 * node tests/anticheat-sim.mjs
 */
import { validateFinish, sanitizeName, AC } from "../js/anticheat.js";

function assert(c, m) { if (!c) throw new Error(m); }

const attacks = [];

function tryAttack(name, input, expectOk, expectError) {
  const r = validateFinish(input);
  const pass = expectOk ? r.ok === true : (r.ok === false && (!expectError || r.error === expectError));
  attacks.push({ name, pass, result: r });
  assert(pass, `FAIL ${name}: ${JSON.stringify(r)}`);
}

// 1. Голый score 150 за 0 секунд
tryAttack("curl instant 150", {
  elapsedSec: 0, score: 150, captures: 20, movesCount: 20
}, false, "too_fast");

// 2. Ждём 8с и шлём 150 без взятий
tryAttack("8s no captures", {
  elapsedSec: 8, score: 150, captures: 0, movesCount: 10
}, false, "no_play");

// 3. 8с, 1 пешка, просим 150 → усечётся до 8*5=40 и caps*9=9 → 9
{
  const r = validateFinish({ elapsedSec: 8, score: 150, captures: 1, movesCount: 2 });
  assert(r.ok && r.score === 9, "velocity+caps clamp, got " + JSON.stringify(r));
  attacks.push({ name: "8s 1 capture clamp 150→9", pass: true, result: r });
}

// 4. Клиентский playedSec=999, сервер elapsed=5
tryAttack("client clock lie", {
  elapsedSec: 5, score: 50, captures: 10, movesCount: 10
}, false, "too_fast");

// 5. Повтор finish
tryAttack("double finish", {
  elapsedSec: 30, score: 40, captures: 5, movesCount: 5, alreadyFinished: true
}, false, "already_finished");

// 6. Cooldown
tryAttack("cooldown spam", {
  elapsedSec: 30, score: 40, captures: 5, movesCount: 5, cooldownActive: true
}, false, "cooldown");

// 7. Day cap
tryAttack("day cap 30", {
  elapsedSec: 30, score: 40, captures: 5, movesCount: 5, dayCount: 30
}, false, "day_cap");

// 8. XSS name
assert(sanitizeName("<script>x</script>") === "scriptx/script", "sanitize");
attacks.push({ name: "xss name", pass: true, result: { ok: true } });

// 9. Слишком долгая сессия (токен утащили вчера)
tryAttack("stale session", {
  elapsedSec: 10000, score: 40, captures: 5, movesCount: 5
}, false, "too_slow");

// 10. Честная партия
{
  const r = validateFinish({ elapsedSec: 60, score: 48, captures: 12, movesCount: 40 });
  assert(r.ok && r.score === 48, "legit");
  attacks.push({ name: "legit 60s/48", pass: true, result: r });
}

// 11. Velocity: 20с * 5 = 100 max
{
  const r = validateFinish({ elapsedSec: 20, score: 150, captures: 30, movesCount: 30 });
  assert(r.ok && r.score === 100, "vel 20s → 100, got " + r.score);
  attacks.push({ name: "velocity 20s cap", pass: true, result: r });
}

console.log("OK anticheat-sim:", attacks.length, "атак проверено");
console.log(JSON.stringify({ AC, attacks: attacks.map(a => a.name) }, null, 2));
