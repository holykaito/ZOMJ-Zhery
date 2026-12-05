-- ZOMJ Combat - Phase 1d: doi hinh thu cua nguoi choi that cho Pha ket gioi.
-- Chay sau cac file truoc: SQL Editor > New query > dan file nay > Run (chay lai nhieu lan van an toan).

create table if not exists public.barrier_defense (
  user_id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  points integer not null default 1000,
  level integer not null default 1,
  deck text[] not null,
  updated_at timestamptz not null default now(),
  constraint bd_deck check (cardinality(deck) = 10),
  constraint bd_level check (level between 1 and 20),
  constraint bd_points check (points between 0 and 100000)
);
alter table public.barrier_defense enable row level security;
drop policy if exists "bd_read" on public.barrier_defense;
drop policy if exists "bd_insert_own" on public.barrier_defense;
drop policy if exists "bd_update_own" on public.barrier_defense;
create policy "bd_read" on public.barrier_defense for select to authenticated using (true);
create policy "bd_insert_own" on public.barrier_defense for insert to authenticated with check (user_id = (select auth.uid()));
create policy "bd_update_own" on public.barrier_defense for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.barrier_defense from anon, authenticated;
grant select, insert, update on public.barrier_defense to authenticated;

create or replace function public.barrier_opponents(my_points integer, n integer default 2)
returns setof public.barrier_defense
language sql stable as $$
  select * from public.barrier_defense
  where user_id <> (select auth.uid()) and updated_at > now() - interval '30 days'
  order by abs(points - my_points) + random() * 150 limit least(greatest(n, 1), 5)
$$;
revoke all on function public.barrier_opponents(integer, integer) from public, anon;
grant execute on function public.barrier_opponents(integer, integer) to authenticated;
