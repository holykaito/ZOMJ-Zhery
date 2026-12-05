-- ZOMJ Combat - Phase 1c: nhat ky tran dau + thong ke cho admin.
-- Chay sau phase1.sql va phase1b-admin.sql: SQL Editor > New query > dan file nay > Run (chay lai nhieu lan van an toan).

create table if not exists public.matches (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  mode text not null,
  deck text[] not null,
  opp_deck text[],
  result text not null check (result in ('win', 'lose', 'draw')),
  secs integer,
  created_at timestamptz not null default now(),
  constraint matches_deck_size check (cardinality(deck) between 1 and 12)
);
create index if not exists matches_user_time on public.matches (user_id, created_at desc);
alter table public.matches enable row level security;
drop policy if exists "matches_insert_own" on public.matches;
drop policy if exists "matches_select_own" on public.matches;
create policy "matches_insert_own" on public.matches for insert to authenticated with check (user_id = (select auth.uid()));
create policy "matches_select_own" on public.matches for select to authenticated using (user_id = (select auth.uid()));
revoke all on public.matches from anon, authenticated;
grant select, insert on public.matches to authenticated;

create or replace function public.admin_overview()
returns table (players bigint, matches_total bigint, matches_24h bigint, active_24h bigint)
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not admin' using errcode = '42501'; end if;
  return query select (select count(*) from public.profiles), (select count(*) from public.matches where mode <> 'test'),
    (select count(*) from public.matches where mode <> 'test' and created_at > now() - interval '24 hours'),
    (select count(distinct user_id) from public.matches where created_at > now() - interval '24 hours');
end $$;

create or replace function public.admin_card_stats()
returns table (card_id text, games bigint, wins bigint)
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not admin' using errcode = '42501'; end if;
  return query select c, count(*), count(*) filter (where m.result = 'win')
    from public.matches m, unnest(m.deck) c where m.mode <> 'test' group by c order by 2 desc;
end $$;

create or replace function public.admin_pair_stats(min_games integer default 3)
returns table (a text, b text, games bigint, wins bigint)
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not admin' using errcode = '42501'; end if;
  return query select x, y, count(*), count(*) filter (where result = 'win') from (
      select x, y, m.result from public.matches m, unnest(m.deck) x, unnest(m.deck) y where x < y and m.mode <> 'test') t
    group by x, y having count(*) >= min_games order by 3 desc limit 30;
end $$;

create or replace function public.admin_user_matches(target uuid)
returns table (created_at timestamptz, mode text, result text, secs integer, deck text[])
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not admin' using errcode = '42501'; end if;
  return query select m.created_at, m.mode, m.result, m.secs, m.deck from public.matches m where m.user_id = target order by m.created_at desc limit 30;
end $$;

revoke all on function public.admin_overview(), public.admin_card_stats(), public.admin_pair_stats(integer), public.admin_user_matches(uuid) from public, anon;
grant execute on function public.admin_overview(), public.admin_card_stats(), public.admin_pair_stats(integer), public.admin_user_matches(uuid) to authenticated;
