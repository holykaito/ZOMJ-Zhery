-- Run after phase9-admin-v114.sql. Safe to run again.
create or replace function public.admin_card_tiers() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  since_time timestamptz := greatest(
    now() - interval '30 days',
    (select b.updated_at from public.card_balance b where b.id = 1)
  );
  payload jsonb;
begin
  if not public.is_admin() then raise exception 'not admin' using errcode = '42501'; end if;

  with pve as (
    select split_part(m.mode, '|', 1) as mode,
      case when split_part(m.mode, '|', 1) = 'explore' then split_part(m.mode, '|', 2)
        else coalesce((floor((parts.value)[1]::numeric / 100)::text || '|' || (parts.value)[2]), '')
      end as difficulty,
      m.user_id, m.deck, m.result,
      case m.result when 'win' then 1 when 'draw' then 0.5 else 0 end as points
    from public.matches m
    -- Read the suffix so names containing a pipe do not affect the bucket.
    cross join lateral (select regexp_match(m.mode, '[|]([0-9]+)[|](real|bot)$') as value) parts
    where m.created_at >= since_time and split_part(m.mode, '|', 1) in ('explore', 'barrier')
  ), sides as (
    select p.mode, p.user_id, p.deck, array[]::text[] as mirror, p.result,
      p.points - avg(p.points) over (partition by p.mode, p.difficulty) as delta
    from pve p
    union all
    select 'pvp', s.user_id, s.deck, s.mirror,
      case when m.r0 = -1 then 'draw' when m.r0 = s.side then 'win' else 'lose' end,
      case when m.r0 = -1 then 0 when m.r0 = s.side then 0.5 else -0.5 end
    from public.pvp_matches m
    cross join lateral (values (0, m.p0, m.deck0, m.deck1), (1, m.p1, m.deck1, m.deck0))
      as s(side, user_id, deck, mirror)
    where m.created_at >= since_time and m.settled and m.r0 = m.r1 and m.r0 in (-1, 0, 1)
  ), deck_counts as (
    select s.mode, count(*) as decks from sides s group by s.mode
  ), appearances as (
    select s.mode, s.user_id, c.card_id, s.result, s.delta,
      array_position(s.mirror, c.card_id) is null as scored
    from sides s
    cross join lateral (select distinct card_id from unnest(s.deck) as d(card_id) where card_id is not null) c
  ), cards as (
    select a.card_id, a.mode, count(*) as appearances,
      count(*) filter (where a.scored and a.result = 'win') as wins,
      count(*) filter (where a.scored and a.result = 'draw') as draws,
      count(*) filter (where a.scored and a.result = 'lose') as losses,
      count(distinct a.user_id) filter (where a.scored) as players,
      coalesce(sum(a.delta) filter (where a.scored), 0) as delta
    from appearances a group by a.card_id, a.mode
  )
  select jsonb_build_object(
    'since', since_time,
    'decks', coalesce((select jsonb_object_agg(d.mode, d.decks) from deck_counts d), '{}'::jsonb),
    'cards', coalesce((select jsonb_agg(to_jsonb(c)) from cards c), '[]'::jsonb)
  ) into payload;
  return payload;
end $$;

revoke all on function public.admin_card_tiers() from public, anon;
grant execute on function public.admin_card_tiers() to authenticated;
