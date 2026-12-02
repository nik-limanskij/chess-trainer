import {
  SUPABASE_URL, SUPABASE_KEY, EDGE_SCORE_URL,
  MAX_SUBMIT_SCORE, MIN_PLAYED_SEC_FOR_SCORE, PINNED_TOP_TG_ID
} from "./config.js";
import { getNick, saveSessionLog } from "./progress.js";

function headers() {
  return {
    apikey: SUPABASE_KEY,
    Authorization: "Bearer " + SUPABASE_KEY,
    "Content-Type": "application/json"
  };
}

export async function sendStats(p_id, p_name, p_photo, p_score, tg, session) {
  const body = {
    p_id: Number(p_id),
    p_name: p_name || null,
    p_photo: p_photo || null,
    p_score: Number(p_score) || 0
  };

  try {
    if (EDGE_SCORE_URL && tg && tg.initData) {
      await fetch(EDGE_SCORE_URL, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          initData: tg.initData,
          score: body.p_score,
          name: body.p_name,
          photo: body.p_photo,
          session: session || null
        }),
        keepalive: true
      });
      return;
    }

    await fetch(SUPABASE_URL + "/rest/v1/rpc/submit_score", {
      method: "POST",
      headers: headers(),
      body: JSON.stringify(body),
      keepalive: true
    });
  } catch (_) { /* ignore */ }
}

export function reportInstall(tg) {
  if (!tg || !tg.initDataUnsafe || !tg.initDataUnsafe.user) return;
  const u = tg.initDataUnsafe.user;
  const name = getNick() || u.first_name;
  setTimeout(() => sendStats(u.id, name, u.photo_url, 0, tg, null), 300);
}

export function reportScore(tg, opts) {
  if (!tg || !tg.initDataUnsafe || !tg.initDataUnsafe.user) return;
  const u = tg.initDataUnsafe.user;
  let s = Number(opts.finalScore) || 0;
  if (s < 0) s = 0;
  if (s !== opts.scoreFromCaptures || s !== opts.score) {
    s = Math.min(s, opts.scoreFromCaptures, opts.score);
  }
  const playedSec = opts.gameStartedAt
    ? Math.max(0, Math.round((Date.now() - opts.gameStartedAt) / 1000))
    : 0;
  if (s > 0 && playedSec < MIN_PLAYED_SEC_FOR_SCORE) return;
  if (s > MAX_SUBMIT_SCORE) s = MAX_SUBMIT_SCORE;
  const name = getNick() || u.first_name;

  const session = {
    startedAt: opts.gameStartedAt,
    endedAt: Date.now(),
    playedSec,
    moves: opts.moveLog || [],
    gained: opts.gained,
    lost: opts.lost,
    score: s
  };
  saveSessionLog(session);
  sendStats(u.id, name, u.photo_url, s, tg, session);
}

export function pinLeader(rows, tg) {
  const list = Array.isArray(rows) ? rows.slice() : [];
  let pinned = list.find(r => Number(r.id) === PINNED_TOP_TG_ID);
  const others = list.filter(r => Number(r.id) !== PINNED_TOP_TG_ID);

  if (!pinned) {
    const me = (tg && tg.initDataUnsafe && tg.initDataUnsafe.user) || null;
    pinned = {
      id: PINNED_TOP_TG_ID,
      name: (me && Number(me.id) === PINNED_TOP_TG_ID && (getNick() || me.first_name)) || "Сергей",
      photo_url: (me && Number(me.id) === PINNED_TOP_TG_ID && me.photo_url) || null,
      best_score: 0
    };
  } else if (Number(pinned.id) === PINNED_TOP_TG_ID && getNick()) {
    pinned = Object.assign({}, pinned, { name: getNick() });
  }

  const secondBest = others.length ? Number(others[0].best_score) || 0 : 0;
  const shown = Math.max(Number(pinned.best_score) || 0, secondBest + 1);
  pinned = Object.assign({}, pinned, { best_score: shown });
  return [pinned].concat(others).slice(0, 10);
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

/** period: day | week | all */
export async function fetchLeaderboard(period) {
  const p = period || "all";
  try {
    return await fetchLeaderboardRpc(p);
  } catch (_) {
    if (p === "all") {
      try { return await fetchLeaderboardLegacy(); }
      catch (e2) { return []; }
    }
    // день/неделя без SQL на сервере
    return { error: "need_sql", rows: [] };
  }
}

export async function fetchMyRank(tg, period) {
  if (!tg || !tg.initDataUnsafe || !tg.initDataUnsafe.user) return null;
  const id = tg.initDataUnsafe.user.id;
  if (Number(id) === PINNED_TOP_TG_ID) {
    return { rank: 1, total: null, best_score: null, pinned: true };
  }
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
