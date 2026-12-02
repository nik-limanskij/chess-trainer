/**
 * Дымовой e2e без браузера: проверяет модули и инварианты периодов МСК.
 * Запуск: node tests/e2e-smoke.mjs
 */
import { createMoveEngine, dateSeed, mulberry32 } from "../js/moves.js";
import { TIME_MODES, TRAININGS, LB_PERIODS, MAX_SUBMIT_SCORE, DIFFICULTIES } from "../js/config.js";

function assert(c, m) { if (!c) throw new Error(m); }

assert(MAX_SUBMIT_SCORE === 150, "баланс потолка");
assert(DIFFICULTIES.hard.aiAggro <= 0.85, "hard не слишком злой");
assert(TRAININGS.captures.capturesOnly && TRAININGS.defense.defenseFocus, "режимы тренировки");
assert(LB_PERIODS.day && LB_PERIODS.week && LB_PERIODS.all, "периоды топа");
assert(TIME_MODES.inf.seconds === null, "режим ∞");

let pieces = [{ r: 6, c: 4, color: "w", type: "p", justSpawned: false }];
const { pieceMoves } = createMoveEngine(() => pieces);
assert(pieceMoves(pieces[0]).moves.length === 2, "пешка со 2-й");

const a = mulberry32(dateSeed("2026-03-26|ne-zevay"));
const b = mulberry32(dateSeed("2026-03-26|ne-zevay"));
assert(a() === b(), "daily seed");

console.log("OK: e2e-smoke passed");
