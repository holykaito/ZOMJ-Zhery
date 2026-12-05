-- ZOMJ Combat - Phase 1: tai khoan + luu tien trinh len mang.
-- Cach dung: Supabase > SQL Editor > New query > dan toan bo file nay > Run.
-- Chay lai nhieu lan van an toan.

-- 1) Ho so nguoi choi (ten hien thi). Chi doc duoc, ten do trigger ghi tu luc dang ky.
create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text,
  created_at timestamptz not null default now()
);
create unique index if not exists profiles_username_key on public.profiles (lower(username)) where username is not null;
alter table public.profiles enable row level security;
drop policy if exists "profiles_read" on public.profiles;
create policy "profiles_read" on public.profiles for select to authenticated using (true);
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;

-- 2) Du lieu choi: mot dong cho moi nguoi (bo suu tap, bo bai, ruong, vang, tien trinh...).
create table if not exists public.saves (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null,
  rev integer not null default 1,
  updated_at timestamptz not null default now(),
  constraint saves_size check (pg_column_size(data) < 400000)
);
alter table public.saves enable row level security;
drop policy if exists "saves_select_own" on public.saves;
drop policy if exists "saves_insert_own" on public.saves;
drop policy if exists "saves_update_own" on public.saves;
create policy "saves_select_own" on public.saves for select to authenticated using (user_id = (select auth.uid()));
create policy "saves_insert_own" on public.saves for insert to authenticated with check (user_id = (select auth.uid()));
create policy "saves_update_own" on public.saves for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.saves from anon, authenticated;
grant select, insert, update on public.saves to authenticated;

create or replace function public.saves_touch() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
drop trigger if exists saves_touch on public.saves;
create trigger saves_touch before update on public.saves for each row execute function public.saves_touch();

-- 3) Tu tao / cap nhat ho so khi dang ky hoac nang cap khach thanh tai khoan.
create or replace function public.handle_user_profile() returns trigger
language plpgsql security definer set search_path = public as $$
declare uname text := nullif(lower(new.raw_user_meta_data ->> 'username'), '');
begin
  begin
    insert into public.profiles (user_id, username) values (new.id, uname)
    on conflict (user_id) do update set username = coalesce(excluded.username, public.profiles.username);
  exception when unique_violation then
    -- ten da co nguoi dung: dang ky thi bao loi ro rang, dang nhap thi khong duoc chan
    if tg_op = 'INSERT' then raise exception 'Ten dang nhap da co nguoi dung'; end if;
  end;
  return new;
end $$;
revoke all on function public.handle_user_profile() from public, anon, authenticated;
drop trigger if exists on_auth_user_profile on auth.users;
create trigger on_auth_user_profile after insert or update of raw_user_meta_data on auth.users
  for each row execute function public.handle_user_profile();
