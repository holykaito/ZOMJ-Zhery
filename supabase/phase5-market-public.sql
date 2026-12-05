-- ZOMJ Combat - Phase 5: Hoi cho cho the hien TAT CA keo xin hom nay (ke ca da du the va keo cua minh).
-- Chay sau phase4-social.sql: SQL Editor > New query > dan toan bo file nay > Run (chay lai nhieu lan van an toan).
drop function if exists public.market_open_requests();
create or replace function public.market_open_requests()
returns table (id bigint, requester uuid, name text, avatar text, card text, rarity text, qty integer, got integer, gold integer, mine boolean)
language sql stable security definer set search_path = public as $$
  select r.id, r.requester, coalesce(l.name, p.username, 'nguoi choi'), l.avatar, r.card, r.rarity, r.qty, r.got, public.market_rarity_gold(r.rarity), (r.requester = auth.uid())
  from public.market_requests r left join public.leaderboard l on l.user_id = r.requester left join public.profiles p on p.user_id = r.requester
  where r.day = ((now() at time zone 'Asia/Ho_Chi_Minh')::date)
  order by (r.got >= r.qty), r.created_at desc limit 150
$$;
revoke all on function public.market_open_requests() from public, anon;
grant execute on function public.market_open_requests() to authenticated;
