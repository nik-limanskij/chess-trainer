# Шахматный тренажёр «Не зевай!»

Telegram Mini App + GitHub Pages: [играть](https://nik-limanskij.github.io/chess-trainer/).

## Структура

```
index.html          — оболочка UI
css/app.css         — стили и темы
js/config.js        — константы, сложность, ачивки
js/moves.js         — ходы фигур + RNG ежедневки
js/pieces.js        — SVG фигур
js/audio.js         — звуки (Web Audio)
js/progress.js      — localStorage: ник, история, серия, ачивки
js/stats.js         — Supabase рейтинг
js/game.js          — игровой цикл
js/app.js           — связка UI
tests/moves.test.mjs
supabase/submit_score_guarded.sql
supabase/functions/verify-initdata/   — шаблон проверки Telegram initData
```

Тесты ходов: `node tests/moves.test.mjs`

## Что умеет клиент

- Подсветка угроз (старт + кнопка «💡 Угроза»)
- Очередь клика на время хода ИИ (клики не теряются)
- Режимы времени 60 / 90 / ∞ (↺ во время партии = финиш)
- Звук взятия / потери / тик последних 10 с
- Разбор партии после финиша
- Ежедневный челлендж (общий seed на день), серия дней
- Сложность ИИ, темы доски, ник в рейтинге
- История и достижения локально
- Шаринг результата в Telegram
- Закреплённый №1: Telegram id `830703056` (Сергей), по договорённости с автором

## Рейтинг / сервер

Клиент доверять нельзя. В PR:

1. Мягкие лимиты в `js/stats.js` (потолок 200, сверка с взятиями).
2. `supabase/submit_score_guarded.sql` — потолок + cooldown 15 с (**применить в SQL Editor**).
3. Шаблон Edge Function `verify-initdata` — проверка `initData` по bot token, затем RPC.

Без шагов 2–3 защита рейтинга неполная.

## Для автора (Ник)

1. Влить PR.
2. SQL Editor → `submit_score_guarded.sql`.
3. (Позже) задеплоить Edge Function и перевести клиент на неё вместо прямого RPC.
