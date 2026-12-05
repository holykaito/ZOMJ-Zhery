-- ZOMJ Combat - Phase 9 (v114). DUY NHAT 1 FILE can chay cho ban v114.
-- Chay sau phase1..phase8: SQL Editor > New query > dan toan bo file nay > Run (chay lai nhieu lan van an toan).
-- Gom: thong ke ket hop the 1/2/3, tran gan day 3 ngay, danh sach the cua nguoi choi, cot "tong so the" o xep hang, thong bao he thong.

-- ================= XEP HANG: tong so the =================
alter table public.leaderboard add column if not exists cards_total integer not null default 0;
drop function if exists public.leaderboard_push(integer, integer, integer, integer, integer, text, text[], text[]);
create or replace function public.leaderboard_push(p_xp integer, p_level integer, p_wins integer, p_barrier integer, p_cards integer,
  p_avatar text, p_favs text[], p_top text[], p_cards_total integer default 0) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); uname text;
begin
  select username into uname from public.profiles where user_id = me;
  if uname is null then return; end if;
  insert into public.leaderboard (user_id, name, xp, level, wins, barrier, cards, cards_total, avatar, favs, top_cards, updated_at)
  values (me, uname, least(greatest(p_xp, 0), 10000000), least(greatest(p_level, 1), 40), least(greatest(p_wins, 0), 1000000),
          least(greatest(p_barrier, 0), 100000), least(greatest(p_cards, 0), 500), least(greatest(p_cards_total, 0), 10000000),
          case when length(p_avatar) < 30000 then p_avatar end, coalesce(p_favs[1:3], '{}'), coalesce(p_top[1:3], '{}'), now())
  on conflict (user_id) do update set name = excluded.name, xp = excluded.xp, level = excluded.level, wins = excluded.wins,
    barrier = excluded.barrier, cards = excluded.cards, cards_total = excluded.cards_total, avatar = excluded.avatar, favs = excluded.favs,
    top_cards = excluded.top_cards, updated_at = now();
end $$;

drop function if exists public.leaderboard_board(text, integer);
create or replace function public.leaderboard_board(kind text, n integer default 50)
returns table (rank bigint, user_id uuid, name text, level integer, val integer, avatar text, extra integer)
language sql stable security definer set search_path = public as $$
  with b as (
    select l.user_id, l.name, l.level, l.avatar, l.cards_total as extra,
      (case kind when 'barrier' then l.barrier when 'wins' then l.wins when 'cards' then l.cards when 'pvp' then l.pvp_rating else l.xp end) as val
    from public.leaderboard l
    where kind <> 'pvp' or l.pvp_games > 0
  ), r as (select b.*, row_number() over (order by b.val desc, b.extra desc, b.name) as rk from b)
  select r.rk, r.user_id, r.name, r.level, r.val, r.avatar, r.extra from r
  where r.rk <= least(greatest(n, 1), 100) or r.user_id = (select auth.uid())
  order by r.rk
$$;
revoke all on function public.leaderboard_push(integer, integer, integer, integer, integer, text, text[], text[], integer), public.leaderboard_board(text, integer) from public, anon;
grant execute on function public.leaderboard_push(integer, integer, integer, integer, integer, text, text[], text[], integer), public.leaderboard_board(text, integer) to authenticated;

-- ================= THONG KE: ket hop 1/2/3 the =================
create or replace function public.admin_combo_stats(sz integer default 2, min_games integer default 2)
returns table (cards text[], games bigint, wins bigint)
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not admin' using errcode = '42501'; end if;
  if sz = 1 then
    return query select array[x], count(*), count(*) filter (where t.result = 'win') from (
        select distinct m.id, m.result, x from public.matches m, unnest(m.deck) x where m.mode <> 'test') t
      group by x having count(*) >= min_games order by 2 desc limit 60;
  elsif sz = 2 then
    return query select array[x, y], count(*), count(*) filter (where t.result = 'win') from (
        select m.result, x, y from public.matches m, unnest(m.deck) x, unnest(m.deck) y where x < y and m.mode <> 'test') t
      group by x, y having count(*) >= min_games order by 2 desc limit 60;
  else
    return query select array[x, y, z], count(*), count(*) filter (where t.result = 'win') from (
        select m.result, x, y, z from public.matches m, unnest(m.deck) x, unnest(m.deck) y, unnest(m.deck) z
        where x < y and y < z and m.mode <> 'test') t
      group by x, y, z having count(*) >= min_games order by 2 desc limit 60;
  end if;
end $$;

-- ================= NGUOI CHOI: danh sach the + tran 3 ngay =================
create or replace function public.admin_user_cards(target uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  if not public.is_admin() then raise exception 'not admin' using errcode = '42501'; end if;
  select data -> 'collection' into r from public.saves where user_id = target;
  return coalesce(r, '{}'::jsonb);
end $$;

drop function if exists public.admin_user_matches(uuid);
create or replace function public.admin_user_matches(target uuid)
returns table (created_at timestamptz, mode text, result text, secs integer, deck text[])
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not admin' using errcode = '42501'; end if;
  return query select m.created_at, m.mode, m.result, m.secs, m.deck from public.matches m
    where m.user_id = target and m.created_at > now() - interval '3 days' order by m.created_at desc limit 500;
end $$;

-- ================= THONG BAO HE THONG =================
create table if not exists public.announcements (
  id bigint generated always as identity primary key,
  body text not null check (length(body) between 1 and 4000),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
alter table public.announcements enable row level security;
drop policy if exists "ann_read" on public.announcements;
create policy "ann_read" on public.announcements for select to anon, authenticated using (active);
revoke all on public.announcements from anon, authenticated;
grant select on public.announcements to anon, authenticated;

create or replace function public.admin_announce_set(p_body text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not admin' using errcode = '42501'; end if;
  update public.announcements set active = false where active;
  if length(trim(coalesce(p_body, ''))) > 0 then insert into public.announcements (body) values (p_body); end if;
end $$;

revoke all on function public.admin_combo_stats(integer, integer), public.admin_user_cards(uuid), public.admin_user_matches(uuid), public.admin_announce_set(text) from public, anon;
grant execute on function public.admin_combo_stats(integer, integer), public.admin_user_cards(uuid), public.admin_user_matches(uuid), public.admin_announce_set(text) to authenticated;
