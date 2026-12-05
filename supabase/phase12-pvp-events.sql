-- Apply after phase11. Existing clients can still use pvp_poll for human-only matches.
begin;

alter table public.pvp_queue add column if not exists search_id uuid;
alter table public.pvp_matches add column if not exists completed_at timestamptz;
create index if not exists pvp_matches_p0_completed on public.pvp_matches (p0, completed_at) where completed_at is not null;
create index if not exists pvp_matches_p1_completed on public.pvp_matches (p1, completed_at) where completed_at is not null;

create table if not exists public.pvp_ai_matches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  seed integer not null,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  result integer check (result in (-1, 0, 1))
);
create index if not exists pvp_ai_matches_user_completed on public.pvp_ai_matches (user_id, completed_at);
create table if not exists public.pvp_mission_claims (
  user_id uuid not null references auth.users(id) on delete cascade,
  mission text not null,
  period date not null,
  primary key (user_id, mission, period)
);
alter table public.pvp_ai_matches enable row level security;
alter table public.pvp_mission_claims enable row level security;
revoke all on public.pvp_ai_matches, public.pvp_mission_claims from public, anon, authenticated;

create or replace function public.pvp_mark_completed() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.settled and not old.settled and new.r0 = new.r1 then
    new.completed_at := now();
  end if;
  return new;
end $$;
drop trigger if exists pvp_mark_completed on public.pvp_matches;
create trigger pvp_mark_completed before update of settled on public.pvp_matches
  for each row execute function public.pvp_mark_completed();

create or replace function public.pvp_find(p_deck text[], p_lv integer[], p_level integer, p_search uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  uname text;
  here timestamptz;
  q public.pvp_queue;
  opp public.pvp_queue;
  m public.pvp_matches;
  bot public.pvp_ai_matches;
  wait_seconds numeric;
  rating integer;
begin
  select username into uname from public.profiles where user_id = me;
  if uname is null then raise exception 'can tai khoan' using errcode = '42501'; end if;
  if exists (select 1 from public.game_settings where id and maintenance) and not public.is_admin() then
    raise exception 'dang bao tri' using errcode = '42501';
  end if;
  if cardinality(p_deck) is distinct from 10 or cardinality(p_lv) is distinct from 10
    or array_position(p_deck, null) is not null or array_position(p_lv, null) is not null
    or p_level is null or p_level not between 1 and 40 then
    raise exception 'bo bai khong hop le' using errcode = '22023';
  end if;

  -- Match creation, cancellation and delivery share the same short transaction lock.
  perform pg_advisory_xact_lock(47183, 12);
  here := clock_timestamp();
  delete from public.pvp_queue where seen_at < here - interval '1 minute';
  select * into q from public.pvp_queue where user_id = me;
  if found then
    if q.search_id is distinct from p_search then
      delete from public.pvp_queue where user_id = me;
    elsif q.match_id is not null then
      select * into m from public.pvp_matches where id = q.match_id and me in (p0, p1);
      if found then
        if p_search is null then delete from public.pvp_queue where user_id = me; end if;
        return public.pvp_match_json(m, me) || jsonb_build_object('started_at', m.created_at);
      end if;
      select * into bot from public.pvp_ai_matches where id = q.match_id and user_id = me and completed_at is null;
      if found then
        return jsonb_build_object('kind', 'ai', 'id', bot.id, 'seed', bot.seed, 'started_at', bot.created_at);
      end if;
      delete from public.pvp_queue where user_id = me;
    end if;
  end if;
  insert into public.pvp_queue as existing (user_id, name, level, deck, lv, joined_at, seen_at, search_id)
    values (me, uname, p_level, p_deck, p_lv, here, here, p_search)
    on conflict (user_id) do update set name = excluded.name, level = excluded.level, deck = excluded.deck,
      lv = excluded.lv, seen_at = here,
      joined_at = case when existing.seen_at < here - interval '8 seconds' then here else existing.joined_at end
    returning * into q;
  wait_seconds := extract(epoch from here - q.joined_at);
  rating := coalesce((select l.pvp_rating from public.leaderboard l where l.user_id = me), 1000);

  select o.* into opp from public.pvp_queue o
    left join public.leaderboard l on l.user_id = o.user_id
    cross join lateral (select least(wait_seconds, extract(epoch from here - o.joined_at)) as seconds) age
    where o.user_id <> me and o.match_id is null and o.seen_at >= here - interval '8 seconds'
      and (age.seconds >= 20
        or (abs(coalesce(l.pvp_rating, 1000)::bigint - rating) <= (case when age.seconds >= 10 then 450 else 150 end)
          and abs(o.level::bigint - p_level) <= (case when age.seconds >= 10 then 8 else 2 end)))
    order by abs(coalesce(l.pvp_rating, 1000)::bigint - rating), abs(o.level::bigint - p_level), o.joined_at, o.user_id
    limit 1;
  if found then
    insert into public.pvp_matches (p0, p1, n0, n1, plv0, plv1, deck0, deck1, lv0, lv1, seed, created_at)
      values (opp.user_id, me, opp.name, uname, opp.level, p_level, opp.deck, p_deck, opp.lv, p_lv,
        floor(random() * 2000000000)::integer, here) returning * into m;
    update public.pvp_queue set match_id = m.id where user_id in (opp.user_id, me);
    if p_search is null then delete from public.pvp_queue where user_id = me; end if;
    return public.pvp_match_json(m, me) || jsonb_build_object('started_at', m.created_at);
  end if;
  if p_search is not null and wait_seconds >= 20 then
    insert into public.pvp_ai_matches (user_id, seed, created_at)
      values (me, floor(random() * 2000000000)::integer, here) returning * into bot;
    update public.pvp_queue set match_id = bot.id where user_id = me;
    return jsonb_build_object('kind', 'ai', 'id', bot.id, 'seed', bot.seed, 'started_at', bot.created_at);
  end if;
  return null;
end $$;

create or replace function public.pvp_poll(p_deck text[], p_lv integer[], p_level integer) returns jsonb
language sql security definer set search_path = public as $$
  select public.pvp_find(p_deck, p_lv, p_level, null);
$$;

create or replace function public.pvp_leave() returns void
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(47183, 12);
  delete from public.pvp_queue where user_id = auth.uid() and match_id is null;
end $$;

-- Local AI games are eligible for missions once reported. They never affect the ranked ladder.
create or replace function public.pvp_finish_ai(p_match uuid, p_result integer) returns boolean
language plpgsql security definer set search_path = public as $$
declare bot public.pvp_ai_matches;
begin
  if p_result is null or p_result not in (-1, 0, 1) then raise exception 'sai ket qua' using errcode = '22023'; end if;
  select * into bot from public.pvp_ai_matches where id = p_match and user_id = auth.uid() for update;
  if not found then raise exception 'khong co tran AI' using errcode = '42501'; end if;
  if bot.completed_at is not null then return bot.result = p_result; end if;
  if now() < bot.created_at + interval '20 seconds' or now() > bot.created_at + interval '2 hours' then return false; end if;
  update public.pvp_ai_matches set completed_at = now(), result = p_result where id = bot.id;
  return true;
end $$;

create or replace function public.pvp_mission_status() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  local_time timestamp := now() at time zone 'Asia/Ho_Chi_Minh';
  day_start timestamptz := date_trunc('day', local_time) at time zone 'Asia/Ho_Chi_Minh';
  week_start timestamptz := date_trunc('week', local_time) at time zone 'Asia/Ho_Chi_Minh';
  result jsonb;
begin
  if me is null then raise exception 'can tai khoan' using errcode = '42501'; end if;
  with completed(finished, won) as (
    select completed_at, r0 = 0 from public.pvp_matches where p0 = me and completed_at >= week_start
    union all select completed_at, r1 = 1 from public.pvp_matches where p1 = me and completed_at >= week_start
    union all select b.completed_at, b.result = 0 from public.pvp_ai_matches b where b.user_id = me and b.completed_at >= week_start
  )
  select jsonb_build_object(
    'dayGames', count(*) filter (where finished >= day_start),
    'dayWins', count(*) filter (where finished >= day_start and won),
    'weekGames', count(*),
    'claimed', coalesce((select jsonb_agg(c.mission) from public.pvp_mission_claims c
      where c.user_id = me and c.period = case when c.mission = 'week10'
        then date_trunc('week', local_time)::date else local_time::date end), '[]'::jsonb)
  ) into result from completed;
  return result;
end $$;

create or replace function public.pvp_claim_mission(p_mission text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  local_time timestamp := now() at time zone 'Asia/Ho_Chi_Minh';
  period_start date := local_time::date;
  progress jsonb := public.pvp_mission_status();
  reward jsonb;
begin
  case p_mission
    when 'play1' then
      if (progress->>'dayGames')::int >= 1 then reward := '{"t":"gold","n":120}'; end if;
    when 'play3' then
      if (progress->>'dayGames')::int >= 3 then reward := '{"t":"gold","n":250}'; end if;
    when 'win1' then
      if (progress->>'dayWins')::int >= 1 then reward := '{"t":"chest","kind":"bronze","n":1}'; end if;
    when 'win3' then
      if (progress->>'dayWins')::int >= 3 then reward := '{"t":"chest","kind":"silver","n":1}'; end if;
    when 'week10' then
      period_start := date_trunc('week', local_time)::date;
      if (progress->>'weekGames')::int >= 10 then reward := '{"t":"chest","kind":"gold","n":1}'; end if;
    else return false;
  end case;
  if reward is null then return false; end if;
  insert into public.pvp_mission_claims (user_id, mission, period) values (me, p_mission, period_start)
    on conflict do nothing;
  if not found then return false; end if;
  insert into public.admin_ops (user_id, op, note) values (me, reward, 'Thưởng nhiệm vụ PvP');
  return true;
end $$;

revoke all on function public.pvp_mark_completed(), public.pvp_find(text[], integer[], integer, uuid),
  public.pvp_finish_ai(uuid, integer), public.pvp_mission_status(), public.pvp_claim_mission(text)
  from public, anon, authenticated;
grant execute on function public.pvp_find(text[], integer[], integer, uuid), public.pvp_finish_ai(uuid, integer),
  public.pvp_mission_status(), public.pvp_claim_mission(text) to authenticated;
commit;
