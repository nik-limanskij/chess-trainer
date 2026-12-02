import {
  TIME_MODES, DIFFICULTIES, THEMES, ACHIEVEMENTS, AUTHOR_LINK, PINNED_TOP_TG_ID
} from "./config.js";
import { createGame } from "./game.js";
import { reportInstall, reportScore, pinLeader, fetchLeaderboard } from "./stats.js";
import {
  getNick, setNick, getThemeId, setThemeId, getTimeModeId, setTimeModeId,
  getDifficultyId, setDifficultyId, getHistory, getStreak, getUnlocked,
  getDaily, getStats, todayISO
} from "./progress.js";

const tg = window.Telegram && window.Telegram.WebApp ? window.Telegram.WebApp : null;

if (tg) {
  tg.ready();
  tg.expand();
  if (tg.setHeaderColor) tg.setHeaderColor("#262421");
  if (tg.setBackgroundColor) tg.setBackgroundColor("#262421");
}

const boardEl = document.getElementById("board");
const statusEl = document.getElementById("status");
const overlay = document.getElementById("overlay");
const helpOverlay = document.getElementById("help");
const lbOverlay = document.getElementById("lb");
const settingsOverlay = document.getElementById("settings");
const progressOverlay = document.getElementById("progress");
const lbBody = document.getElementById("lbBody");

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
  setHud({ score, timeLeft, timeDanger, wcount, bcount, best }) {
    document.getElementById("score").textContent = score;
    const timer = document.getElementById("timer");
    timer.textContent = timeLeft;
    timer.classList.toggle("danger", !!timeDanger);
    document.getElementById("wcount").textContent = wcount;
    document.getElementById("bcount").textContent = bcount;
    document.getElementById("best").textContent = best ? `Рекорд: ${best}` : "";
    const st = getStreak();
    const streakEl = document.getElementById("streakLine");
    if (streakEl) streakEl.textContent = st.count ? `🔥 Серия: ${st.count} дн.` : "";
  },
  setStatus(html) { statusEl.innerHTML = html; },
  helpOpen: () => helpOverlay.style.display === "flex",
  lbOpen: () => lbOverlay.style.display === "flex",
  settingsOpen: () => settingsOverlay.style.display === "flex",
  hideOverlay: () => { overlay.style.display = "none"; },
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
    overlay.style.display = "flex";
  },
  reportScore(opts) { reportScore(tg, opts); }
};

function getSettings() {
  return {
    timeModeId: getTimeModeId(),
    difficultyId: getDifficultyId(),
    daily: document.getElementById("dailyToggle").checked,
    showThreats: false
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

document.getElementById("startBtn").addEventListener("click", () => game.newGame());
document.getElementById("againBtn").addEventListener("click", () => game.newGame());
document.getElementById("resetBtn").addEventListener("click", () => {
  // во время партии (в т.ч. режим ∞) — финиш с подсчётом; иначе очистка доски
  if (game.isRunning()) game.endGame("🏁 Партия остановлена");
  else game.resetBoard();
});
document.getElementById("hintBtn").addEventListener("click", () => game.toggleThreatHint());

document.getElementById("helpBtn").addEventListener("click", () => openModal(helpOverlay));
document.getElementById("helpClose").addEventListener("click", () => closeModal(helpOverlay));
helpOverlay.addEventListener("click", e => { if (e.target === helpOverlay) closeModal(helpOverlay); });

document.getElementById("settingsBtn").addEventListener("click", () => {
  syncSettingsForm();
  openModal(settingsOverlay);
});
document.getElementById("settingsClose").addEventListener("click", () => {
  saveSettingsForm();
  closeModal(settingsOverlay);
});
settingsOverlay.addEventListener("click", e => {
  if (e.target === settingsOverlay) {
    saveSettingsForm();
    closeModal(settingsOverlay);
  }
});

document.getElementById("progressBtn").addEventListener("click", () => {
  renderProgress();
  openModal(progressOverlay);
});
document.getElementById("progressClose").addEventListener("click", () => closeModal(progressOverlay));
progressOverlay.addEventListener("click", e => { if (e.target === progressOverlay) closeModal(progressOverlay); });

document.getElementById("lbBtn").addEventListener("click", showLeaderboard);
document.getElementById("lbClose").addEventListener("click", () => closeModal(lbOverlay));
lbOverlay.addEventListener("click", e => { if (e.target === lbOverlay) closeModal(lbOverlay); });

document.getElementById("contactBtn").addEventListener("click", () => {
  if (tg && tg.openTelegramLink) tg.openTelegramLink(AUTHOR_LINK);
  else window.open(AUTHOR_LINK, "_blank");
});

document.getElementById("shareBtn").addEventListener("click", async () => {
  const text = game.getShareText();
  const url = "https://nik-limanskij.github.io/chess-trainer/";
  try {
    if (tg && tg.openTelegramLink) {
      const share = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
      tg.openTelegramLink(share);
    } else if (navigator.share) {
      await navigator.share({ text, url });
    } else {
      await navigator.clipboard.writeText(text + " " + url);
      ui.setStatus("Результат скопирован в буфер.");
    }
    game.markShared();
  } catch (_) { /* cancel */ }
});

function syncSettingsForm() {
  document.getElementById("nickInput").value = getNick();
  document.getElementById("timeMode").value = getTimeModeId();
  document.getElementById("difficulty").value = getDifficultyId();
  document.getElementById("theme").value = getThemeId();
}

function saveSettingsForm() {
  setNick(document.getElementById("nickInput").value);
  setTimeModeId(document.getElementById("timeMode").value);
  setDifficultyId(document.getElementById("difficulty").value);
  const theme = document.getElementById("theme").value;
  setThemeId(theme);
  applyTheme(theme);
}

function showLeaderboard() {
  openModal(lbOverlay);
  lbBody.innerHTML = '<div class="empty">Загружаю рейтинг…</div>';
  fetchLeaderboard()
    .then(rows => {
      const top = pinLeader(rows, tg);
      if (!top.length) {
        lbBody.innerHTML = '<div class="empty">Пока никто не сыграл. Будь первым!</div>';
        return;
      }
      let html = "<table>";
      top.forEach((row, i) => {
        const medal = ["🥇", "🥈", "🥉"][i] || (i + 1);
        const me = tg && tg.initDataUnsafe && tg.initDataUnsafe.user
          && Number(row.id) === Number(tg.initDataUnsafe.user.id);
        const av = row.photo_url
          ? `<img class="avatar" src="${row.photo_url}" alt="">`
          : `<span class="avatar letter">${((row.name || "?")[0] || "?").toUpperCase()}</span>`;
        html += `<tr class="${me || Number(row.id) === PINNED_TOP_TG_ID ? "me" : ""}"><td class="num">${medal}</td>` +
          `<td>${av} ${row.name || "Игрок"}</td><td class="pts">${row.best_score}</td></tr>`;
      });
      html += "</table>";
      lbBody.innerHTML = html;
    })
    .catch(() => {
      lbBody.innerHTML = '<div class="empty">Не удалось загрузить рейтинг. Проверь интернет.</div>';
    });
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
      const d = (e.at || "").slice(0, 16).replace("T", " ");
      h += `<li>${d}: <b>${e.score}</b> (+${e.gained}/−${e.lost}) ${e.daily ? "📅" : ""} ${e.diff || ""}</li>`;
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

// populate selects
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

openModal(helpOverlay);
