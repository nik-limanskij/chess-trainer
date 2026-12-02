/** Зеркало серверных правил finish_session — для симулятора атак и клиента. */

export const AC = {
  MIN_ELAPSED: 8,
  MAX_ELAPSED: 900,
  MAX_SCORE: 150,
  PTS_PER_SEC: 5,
  MAX_PER_CAPTURE: 9,
  COOLDOWN_SEC: 20,
  DAY_CAP: 30
};

export function sanitizeName(name) {
  return String(name || "").replace(/[<>]/g, "").slice(0, 24);
}

/**
 * Серверная логика усечения/отклонения (без БД).
 * @returns {{ ok: boolean, score?: number, error?: string }}
 */
export function validateFinish({
  elapsedSec,
  score,
  captures,
  movesCount,
  alreadyFinished,
  cooldownActive,
  dayCount
}) {
  if (alreadyFinished) return { ok: false, error: "already_finished" };

  let s = Number(score) || 0;
  if (s < 0) s = 0;

  if (s === 0) return { ok: true, score: 0 };

  const elapsed = Math.max(0, Number(elapsedSec) || 0);
  const caps = Math.max(0, Number(captures) || 0);
  const moves = Math.max(0, Number(movesCount) || 0);

  if (elapsed < AC.MIN_ELAPSED) return { ok: false, error: "too_fast" };
  if (elapsed > AC.MAX_ELAPSED) return { ok: false, error: "too_slow" };
  if (caps < 1 || moves < 1) return { ok: false, error: "no_play" };
  if (cooldownActive) return { ok: false, error: "cooldown" };
  if ((dayCount || 0) >= AC.DAY_CAP) return { ok: false, error: "day_cap" };

  s = Math.min(s, AC.MAX_SCORE, caps * AC.MAX_PER_CAPTURE, elapsed * AC.PTS_PER_SEC);
  return { ok: true, score: s };
}
