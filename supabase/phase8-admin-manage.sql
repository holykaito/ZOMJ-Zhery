-- ZOMJ Combat - Phase 8: Quan tri xem tat ca nguoi choi, xoa tai khoan, xoa du lieu tai khoan.
-- Chay SAU phase1..phase7: SQL Editor > New query > dan toan bo file nay > Run (chay lai nhieu lan van an toan).
-- (Gui canh bao gian lan dung lai admin_send_op co san, khong can them gi.)

-- Danh sach nguoi choi: moi nhat truoc, toi da 1000; q de trong = tat ca.
drop function if exists public.admin_list_users(text);
create or replace function public.admin_list_users(q text default '')
returns table (user_id uuid, username text, is_admin boolean, gold bigint, saved_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not admin' using errcode = '42501'; end if;
  return query
    select p.user_id, p.username, p.is_admin, coalesce((s.data ->> 'gold')::bigint, 0), s.updated_at
    from public.profiles p left join public.saves s on s.user_id = p.user_id
    where q = '' or p.username ilike replace(replace(q, '%', ''), '_', '\_') || '%'
    order by s.updated_at desc nulls last, p.created_at desc limit 1000;
end $$;

-- Xoa han tai khoan (dang nhap, ho so, du lieu choi, xep hang, tran dau...). Khong xoa duoc minh hoac admin khac.
create or replace function public.admin_delete_account(target uuid) returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if not public.is_admin() then raise exception 'not admin' using errcode = '42501'; end if;
  if target = auth.uid() then raise exception 'khong xoa duoc chinh minh'; end if;
  if exists (select 1 from public.profiles where user_id = target and is_admin) then raise exception 'khong xoa duoc admin khac'; end if;
  delete from auth.users where id = target;
end $$;

-- Xoa du lieu choi nhung giu tai khoan: lan toi nguoi do mo game, du lieu tro ve ban dau.
create or replace function public.admin_reset_data(target uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not admin' using errcode = '42501'; end if;
  if exists (select 1 from public.profiles where user_id = target and is_admin) and target <> auth.uid() then raise exception 'khong xoa duoc admin khac'; end if;
  delete from public.saves where user_id = target;
  delete from public.leaderboard where user_id = target;
  delete from public.barrier_defense where user_id = target;
  delete from public.matches where user_id = target;
  delete from public.market_requests where requester = target;
  delete from public.market_gifts where donor = target or requester = target;
  delete from public.defense_hits where defender = target or attacker = target;
  delete from public.blessings where user_id = target;
  delete from public.pvp_queue where user_id = target;
  delete from public.admin_ops where user_id = target;
  insert into public.admin_ops (user_id, op, note) values (target, '{"t":"reset"}'::jsonb, 'Du lieu tai khoan da bi quan tri vien dat lai');
end $$;

revoke all on function public.admin_list_users(text), public.admin_delete_account(uuid), public.admin_reset_data(uuid) from public, anon;
grant execute on function public.admin_list_users(text), public.admin_delete_account(uuid), public.admin_reset_data(uuid) to authenticated;
