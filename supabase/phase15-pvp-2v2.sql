-- ZOMJ Combat - Phase 15: PvP danh doi 2 vs 2. Chay SAU phase12 (va cac phase truoc): SQL Editor > New query > dan toan bo > Run (chay lai an toan).
-- Ghep: dong doi ngau nhien hoac theo ten (hai ben cung nhap ten nhau) -> tim doi thu; sau 20-25 giay thieu nguoi thi AI bu vao.
-- Diem xep hang dung chung pvp_rating; chi tinh khi co it nhat 2 nguoi that xac nhan cung ket qua (tran 1 nguoi + AI = 0 diem, van tinh nhiem vu).
begin;

create table if not exists public.pvp2_queue (
  user_id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  level integer not null,
  deck text[] not null,
  lv integer[] not null,
  partner text,
  search_id uuid,
  team_id uuid,
  joined_at timestamptz not null default now(),
  seen_at timestamptz not null default now(),
  match_id uuid
);
create table if not exists public.pvp2_matches (
  id uuid primary key default gen_random_uuid(),
  uids uuid[] not null,            -- 4 phan tu: [doi0 a, doi0 b, doi1 a, doi1 b]; null = AI
  names text[] not null,
  plv integer[] not null,
  decks jsonb not null,
  lvs jsonb not null,
  human boolean[] not null,
  base integer[] not null,         -- diem PvP luc vao tran
  seed integer not null,
  reports jsonb not null default '{}'::jsonb,
  deltas jsonb not null default '{}'::jsonb,
  settled uuid[] not null default '{}',
  created_at timestamptz not null default now()
);
create table if not exists public.pvp2_done (
  match_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  won boolean not null,
  completed_at timestamptz not null default now(),
  primary key (match_id, user_id)
);
alter table public.pvp2_queue enable row level security;
alter table public.pvp2_matches enable row level security;
alter table public.pvp2_done enable row level security;
revoke all on public.pvp2_queue, public.pvp2_matches, public.pvp2_done from public, anon, authenticated;

create or replace function public.pvp2_json(m public.pvp2_matches, me uuid) returns jsonb
language sql immutable as $$
  select jsonb_build_object('id', m.id, 'slot', array_position(m.uids, me) - 1, 'seed', m.seed, 'names', m.names, 'plv', m.plv,
    'decks', m.decks, 'lv', m.lvs, 'human', m.human, 'started_at', m.created_at)
$$;

create or replace function public.pvp2_create(u uuid[], here timestamptz) returns public.pvp2_matches
language plpgsql security definer set search_path = public as $$
declare
  m public.pvp2_matches; q public.pvp2_queue; i integer;
  nm text[] := array['', '', '', '']; pl integer[] := array[1, 1, 1, 1];
  dk jsonb := '[null,null,null,null]'; lv jsonb := '[null,null,null,null]';
  hu boolean[] := array[false, false, false, false]; bs integer[] := array[1000, 1000, 1000, 1000];
begin
  for i in 1..4 loop
    if u[i] is not null then
      select * into q from public.pvp2_queue where user_id = u[i];
      nm[i] := q.name; pl[i] := q.level; hu[i] := true;
      dk := jsonb_set(dk, array[(i - 1)::text], to_jsonb(q.deck));
      lv := jsonb_set(lv, array[(i - 1)::text], to_jsonb(q.lv));
      bs[i] := coalesce((select l.pvp_rating from public.leaderboard l where l.user_id = u[i]), 1000);
    end if;
  end loop;
  insert into public.pvp2_matches (uids, names, plv, decks, lvs, human, base, seed, created_at)
    values (u, nm, pl, dk, lv, hu, bs, floor(random() * 2000000000)::integer, here) returning * into m;
  update public.pvp2_queue set match_id = m.id where user_id = any(array_remove(u, null));
  return m;
end $$;

create or replace function public.pvp2_find(p_deck text[], p_lv integer[], p_level integer, p_search uuid, p_partner text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid(); uname text; here timestamptz; q public.pvp2_queue; o public.pvp2_queue;
  m public.pvp2_matches; wait_s numeric; tid uuid; other uuid; ta uuid[]; tb uuid[]; want text;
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
  want := nullif(lower(btrim(coalesce(p_partner, ''))), '');
  if want = lower(uname) then raise exception 'khong the tu ghep doi voi chinh minh' using errcode = '22023'; end if;

  perform pg_advisory_xact_lock(47183, 15);
  here := clock_timestamp();
  delete from public.pvp2_queue where (match_id is null and seen_at < here - interval '8 seconds') or seen_at < here - interval '1 minute';
  update public.pvp2_queue x set team_id = null where x.team_id is not null and x.match_id is null
    and (select count(*) from public.pvp2_queue t where t.team_id = x.team_id) < 2;
  select * into q from public.pvp2_queue where user_id = me;
  if found then
    if q.search_id is distinct from p_search then
      delete from public.pvp2_queue where user_id = me;
    elsif q.match_id is not null then
      select * into m from public.pvp2_matches where id = q.match_id;
      if found and me = any(m.uids) then return public.pvp2_json(m, me); end if;
      delete from public.pvp2_queue where user_id = me;
    end if;
  end if;
  insert into public.pvp2_queue as e (user_id, name, level, deck, lv, partner, search_id, joined_at, seen_at)
    values (me, uname, p_level, p_deck, p_lv, want, p_search, here, here)
    on conflict (user_id) do update set seen_at = here
    returning * into q;
  wait_s := extract(epoch from here - q.joined_at);

  -- 1) find a teammate
  if q.team_id is null then
    if want is not null then
      select * into o from public.pvp2_queue where user_id <> me and match_id is null and team_id is null
        and lower(name) = want and lower(coalesce(pvp2_queue.partner, '')) = lower(uname) limit 1;
    else
      select * into o from public.pvp2_queue where user_id <> me and match_id is null and team_id is null and pvp2_queue.partner is null
        and abs(level - p_level) <= (case when wait_s >= 10 then 40 else 6 end)
        order by abs(level - p_level), joined_at limit 1;
    end if;
    if found then
      tid := gen_random_uuid();
      update public.pvp2_queue set team_id = tid where user_id in (me, o.user_id);
      q.team_id := tid;
    end if;
  end if;

  -- 2) find an opposing team, or fill with AI after a wait
  if q.team_id is not null then
    select array_agg(user_id order by user_id), min(joined_at) into ta, here from public.pvp2_queue where team_id = q.team_id;
    here := clock_timestamp();
    select t.team_id into other from public.pvp2_queue t where t.team_id is not null and t.team_id <> q.team_id and t.match_id is null
      group by t.team_id having count(*) = 2 order by min(t.joined_at) limit 1;
    if other is not null then
      select array_agg(user_id order by user_id) into tb from public.pvp2_queue where team_id = other;
      m := public.pvp2_create(array[ta[1], ta[2], tb[1], tb[2]], here);
      return public.pvp2_json(m, me);
    end if;
    if extract(epoch from here - (select min(joined_at) from public.pvp2_queue where team_id = q.team_id)) >= 20 then
      m := public.pvp2_create(array[ta[1], ta[2], null, null]::uuid[], here);
      return public.pvp2_json(m, me);
    end if;
  elsif want is null and wait_s >= 25 then
    m := public.pvp2_create(array[me, null, null, null]::uuid[], here);
    return public.pvp2_json(m, me);
  end if;
  return null;
end $$;

create or replace function public.pvp2_leave() returns void
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(47183, 15);
  delete from public.pvp2_queue where user_id = auth.uid() and match_id is null;
end $$;

create or replace function public.pvp2_report(p_match uuid, p_winner integer, p_reason text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid(); m public.pvp2_matches; idx integer; team integer; agree integer; i integer;
  humans integer; ra numeric; rb numeric; ea numeric; sa numeric; d integer; tw integer; uid uuid;
begin
  select * into m from public.pvp2_matches where id = p_match and me = any(uids) for update;
  if not found then raise exception 'khong co tran'; end if;
  if p_winner not in (-1, 0, 1) then raise exception 'sai du lieu'; end if;
  if me = any(m.settled) then
    return jsonb_build_object('settled', true, 'delta', coalesce((m.deltas ->> me::text)::integer, 0), 'solo', (m.deltas ->> me::text) is null);
  end if;
  idx := array_position(m.uids, me) - 1;
  team := idx / 2;
  m.reports := m.reports || jsonb_build_object(me::text, p_winner);
  update public.pvp2_matches set reports = m.reports where id = m.id;
  select count(*) into humans from unnest(m.human) h where h;
  if humans = 1 then
    if now() < m.created_at + interval '20 seconds' then return jsonb_build_object('settled', false); end if;
    update public.pvp2_matches set settled = array_append(settled, me) where id = m.id;
    insert into public.pvp2_done (match_id, user_id, won) values (m.id, me, p_winner = team) on conflict do nothing;
    return jsonb_build_object('settled', true, 'solo', true);
  end if;
  select count(*) into agree from jsonb_each_text(m.reports) r where r.value::integer = p_winner;
  if agree >= 2 or (p_reason = 'timeout' and m.created_at < now() - interval '20 seconds' and p_winner = team) then
    ra := (m.base[1] + m.base[2]) / 2.0; rb := (m.base[3] + m.base[4]) / 2.0;
    ea := 1 / (1 + power(10, (rb - ra) / 400.0));
    sa := case p_winner when 0 then 1 when 1 then 0 else 0.5 end;
    d := round(32 * (sa - ea));
    for i in 1..4 loop
      uid := m.uids[i];
      if uid is null or uid = any(m.settled) then continue; end if;
      if uid <> me and not ((m.reports ->> uid::text)::integer is not distinct from p_winner) then continue; end if;
      tw := (i - 1) / 2;
      insert into public.leaderboard (user_id, name) values (uid, coalesce(m.names[i], 'nguoi choi')) on conflict (user_id) do nothing;
      update public.leaderboard set pvp_rating = greatest(0, pvp_rating + (case when tw = 0 then d else -d end)),
        pvp_games = pvp_games + 1, pvp_wins = pvp_wins + (case when p_winner = tw then 1 else 0 end) where user_id = uid;
      insert into public.pvp2_done (match_id, user_id, won) values (m.id, uid, p_winner = tw) on conflict do nothing;
      m.settled := array_append(m.settled, uid);
      m.deltas := m.deltas || jsonb_build_object(uid::text, case when tw = 0 then d else -d end);
    end loop;
    update public.pvp2_matches set settled = m.settled, deltas = m.deltas where id = m.id;
    return jsonb_build_object('settled', true, 'delta', coalesce((m.deltas ->> me::text)::integer, 0));
  end if;
  return jsonb_build_object('settled', false);
end $$;

-- nhiem vu PvP tinh ca tran danh doi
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
    union all select d.completed_at, d.won from public.pvp2_done d where d.user_id = me and d.completed_at >= week_start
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


-- tim nguoi choi theo ten (de moi hop tac)
create or replace function public.pvp2_lookup(p_name text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r record; n text := lower(btrim(coalesce(p_name, '')));
begin
  if auth.uid() is null or n = '' then return null; end if;
  select p.user_id, p.username, coalesce(l.level, 1) as level, coalesce(l.pvp_rating, 1000) as rating,
    exists (select 1 from public.pvp2_queue q where q.user_id = p.user_id and q.match_id is null and q.seen_at > now() - interval '8 seconds') as searching
    into r from public.profiles p left join public.leaderboard l on l.user_id = p.user_id where lower(p.username) = n;
  if not found then return null; end if;
  return jsonb_build_object('name', r.username, 'level', r.level, 'rating', r.rating, 'self', r.user_id = auth.uid(), 'searching', r.searching);
end $$;

revoke all on function public.pvp2_json(public.pvp2_matches, uuid), public.pvp2_create(uuid[], timestamptz) from public, anon, authenticated;
revoke all on function public.pvp2_find(text[], integer[], integer, uuid, text), public.pvp2_leave(), public.pvp2_report(uuid, integer, text), public.pvp_mission_status() from public, anon, authenticated;
revoke all on function public.pvp2_lookup(text) from public, anon, authenticated;
grant execute on function public.pvp2_lookup(text) to authenticated;
grant execute on function public.pvp2_find(text[], integer[], integer, uuid, text), public.pvp2_leave(), public.pvp2_report(uuid, integer, text), public.pvp_mission_status() to authenticated;
commit;
