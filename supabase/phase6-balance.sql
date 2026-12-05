-- ZOMJ Combat - Phase 6: chinh du lieu the tu man hinh Quan tri + cho hang loat.
-- Chay SAU phase1b-admin.sql: SQL Editor > New query > dan file nay > Run (chay lai nhieu lan van an toan).

create table if not exists public.card_balance (
  id int primary key default 1 check (id = 1),
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  constraint card_balance_size check (pg_column_size(data) < 400000)
);
insert into public.card_balance (id, data) values (1, '{}'::jsonb) on conflict (id) do nothing;
alter table public.card_balance enable row level security;
drop policy if exists "balance_read" on public.card_balance;
create policy "balance_read" on public.card_balance for select to anon, authenticated using (true);
revoke all on public.card_balance from anon, authenticated;
grant select on public.card_balance to anon, authenticated;

-- Admin ghi toan bo bang chinh du lieu (jsonb dang { "cards": { "<id>": { cost, unit:{}, skills:{}, ... } } }).
create or replace function public.admin_set_balance(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not admin' using errcode = '42501'; end if;
  update public.card_balance set data = coalesce(p, '{}'::jsonb), updated_at = now() where id = 1;
end $$;

-- Admin gui 1 lenh cho TAT CA nguoi choi (da co ho so). Tra ve so nguoi nhan.
create or replace function public.admin_send_op_all(op jsonb, note text default null) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.is_admin() then raise exception 'not admin' using errcode = '42501'; end if;
  insert into public.admin_ops (user_id, op, note) select p.user_id, op, left(note, 200) from public.profiles p;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.admin_set_balance(jsonb), public.admin_send_op_all(jsonb, text) from public, anon;
grant execute on function public.admin_set_balance(jsonb), public.admin_send_op_all(jsonb, text) to authenticated;
