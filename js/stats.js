import {
  SUPABASE_URL, SUPABASE_KEY, EDGE_SCORE_URL,
  MAX_SUBMIT_SCORE, MIN_PLAYED_SEC_FOR_SCORE, EXCLUDED_FROM_LB_TG_IDS
} from "./config.js";
import { getNick, saveSessionLog } from "./progress.js";
import { sanitizeName, validateFinish } from "./anticheat.js";

function isExcludedFromLb(id) {
  return EXCLUDED_FROM_LB_TG_IDS.some(x => Number(x) === Number(id));
}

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

async function sleep(ms) {
  return new Promise(r => setTimeout(r, ms));
}

export async function startGameSession(tg) {
  if (!tg || !tg.initDataUnsafe || !tg.initDataUnsafe.user) {
    activeSessionToken = null;
    return null;
  }
  const id = Number(tg.initDataUnsafe.user.id);

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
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
      if (r.ok) {
        const token = await r.json();
        activeSessionToken = typeof token === "string" ? token.replace(/"/g, "") : token;
        sessionsSupported = true;
        return activeSessionToken;
      }
    } catch (_) { /* retry */ }
    await sleep(350 * (attempt + 1));
  }

  sessionsSupported = false;
  activeSessionToken = null;
  return null;
}

async function finishViaSession(p_id, p_name, p_photo, p_score, meta) {
  const token = activeSessionToken;
  if (!token) return { ok: false, error: "no_token" };
  activeSessionToken = null;

  const base = {
    p_token: token,
    p_score: Number(p_score) || 0,
    p_name: sanitizeName(p_name),
    p_photo: p_photo || null,
    p_captures: Number(meta.captures) || 0,
    p_moves_count: Number(meta.movesCount) || 0
  };

  let r = await fetch(SUPABASE_URL + "/rest/v1/rpc/finish_session", {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(Object.assign({}, base, { p_difficulty: meta.difficulty || "normal" })),
    keepalive: true
  });
  if (!r.ok) {
    // Старая сигнатура без p_difficulty
    r = await fetch(SUPABASE_URL + "/rest/v1/rpc/finish_session", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify(base),
      keepalive: true
    });
  }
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
        : 0),
    difficulty: (session && session.difficulty) || "normal"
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
            movesCount: meta.movesCount,
            difficulty: meta.difficulty
          }),
          keepalive: true
        });
        let data = null;
        try { data = await r.json(); } catch (_) { data = null; }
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

    await legacySubmit(p_id, name, p_photo, score);
    return { ok: score === 0, via: "legacy", error: score > 0 ? "no_token" : null };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) };
  }
}

export function reportInstall(tg) {
  if (!tg || !tg.initDataUnsafe || !tg.initDataUnsafe.user) return;
  if (isExcludedFromLb(tg.initDataUnsafe.user.id)) return;
  const u = tg.initDataUnsafe.user;
  const name = getNick() || u.first_name;
  setTimeout(() => sendStats(u.id, name, u.photo_url, 0, tg, null), 300);
}

export async function reportScore(tg, opts) {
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
  const difficulty = opts.difficulty || "normal";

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
    movesCount,
    difficulty
  };
  saveSessionLog(session);

  if (isExcludedFromLb(u.id)) {
    return { ok: true, via: "excluded" };
  }

  if (s <= 0) {
    return { ok: true, via: "zero_score" };
  }

  if (opts.waitSession && typeof opts.waitSession.then === "function") {
    try { await opts.waitSession; } catch (_) { /* ignore */ }
  }

  // Если старт сессии не удался в начале партии — ещё одна попытка (рейтинг всё равно может отклонить too_fast)
  if (!activeSessionToken) {
    await startGameSession(tg);
  }

  return sendStats(u.id, name, u.photo_url, s, tg, session);
}

export function pinLeader(rows) {
  return (Array.isArray(rows) ? rows : [])
    .filter(r => !isExcludedFromLb(r.id))
    .slice(0, 10);
}

async function fetchLeaderboardRpc(period, difficulty) {
  const body = {
    p_period: period,
    p_limit: 20,
    p_difficulty: difficulty || "normal"
  };
  let r = await fetch(SUPABASE_URL + "/rest/v1/rpc/leaderboard", {
    method: "POST",
    headers: headers(),
    body: JSON.stringify(body)
  });
  if (!r.ok) {
    // старый RPC без p_difficulty
    r = await fetch(SUPABASE_URL + "/rest/v1/rpc/leaderboard", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({ p_period: period, p_limit: 20 })
    });
  }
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

export async function fetchLeaderboard(period, difficulty) {
  const p = period || "all";
  try {
    return await fetchLeaderboardRpc(p, difficulty || "normal");
  } catch (_) {
    if (p === "all") {
      try { return await fetchLeaderboardLegacy(); }
      catch (e2) { return []; }
    }
    return { error: "need_sql", rows: [] };
  }
}

export async function fetchMyRank(tg, period, difficulty) {
  if (!tg || !tg.initDataUnsafe || !tg.initDataUnsafe.user) return null;
  const id = tg.initDataUnsafe.user.id;
  if (isExcludedFromLb(id)) return { excluded: true };
  try {
    let r = await fetch(SUPABASE_URL + "/rest/v1/rpc/my_rank", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify({
        p_id: Number(id),
        p_period: period || "all",
        p_difficulty: difficulty || "normal"
      })
    });
    if (!r.ok) {
      r = await fetch(SUPABASE_URL + "/rest/v1/rpc/my_rank", {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ p_id: Number(id), p_period: period || "all" })
      });
    }
    if (!r.ok) return null;
    const rows = await r.json();
    return Array.isArray(rows) && rows[0] ? rows[0] : null;
  } catch (_) {
    return null;
  }
}
