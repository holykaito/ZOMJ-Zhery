-- ZOMJ Combat - Phase 2: Xep hang (bang xep hang) + Hoi cho (cho mua ban the).
-- Chay SAU phase1.sql: SQL Editor > New query > dan toan bo file nay > Run (chay lai nhieu lan van an toan).

-- ================= XEP HANG =================
create table if not exists public.leaderboard (
  user_id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  xp integer not null default 0,
  level integer not null default 1,
  wins integer not null default 0,
  barrier integer not null default 1000,
  cards integer not null default 0,
  pvp_rating integer not null default 1000,
  pvp_games integer not null default 0,
  pvp_wins integer not null default 0,
  updated_at timestamptz not null default now(),
  constraint lb_range check (xp between 0 and 10000000 and level between 1 and 40 and wins between 0 and 1000000 and barrier between 0 and 100000 and cards between 0 and 500)
);
alter table public.leaderboard enable row level security;
drop policy if exists "lb_read" on public.leaderboard;
drop policy if exists "lb_insert_own" on public.leaderboard;
drop policy if exists "lb_update_own" on public.leaderboard;
create policy "lb_read" on public.leaderboard for select to authenticated using (true);
create policy "lb_insert_own" on public.leaderboard for insert to authenticated with check (user_id = (select auth.uid()));
create policy "lb_update_own" on public.leaderboard for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.leaderboard from anon, authenticated;
grant select on public.leaderboard to authenticated;
-- nguoi choi chi duoc ghi cac cot nay; diem PvP chi may chu ghi (phase 3)
grant insert (user_id, name, xp, level, wins, barrier, cards, updated_at) on public.leaderboard to authenticated;
grant update (name, xp, level, wins, barrier, cards, updated_at) on public.leaderboard to authenticated;

-- Bang xep hang: top n + dong cua chinh minh (kind: level | barrier | wins | cards | pvp)
create or replace function public.leaderboard_board(kind text, n integer default 50)
returns table (rank bigint, user_id uuid, name text, level integer, val integer)
language sql stable security definer set search_path = public as $$
  with b as (
    select l.user_id, l.name, l.level,
      (case kind when 'barrier' then l.barrier when 'wins' then l.wins when 'cards' then l.cards when 'pvp' then l.pvp_rating else l.xp end) as val
    from public.leaderboard l
    where kind <> 'pvp' or l.pvp_games > 0
  ), r as (select b.*, row_number() over (order by b.val desc, b.name) as rk from b)
  select r.rk, r.user_id, r.name, r.level, r.val from r
  where r.rk <= least(greatest(n, 1), 100) or r.user_id = (select auth.uid())
  order by r.rk
$$;
revoke all on function public.leaderboard_board(text, integer) from public, anon;
grant execute on function public.leaderboard_board(text, integer) to authenticated;

-- ================= HOI CHO =================
create table if not exists public.market_listings (
  id bigint generated always as identity primary key,
  seller uuid not null references auth.users(id) on delete cascade,
  seller_name text not null,
  card text not null,
  qty integer not null check (qty between 1 and 999),
  price integer not null check (price between 1 and 1000000),
  status text not null default 'open' check (status in ('open', 'sold', 'cancelled')),
  buyer uuid references auth.users(id) on delete set null,
  seller_claimed boolean not null default false,
  buyer_claimed boolean not null default false,
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
create index if not exists market_open on public.market_listings (card, price) where status = 'open';
create index if not exists market_seller on public.market_listings (seller, status);
alter table public.market_listings enable row level security;
drop policy if exists "market_read" on public.market_listings;
create policy "market_read" on public.market_listings for select to authenticated
  using (status = 'open' or seller = (select auth.uid()) or buyer = (select auth.uid()));
revoke all on public.market_listings from anon, authenticated;
grant select on public.market_listings to authenticated;

-- Dang ban: toi da 10 don dang mo moi nguoi.
create or replace function public.market_list(p_card text, p_qty integer, p_price integer) returns bigint
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); uname text; nid bigint;
begin
  select username into uname from public.profiles where user_id = me;
  if uname is null then raise exception 'can tai khoan' using errcode = '42501'; end if;
  if p_qty < 1 or p_price < 1 or p_price > 1000000 then raise exception 'sai du lieu'; end if;
  if (select count(*) from public.market_listings where seller = me and status = 'open') >= 10 then raise exception 'qua 10 don'; end if;
  insert into public.market_listings (seller, seller_name, card, qty, price) values (me, uname, left(p_card, 40), p_qty, p_price) returning id into nid;
  return nid;
end $$;

-- Huy don cua minh (the se tra ve khi nhan qua market_claim).
create or replace function public.market_cancel(p_id bigint) returns boolean
language plpgsql security definer set search_path = public as $$
declare k integer;
begin
  update public.market_listings set status = 'cancelled', closed_at = now()
    where id = p_id and seller = auth.uid() and status = 'open';
  get diagnostics k = row_count;
  return k > 0;
end $$;

-- Mua: chi 1 nguoi mua duoc moi don (khoa theo hang). Vang + the duoc cap khi gui market_claim.
create or replace function public.market_buy(p_id bigint) returns boolean
language plpgsql security definer set search_path = public as $$
declare k integer;
begin
  update public.market_listings set status = 'sold', buyer = auth.uid(), closed_at = now()
    where id = p_id and status = 'open' and seller <> auth.uid();
  get diagnostics k = row_count;
  return k > 0;
end $$;

-- Nhan the / vang tu cac don da dong (moi don chi nhan 1 lan moi ben). Ban duoc 90% gia (thue 10%).
create or replace function public.market_claim()
returns table (id bigint, role text, card text, qty integer, gold integer, status text)
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  return query
  with s as (
    update public.market_listings m set seller_claimed = true
      where m.seller = me and m.status in ('sold', 'cancelled') and not m.seller_claimed
      returning m.id, m.card, m.qty, m.price, m.status
  ), b as (
    update public.market_listings m set buyer_claimed = true
      where m.buyer = me and m.status = 'sold' and not m.buyer_claimed
      returning m.id, m.card, m.qty, m.price, m.status
  )
  select s.id, 'seller'::text, s.card, s.qty, case when s.status = 'sold' then (s.price * 9 / 10) else 0 end, s.status from s
  union all
  select b.id, 'buyer'::text, b.card, b.qty, b.price, b.status from b;
end $$;

revoke all on function public.market_list(text, integer, integer), public.market_cancel(bigint), public.market_buy(bigint), public.market_claim() from public, anon;
grant execute on function public.market_list(text, integer, integer), public.market_cancel(bigint), public.market_buy(bigint), public.market_claim() to authenticated;
