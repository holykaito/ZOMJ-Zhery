-- Run after phase10-admin-card-tiers.sql. Safe to run again.
begin;

create table if not exists public.game_settings (
  id boolean primary key default true check (id),
  maintenance boolean not null default false
);
insert into public.game_settings (id) values (true) on conflict do nothing;
alter table public.game_settings enable row level security;
revoke all on public.game_settings from public, anon, authenticated;

create table if not exists public.player_presence (
  user_id uuid primary key references auth.users(id) on delete cascade,
  seen_at timestamptz not null
);
alter table public.player_presence enable row level security;
revoke all on public.player_presence from public, anon, authenticated;

create or replace function public.game_status() returns jsonb
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is not null then
    insert into public.player_presence as p (user_id, seen_at)
      select u.id, now() from auth.users u
      where u.id = me and not exists (
        select 1 from public.player_presence recent
        where recent.user_id = me and recent.seen_at > now() - interval '30 seconds'
      )
      on conflict (user_id) do update set seen_at = excluded.seen_at
        where p.seen_at <= excluded.seen_at - interval '30 seconds';
  end if;
  return jsonb_build_object(
    'maintenance', coalesce((select s.maintenance from public.game_settings s where s.id), false),
    'is_admin', public.is_admin()
  );
end $$;

create or replace function public.admin_set_maintenance(enabled boolean) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not admin' using errcode = '42501'; end if;
  insert into public.game_settings (id, maintenance) values (true, enabled)
    on conflict (id) do update set maintenance = excluded.maintenance;
  return enabled;
end $$;

create or replace function public.admin_player_presence(targets uuid[]) returns uuid[]
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not admin' using errcode = '42501'; end if;
  return array(
    select p.user_id from public.player_presence p
    where p.user_id = any(targets) and p.seen_at >= now() - interval '75 seconds'
  );
end $$;

drop function if exists public.admin_user_matches(uuid);
create function public.admin_user_matches(target uuid)
returns table (created_at timestamptz, mode text, result text, secs integer, deck text[], opp_deck text[])
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not admin' using errcode = '42501'; end if;
  return query select m.created_at, m.mode, m.result, m.secs, m.deck, m.opp_deck
  from public.matches m
  where m.user_id = target and m.created_at > now() - interval '3 days'
  order by m.created_at desc, m.id desc limit 500;
end $$;

revoke all on function public.game_status(), public.admin_set_maintenance(boolean),
  public.admin_player_presence(uuid[]), public.admin_user_matches(uuid) from public, anon, authenticated;
grant execute on function public.game_status() to anon, authenticated;
grant execute on function public.admin_set_maintenance(boolean), public.admin_player_presence(uuid[]),
  public.admin_user_matches(uuid) to authenticated;

commit;
