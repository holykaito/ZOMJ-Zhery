-- ZOMJ Combat - Phase 8 (DUY NHAT 1 FILE can chay cho phan quan ly nguoi choi): xem tat ca nguoi choi, xoa du lieu, xoa tai khoan.
-- Chay sau phase1b-admin.sql: SQL Editor > New query > dan file nay > Run (chay lai nhieu lan van an toan).
-- Moi ham deu kiem tra is_admin() o phia server; khong the xoa chinh minh hoac tai khoan admin khac.

create or replace function public.admin_list_all(q text default '', lim integer default 100, off integer default 0)
returns table (user_id uuid, username text, is_admin boolean, gold bigint, saved_at timestamptz, created_at timestamptz, total bigint)
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not admin' using errcode = '42501'; end if;
  return query
    select p.user_id, p.username, p.is_admin, coalesce((s.data ->> 'gold')::bigint, 0), s.updated_at, u.created_at, count(*) over ()
    from public.profiles p
    left join public.saves s on s.user_id = p.user_id
    left join auth.users u on u.id = p.user_id
    where q = '' or p.username ilike '%' || replace(replace(q, '%', ''), '_', '\_') || '%'
    order by coalesce(s.updated_at, u.created_at) desc nulls last
    limit least(greatest(lim, 1), 200) offset greatest(off, 0);
end $$;

-- Xoa du lieu choi (giu tai khoan). Nguoi choi nhan lenh "wipe" khi mo game va quay ve tai khoan moi.
create or replace function public.admin_wipe_user(target uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not admin' using errcode = '42501'; end if;
  if target = auth.uid() then raise exception 'cannot wipe yourself' using errcode = '42501'; end if;
  if exists (select 1 from public.profiles where user_id = target and is_admin) then raise exception 'target is admin' using errcode = '42501'; end if;
  delete from public.saves where user_id = target;
  delete from public.admin_ops where user_id = target;
  begin delete from public.matches where user_id = target; exception when undefined_table then null; end;
  begin delete from public.barrier_defense where user_id = target; exception when undefined_table then null; end;
  begin delete from public.leaderboard where user_id = target; exception when undefined_table then null; end;
  begin delete from public.market_listings where seller = target; exception when undefined_table then null; end;
  begin delete from public.blessings where user_id = target; exception when undefined_table then null; end;
  begin delete from public.market_requests where requester = target; exception when undefined_table then null; end;
  begin delete from public.market_gifts where donor = target or requester = target; exception when undefined_table then null; end;
  begin delete from public.defense_hits where defender = target or attacker = target; exception when undefined_table then null; end;
  begin delete from public.pvp_queue where user_id = target; exception when undefined_table then null; end;
  insert into public.admin_ops (user_id, op, note) values (target, '{"t":"wipe"}'::jsonb, 'Dữ liệu tài khoản đã bị admin xóa');
end $$;

-- Xoa han tai khoan (cac bang con xoa theo nho ON DELETE CASCADE).
create or replace function public.admin_delete_user(target uuid) returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if not public.is_admin() then raise exception 'not admin' using errcode = '42501'; end if;
  if target = auth.uid() then raise exception 'cannot delete yourself' using errcode = '42501'; end if;
  if exists (select 1 from public.profiles where user_id = target and is_admin) then raise exception 'target is admin' using errcode = '42501'; end if;
  delete from auth.users where id = target;
end $$;

revoke all on function public.admin_list_all(text, integer, integer), public.admin_wipe_user(uuid), public.admin_delete_user(uuid) from public, anon;
grant execute on function public.admin_list_all(text, integer, integer), public.admin_wipe_user(uuid), public.admin_delete_user(uuid) to authenticated;
