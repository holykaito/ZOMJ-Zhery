-- ZOMJ Combat - Phase 1b: tai khoan admin + qua tang/dieu chinh tai khoan.
-- Chay SAU phase1.sql: SQL Editor > New query > dan file nay > Run (chay lai nhieu lan van an toan).
-- Sau do dat tai khoan cua Toan lam admin (thay ten dang nhap):
--   update public.profiles set is_admin = true where username = 'ten_cua_toan';

alter table public.profiles add column if not exists is_admin boolean not null default false;

-- Hop thu lenh admin: admin gui, nguoi choi nhan va ap dung vao du lieu cua minh khi dang nhap.
create table if not exists public.admin_ops (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  op jsonb not null,
  note text,
  created_at timestamptz not null default now(),
  applied_at timestamptz,
  constraint admin_ops_size check (pg_column_size(op) < 2000)
);
create index if not exists admin_ops_pending on public.admin_ops (user_id) where applied_at is null;
alter table public.admin_ops enable row level security;
drop policy if exists "ops_select_own" on public.admin_ops;
drop policy if exists "ops_claim_own" on public.admin_ops;
create policy "ops_select_own" on public.admin_ops for select to authenticated using (user_id = (select auth.uid()));
create policy "ops_claim_own" on public.admin_ops for update to authenticated
  using (user_id = (select auth.uid()) and applied_at is null) with check (user_id = (select auth.uid()));
revoke all on public.admin_ops from anon, authenticated;
grant select on public.admin_ops to authenticated;
grant update (applied_at) on public.admin_ops to authenticated;

create or replace function public.is_admin() returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from public.profiles where user_id = auth.uid()), false)
$$;

-- Admin gui 1 lenh cho 1 tai khoan (hoac chinh minh).
create or replace function public.admin_send_op(target uuid, op jsonb, note text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not admin' using errcode = '42501'; end if;
  insert into public.admin_ops (user_id, op, note) values (target, op, left(note, 200));
end $$;

-- Admin tim tai khoan theo ten (de trong = moi nhat).
create or replace function public.admin_list_users(q text default '')
returns table (user_id uuid, username text, is_admin boolean, gold bigint, saved_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not admin' using errcode = '42501'; end if;
  return query
    select p.user_id, p.username, p.is_admin, coalesce((s.data ->> 'gold')::bigint, 0), s.updated_at
    from public.profiles p left join public.saves s on s.user_id = p.user_id
    where q = '' or p.username ilike replace(replace(q, '%', ''), '_', '\_') || '%'
    order by s.updated_at desc nulls last limit 30;
end $$;

revoke all on function public.is_admin(), public.admin_send_op(uuid, jsonb, text), public.admin_list_users(text) from public, anon;
grant execute on function public.is_admin(), public.admin_send_op(uuid, jsonb, text), public.admin_list_users(text) to authenticated;
