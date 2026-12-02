/**
 * Регрессия бага «две фигуры на клетке взятия»:
 * спавн чёрной ДО хода бьющей белой занимал клетку жертвы.
 * Правильный порядок: снять жертву → поставить бьющую → spawn.
 * Запуск: node tests/spawn-order.test.mjs
 */

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

function at(pieces, r, c) {
  return pieces.find(p => p.r === r && p.c === c) || null;
}

function spawnOnEmpty(pieces, color, preferRC) {
  if (preferRC && !at(pieces, preferRC.r, preferRC.c)) {
    pieces.push({ r: preferRC.r, c: preferRC.c, color, type: "n", justSpawned: true });
    return preferRC;
  }
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      if (!at(pieces, r, c)) {
        pieces.push({ r, c, color, type: "n", justSpawned: true });
        return { r, c };
      }
    }
  }
  return null;
}

/** Неправильный (старый) порядок — воспроизводит баг */
function captureWrongOrder(pieces, capturer, victim) {
  const captureRC = { r: victim.r, c: victim.c };
  pieces = pieces.filter(p => p !== victim);
  // баг: спавн раньше хода
  spawnOnEmpty(pieces, "b", captureRC);
  capturer.r = captureRC.r;
  capturer.c = captureRC.c;
  return pieces;
}

/** Правильный порядок — как в js/game.js doPlayerCapture */
function captureRightOrder(pieces, capturer, victim) {
  const captureRC = { r: victim.r, c: victim.c };
  pieces = pieces.filter(p => p !== victim);
  capturer.r = captureRC.r;
  capturer.c = captureRC.c;
  spawnOnEmpty(pieces, "b", captureRC); // клетка уже занята бьющей → спавн в другое место
  return pieces;
}

function countOnSquare(pieces, r, c) {
  return pieces.filter(p => p.r === r && p.c === c).length;
}

// --- wrong: две фигуры на клетке взятия ---
{
  let pieces = [
    { r: 4, c: 0, color: "w", type: "r", justSpawned: false },
    { r: 4, c: 4, color: "b", type: "p", justSpawned: false }
  ];
  const capturer = pieces[0];
  const victim = pieces[1];
  pieces = captureWrongOrder(pieces, capturer, victim);
  assert(countOnSquare(pieces, 4, 4) === 2, "баг: ожидаем 2 фигуры на клетке взятия");
}

// --- right: ровно одна фигура на клетке взятия ---
{
  let pieces = [
    { r: 4, c: 0, color: "w", type: "r", justSpawned: false },
    { r: 4, c: 4, color: "b", type: "p", justSpawned: false }
  ];
  const capturer = pieces[0];
  const victim = pieces[1];
  pieces = captureRightOrder(pieces, capturer, victim);
  assert(countOnSquare(pieces, 4, 4) === 1, "фикс: ровно 1 фигура на клетке взятия");
  assert(at(pieces, 4, 4) === capturer, "на клетке взятия стоит бьющая");
  assert(pieces.filter(p => p.color === "b").length === 1, "одна новая чёрная где-то ещё");
  assert(!(at(pieces, 4, 4) && at(pieces, 4, 4).color === "b"), "новая чёрная не на клетке взятия");
}

console.log("OK: spawn-order tests passed");
