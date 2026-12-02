/** Генерация легальных ходов/взятий. piecesGetter — () => array текущих фигур. */

export function createMoveEngine(getPieces) {
  const inBoard = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;
  const at = (r, c) => getPieces().find(p => p.r === r && p.c === c);

  function pieceMoves(p) {
    const moves = [], caps = [];
    const ORTHO = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];

    if (p.type === "p") {
      const dr = p.color === "w" ? -1 : 1;
      const one = p.r + dr;
      if (inBoard(one, p.c) && !at(one, p.c)) {
        moves.push([one, p.c]);
        const startRow = p.color === "w" ? 6 : 1;
        const two = p.r + 2 * dr;
        if (p.r === startRow && inBoard(two, p.c) && !at(two, p.c)) {
          moves.push([two, p.c]);
        }
      }
      for (const dc of [-1, 1]) {
        const r = p.r + dr, c = p.c + dc;
        if (!inBoard(r, c)) continue;
        const t = at(r, c);
        if (t && t.color !== p.color) caps.push([r, c]);
      }
      return { moves, caps };
    }

    if (p.type === "n") {
      for (const [dr, dc] of [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]]) {
        const r = p.r + dr, c = p.c + dc;
        if (!inBoard(r, c)) continue;
        const t = at(r, c);
        if (!t) moves.push([r, c]);
        else if (t.color !== p.color) caps.push([r, c]);
      }
      return { moves, caps };
    }

    let allDirs = [];
    if (p.type === "r") allDirs = ORTHO;
    else if (p.type === "b") allDirs = DIAG;
    else if (p.type === "q") allDirs = ORTHO.concat(DIAG);

    for (const [dr, dc] of allDirs) {
      let r = p.r + dr, c = p.c + dc;
      while (inBoard(r, c)) {
        const t = at(r, c);
        if (!t) moves.push([r, c]);
        else {
          if (t.color !== p.color) caps.push([r, c]);
          break;
        }
        r += dr; c += dc;
      }
    }
    return { moves, caps };
  }

  function threatensWhite(p) {
    const { caps } = pieceMoves(p);
    for (const [r, c] of caps) {
      const t = getPieces().find(x => x.r === r && x.c === c && x.color === "w");
      if (t) return t;
    }
    return null;
  }

  /** Клетки белых под боем и чёрные, которые бьют. */
  function threatMap() {
    const threatened = new Set();
    const attackers = new Set();
    for (const p of getPieces()) {
      if (p.color !== "b" || p.justSpawned) continue;
      const { caps } = pieceMoves(p);
      for (const [r, c] of caps) {
        const t = at(r, c);
        if (t && t.color === "w") {
          threatened.add(r + "," + c);
          attackers.add(p.r + "," + p.c);
        }
      }
    }
    return { threatened, attackers };
  }

  return { inBoard, at, pieceMoves, threatensWhite, threatMap };
}

/** Детерминированный RNG (ежедневный челлендж). */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

export function dateSeed(isoDate) {
  let h = 2166136261;
  for (let i = 0; i < isoDate.length; i++) {
    h ^= isoDate.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
