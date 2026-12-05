import {
  SUPABASE_URL, SUPABASE_KEY, EDGE_SCORE_URL,
  MAX_SUBMIT_SCORE, MIN_PLAYED_SEC_FOR_SCORE, EXCLUDED_FROM_LB_TG_IDS
} from "./config.js";

function isExcludedFromLb(id) {
  return EXCLUDED_FROM_LB_TG_IDS.some(x => Number(x) === Number(id));
}
import { getNick, saveSessionLog } from "./progress.js";
import { sanitizeName, validateFinish } from "./anticheat.js";

function headers() {
  return {
    apikey: SUPABASE_KEY,
    Authorization: "Bearer " + SUPABASE_KEY,
    "Content-Type": "application/json",
    Prefer: "return=representation"
  };
}

let activeSessionToken = null;
let sessionsSupported = null; // null unknown, true/false

export function getActiveSessionToken() {
  return activeSessionToken;
}

export async function startGameSession(tg) {
  if (!tg || !tg.initDataUnsafe || !tg.initDataUnsafe.user) {
    activeSessionToken = null;
    return null;
  }
  const id = Number(tg.initDataUnsafe.user.id);
  try {
    // Предпочтительно Edge: id берётся из signed initData (анти подмена p_id)
    if (EDGE_SCORE_URL && tg.initData) {
      const r = await fetch(EDGE_SCORE_URL, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ action: "start", initData: tg.initData })
      });
      if (r.ok) {
        const data = await r.json();
        if (data && data.token) {
          activeSessionToken = data.token;
          sessionsSupported = true;
          return activeSessionToken;
        }
      }
    }

    const r = await fetch(SUPABASE_URL + "/rest/v1/rpc/start_session", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ p_id: id })
    });
    if (!r.ok) {
      sessionsSupported = false;
      activeSessionToken = null;
      return null;
    }
    const token = await r.json();
    activeSessionToken = typeof token === "string" ? token.replace(/"/g, "") : token;
    sessionsSupported = true;
    return activeSessionToken;
  } catch (_) {
    sessionsSupported = false;
    activeSessionToken = null;
    return null;
  }
}

async function finishViaSession(p_id, p_name, p_photo, p_score, meta) {
  const token = activeSessionToken;
  if (!token) return { ok: false, error: "no_token" };

  const body = {
    p_token: token,
    p_score: Number(p_score) || 0,
    p_name: sanitizeName(p_name),
    p_photo: p_photo || null,
    p_captures: Number(meta.captures) || 0,
    p_moves_count: Number(meta.movesCount) || 0
  };

  const r = await fetch(SUPABASE_URL + "/rest/v1/rpc/finish_session", {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(body),
    keepalive: true
  });
  activeSessionToken = null;
  if (!r.ok) return { ok: false, error: "http_" + r.status };
  return r.json();
}

async function legacySubmit(p_id, p_name, p_photo, p_score) {
  await fetch(SUPABASE_URL + "/rest/v1/rpc/submit_score", {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({
      p_id: Number(p_id),
      p_name: sanitizeName(p_name) || null,
      p_photo: p_photo || null,
      p_score: Number(p_score) || 0
    }),
    keepalive: true
  });
}

export async function sendStats(p_id, p_name, p_photo, p_score, tg, session) {
  const score = Number(p_score) || 0;
  const name = sanitizeName(p_name);
  const meta = {
    captures: session && session.capturesCount != null
      ? session.capturesCount
      : (session && session.moves
        ? session.moves.filter(m => m.kind === "capture").length
        : 0),
    movesCount: session && session.movesCount != null
      ? session.movesCount
      : (session && session.moves
        ? session.moves.filter(m => m.kind === "capture" || m.kind === "move").length
        : 0)
  };

  try {
    if (EDGE_SCORE_URL && tg && tg.initData) {
      try {
        const r = await fetch(EDGE_SCORE_URL, {
          method: "POST",
          headers: headers(),
          body: JSON.stringify({
            action: "finish",
            initData: tg.initData,
            score,
            name,
            photo: p_photo || null,
            sessionToken: activeSessionToken,
            session: session || null,
            captures: meta.captures,
            movesCount: meta.movesCount
          }),
          keepalive: true
        });
        let data = null;
        try { data = await r.json(); } catch (_) { data = null; }
        // Edge часто отвечает HTTP 200 даже когда finish_session вернул ok:false и сжёг токен
        const edgeOk = r.ok && data && data.ok !== false &&
          (score === 0 || !data.result || data.result.ok !== false);
        if (edgeOk) {
          activeSessionToken = null;
          return { ok: true, via: "edge" };
        }
      } catch (_) { /* fall through to RPC */ }
    }

    if (score > 0 && activeSessionToken) {
      const res = await finishViaSession(p_id, name, p_photo, score, meta);
      return res && res.ok !== false ? { ok: true, via: "session", res } : { ok: false, res };
    }

    // install (0) или SQL сессий ещё нет / нет токена
    await legacySubmit(p_id, name, p_photo, score);
    return { ok: score === 0, via: "legacy" };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) };
  }
}

export function reportInstall(tg) {
  if (!tg || !tg.initDataUnsafe || !tg.initDataUnsafe.user) return;
  const u = tg.initDataUnsafe.user;
  const name = getNick() || u.first_name;
  setTimeout(() => sendStats(u.id, name, u.photo_url, 0, tg, null), 300);
}

export async function reportScore(tg, opts) {
  // Без Telegram-пользователя ненулевой score не отправляем
  if (!tg || !tg.initDataUnsafe || !tg.initDataUnsafe.user) return { ok: false, error: "no_tg" };

  const u = tg.initDataUnsafe.user;
  let s = Number(opts.finalScore) || 0;
  if (s < 0) s = 0;
  if (s !== opts.scoreFromCaptures || s !== opts.score) {
    s = Math.min(s, opts.scoreFromCaptures, opts.score);
  }
  const playedSec = opts.gameStartedAt
    ? Math.max(0, Math.round((Date.now() - opts.gameStartedAt) / 1000))
    : 0;
  const moves = opts.moveLog || [];
  const capturesCount = opts.capturesCount != null
    ? opts.capturesCount
    : moves.filter(m => m.kind === "capture").length;
  const movesCount = moves.filter(m => m.kind === "capture" || m.kind === "move").length;

  const checked = validateFinish({
    elapsedSec: playedSec,
    score: s,
    captures: capturesCount,
    movesCount
  });
  if (!checked.ok) return { ok: false, error: checked.error || "validate" };
  s = checked.score;
  if (s > MAX_SUBMIT_SCORE) s = MAX_SUBMIT_SCORE;
  if (s > 0 && playedSec < MIN_PLAYED_SEC_FOR_SCORE) return { ok: false, error: "too_fast_client" };

  const name = getNick() || u.first_name;
  const session = {
    startedAt: opts.gameStartedAt,
    endedAt: Date.now(),
    playedSec,
    moves,
    gained: opts.gained,
    lost: opts.lost,
    score: s,
    capturesCount,
    movesCount
  };
  saveSessionLog(session);

  // Вне рейтинга: локальный прогресс есть, на сервер очки не шлём
  if (isExcludedFromLb(u.id)) {
    return { ok: true, via: "excluded" };
  }

  // Дождаться старта сессии, если ещё летит
  if (opts.waitSession && typeof opts.waitSession.then === "function") {
    try { await opts.waitSession; } catch (_) { /* ignore */ }
  }

  return sendStats(u.id, name, u.photo_url, s, tg, {
    ...session,
    capturesCount,
    movesCount: session.movesCount
  });
}

export function pinLeader(rows) {
  return (Array.isArray(rows) ? rows : [])
    .filter(r => !isExcludedFromLb(r.id))
    .slice(0, 10);
}

async function fetchLeaderboardRpc(period) {
  const r = await fetch(SUPABASE_URL + "/rest/v1/rpc/leaderboard", {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ p_period: period, p_limit: 20 })
  });
  if (!r.ok) throw new Error("rpc " + r.status);
  const data = await r.json();
  if (!Array.isArray(data)) throw new Error("bad rpc");
  return data;
}

async function fetchLeaderboardLegacy() {
  const r = await fetch(
    SUPABASE_URL + "/rest/v1/players?select=id,name,photo_url,best_score&order=best_score.desc&limit=20",
    { headers: headers() }
  );
  return r.json();
}

export async function fetchLeaderboard(period) {
  const p = period || "all";
  try {
    return await fetchLeaderboardRpc(p);
  } catch (_) {
    if (p === "all") {
      try { return await fetchLeaderboardLegacy(); }
      catch (e2) { return []; }
    }
    return { error: "need_sql", rows: [] };
  }
}

export async function fetchMyRank(tg, period) {
  if (!tg || !tg.initDataUnsafe || !tg.initDataUnsafe.user) return null;
  const id = tg.initDataUnsafe.user.id;
  if (isExcludedFromLb(id)) return { excluded: true };
  try {
    const r = await fetch(SUPABASE_URL + "/rest/v1/rpc/my_rank", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ p_id: Number(id), p_period: period || "all" })
    });
    if (!r.ok) return null;
    const rows = await r.json();
    return Array.isArray(rows) && rows[0] ? rows[0] : null;
  } catch (_) {
    return null;
  }
}
