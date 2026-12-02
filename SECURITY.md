# Античит «Не зевай!» — как ломают и чем закрываем

Публичный anon-ключ в мини-приложении **не секрет**. Любой может дернуть API.
Защита = серверные правила + сессия партии + (идеально) проверка Telegram `initData`.

## Атаки (мышление читера) → защита

| # | Атака | Было | Стало |
|---|--------|------|--------|
| 1 | `POST submit_score` с любым `p_score` | Писалось в топ | Нужен `p_session` из `start_session`; score без сессии = 0/reject |
| 2 | Подставить чужой `p_id` (Denis) | Рекорд чужому | Edge: `initData` → user.id, проверка `session.player_id`; без Edge — остаточный риск через anon `start_session(чужой_id)` |
| 3 | Прямой `INSERT`/`PATCH`/`DELETE` в `players` | **Подтверждено на проде 2026-12-02** (probe id `999000001`) | RLS + `revoke all` на таблицы; запись только через security definer RPC |
| 4 | Ждать 8 с на клиенте и слать 150 | Проходило | Velocity: `score ≤ elapsed_sec * 5` и `≤ captures*9`, потолок 150 |
| 5 | `playedSec` накрутить в JSON | Клиент врал | Время только `now() - sessions.started_at` на сервере |
| 6 | Пустой `moveLog`, score > 0 | Ок | `captures ≥ 1` и `moves_count ≥ 1` при score > 0 |
| 7 | Спам submit каждые 15 с | Раздувание дня/недели | Cooldown 20 с + max 30 записей/`game_scores` в сутки на игрока |
| 8 | XSS / длинный ник в `p_name` | Риск в UI | Санитизация: длина ≤ 24, без `<>` |
| 9 | Параллельные вкладки / много токенов | Несколько сессий | Новая `start_session` закрывает старые open |
| 10 | Протухший Telegram `initData` | — | Edge: `auth_date` не старше 24 ч |
| 11 | Подделать только `initDataUnsafe` | Да | Edge требует HMAC `initData`; без Function — сессия всё равно режет (1–7) |
| 12 | Локальный патч `index.html` | Да | Не помогает обойти SQL/Edge |
| 13 | Читать чужие id через REST | Возможно | RLS: нет прямого SELECT `game_scores`; топ только RPC |
| 14 | Очки > физики партии | 150 «из воздуха» | `score ≤ captures * 9` |

## Что обязан сделать автор в Supabase

1. Выполнить `supabase/submit_score_guarded.sql` (сессии + RLS + новые RPC).
2. Задеплоить `supabase/functions/verify-initdata` и прописать `EDGE_SCORE_URL` в `js/config.js`.
3. В Telegram BotFather — не светить bot token.

## Честный остаточный риск

Без полного серверного симулятора доски опытный читер всё ещё может:
- реально подождать N секунд и слать «правдоподобный» score ≤ velocity;
- накручивать через много Telegram-аккаунтов.

Это уже уровень «дорого читерить», не «curl одной строкой».
