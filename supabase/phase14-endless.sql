-- ZOMJ Combat - Phase 14: Vo Tan Da Hanh (bang xep hang tuan + ky luc moi thoi dai + thuong tuan).
-- Chay SAU phase2/phase4 (can bang public.leaderboard): SQL Editor > New query > dan toan bo file nay > Run (chay lai van an toan).

create table if not exists public.endless_runs (
  run_id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  waves integer not null check (waves between 1 and 1000),
  bosses integer not null default 0,
  secs integer not null check (secs between 1 and 1000000),
  king_hp integer not null default 0 check (king_hp between 0 and 1000),
  ver text not null,
  seed bigint not null default 0,
  week date not null,
  deck_start text[] not null default '{}',
  deck_end text[] not null default '{}',
  history jsonb not null default '[]',
  blessings jsonb not null default '{}',
  awake jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists endless_runs_user on public.endless_runs (user_id);
create index if not exists endless_runs_week on public.endless_runs (week, waves desc, secs);
alter table public.endless_runs enable row level security;
revoke all on public.endless_runs from anon, authenticated;
-- nguoi choi khong ghi truc tiep: chi qua endless_submit (kiem tra hop ly)

-- phan thuong tuan da nhan (moi tuan 1 lan / tai khoan)
create table if not exists public.endless_claims (
  user_id uuid not null references auth.users(id) on delete cascade,
  week date not null,
  rank integer not null,
  chest text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, week)
);
alter table public.endless_claims enable row level security;
revoke all on public.endless_claims from anon, authenticated;

-- Thu hai 00:00 gio Viet Nam cua tuan chua thoi diem t
create or replace function public.endless_week(t timestamptz default now()) returns date
language sql immutable as $$
  select date_trunc('week', (t at time zone 'Asia/Ho_Chi_Minh'))::date
$$;

-- Gui ket qua: server kiem tra hop ly (so dot / thoi gian / boss), moi run chi ghi 1 lan va chi tang
create or replace function public.endless_submit(
  p_run text, p_ver text, p_seed bigint, p_waves integer, p_bosses integer, p_time integer, p_king_hp integer,
  p_deck_start text[], p_deck_end text[], p_history jsonb, p_blessings jsonb, p_awake jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if p_waves < 1 or p_waves > 1000 then raise exception 'bad waves'; end if;
  -- moi dot mat it nhat ~20 giay chien dau thuc; boss khong the nhieu hon so moc 10 dot
  if p_time < p_waves * 20 then raise exception 'implausible time'; end if;
  if p_bosses < 0 or p_bosses > p_waves / 10 then raise exception 'bad bosses'; end if;
  if array_length(p_deck_start, 1) is distinct from 10 or array_length(p_deck_end, 1) is distinct from 10 then raise exception 'bad deck'; end if;
  if length(p_run) > 64 or length(p_ver) > 16 then raise exception 'bad run'; end if;
  insert into public.endless_runs (run_id, user_id, waves, bosses, secs, king_hp, ver, seed, week, deck_start, deck_end, history, blessings, awake)
  values (p_run, uid, p_waves, p_bosses, p_time, greatest(0, least(1000, p_king_hp)), p_ver, p_seed, public.endless_week(), p_deck_start, p_deck_end,
          coalesce(p_history, '[]'::jsonb), coalesce(p_blessings, '{}'::jsonb), coalesce(p_awake, '{}'::jsonb))
  on conflict (run_id) do update set
    waves = excluded.waves, bosses = excluded.bosses, secs = excluded.secs, king_hp = excluded.king_hp, deck_end = excluded.deck_end,
    history = excluded.history, blessings = excluded.blessings, awake = excluded.awake
  where public.endless_runs.user_id = uid and excluded.waves >= public.endless_runs.waves;
end $$;
revoke all on function public.endless_submit(text, text, bigint, integer, integer, integer, integer, text[], text[], jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.endless_submit(text, text, bigint, integer, integer, integer, integer, text[], text[], jsonb, jsonb, jsonb) to authenticated;

-- Bang xep hang: kind = 'week' (tuan nay) | 'all' (ky luc). Moi tai khoan chi hien ket qua tot nhat.
-- Thu tu: nhieu dot hon > thoi gian chien dau ngan hon > HP Den Chinh cao hon > dat som hon.
create or replace function public.endless_board(kind text default 'week', n integer default 50)
returns table (rank bigint, user_id uuid, name text, avatar text, waves integer, bosses integer, "time" integer, king_hp integer, "at" timestamptz,
               ver text, deck_start text[], deck_end text[], history jsonb, blessings jsonb, awake jsonb)
language sql stable security definer set search_path = public as $$
  with best as (
    select distinct on (r.user_id) r.*
    from public.endless_runs r
    where kind = 'all' or r.week = public.endless_week()
    order by r.user_id, r.waves desc, r.secs asc, r.king_hp desc, r.created_at asc
  ), ranked as (
    select b.*, row_number() over (order by b.waves desc, b.secs asc, b.king_hp desc, b.created_at asc) as rk from best b
  )
  select k.rk, k.user_id, coalesce(l.name, 'nguoi choi'), l.avatar, k.waves, k.bosses, k.secs, k.king_hp, k.created_at,
         k.ver, k.deck_start, k.deck_end, k.history, k.blessings, k.awake
  from ranked k left join public.leaderboard l on l.user_id = k.user_id
  where k.rk <= least(greatest(n, 1), 100) or k.user_id = (select auth.uid())
  order by k.rk
$$;
revoke all on function public.endless_board(text, integer) from public, anon;
grant execute on function public.endless_board(text, integer) to authenticated;

-- Thuong tuan truoc (can >= 10 dot): Top1 kim cuong + danh hieu, Top2-3 kim cuong, Top4-10 vang, Top11-50 bac, Top51-100 dong.
-- Moi tuan chi nhan 1 lan (khoa khoa chinh user_id + week), tai lai trang khong nhan trung.
create or replace function public.endless_weekly_claim() returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := (select auth.uid()); wk date := public.endless_week() - 7; r record; ch text;
begin
  if uid is null then raise exception 'not signed in' using errcode = '42501'; end if;
  if exists (select 1 from public.endless_claims c where c.user_id = uid and c.week = wk) then return null; end if;
  select * into r from (
    select b.user_id, b.waves, row_number() over (order by b.waves desc, b.secs asc, b.king_hp desc, b.created_at asc) as rk
    from (select distinct on (x.user_id) x.* from public.endless_runs x where x.week = wk order by x.user_id, x.waves desc, x.secs asc, x.king_hp desc, x.created_at asc) b
  ) t where t.user_id = uid;
  if r is null or r.waves < 10 or r.rk > 100 then return null; end if;
  ch := case when r.rk <= 3 then 'diamond' when r.rk <= 10 then 'gold' when r.rk <= 50 then 'silver' else 'bronze' end;
  insert into public.endless_claims (user_id, week, rank, chest) values (uid, wk, r.rk, ch) on conflict do nothing;
  if not found then return null; end if;
  return jsonb_build_object('rank', r.rk, 'chest', ch, 'title', r.rk = 1);
end $$;
revoke all on function public.endless_weekly_claim() from public, anon;
grant execute on function public.endless_weekly_claim() to authenticated;
