-- ZOMJ Combat - Phase 16: loi moi hop tac PvP 2v2 (popup chap nhan / tu choi) + doi 2 nguoi. Chay SAU phase15 (chay lai an toan).
begin;

create table if not exists public.pvp2_invites (
  id uuid primary key default gen_random_uuid(),
  from_uid uuid not null references auth.users(id) on delete cascade,
  to_uid uuid not null references auth.users(id) on delete cascade,
  from_name text not null,
  to_name text not null,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists pvp2_invites_to on public.pvp2_invites (to_uid, status);
create index if not exists pvp2_invites_from on public.pvp2_invites (from_uid, created_at desc);
create table if not exists public.pvp2_party (
  user_id uuid primary key references auth.users(id) on delete cascade,
  partner_id uuid not null references auth.users(id) on delete cascade,
  partner_name text not null,
  created_at timestamptz not null default now()
);
alter table public.pvp2_invites enable row level security;
alter table public.pvp2_party enable row level security;
revoke all on public.pvp2_invites, public.pvp2_party from public, anon, authenticated;

create or replace function public.pvp2_invite(p_name text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); uname text; t record; inv_id uuid;
begin
  select username into uname from public.profiles where user_id = me;
  if uname is null then raise exception 'can tai khoan' using errcode = '42501'; end if;
  select user_id, username into t from public.profiles where lower(username) = lower(btrim(coalesce(p_name, '')));
  if not found then raise exception 'khong tim thay nguoi choi' using errcode = '22023'; end if;
  if t.user_id = me then raise exception 'khong the moi chinh minh' using errcode = '22023'; end if;
  if exists (select 1 from public.pvp2_party where user_id = me) then raise exception 'dang trong doi' using errcode = '22023'; end if;
  if exists (select 1 from public.pvp2_party where user_id = t.user_id) then raise exception 'nguoi do da co doi' using errcode = '22023'; end if;
  update public.pvp2_invites set status = 'cancelled', updated_at = now() where from_uid = me and status = 'pending';
  insert into public.pvp2_invites (from_uid, to_uid, from_name, to_name) values (me, t.user_id, uname, t.username) returning id into inv_id;
  return jsonb_build_object('id', inv_id, 'to_name', t.username);
end $$;

-- goi moi ~3 giay: loi moi den, loi moi minh gui, doi hien tai
create or replace function public.pvp2_social() returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); inc jsonb; outg jsonb; pty jsonb;
begin
  if me is null then return null; end if;
  update public.pvp2_invites set status = 'cancelled', updated_at = now() where status = 'pending' and created_at < now() - interval '2 minutes' and (to_uid = me or from_uid = me);
  select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'from_name', i.from_name, 'level', coalesce(l.level, 1)) order by i.created_at), '[]'::jsonb) into inc
    from public.pvp2_invites i left join public.leaderboard l on l.user_id = i.from_uid where i.to_uid = me and i.status = 'pending';
  select jsonb_build_object('id', i.id, 'to_name', i.to_name, 'status', i.status) into outg
    from public.pvp2_invites i where i.from_uid = me and i.updated_at > now() - interval '2 minutes' order by i.created_at desc limit 1;
  select jsonb_build_object('name', p.partner_name, 'searching', exists (select 1 from public.pvp2_queue q where q.user_id = p.partner_id and q.match_id is null and q.seen_at > now() - interval '8 seconds'))
    into pty from public.pvp2_party p where p.user_id = me;
  return jsonb_build_object('incoming', inc, 'outgoing', outg, 'party', pty);
end $$;

create or replace function public.pvp2_answer(p_id uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); i public.pvp2_invites;
begin
  select * into i from public.pvp2_invites where id = p_id and to_uid = me and status = 'pending' for update;
  if not found then return jsonb_build_object('ok', false); end if;
  if not p_accept then
    update public.pvp2_invites set status = 'declined', updated_at = now() where id = i.id;
    return jsonb_build_object('ok', true, 'accepted', false);
  end if;
  if exists (select 1 from public.pvp2_party where user_id in (me, i.from_uid)) then
    update public.pvp2_invites set status = 'cancelled', updated_at = now() where id = i.id;
    return jsonb_build_object('ok', false);
  end if;
  update public.pvp2_invites set status = 'accepted', updated_at = now() where id = i.id;
  update public.pvp2_invites set status = 'cancelled', updated_at = now() where status = 'pending' and (to_uid in (me, i.from_uid) or from_uid in (me, i.from_uid));
  insert into public.pvp2_party (user_id, partner_id, partner_name) values (me, i.from_uid, i.from_name), (i.from_uid, me, i.to_name);
  return jsonb_build_object('ok', true, 'accepted', true, 'name', i.from_name);
end $$;

create or replace function public.pvp2_cancel_invite() returns void
language sql security definer set search_path = public as $$
  update public.pvp2_invites set status = 'cancelled', updated_at = now() where from_uid = auth.uid() and status = 'pending';
$$;

create or replace function public.pvp2_leave_party() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.pvp2_party where user_id = auth.uid() or partner_id = auth.uid();
end $$;

revoke all on function public.pvp2_invite(text), public.pvp2_social(), public.pvp2_answer(uuid, boolean), public.pvp2_cancel_invite(), public.pvp2_leave_party() from public, anon, authenticated;
grant execute on function public.pvp2_invite(text), public.pvp2_social(), public.pvp2_answer(uuid, boolean), public.pvp2_cancel_invite(), public.pvp2_leave_party() to authenticated;
commit;
