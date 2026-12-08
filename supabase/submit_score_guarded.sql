-- «Не зевай!» античит + топы день/неделя/общий (Europe/Moscow).
-- ПРИМЕНИТЬ ЦЕЛИКОМ в SQL Editor. Ломает «голый» submit_score с очками без сессии.

create table if not exists public.players (
  id bigint primary key,
  name text,
  photo_url text,
  best_score integer not null default 0,
  last_submit_at timestamptz,
  updated_at timestamptz default now()
);

alter table public.players add column if not exists last_submit_at timestamptz;
alter table public.players add column if not exists updated_at timestamptz default now();

create table if not exists public.game_scores (
  id bigserial primary key,
  player_id bigint not null references public.players(id) on delete cascade,
  score integer not null check (score >= 0),
  created_at timestamptz not null default now()
);

alter table public.game_scores add column if not exists difficulty text not null default 'normal';
create index if not exists game_scores_created_at_idx on public.game_scores (created_at desc);
create index if not exists game_scores_player_score_idx on public.game_scores (player_id, score desc);
create index if not exists game_scores_diff_score_idx on public.game_scores (difficulty, score desc);

-- Серверные сессии партий (анти #1 #4 #5 #9)
create table if not exists public.game_sessions (
  token uuid primary key default gen_random_uuid(),
  player_id bigint not null,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  score integer,
  captures integer,
  moves_count integer
);

create index if not exists game_sessions_player_open_idx
  on public.game_sessions (player_id)
  where finished_at is null;

create or replace function public.msk_period_start(p_period text)
returns timestamptz
language sql
stable
as $$
  select case lower(coalesce(p_period, 'all'))
    when 'day' then
      (date_trunc('day', timezone('Europe/Moscow', now())) at time zone 'Europe/Moscow')
    when 'week' then
      (date_trunc('week', timezone('Europe/Moscow', now())) at time zone 'Europe/Moscow')
    else null
  end;
$$;

create or replace function public.sanitize_name(p_name text)
returns text
language sql
immutable
as $$
  select left(regexp_replace(coalesce(p_name, ''), '[<>]', '', 'g'), 24);
$$;

-- Старт партии → токен. Старые open-сессии этого игрока закрываются.
create or replace function public.start_session(p_id bigint)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_token uuid;
begin
  if p_id is null or p_id <= 0 then
    raise exception 'bad player';
  end if;

  insert into public.players (id, best_score)
  values (p_id, 0)
  on conflict (id) do nothing;

  update public.game_sessions
  set finished_at = now(), score = 0
  where player_id = p_id and finished_at is null;

  insert into public.game_sessions (player_id)
  values (p_id)
  returning token into v_token;

  return v_token;
end;
$$;

-- Финиш: время и потолки только с сервера.
drop function if exists public.finish_session(uuid, integer, text, text, integer, integer);
drop function if exists public.finish_session(uuid, integer, text, text, integer, integer, text);

create or replace function public.finish_session(
  p_token uuid,
  p_score integer,
  p_name text,
  p_photo text,
  p_captures integer default 0,
  p_moves_count integer default 0,
  p_difficulty text default 'normal'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_sess public.game_sessions%rowtype;
  v_score integer := coalesce(p_score, 0);
  v_caps integer := greatest(0, coalesce(p_captures, 0));
  v_moves integer := greatest(0, coalesce(p_moves_count, 0));
  v_elapsed integer;
  v_max integer := 150;
  v_cooldown interval := interval '8 seconds';
  v_last timestamptz;
  v_day_count integer;
  v_name text := public.sanitize_name(p_name);
  v_diff text := lower(coalesce(nullif(trim(p_difficulty), ''), 'normal'));
begin
  if v_diff not in ('easy', 'normal', 'hard') then
    v_diff := 'normal';
  end if;

  if p_token is null then
    return jsonb_build_object('ok', false, 'error', 'no_token');
  end if;

  select * into v_sess from public.game_sessions where token = p_token for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'bad_token');
  end if;
  if v_sess.finished_at is not null then
    return jsonb_build_object('ok', false, 'error', 'already_finished');
  end if;

  v_elapsed := greatest(0, floor(extract(epoch from (now() - v_sess.started_at)))::integer);

  if v_score < 0 then v_score := 0; end if;

  -- нулевой score = «install/touch», без записи в топ партий
  if v_score = 0 then
    update public.game_sessions
    set finished_at = now(), score = 0, captures = v_caps, moves_count = v_moves
    where token = p_token;

    update public.players
    set
      name = coalesce(nullif(v_name, ''), name),
      photo_url = coalesce(nullif(p_photo, ''), photo_url),
      updated_at = now()
    where id = v_sess.player_id;

    return jsonb_build_object('ok', true, 'score', 0, 'elapsed', v_elapsed);
  end if;

  if v_elapsed < 8 then
    update public.game_sessions set finished_at = now(), score = 0 where token = p_token;
    return jsonb_build_object('ok', false, 'error', 'too_fast', 'elapsed', v_elapsed);
  end if;

  if v_elapsed > 900 then
    update public.game_sessions set finished_at = now(), score = 0 where token = p_token;
    return jsonb_build_object('ok', false, 'error', 'too_slow', 'elapsed', v_elapsed);
  end if;

  if v_caps < 1 or v_moves < 1 then
    update public.game_sessions set finished_at = now(), score = 0 where token = p_token;
    return jsonb_build_object('ok', false, 'error', 'no_play');
  end if;

  -- физика: не больше суммы ферзей за каждое взятие; velocity ≤ 5 очков/сек
  v_score := least(v_score, v_max, v_caps * 9, v_elapsed * 5);

  -- аккаунт вне рейтинга (Сергей): сессию закрываем, в топ не пишем
  if v_sess.player_id = 830703056 then
    update public.game_sessions
    set finished_at = now(), score = 0, captures = v_caps, moves_count = v_moves
    where token = p_token;
    return jsonb_build_object('ok', true, 'score', 0, 'excluded', true, 'elapsed', v_elapsed);
  end if;

  select last_submit_at into v_last from public.players where id = v_sess.player_id;
  if v_last is not null and v_last > now() - v_cooldown then
    update public.game_sessions set finished_at = now(), score = 0 where token = p_token;
    return jsonb_build_object('ok', false, 'error', 'cooldown');
  end if;

  select count(*)::integer into v_day_count
  from public.game_scores
  where player_id = v_sess.player_id
    and created_at >= public.msk_period_start('day');

  if v_day_count >= 30 then
    update public.game_sessions set finished_at = now(), score = 0 where token = p_token;
    return jsonb_build_object('ok', false, 'error', 'day_cap');
  end if;

  update public.players
  set
    name = coalesce(nullif(v_name, ''), name),
    photo_url = coalesce(nullif(p_photo, ''), photo_url),
    best_score = greatest(best_score, v_score),
    last_submit_at = now(),
    updated_at = now()
  where id = v_sess.player_id;

  insert into public.game_scores (player_id, score, difficulty)
  values (v_sess.player_id, v_score, v_diff);

  update public.game_sessions
  set finished_at = now(), score = v_score, captures = v_caps, moves_count = v_moves
  where token = p_token;

  return jsonb_build_object('ok', true, 'score', v_score, 'elapsed', v_elapsed, 'difficulty', v_diff);
end;
$$;

-- Совместимость: голый submit_score с p_score>0 БОЛЬШЕ НЕ ПИШЕТ В ТОП (анти curl).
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
begin
  if p_id is null or p_id <= 0 then return; end if;

  insert into public.players (id, name, photo_url, best_score)
  values (p_id, public.sanitize_name(p_name), nullif(p_photo, ''), 0)
  on conflict (id) do update set
    name = coalesce(nullif(public.sanitize_name(p_name), ''), players.name),
    photo_url = coalesce(nullif(p_photo, ''), players.photo_url),
    updated_at = now();

  -- ненулевой score без сессии игнорируем (ломает атаку #1)
  if coalesce(p_score, 0) <> 0 then
    return;
  end if;
end;
$$;

drop function if exists public.leaderboard(text, integer);
drop function if exists public.leaderboard(text, integer, text);
drop function if exists public.my_rank(bigint, text);
drop function if exists public.my_rank(bigint, text, text);

-- p_difficulty: easy|normal|hard — топ только среди этой сложности
create or replace function public.leaderboard(
  p_period text default 'all',
  p_limit integer default 10,
  p_difficulty text default 'normal'
)
returns table (
  id bigint,
  name text,
  photo_url text,
  best_score integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_start timestamptz := public.msk_period_start(p_period);
  v_limit integer := greatest(1, least(coalesce(p_limit, 10), 50));
  v_diff text := lower(coalesce(nullif(trim(p_difficulty), ''), 'normal'));
begin
  if v_diff not in ('easy', 'normal', 'hard') then
    v_diff := 'normal';
  end if;

  return query
    select p.id, p.name, p.photo_url, s.best_score
    from (
      select gs.player_id, max(gs.score)::integer as best_score
      from public.game_scores gs
      where gs.player_id <> 830703056
        and coalesce(gs.difficulty, 'normal') = v_diff
        and (v_start is null or gs.created_at >= v_start)
      group by gs.player_id
    ) s
    join public.players p on p.id = s.player_id
    where s.best_score > 0
    order by s.best_score desc, p.name asc
    limit v_limit;
end;
$$;

create or replace function public.my_rank(
  p_id bigint,
  p_period text default 'all',
  p_difficulty text default 'normal'
)
returns table (rank integer, total integer, best_score integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_start timestamptz := public.msk_period_start(p_period);
  v_diff text := lower(coalesce(nullif(trim(p_difficulty), ''), 'normal'));
begin
  if p_id = 830703056 then
    return;
  end if;
  if v_diff not in ('easy', 'normal', 'hard') then
    v_diff := 'normal';
  end if;

  return query
  with scored as (
    select gs.player_id as id, max(gs.score)::integer as best_score
    from public.game_scores gs
    where gs.player_id <> 830703056
      and coalesce(gs.difficulty, 'normal') = v_diff
      and (v_start is null or gs.created_at >= v_start)
    group by gs.player_id
    having max(gs.score) > 0
  ), ranked as (
    select s.id, s.best_score,
           rank() over (order by s.best_score desc) as r,
           count(*) over () as t
    from scored s
  )
  select r.r::integer, r.t::integer, r.best_score
  from ranked r where r.id = p_id;
end;
$$;

-- RLS: закрыть прямые записи (атака #3 #13)
alter table public.players enable row level security;
alter table public.game_scores enable row level security;
alter table public.game_sessions enable row level security;

drop policy if exists players_no_direct on public.players;
drop policy if exists scores_no_direct on public.game_scores;
drop policy if exists sessions_no_direct on public.game_sessions;

-- Явных permit-политик нет → anon/authenticated не читают/пишут таблицы напрямую.
-- RPC security definer обходит RLS.

revoke all on table public.players from anon, authenticated;
revoke all on table public.game_scores from anon, authenticated;
revoke all on table public.game_sessions from anon, authenticated;

grant execute on function public.start_session(bigint) to anon, authenticated;
grant execute on function public.finish_session(uuid, integer, text, text, integer, integer, text) to anon, authenticated;
grant execute on function public.submit_score(bigint, text, text, integer) to anon, authenticated;
grant execute on function public.leaderboard(text, integer, text) to anon, authenticated;
grant execute on function public.my_rank(bigint, text, text) to anon, authenticated;
grant execute on function public.msk_period_start(text) to anon, authenticated;
grant execute on function public.sanitize_name(text) to anon, authenticated;
