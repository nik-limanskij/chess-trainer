-- Защита рейтинга для «Не зевай!»
-- Применить в Supabase → SQL Editor (нужен доступ владельца проекта).
-- Сигнатура RPC та же: submit_score(p_id, p_name, p_photo, p_score) —
-- клиент index.html менять под новые аргументы не нужно.
--
-- Что даёт:
-- 1) отказ отрицательных и завышенных очков (потолок 200);
-- 2) cooldown ~15 сек между ненулевыми отправками одного игрока;
-- 3) best_score только растёт вверх (как обычно для рекорда).
--
-- Это не полная античит-система: без проверки Telegram initData
-- и без серверного журнала ходов клиент всё ещё можно подделать.
-- Следующий шаг — Edge Function с verify initData + bot token.

create table if not exists public.players (
  id bigint primary key,
  name text,
  photo_url text,
  best_score integer not null default 0,
  last_submit_at timestamptz,
  updated_at timestamptz default now()
);

-- Если колонки last_submit_at ещё нет на живой таблице:
alter table public.players
  add column if not exists last_submit_at timestamptz;

create or replace function public.submit_score(
  p_id bigint,
  p_name text,
  p_photo text,
  p_score integer
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_score integer := coalesce(p_score, 0);
  v_max integer := 200;          -- синхронно с MAX_SUBMIT_SCORE в index.html
  v_cooldown interval := interval '15 seconds';
  v_last timestamptz;
  v_best integer;
begin
  if p_id is null or p_id <= 0 then
    return;
  end if;

  if v_score < 0 then
    v_score := 0;
  end if;

  if v_score > v_max then
    -- завышенный результат отбрасываем целиком
    return;
  end if;

  select best_score, last_submit_at
    into v_best, v_last
  from public.players
  where id = p_id;

  if found then
    -- ненулевой score слишком часто — игнор (install с 0 пропускаем)
    if v_score > 0
       and v_last is not null
       and v_last > now() - v_cooldown then
      return;
    end if;

    update public.players
    set
      name = coalesce(nullif(p_name, ''), name),
      photo_url = coalesce(nullif(p_photo, ''), photo_url),
      best_score = greatest(best_score, v_score),
      last_submit_at = case
        when v_score > 0 then now()
        else last_submit_at
      end,
      updated_at = now()
    where id = p_id;
  else
    insert into public.players (id, name, photo_url, best_score, last_submit_at)
    values (
      p_id,
      nullif(p_name, ''),
      nullif(p_photo, ''),
      v_score,
      case when v_score > 0 then now() else null end
    );
  end if;
end;
$$;

-- RPC должен быть доступен anon-ключу мини-приложения:
grant execute on function public.submit_score(bigint, text, text, integer) to anon, authenticated;
