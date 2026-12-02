-- «Не зевай!» — защита рейтинга + топы день / неделя / общий (Europe/Moscow).
-- День: с 00:00 МСК. Неделя: пн 00:00 МСК … вс 23:59 МСК. Общий: best_score.
-- Применить целиком в Supabase → SQL Editor.

create table if not exists public.players (
  id bigint primary key,
  name text,
  photo_url text,
  best_score integer not null default 0,
  last_submit_at timestamptz,
  updated_at timestamptz default now()
);

alter table public.players
  add column if not exists last_submit_at timestamptz;

create table if not exists public.game_scores (
  id bigserial primary key,
  player_id bigint not null references public.players(id) on delete cascade,
  score integer not null check (score >= 0),
  created_at timestamptz not null default now()
);

create index if not exists game_scores_created_at_idx on public.game_scores (created_at desc);
create index if not exists game_scores_player_score_idx on public.game_scores (player_id, score desc);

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
  v_max integer := 150;
  v_cooldown interval := interval '15 seconds';
  v_last timestamptz;
  v_exists boolean := false;
begin
  if p_id is null or p_id <= 0 then return; end if;
  if v_score < 0 then v_score := 0; end if;
  if v_score > v_max then return; end if;

  select true, last_submit_at into v_exists, v_last
  from public.players where id = p_id;

  if coalesce(v_exists, false) then
    if v_score > 0 and v_last is not null and v_last > now() - v_cooldown then
      update public.players
      set
        name = coalesce(nullif(p_name, ''), name),
        photo_url = coalesce(nullif(p_photo, ''), photo_url),
        updated_at = now()
      where id = p_id;
      return;
    end if;

    update public.players
    set
      name = coalesce(nullif(p_name, ''), name),
      photo_url = coalesce(nullif(p_photo, ''), photo_url),
      best_score = greatest(best_score, v_score),
      last_submit_at = case when v_score > 0 then now() else last_submit_at end,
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

  if v_score > 0 then
    insert into public.game_scores (player_id, score) values (p_id, v_score);
  end if;
end;
$$;

create or replace function public.leaderboard(p_period text default 'all', p_limit integer default 10)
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
begin
  if v_start is null then
    return query
      select p.id, p.name, p.photo_url, p.best_score
      from public.players p
      where p.best_score > 0
      order by p.best_score desc, p.updated_at asc
      limit v_limit;
  else
    return query
      select p.id, p.name, p.photo_url, s.best_score
      from (
        select gs.player_id, max(gs.score)::integer as best_score
        from public.game_scores gs
        where gs.created_at >= v_start
        group by gs.player_id
      ) s
      join public.players p on p.id = s.player_id
      order by s.best_score desc, p.name asc
      limit v_limit;
  end if;
end;
$$;

create or replace function public.my_rank(p_id bigint, p_period text default 'all')
returns table (rank integer, total integer, best_score integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_start timestamptz := public.msk_period_start(p_period);
begin
  if v_start is null then
    return query
    with ranked as (
      select pl.id, pl.best_score,
             rank() over (order by pl.best_score desc) as r,
             count(*) over () as t
      from public.players pl
      where pl.best_score > 0
    )
    select r.r::integer, r.t::integer, r.best_score
    from ranked r where r.id = p_id;
  else
    return query
    with scored as (
      select gs.player_id as id, max(gs.score)::integer as best_score
      from public.game_scores gs
      where gs.created_at >= v_start
      group by gs.player_id
    ), ranked as (
      select s.id, s.best_score,
             rank() over (order by s.best_score desc) as r,
             count(*) over () as t
      from scored s
    )
    select r.r::integer, r.t::integer, r.best_score
    from ranked r where r.id = p_id;
  end if;
end;
$$;

grant execute on function public.submit_score(bigint, text, text, integer) to anon, authenticated;
grant execute on function public.leaderboard(text, integer) to anon, authenticated;
grant execute on function public.my_rank(bigint, text) to anon, authenticated;
grant execute on function public.msk_period_start(text) to anon, authenticated;
