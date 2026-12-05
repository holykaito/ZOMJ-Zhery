-- ZOMJ Combat - Phase 4: Hoi cho xin/cho the, avatar + the yeu thich, bang xep hang day du, thuong thu ket gioi.
-- Chay SAU phase1..phase3: SQL Editor > New query > dan toan bo file nay > Run (chay lai nhieu lan van an toan).
-- (Hoi cho kieu mua ban cu o phase2 khong con dung nua; bang cu de nguyen, khong anh huong.)

-- ================= XEP HANG: nap du lieu qua ham (khong con loi quyen ghi) =================
alter table public.leaderboard add column if not exists avatar text;
alter table public.leaderboard add column if not exists favs text[] not null default '{}';
alter table public.leaderboard add column if not exists top_cards text[] not null default '{}';
alter table public.leaderboard drop constraint if exists lb_avatar;
alter table public.leaderboard add constraint lb_avatar check (avatar is null or length(avatar) < 30000);

create or replace function public.leaderboard_push(p_xp integer, p_level integer, p_wins integer, p_barrier integer, p_cards integer,
  p_avatar text, p_favs text[], p_top text[]) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); uname text;
begin
  select username into uname from public.profiles where user_id = me;
  if uname is null then return; end if;
  insert into public.leaderboard (user_id, name, xp, level, wins, barrier, cards, avatar, favs, top_cards, updated_at)
  values (me, uname, least(greatest(p_xp, 0), 10000000), least(greatest(p_level, 1), 40), least(greatest(p_wins, 0), 1000000),
          least(greatest(p_barrier, 0), 100000), least(greatest(p_cards, 0), 500),
          case when length(p_avatar) < 30000 then p_avatar end, coalesce(p_favs[1:3], '{}'), coalesce(p_top[1:3], '{}'), now())
  on conflict (user_id) do update set name = excluded.name, xp = excluded.xp, level = excluded.level, wins = excluded.wins,
    barrier = excluded.barrier, cards = excluded.cards, avatar = excluded.avatar, favs = excluded.favs, top_cards = excluded.top_cards, updated_at = now();
end $$;

drop function if exists public.leaderboard_board(text, integer);
create or replace function public.leaderboard_board(kind text, n integer default 50)
returns table (rank bigint, user_id uuid, name text, level integer, val integer, avatar text)
language sql stable security definer set search_path = public as $$
  with b as (
    select l.user_id, l.name, l.level, l.avatar,
      (case kind when 'barrier' then l.barrier when 'wins' then l.wins when 'cards' then l.cards when 'pvp' then l.pvp_rating else l.xp end) as val
    from public.leaderboard l
    where kind <> 'pvp' or l.pvp_games > 0
  ), r as (select b.*, row_number() over (order by b.val desc, b.name) as rk from b)
  select r.rk, r.user_id, r.name, r.level, r.val, r.avatar from r
  where r.rk <= least(greatest(n, 1), 100) or r.user_id = (select auth.uid())
  order by r.rk
$$;

create or replace function public.leaderboard_player(p_uid uuid)
returns table (name text, level integer, xp integer, wins integer, barrier integer, cards integer, pvp_rating integer, pvp_games integer, avatar text, favs text[], top_cards text[])
language sql stable security definer set search_path = public as $$
  select l.name, l.level, l.xp, l.wins, l.barrier, l.cards, l.pvp_rating, l.pvp_games, l.avatar, l.favs, l.top_cards from public.leaderboard l where l.user_id = p_uid
$$;

-- ================= HOI CHO: XIN / CHO THE =================
create table if not exists public.market_requests (
  id bigint generated always as identity primary key,
  requester uuid not null references auth.users(id) on delete cascade,
  card text not null,
  rarity text not null,
  qty integer not null check (qty between 1 and 20),
  got integer not null default 0,
  day date not null default ((now() at time zone 'Asia/Ho_Chi_Minh')::date),
  created_at timestamptz not null default now()
);
create index if not exists market_requests_day on public.market_requests (day, requester);
create table if not exists public.market_gifts (
  id bigint generated always as identity primary key,
  request_id bigint not null references public.market_requests(id) on delete cascade,
  donor uuid not null references auth.users(id) on delete cascade,
  donor_name text not null,
  requester uuid not null references auth.users(id) on delete cascade,
  card text not null,
  qty integer not null,
  claimed boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists market_gifts_req on public.market_gifts (requester) where not claimed;
alter table public.market_requests enable row level security;
alter table public.market_gifts enable row level security;
revoke all on public.market_requests, public.market_gifts from anon, authenticated;

create or replace function public.market_rarity_max(r text) returns integer language sql immutable as $$
  select case r when 'N' then 20 when 'R' then 10 when 'SR' then 5 else 3 end
$$;
create or replace function public.market_rarity_gold(r text) returns integer language sql immutable as $$
  select case r when 'N' then 5 when 'R' then 15 when 'SR' then 40 else 100 end
$$;

-- Dang kem xin the: moi ngay toi da 3 loai the, moi loai 1 lan, so luong toi da theo do hiem.
create or replace function public.market_request(p_card text, p_rarity text, p_qty integer) returns bigint
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date; nid bigint;
begin
  if not exists (select 1 from public.profiles where user_id = me and username is not null) then raise exception 'can tai khoan' using errcode = '42501'; end if;
  if p_qty < 1 or p_qty > public.market_rarity_max(p_rarity) then raise exception 'so luong vuot muc'; end if;
  if exists (select 1 from public.market_requests where requester = me and day = today and card = p_card) then raise exception 'da xin the nay hom nay'; end if;
  if (select count(*) from public.market_requests where requester = me and day = today) >= 3 then raise exception 'qua 3 loai the'; end if;
  insert into public.market_requests (requester, card, rarity, qty) values (me, left(p_card, 40), left(p_rarity, 4), p_qty) returning id into nid;
  return nid;
end $$;

-- Cac keo xin hom nay cua nguoi khac, con thieu the.
create or replace function public.market_open_requests()
returns table (id bigint, requester uuid, name text, avatar text, card text, rarity text, qty integer, got integer, gold integer)
language sql stable security definer set search_path = public as $$
  select r.id, r.requester, coalesce(l.name, p.username, 'nguoi choi'), l.avatar, r.card, r.rarity, r.qty, r.got, public.market_rarity_gold(r.rarity)
  from public.market_requests r left join public.leaderboard l on l.user_id = r.requester left join public.profiles p on p.user_id = r.requester
  where r.day = ((now() at time zone 'Asia/Ho_Chi_Minh')::date) and r.got < r.qty and r.requester <> auth.uid()
  order by r.created_at desc limit 100
$$;

-- Keo xin cua minh hom nay.
create or replace function public.market_my_requests()
returns table (id bigint, card text, rarity text, qty integer, got integer)
language sql stable security definer set search_path = public as $$
  select r.id, r.card, r.rarity, r.qty, r.got from public.market_requests r
  where r.requester = auth.uid() and r.day = ((now() at time zone 'Asia/Ho_Chi_Minh')::date) order by r.id
$$;

-- Cho the: tra ve so ban duoc nhan thuc te + vang nhan duoc (tu dong tru neu keo da day).
create or replace function public.market_give(p_id bigint, p_qty integer) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); r public.market_requests; k integer; uname text; g integer;
begin
  select username into uname from public.profiles where user_id = me;
  if uname is null then raise exception 'can tai khoan' using errcode = '42501'; end if;
  select * into r from public.market_requests where id = p_id for update;
  if not found or r.requester = me or r.day <> ((now() at time zone 'Asia/Ho_Chi_Minh')::date) then return jsonb_build_object('accepted', 0, 'gold', 0); end if;
  k := least(greatest(p_qty, 0), r.qty - r.got);
  if k <= 0 then return jsonb_build_object('accepted', 0, 'gold', 0); end if;
  update public.market_requests set got = got + k where id = r.id;
  insert into public.market_gifts (request_id, donor, donor_name, requester, card, qty) values (r.id, me, uname, r.requester, r.card, k);
  g := k * public.market_rarity_gold(r.rarity);
  return jsonb_build_object('accepted', k, 'gold', g);
end $$;

-- Nhan the da duoc cho (moi qua chi nhan 1 lan).
create or replace function public.market_receive()
returns table (card text, qty integer, donor_name text)
language sql security definer set search_path = public as $$
  update public.market_gifts g set claimed = true where g.requester = auth.uid() and not g.claimed returning g.card, g.qty, g.donor_name
$$;

-- ================= THUONG THU KET GIOI =================
create table if not exists public.defense_hits (
  id bigint generated always as identity primary key,
  defender uuid not null references auth.users(id) on delete cascade,
  attacker uuid not null references auth.users(id) on delete cascade,
  attacker_name text not null,
  day date not null default ((now() at time zone 'Asia/Ho_Chi_Minh')::date),
  claimed boolean not null default false,
  unique (defender, attacker, day)
);
alter table public.defense_hits enable row level security;
revoke all on public.defense_hits from anon, authenticated;

-- Goi khi nguoi tan cong THUA doi hinh thu cua defender: defender duoc thuong (toi da 10 lan / ngay, moi ke tan cong 1 lan / ngay).
create or replace function public.barrier_defended(p_defender uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); uname text; today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
  select username into uname from public.profiles where user_id = me;
  if uname is null or p_defender = me then return; end if;
  if (select count(*) from public.defense_hits where defender = p_defender and day = today) >= 10 then return; end if;
  insert into public.defense_hits (defender, attacker, attacker_name) values (p_defender, me, uname) on conflict do nothing;
end $$;

create or replace function public.defense_claim()
returns table (attacker_name text)
language sql security definer set search_path = public as $$
  update public.defense_hits h set claimed = true where h.defender = auth.uid() and not h.claimed returning h.attacker_name
$$;

revoke all on function public.leaderboard_push(integer, integer, integer, integer, integer, text, text[], text[]), public.leaderboard_board(text, integer), public.leaderboard_player(uuid),
  public.market_request(text, text, integer), public.market_open_requests(), public.market_my_requests(), public.market_give(bigint, integer), public.market_receive(),
  public.barrier_defended(uuid), public.defense_claim() from public, anon;
grant execute on function public.leaderboard_push(integer, integer, integer, integer, integer, text, text[], text[]), public.leaderboard_board(text, integer), public.leaderboard_player(uuid),
  public.market_request(text, text, integer), public.market_open_requests(), public.market_my_requests(), public.market_give(bigint, integer), public.market_receive(),
  public.barrier_defended(uuid), public.defense_claim() to authenticated;
