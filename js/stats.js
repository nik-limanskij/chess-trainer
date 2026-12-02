import {
  SUPABASE_URL, SUPABASE_KEY, MAX_SUBMIT_SCORE, MIN_PLAYED_SEC_FOR_SCORE, PINNED_TOP_TG_ID
} from "./config.js";
import { getNick } from "./progress.js";

export async function sendStats(p_id, p_name, p_photo, p_score) {
  try {
    await fetch(SUPABASE_URL + "/rest/v1/rpc/submit_score", {
      method: "POST",
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: "Bearer " + SUPABASE_KEY,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        p_id: Number(p_id),
        p_name: p_name || null,
        p_photo: p_photo || null,
        p_score: Number(p_score) || 0
      }),
      keepalive: true
    });
  } catch (_) { /* ignore */ }
}

export function reportInstall(tg) {
  if (!tg || !tg.initDataUnsafe || !tg.initDataUnsafe.user) return;
  const u = tg.initDataUnsafe.user;
  const name = getNick() || u.first_name;
  setTimeout(() => sendStats(u.id, name, u.photo_url, 0), 300);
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
  sendStats(u.id, name, u.photo_url, s);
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

export async function fetchLeaderboard() {
  const r = await fetch(
    SUPABASE_URL + "/rest/v1/players?select=id,name,photo_url,best_score&order=best_score.desc&limit=20",
    {
      headers: {
        apikey: SUPABASE_KEY,
        Authorization: "Bearer " + SUPABASE_KEY
      }
    }
  );
  return r.json();
}
