-- ZOMJ Combat - Phase 3: PvP truc tuyen (ghep tran theo cap + tinh diem).
-- Chay SAU phase1.sql va phase2-rank-market.sql: SQL Editor > New query > dan toan bo file nay > Run (chay lai nhieu lan van an toan).
-- Tran dau di qua Supabase Realtime (khong can bat gi them); bang nay chi dung de ghep nguoi va tinh diem.

create table if not exists public.pvp_queue (
  user_id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  level integer not null,
  deck text[] not null,
  lv integer[] not null,
  joined_at timestamptz not null default now(),
  seen_at timestamptz not null default now(),
  match_id uuid
);
create table if not exists public.pvp_matches (
  id uuid primary key default gen_random_uuid(),
  p0 uuid not null references auth.users(id) on delete cascade,
  p1 uuid not null references auth.users(id) on delete cascade,
  n0 text not null, n1 text not null,
  plv0 integer not null, plv1 integer not null,
  deck0 text[] not null, deck1 text[] not null,
  lv0 integer[] not null, lv1 integer[] not null,
  seed integer not null,
  r0 integer, r1 integer,      -- bao cao nguoi thang: 0 / 1 / -1 (hoa)
  settled boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.pvp_queue enable row level security;
alter table public.pvp_matches enable row level security;
revoke all on public.pvp_queue, public.pvp_matches from anon, authenticated;

create or replace function public.pvp_match_json(m public.pvp_matches, me uuid) returns jsonb
language sql immutable as $$
  select case when m.p0 = me then
    jsonb_build_object('id', m.id, 'side', 0, 'seed', m.seed, 'my_level', m.plv0, 'opp_level', m.plv1,
      'deck0', m.deck0, 'lv0', m.lv0, 'deck1', m.deck1, 'lv1', m.lv1, 'plv0', m.plv0, 'plv1', m.plv1, 'opp_name', m.n1)
  else
    jsonb_build_object('id', m.id, 'side', 1, 'seed', m.seed, 'my_level', m.plv1, 'opp_level', m.plv0,
      'deck0', m.deck0, 'lv0', m.lv0, 'deck1', m.deck1, 'lv1', m.lv1, 'plv0', m.plv0, 'plv1', m.plv1, 'opp_name', m.n0) end
$$;

-- Goi moi ~2 giay khi dang tim tran. Tra ve null (dang cho) hoac thong tin tran.
create or replace function public.pvp_poll(p_deck text[], p_lv integer[], p_level integer) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); uname text; q public.pvp_queue; opp public.pvp_queue; m public.pvp_matches; wait_me numeric;
begin
  select username into uname from public.profiles where user_id = me;
  if uname is null then raise exception 'can tai khoan' using errcode = '42501'; end if;
  if cardinality(p_deck) <> 10 or cardinality(p_lv) <> 10 then raise exception 'bo bai khong hop le'; end if;
  delete from public.pvp_queue where seen_at < now() - interval '1 minute';
  -- da co nguoi ghep voi minh?
  select * into q from public.pvp_queue where user_id = me;
  if found and q.match_id is not null then
    select * into m from public.pvp_matches where id = q.match_id;
    delete from public.pvp_queue where user_id = me;
    return public.pvp_match_json(m, me);
  end if;
  insert into public.pvp_queue (user_id, name, level, deck, lv) values (me, uname, p_level, p_deck, p_lv)
    on conflict (user_id) do update set name = excluded.name, level = excluded.level, deck = excluded.deck, lv = excluded.lv, seen_at = now();
  select extract(epoch from now() - joined_at) into wait_me from public.pvp_queue where user_id = me;
  -- doi thu chenh cap toi da 3, cang cho lau cang noi rong (+1 cap moi 5 giay)
  select * into opp from public.pvp_queue o
    where o.user_id <> me and o.match_id is null and o.seen_at > now() - interval '8 seconds'
      and abs(o.level - p_level) <= 3 + floor(greatest(wait_me, extract(epoch from now() - o.joined_at)) / 5)
    order by abs(o.level - p_level), o.joined_at limit 1 for update skip locked;
  if not found then return null; end if;
  insert into public.pvp_matches (p0, p1, n0, n1, plv0, plv1, deck0, deck1, lv0, lv1, seed)
    values (opp.user_id, me, opp.name, uname, opp.level, p_level, opp.deck, p_deck, opp.lv, p_lv, (random() * 2000000000)::integer)
    returning * into m;
  update public.pvp_queue set match_id = m.id where user_id = opp.user_id;
  delete from public.pvp_queue where user_id = me;
  return public.pvp_match_json(m, me);
end $$;

create or replace function public.pvp_leave() returns void
language sql security definer set search_path = public as $$
  delete from public.pvp_queue where user_id = auth.uid() and match_id is null
$$;

-- Bao ket qua (winner: 0 / 1 / -1 hoa). Tinh diem khi ca hai bao cung ket qua; 'timeout' = doi thu bo tran, tinh ngay.
create or replace function public.pvp_report(p_match uuid, p_winner integer, p_reason text default '') returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); m public.pvp_matches; myside integer; w integer; ra integer; rb integer; ea numeric; sa numeric; d integer; n0 text; n1 text;
begin
  select * into m from public.pvp_matches where id = p_match and me in (p0, p1) for update;
  if not found then raise exception 'khong co tran'; end if;
  if p_winner not in (-1, 0, 1) then raise exception 'sai du lieu'; end if;
  if m.settled then return jsonb_build_object('settled', true); end if;
  myside := case when m.p0 = me then 0 else 1 end;
  if myside = 0 then m.r0 := p_winner; else m.r1 := p_winner; end if;
  update public.pvp_matches set r0 = m.r0, r1 = m.r1 where id = m.id;
  if p_reason = 'timeout' and m.created_at < now() - interval '20 seconds' and p_winner = myside then
    w := p_winner;
  elsif m.r0 is not null and m.r1 is not null then
    if m.r0 <> m.r1 then update public.pvp_matches set settled = true where id = m.id; return jsonb_build_object('settled', true, 'void', true); end if;
    w := m.r0;
  else
    return jsonb_build_object('settled', false);
  end if;
  update public.pvp_matches set settled = true where id = m.id;
  select username into n0 from public.profiles where user_id = m.p0;
  select username into n1 from public.profiles where user_id = m.p1;
  insert into public.leaderboard (user_id, name) values (m.p0, coalesce(n0, 'nguoi choi')) on conflict (user_id) do nothing;
  insert into public.leaderboard (user_id, name) values (m.p1, coalesce(n1, 'nguoi choi')) on conflict (user_id) do nothing;
  select pvp_rating into ra from public.leaderboard where user_id = m.p0;
  select pvp_rating into rb from public.leaderboard where user_id = m.p1;
  ea := 1 / (1 + power(10, (rb - ra) / 400.0));
  sa := case w when 0 then 1 when 1 then 0 else 0.5 end;
  d := round(32 * (sa - ea));
  update public.leaderboard set pvp_rating = greatest(0, pvp_rating + d), pvp_games = pvp_games + 1, pvp_wins = pvp_wins + (case when w = 0 then 1 else 0 end) where user_id = m.p0;
  update public.leaderboard set pvp_rating = greatest(0, pvp_rating - d), pvp_games = pvp_games + 1, pvp_wins = pvp_wins + (case when w = 1 then 1 else 0 end) where user_id = m.p1;
  return jsonb_build_object('settled', true, 'delta', case when myside = 0 then d else -d end);
end $$;

-- Diem PvP cua minh
create or replace function public.pvp_me() returns table (rating integer, games integer, wins integer)
language sql stable security definer set search_path = public as $$
  select pvp_rating, pvp_games, pvp_wins from public.leaderboard where user_id = auth.uid()
$$;

revoke all on function public.pvp_poll(text[], integer[], integer), public.pvp_leave(), public.pvp_report(uuid, integer, text), public.pvp_me() from public, anon;
grant execute on function public.pvp_poll(text[], integer[], integer), public.pvp_leave(), public.pvp_report(uuid, integer, text), public.pvp_me() to authenticated;
