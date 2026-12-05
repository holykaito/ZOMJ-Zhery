-- ZOMJ Combat - Phase 7: Xam cau phuc (nguoi choi gui, admin duyet/tu choi, thuong qua hop thu admin_ops).
-- Chay sau phase1b-admin.sql: SQL Editor > New query > dan file nay > Run (chay lai nhieu lan van an toan).

create table if not exists public.blessings (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  item text not null check (item in ('q30','encounter','guild_barrier','rift','guild_boss','lan','ghost_gate','ultra')),
  day date not null default ((now() at time zone 'Asia/Ho_Chi_Minh')::date),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  unique (user_id, item, day)
);
create index if not exists blessings_pending on public.blessings (created_at) where status = 'pending';
alter table public.blessings enable row level security;
revoke all on public.blessings from anon, authenticated;

-- Nguoi choi gui nhieu muc 1 lan; moi muc chi gui duoc 1 lan moi ngay. Tra ve cac muc duoc nhan.
create or replace function public.blessing_submit(items text[]) returns text[]
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); it text; got text[] := '{}'; n integer;
begin
  if me is null then raise exception 'not signed in' using errcode = '42501'; end if;
  foreach it in array items loop
    insert into public.blessings (user_id, item) values (me, it) on conflict do nothing;
    get diagnostics n = row_count;
    if n > 0 then got := got || it; end if;
  end loop;
  return got;
end $$;

-- Cac muc da gui hom nay cua toi (kem trang thai).
create or replace function public.blessing_today() returns table (item text, status text)
language sql security definer set search_path = public as $$
  select b.item, b.status from public.blessings b
  where b.user_id = auth.uid() and b.day = ((now() at time zone 'Asia/Ho_Chi_Minh')::date);
$$;

create or replace function public.admin_blessing_list() returns table (id bigint, user_id uuid, username text, item text, day date, created_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not admin' using errcode = '42501'; end if;
  return query select b.id, b.user_id, p.username, b.item, b.day, b.created_at
    from public.blessings b left join public.profiles p on p.user_id = b.user_id
    where b.status = 'pending' order by b.created_at limit 300;
end $$;

-- Duyet (approve = true) hoac tu choi cac yeu cau; nguoi choi nhan thuong + thong bao khi mo game.
create or replace function public.admin_blessing_decide(ids bigint[], approve boolean) returns integer
language plpgsql security definer set search_path = public as $$
declare r public.blessings; cnt integer := 0; label text; kind text; qty integer; reward text;
begin
  if not public.is_admin() then raise exception 'not admin' using errcode = '42501'; end if;
  for r in select * from public.blessings where id = any(ids) and status = 'pending' for update loop
    label := case r.item when 'q30' then 'Đủ 30Q' when 'encounter' then 'Đã đi Encounter' when 'guild_barrier' then 'Đã phá đủ lượt kết giới hội'
      when 'rift' then 'Đã đi Rift' when 'guild_boss' then 'Đã đi Boss hội' when 'lan' then 'Đã đi Lân' when 'ghost_gate' then 'Đã đi cổng ma' else 'Đạt top Ultra Boss' end;
    if r.item in ('q30','encounter','guild_barrier') then kind := 'silver'; qty := 2; reward := '2 rương bạc';
    elsif r.item = 'ultra' then kind := 'diamond'; qty := 1; reward := '1 rương kim cương';
    else kind := 'gold'; qty := 1; reward := '1 rương vàng'; end if;
    update public.blessings set status = case when approve then 'approved' else 'rejected' end, decided_at = now() where id = r.id;
    if approve then
      insert into public.admin_ops (user_id, op, note) values (r.user_id, jsonb_build_object('t', 'chest', 'kind', kind, 'n', qty), left('Xăm cầu phúc "' || label || '" được duyệt: ' || reward, 200));
    else
      insert into public.admin_ops (user_id, op, note) values (r.user_id, jsonb_build_object('t', 'note'), left('Xăm cầu phúc "' || label || '" bị từ chối', 200));
    end if;
    cnt := cnt + 1;
  end loop;
  return cnt;
end $$;

revoke all on function public.blessing_submit(text[]), public.blessing_today(), public.admin_blessing_list(), public.admin_blessing_decide(bigint[], boolean) from public, anon;
grant execute on function public.blessing_submit(text[]), public.blessing_today(), public.admin_blessing_list(), public.admin_blessing_decide(bigint[], boolean) to authenticated;
