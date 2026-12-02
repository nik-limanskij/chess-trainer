/** Запуск: node tests/moves.test.mjs */
import { createMoveEngine, mulberry32, dateSeed } from "../js/moves.js";

let pieces = [];
const { pieceMoves, inBoard } = createMoveEngine(() => pieces);

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

// конь из центра
pieces = [{ r: 4, c: 4, color: "w", type: "n", justSpawned: false }];
let { moves, caps } = pieceMoves(pieces[0]);
assert(moves.length === 8, "конь: 8 ходов с пустой доски, got " + moves.length);
assert(caps.length === 0, "конь: нет взятий");

// ладья: свой блокирует, чужой берётся
pieces = [
  { r: 0, c: 0, color: "w", type: "r", justSpawned: false },
  { r: 0, c: 3, color: "w", type: "p", justSpawned: false }
];
({ moves, caps } = pieceMoves(pieces[0]));
assert(moves.some(m => m[0] === 0 && m[1] === 1), "ладья: ход на b8");
assert(moves.some(m => m[0] === 0 && m[1] === 2), "ладья: ход на c8");
assert(!moves.some(m => m[0] === 0 && m[1] === 3), "ладья: не ходит на своего");
assert(caps.length === 0, "ладья: своего не бьёт");

pieces = [
  { r: 0, c: 0, color: "w", type: "r", justSpawned: false },
  { r: 0, c: 3, color: "b", type: "p", justSpawned: false }
];
({ moves, caps } = pieceMoves(pieces[0]));
assert(caps.some(m => m[0] === 0 && m[1] === 3), "ладья: бьёт чужого");
assert(!moves.some(m => m[0] === 0 && m[1] === 4), "ладья: не прыгает дальше жертвы");

// белая пешка со 2-й
pieces = [{ r: 6, c: 4, color: "w", type: "p", justSpawned: false }];
({ moves } = pieceMoves(pieces[0]));
assert(moves.length === 2, "пешка: двойной шаг, got " + moves.length);

// RNG стабилен
const a = mulberry32(dateSeed("2026-03-26"));
const b = mulberry32(dateSeed("2026-03-26"));
assert(a() === b(), "mulberry32 + dateSeed детерминированы");
assert(inBoard(0, 0) && !inBoard(8, 0), "inBoard");

console.log("OK: moves tests passed");
