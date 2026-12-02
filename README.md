# Шахматный тренажёр «Не зевай!»

[Играть](https://nik-limanskij.github.io/chess-trainer/)

## Топы (МСК)

| Вкладка | Окно |
|--------|------|
| **День** | с 00:00 МСК текущих суток |
| **Неделя** | пн 00:00 МСК → вс 23:59 МСК |
| **Общий** | `players.best_score` за всё время |

Сергей (Telegram `830703056`) всегда №1 во всех топах на клиенте.

## Античит

См. **[SECURITY.md](./SECURITY.md)** — карта атак читера и защиты.  
Симулятор: `node tests/anticheat-sim.mjs`

## Для автора (обязательно)

1. Supabase → SQL Editor → выполнить **`supabase/submit_score_guarded.sql`**  
   (сессии, RLS, день/неделя, голый `submit_score` с очками больше не пишет в топ).
2. Задеплоить Edge Function `verify-initdata` + `TELEGRAM_BOT_TOKEN`, в `js/config.js` выставить:
   `EDGE_SCORE_URL = SUPABASE_URL + "/functions/v1/verify-initdata"`.
   Без Edge остаётся риск подмены `p_id` через прямой RPC `start_session`.

## Клиент

- Пауза, 1 подсказка/партия, анимация взятия  
- Тренировки: только взятия / только защита  
- Ежедневка, серия, ачивки, история, ник (раз в 7 дн.), темы  
- Шаринг, «В меню», PWA (`manifest` + `sw.js`)  
- Журнал ходов партии уходит вместе со score (для будущей серверной сверки)

## Тесты

```bash
node tests/moves.test.mjs
node tests/e2e-smoke.mjs
```
