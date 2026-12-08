import {
  TIME_MODES, DIFFICULTIES, THEMES, TRAININGS, LB_PERIODS, ACHIEVEMENTS,
  AUTHOR_LINK, APP_URL
} from "./config.js";
import { createGame } from "./game.js";
import { reportInstall, reportScore, pinLeader, fetchLeaderboard, fetchMyRank } from "./stats.js";
import {
  getNick, setNick, getThemeId, setThemeId, getTimeModeId, setTimeModeId,
  getDifficultyId, setDifficultyId, getTrainingId, setTrainingId,
  getHistory, getStreak, getUnlocked, getDaily, getStats, todayISO,
  getSoundOn, setSoundOn, getHapticOn, setHapticOn, getSoftThreatsOn, setSoftThreatsOn,
  hasSeenTutorial, markTutorialSeen
} from "./progress.js";

const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;

if (tg) {
  tg.ready();
  tg.expand();
  if (tg.setHeaderColor) tg.setHeaderColor("#262421");
  if (tg.setBackgroundColor) tg.setBackgroundColor("#262421");
  try {
    if (tg.enableClosingConfirmation) tg.enableClosingConfirmation();
  } catch (_) { /* old clients */ }
}

const boardEl = document.getElementById("board");
const statusEl = document.getElementById("status");
const overlay = document.getElementById("overlay");
const helpOverlay = document.getElementById("help");
const lbOverlay = document.getElementById("lb");
const settingsOverlay = document.getElementById("settings");
const progressOverlay = document.getElementById("progress");
const lbBody = document.getElementById("lbBody");
const lbRank = document.getElementById("lbRank");

let lbPeriod = "all";
let lbDifficulty = "normal";

function applyTheme(id) {
  const t = THEMES[id] || THEMES.classic;
  const root = document.documentElement;
  root.style.setProperty("--light", t.light);
  root.style.setProperty("--dark", t.dark);
  root.style.setProperty("--accent", t.accent);
  root.style.setProperty("--bg", t.bg);
  root.style.setProperty("--panel", t.panel);
  document.body.style.background = t.bg;
  if (tg) {
    if (tg.setHeaderColor) tg.setHeaderColor(t.bg);
    if (tg.setBackgroundColor) tg.setBackgroundColor(t.bg);
  }
}

applyTheme(getThemeId());

const ui = {
  boardEl,
  setHud({ score, timeLeft, timeDanger, wcount, bcount, threats, best }) {
    document.getElementById("score").textContent = score;
    const timer = document.getElementById("timer");
    timer.textContent = timeLeft;
    timer.classList.toggle("danger", !!timeDanger);
    document.getElementById("wcount").textContent = wcount;
    document.getElementById("bcount").textContent = bcount;
    const thr = document.getElementById("threats");
    if (thr) {
      thr.textContent = threats != null ? threats : 0;
      thr.parentElement.classList.toggle("danger", (threats || 0) > 0);
    }
    document.getElementById("best").textContent = best ? `Рекорд: ${best}` : "";
    const st = getStreak();
    const streakEl = document.getElementById("streakLine");
    if (streakEl) streakEl.textContent = st.count ? `🔥 Серия: ${st.count} дн.` : "";
  },
  setStatus(html) { statusEl.innerHTML = html; },
  helpOpen: () => helpOverlay.style.display === "flex",
  lbOpen: () => lbOverlay.style.display === "flex",
  settingsOpen: () => settingsOverlay.style.display === "flex",
  progressOpen: () => progressOverlay.style.display === "flex",
  hideOverlay: () => { overlay.style.display = "none"; },
  setHintState(left) {
    const btn = document.getElementById("hintBtn");
    if (!btn) return;
    btn.textContent = left > 0 ? "💡" : "💡";
    btn.style.opacity = left > 0 ? "1" : "0.45";
    btn.title = left > 0 ? `Подсказка (${left})` : "Подсказка использована";
  },
  setPauseState(on) {
    const btn = document.getElementById("pauseBtn");
    if (!btn) return;
    btn.textContent = on ? "▶" : "⏸";
    btn.classList.toggle("active-pause", !!on);
    btn.title = on ? "Продолжить" : "Пауза";
  },
  setReshuffleState(left) {
    const btn = document.getElementById("reshuffleBtn");
    if (!btn) return;
    btn.textContent = "🔀";
    btn.disabled = left <= 0;
    btn.title = left > 0 ? "Сброс доски (1)" : "Сброс уже использован";
  },
  setUndoState(left) {
    const btn = document.getElementById("undoBtn");
    if (!btn) return;
    btn.textContent = "↩";
    btn.disabled = left <= 0;
    btn.title = left > 0 ? "Отменить ход (1)" : "Отмена уже использована";
  },
  showEnd(data) {
    document.getElementById("finalReason").textContent = data.reason;
    document.getElementById("finalScore").textContent = `Очки: ${data.score}`;
    document.getElementById("bestLine").textContent =
      data.isRecord && data.score > 0 ? "🎉 Новый рекорд!" : `Рекорд: ${data.best}`;
    document.getElementById("breakdown").innerHTML =
      `Съел: <span class="value">+${data.gained}</span> (${data.captures}) · ` +
      `Потерял: <span class="value neg">−${data.lost}</span> (${data.losses})` +
      (data.daily ? " · 📅 ежедневка" : "") +
      (data.streak ? ` · 🔥 ${data.streak}` : "");
    const ach = document.getElementById("newAch");
    if (data.newAchievements && data.newAchievements.length) {
      ach.textContent = "🏅 " + data.newAchievements.map(a => a.title).join(", ");
      ach.style.display = "block";
    } else {
      ach.style.display = "none";
    }
    const replayBtn = document.getElementById("replayBtn");
    replayBtn.style.display = data.canReplay ? "block" : "none";
    overlay.style.display = "flex";
  },
  reportScore(opts) { return reportScore(tg, opts); }
};

function getSettings() {
  return {
    timeModeId: getTimeModeId(),
    difficultyId: getDifficultyId(),
    trainingId: getTrainingId(),
    daily: document.getElementById("dailyToggle").checked
  };
}

const game = createGame(ui, getSettings, tg);
reportInstall(tg);

function openModal(el) {
  game.pauseForModal();
  el.style.display = "flex";
}
function closeModal(el) {
  el.style.display = "none";
  game.resumeIfPaused();
}

function goHome() {
  overlay.style.display = "none";
  game.resetBoard();
}

document.getElementById("startBtn").addEventListener("click", () => game.newGame());
document.getElementById("againBtn").addEventListener("click", () => game.newGame());
document.getElementById("menuBtn").addEventListener("click", goHome);
overlay.addEventListener("click", e => { if (e.target === overlay) goHome(); });
document.getElementById("resetBtn").addEventListener("click", () => {
  if (game.isRunning()) game.endGame("🏁 Партия остановлена");
  else goHome();
});
document.getElementById("hintBtn").addEventListener("click", () => game.toggleThreatHint());
document.getElementById("pauseBtn").addEventListener("click", () => game.togglePause());
document.getElementById("undoBtn").addEventListener("click", () => game.undoLastTurn());
document.getElementById("reshuffleBtn").addEventListener("click", () => game.reshuffleBoard());
document.getElementById("moreBtn").addEventListener("click", () => {
  document.getElementById("moreBar").classList.toggle("open");
});
document.getElementById("replayBtn").addEventListener("click", () => game.playReplay());

document.getElementById("helpBtn").addEventListener("click", () => openModal(helpOverlay));
document.getElementById("helpClose").addEventListener("click", () => {
  markTutorialSeen();
  closeModal(helpOverlay);
});
helpOverlay.addEventListener("click", e => {
  if (e.target === helpOverlay) {
    markTutorialSeen();
    closeModal(helpOverlay);
  }
});

document.getElementById("settingsBtn").addEventListener("click", () => {
  syncSettingsForm();
  openModal(settingsOverlay);
});
document.getElementById("settingsClose").addEventListener("click", () => {
  const msg = saveSettingsForm();
  if (msg) ui.setStatus(msg);
  closeModal(settingsOverlay);
});
settingsOverlay.addEventListener("click", e => {
  if (e.target === settingsOverlay) {
    const msg = saveSettingsForm();
    if (msg) ui.setStatus(msg);
    closeModal(settingsOverlay);
  }
});

document.getElementById("progressBtn").addEventListener("click", () => {
  renderProgress();
  openModal(progressOverlay);
});
document.getElementById("progressClose").addEventListener("click", () => closeModal(progressOverlay));
progressOverlay.addEventListener("click", e => { if (e.target === progressOverlay) closeModal(progressOverlay); });

document.getElementById("lbBtn").addEventListener("click", () => showLeaderboard(lbPeriod, lbDifficulty));
document.getElementById("lbClose").addEventListener("click", () => closeModal(lbOverlay));
lbOverlay.addEventListener("click", e => { if (e.target === lbOverlay) closeModal(lbOverlay); });

document.querySelectorAll("[data-lb-period]").forEach(btn => {
  btn.addEventListener("click", () => {
    lbPeriod = btn.getAttribute("data-lb-period");
    document.querySelectorAll("[data-lb-period]").forEach(b => b.classList.toggle("on", b === btn));
    showLeaderboard(lbPeriod, lbDifficulty);
  });
});
document.querySelectorAll("[data-lb-diff]").forEach(btn => {
  btn.addEventListener("click", () => {
    lbDifficulty = btn.getAttribute("data-lb-diff");
    document.querySelectorAll("[data-lb-diff]").forEach(b => b.classList.toggle("on", b === btn));
    showLeaderboard(lbPeriod, lbDifficulty);
  });
});

document.getElementById("contactBtn").addEventListener("click", () => {
  if (tg && tg.openTelegramLink) tg.openTelegramLink(AUTHOR_LINK);
  else window.open(AUTHOR_LINK, "_blank");
});

document.getElementById("shareBtn").addEventListener("click", async () => {
  const text = game.getShareText();
  try {
    if (tg && tg.openTelegramLink) {
      const share = `https://t.me/share/url?url=${encodeURIComponent(APP_URL)}&text=${encodeURIComponent(text)}`;
      tg.openTelegramLink(share);
    } else if (navigator.share) {
      await navigator.share({ text, url: APP_URL, title: "Не зевай!" });
    } else {
      await navigator.clipboard.writeText(text + "\n" + APP_URL);
      ui.setStatus("Результат скопирован.");
    }
    game.markShared();
  } catch (_) { /* cancel */ }
});

function syncSettingsForm() {
  document.getElementById("nickInput").value = getNick();
  document.getElementById("timeMode").value = getTimeModeId();
  document.getElementById("difficulty").value = getDifficultyId();
  document.getElementById("training").value = getTrainingId();
  document.getElementById("theme").value = getThemeId();
  document.getElementById("soundToggle").checked = getSoundOn();
  document.getElementById("hapticToggle").checked = getHapticOn();
  document.getElementById("softThreatToggle").checked = getSoftThreatsOn();
}

function saveSettingsForm() {
  const nickRes = setNick(document.getElementById("nickInput").value);
  setTimeModeId(document.getElementById("timeMode").value);
  setDifficultyId(document.getElementById("difficulty").value);
  setTrainingId(document.getElementById("training").value);
  const theme = document.getElementById("theme").value;
  setThemeId(theme);
  applyTheme(theme);
  setSoundOn(document.getElementById("soundToggle").checked);
  setHapticOn(document.getElementById("hapticToggle").checked);
  setSoftThreatsOn(document.getElementById("softThreatToggle").checked);
  return nickRes.ok ? null : nickRes.msg;
}

async function showLeaderboard(period, difficulty) {
  const p = period || lbPeriod || "all";
  const diff = difficulty || lbDifficulty || "normal";
  lbPeriod = p;
  lbDifficulty = diff;
  document.querySelectorAll("[data-lb-period]").forEach(b => {
    b.classList.toggle("on", b.getAttribute("data-lb-period") === p);
  });
  document.querySelectorAll("[data-lb-diff]").forEach(b => {
    b.classList.toggle("on", b.getAttribute("data-lb-diff") === diff);
  });
  const meta = LB_PERIODS[p] || LB_PERIODS.all;
  const diffMeta = DIFFICULTIES[diff] || DIFFICULTIES.normal;
  document.getElementById("lbTitle").textContent = "🏆 Топ — " + meta.label;
  document.getElementById("lbHint").textContent =
    meta.hint + " · сложность: " + diffMeta.label + " (сравниваем только одинаковую)";

  openModal(lbOverlay);
  lbBody.innerHTML = '<div class="empty">Загружаю рейтинг…</div>';
  lbRank.textContent = "";

  const raw = await fetchLeaderboard(p, diff);
  if (raw && raw.error === "need_sql") {
    lbBody.innerHTML =
      '<div class="empty">' +
      "<b>Топ дня/недели пока выключен на сервере.</b><br>" +
      "Автору нужно один раз выполнить SQL из файла " +
      "<code>supabase/submit_score_guarded.sql</code>." +
      "</div>";
    return;
  }

  const rows = Array.isArray(raw) ? raw : [];
  const top = pinLeader(rows);
  if (!top.length) {
    lbBody.innerHTML = '<div class="empty">Пока пусто на этой сложности. Будь первым!</div>';
  } else {
    let html = "<table>";
    top.forEach((row, i) => {
      const medal = ["🥇", "🥈", "🥉"][i] || (i + 1);
      const me = tg && tg.initDataUnsafe && tg.initDataUnsafe.user
        && Number(row.id) === Number(tg.initDataUnsafe.user.id);
      const av = row.photo_url
        ? `<img class="avatar" src="${row.photo_url}" alt="">`
        : `<span class="avatar letter">${((row.name || "?")[0] || "?").toUpperCase()}</span>`;
      html += `<tr class="${me ? "me" : ""}"><td class="num">${medal}</td>` +
        `<td>${av} ${row.name || "Игрок"}</td><td class="pts">${row.best_score}</td></tr>`;
    });
    html += "</table>";
    lbBody.innerHTML = html;
  }

  const rank = await fetchMyRank(tg, p, diff);
  if (rank && rank.excluded) {
    lbRank.textContent = "";
  } else if (rank && rank.rank) {
    lbRank.textContent = `Ты №${rank.rank}` + (rank.total ? ` из ${rank.total}` : "") +
      (rank.best_score != null ? ` · лучший: ${rank.best_score}` : "");
  } else if (tg && tg.initDataUnsafe && tg.initDataUnsafe.user) {
    lbRank.textContent = "Пока нет места в этом топе — сыграй партию.";
  }
}

function renderProgress() {
  const hist = getHistory();
  const unlocked = getUnlocked();
  const daily = getDaily();
  const stats = getStats();
  const streak = getStreak();

  let h = `<p class="meta">🔥 Серия: <b>${streak.count || 0}</b> · Игр: <b>${stats.gamesPlayed || 0}</b> · Лучший: <b>${stats.bestEver || 0}</b></p>`;
  h += `<p class="meta">📅 Сегодня (${todayISO()}): ${daily.date === todayISO() ? daily.best + " очков" : "ещё не играл в ежедневку"}</p>`;
  h += "<h3>История</h3>";
  if (!hist.length) h += '<p class="empty">Пока пусто — сыграй партию.</p>';
  else {
    h += '<ul class="hist">';
    hist.slice(0, 12).forEach(e => {
      let d = "—";
      if (e.at) {
        const dt = new Date(e.at);
        d = Number.isNaN(dt.getTime())
          ? String(e.at).slice(0, 16).replace("T", " ")
          : dt.toLocaleString(undefined, {
              year: "numeric", month: "2-digit", day: "2-digit",
              hour: "2-digit", minute: "2-digit"
            });
      }
      h += `<li>${d}: <b>${e.score}</b> (+${e.gained}/−${e.lost}) ${e.daily ? "📅" : ""} ${e.diff || ""} ${e.training || ""}</li>`;
    });
    h += "</ul>";
  }
  h += "<h3>Достижения</h3><ul class='ach'>";
  ACHIEVEMENTS.forEach(a => {
    const on = unlocked.includes(a.id);
    h += `<li class="${on ? "on" : "off"}">${on ? "✅" : "⬜"} <b>${a.title}</b> — ${a.desc}</li>`;
  });
  h += "</ul>";
  document.getElementById("progressBody").innerHTML = h;
}

const timeSel = document.getElementById("timeMode");
Object.values(TIME_MODES).forEach(m => {
  const o = document.createElement("option");
  o.value = m.id; o.textContent = m.label;
  timeSel.appendChild(o);
});
const diffSel = document.getElementById("difficulty");
Object.values(DIFFICULTIES).forEach(m => {
  const o = document.createElement("option");
  o.value = m.id; o.textContent = m.label;
  diffSel.appendChild(o);
});
const trainSel = document.getElementById("training");
Object.values(TRAININGS).forEach(m => {
  const o = document.createElement("option");
  o.value = m.id; o.textContent = m.label;
  trainSel.appendChild(o);
});
const themeSel = document.getElementById("theme");
Object.values(THEMES).forEach(m => {
  const o = document.createElement("option");
  o.value = m.id; o.textContent = m.label;
  themeSel.appendChild(o);
});
syncSettingsForm();

ui.setStatus("Нажми «Старт», чтобы начать игру.");
document.getElementById("best").textContent = game.getBest() ? `Рекорд: ${game.getBest()}` : "";
const st = getStreak();
document.getElementById("streakLine").textContent = st.count ? `🔥 Серия: ${st.count} дн.` : "";

function fitBoard() {
  const board = document.getElementById("board");
  if (!board) return;
  const topChrome = 150;
  const bottomChrome = 170;
  const safe = (window.visualViewport && window.visualViewport.height) || window.innerHeight;
  const w = Math.min(window.innerWidth - 28, 440);
  const h = Math.max(200, safe - topChrome - bottomChrome);
  const cell = Math.floor(Math.min(52, w / 8, h / 8));
  if (cell >= 28) board.style.setProperty("--cell", cell + "px");
}
fitBoard();
window.addEventListener("resize", fitBoard);
if (window.visualViewport) window.visualViewport.addEventListener("resize", fitBoard);

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js?v=12").then(reg => {
    reg.update().catch(() => {});
  }).catch(() => {});
}

if (!hasSeenTutorial()) openModal(helpOverlay);
