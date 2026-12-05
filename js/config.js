/** Игровые константы и пресеты. */

export const SUPABASE_URL = "https://epxobiceummsnfefnnje.supabase.co";
export const SUPABASE_KEY = "sb_publishable_6281sJx0pB6U2KjOt1_6ug_-aK45psj";
/** Если задеплоена Edge Function — клиент шлёт сюда initData. Пусто = прямой RPC. */
// Пусто = прямой start_session/finish_session (надёжно для топов день/неделя).
// Edge включать только когда TELEGRAM_BOT_TOKEN проверен: полный https URL
// SUPABASE_URL + "/functions/v1/verify-initdata"
export const EDGE_SCORE_URL = "";

export const MAX_SUBMIT_SCORE = 150;
export const MIN_PLAYED_SEC_FOR_SCORE = 8;
export const NICK_COOLDOWN_DAYS = 7;
/** Аккаунты вне рейтинга (играют, но в топ не пишутся и не показываются). */
export const EXCLUDED_FROM_LB_TG_IDS = [830703056]; // Сергей

export const PIECE_POINTS = { q: 9, r: 5, b: 3, n: 3, p: 1 };
export const PIECE_NAMES = { q: "ферзь", r: "ладья", b: "слон", n: "конь", p: "пешка" };
export const POOL = ["q", "r", "b", "n", "p"];

export const AUTHOR_LINK = "https://t.me/ibo_kto_imeet_tomy_dano_budet";
export const APP_URL = "https://nik-limanskij.github.io/chess-trainer/";

export const TIME_MODES = {
  30: { id: "30", label: "Блиц 30 с", seconds: 30 },
  60: { id: "60", label: "60 с", seconds: 60 },
  90: { id: "90", label: "90 с", seconds: 90 },
  inf: { id: "inf", label: "∞", seconds: null }
};

export const DIFFICULTIES = {
  easy: { id: "easy", label: "Лёгкий", startWhite: 3, startBlack: 3, aiDelay: 650, aiAggro: 0.35 },
  normal: { id: "normal", label: "Норма", startWhite: 2, startBlack: 4, aiDelay: 450, aiAggro: 0.7 },
  hard: { id: "hard", label: "Сложный", startWhite: 2, startBlack: 5, aiDelay: 320, aiAggro: 0.82 }
};

/** Режимы тренировки поверх сложности. */
export const TRAININGS = {
  normal: { id: "normal", label: "Обычный", capturesOnly: false, defenseFocus: false },
  captures: { id: "captures", label: "Только взятия", capturesOnly: true, defenseFocus: false },
  defense: { id: "defense", label: "Только защита", capturesOnly: false, defenseFocus: true }
};

export const LB_PERIODS = {
  day: { id: "day", label: "День", hint: "с 00:00 МСК" },
  week: { id: "week", label: "Неделя", hint: "пн 00:00 — вс 23:59 МСК" },
  all: { id: "all", label: "Общий", hint: "за всё время" }
};

export const THEMES = {
  classic: {
    id: "classic", label: "Классика",
    light: "#ebecd0", dark: "#739552", accent: "#f7c631", bg: "#262421", panel: "#312e2b"
  },
  night: {
    id: "night", label: "Ночь",
    light: "#4a5568", dark: "#2d3748", accent: "#63b3ed", bg: "#1a202c", panel: "#2d3748"
  },
  contrast: {
    id: "contrast", label: "Контраст",
    light: "#ffffff", dark: "#111111", accent: "#ffdd00", bg: "#000000", panel: "#1a1a1a"
  }
};

export const ACHIEVEMENTS = [
  { id: "first_game", title: "Первая партия", desc: "Сыграй любую партию", check: (s) => s.gamesPlayed >= 1 },
  { id: "score_30", title: "Разгон", desc: "Набери 30+ очков", check: (s) => s.bestEver >= 30 },
  { id: "score_50", title: "Охотник", desc: "Набери 50+ очков", check: (s) => s.bestEver >= 50 },
  { id: "queen_eat", title: "Цареубийство", desc: "Съешь ферзя", check: (s) => s.queensTaken >= 1 },
  { id: "clean_20", title: "Чистые руки", desc: "20+ очков без потерь", check: (s) => s.clean20 },
  { id: "streak_3", title: "Серия 3", desc: "Играй 3 дня подряд", check: (s) => s.streak >= 3 },
  { id: "daily", title: "Ежедневка", desc: "Пройди дневной челлендж", check: (s) => s.dailyDone },
  { id: "share", title: "Хвастун", desc: "Поделись результатом", check: (s) => s.shared }
];

export const STORAGE_KEYS = {
  best: "trainer_best",
  nick: "trainer_nick",
  nickChangedAt: "trainer_nick_at",
  theme: "trainer_theme",
  timeMode: "trainer_time_mode",
  difficulty: "trainer_difficulty",
  training: "trainer_training",
  history: "trainer_history",
  streak: "trainer_streak",
  achievements: "trainer_achievements",
  stats: "trainer_stats",
  daily: "trainer_daily",
  sessionLog: "trainer_last_session",
  sound: "trainer_sound",
  haptic: "trainer_haptic",
  softThreats: "trainer_soft_threats",
  seenTutorial: "trainer_seen_tutorial"
};
