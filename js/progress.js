import { ACHIEVEMENTS, STORAGE_KEYS, NICK_COOLDOWN_DAYS } from "./config.js";

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch (_) {
    return fallback;
  }
}

function writeJSON(key, val) {
  localStorage.setItem(key, JSON.stringify(val));
}

export function todayISO() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return y + "-" + m + "-" + day;
}

function yesterdayISO() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return y + "-" + m + "-" + day;
}

export function getNick() {
  return localStorage.getItem(STORAGE_KEYS.nick) || "";
}

/** @returns {{ ok: boolean, msg?: string }} */
export function setNick(n) {
  const next = (n || "").trim().slice(0, 24);
  const prev = getNick();
  if (next === prev) return { ok: true };
  const at = Number(localStorage.getItem(STORAGE_KEYS.nickChangedAt) || 0);
  const waitMs = NICK_COOLDOWN_DAYS * 24 * 60 * 60 * 1000;
  if (prev && at && Date.now() - at < waitMs) {
    const left = Math.ceil((waitMs - (Date.now() - at)) / (24 * 60 * 60 * 1000));
    return { ok: false, msg: `Ник можно менять раз в ${NICK_COOLDOWN_DAYS} дн. Осталось ~${left} дн.` };
  }
  localStorage.setItem(STORAGE_KEYS.nick, next);
  localStorage.setItem(STORAGE_KEYS.nickChangedAt, String(Date.now()));
  return { ok: true };
}

export function getTrainingId() {
  return localStorage.getItem(STORAGE_KEYS.training) || "normal";
}

export function setTrainingId(id) {
  localStorage.setItem(STORAGE_KEYS.training, id);
}

export function saveSessionLog(log) {
  writeJSON(STORAGE_KEYS.sessionLog, log);
}

function flag(key, def = true) {
  const v = localStorage.getItem(key);
  if (v === null) return def;
  return v === "1" || v === "true";
}

export function getSoundOn() { return flag(STORAGE_KEYS.sound, true); }
export function setSoundOn(on) { localStorage.setItem(STORAGE_KEYS.sound, on ? "1" : "0"); }
export function getHapticOn() { return flag(STORAGE_KEYS.haptic, true); }
export function setHapticOn(on) { localStorage.setItem(STORAGE_KEYS.haptic, on ? "1" : "0"); }
export function getSoftThreatsOn() { return flag(STORAGE_KEYS.softThreats, true); }
export function setSoftThreatsOn(on) { localStorage.setItem(STORAGE_KEYS.softThreats, on ? "1" : "0"); }

export function hasSeenTutorial() {
  return localStorage.getItem(STORAGE_KEYS.seenTutorial) === "1";
}
export function markTutorialSeen() {
  localStorage.setItem(STORAGE_KEYS.seenTutorial, "1");
}

export function getThemeId() {
  return localStorage.getItem(STORAGE_KEYS.theme) || "classic";
}

export function setThemeId(id) {
  localStorage.setItem(STORAGE_KEYS.theme, id);
}

export function getTimeModeId() {
  return localStorage.getItem(STORAGE_KEYS.timeMode) || "90";
}

export function setTimeModeId(id) {
  localStorage.setItem(STORAGE_KEYS.timeMode, id);
}

export function getDifficultyId() {
  return localStorage.getItem(STORAGE_KEYS.difficulty) || "normal";
}

export function setDifficultyId(id) {
  localStorage.setItem(STORAGE_KEYS.difficulty, id);
}

export function getBest() {
  return Number(localStorage.getItem(STORAGE_KEYS.best) || 0);
}

export function setBest(n) {
  localStorage.setItem(STORAGE_KEYS.best, String(n));
}

export function getHistory() {
  return readJSON(STORAGE_KEYS.history, []);
}

export function pushHistory(entry) {
  const list = getHistory();
  list.unshift(entry);
  writeJSON(STORAGE_KEYS.history, list.slice(0, 30));
}

export function getStreak() {
  return readJSON(STORAGE_KEYS.streak, { count: 0, lastDate: null });
}

/** Вызвать после завершённой партии. Возвращает актуальный streak. */
export function touchStreak() {
  const today = todayISO();
  const st = getStreak();
  if (st.lastDate === today) return st;
  if (st.lastDate === yesterdayISO()) st.count = (st.count || 0) + 1;
  else st.count = 1;
  st.lastDate = today;
  writeJSON(STORAGE_KEYS.streak, st);
  return st;
}

export function getStats() {
  return readJSON(STORAGE_KEYS.stats, {
    gamesPlayed: 0,
    bestEver: 0,
    queensTaken: 0,
    clean20: false,
    dailyDone: false,
    shared: false
  });
}

export function saveStats(s) {
  writeJSON(STORAGE_KEYS.stats, s);
}

export function getUnlocked() {
  return readJSON(STORAGE_KEYS.achievements, []);
}

export function unlockAchievement(id) {
  const u = getUnlocked();
  if (u.includes(id)) return false;
  u.push(id);
  writeJSON(STORAGE_KEYS.achievements, u);
  return true;
}

export function evaluateAchievements(extra) {
  const stats = Object.assign(getStats(), extra || {});
  stats.streak = getStreak().count || 0;
  saveStats(stats);
  const newly = [];
  for (const a of ACHIEVEMENTS) {
    if (a.check(stats) && unlockAchievement(a.id)) newly.push(a);
  }
  return newly;
}

export function getDaily() {
  return readJSON(STORAGE_KEYS.daily, { date: null, best: 0 });
}

export function setDailyBest(score) {
  const today = todayISO();
  const d = getDaily();
  if (d.date !== today) {
    d.date = today;
    d.best = score;
  } else {
    d.best = Math.max(d.best || 0, score);
  }
  writeJSON(STORAGE_KEYS.daily, d);
  return d;
}
