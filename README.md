# Шахматный тренажёр «Не зевай!»

Telegram Mini App + GitHub Pages. Игра: [nik-limanskij.github.io/chess-trainer](https://nik-limanskij.github.io/chess-trainer/).

## Рейтинг

Очки уходят в Supabase RPC `submit_score`. Клиент доверять нельзя: любой может подставить `p_score` в DevTools.

### Что уже в этом PR

1. **Клиент** (`index.html`): сверка очков с суммой взятий, минимум сыгранных секунд, потолок `MAX_SUBMIT_SCORE = 200`.
2. **Сервер** (`supabase/submit_score_guarded.sql`): тот же потолок + cooldown 15 сек между ненулевыми отправками. Нужно **вручную применить** в SQL Editor проекта Supabase (только владелец).

Клиентские заслоны — мягкие. Без применения SQL защита рейтинга почти не работает.

### Закреплённый №1

По договорённости с автором в таблице рейтинга всегда первый — Telegram id `830703056` (Сергей): см. `PINNED_TOP_TG_ID` в `index.html`. Очки на экране не ниже «второй место + 1».

### Следующий шаг (отдельный PR)

Edge Function: проверка Telegram `initData` по bot token, без этого в таблицу не писать.
