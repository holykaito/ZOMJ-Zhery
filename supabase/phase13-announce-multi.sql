-- Multiple active announcements: add without deactivating others; turn off one by id.
create or replace function public.admin_announce_add(p_body text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not admin' using errcode = '42501'; end if;
  if length(trim(coalesce(p_body, ''))) > 0 then insert into public.announcements (body) values (p_body); end if;
end $$;
create or replace function public.admin_announce_off(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'not admin' using errcode = '42501'; end if;
  update public.announcements set active = false where id = p_id;
end $$;
revoke all on function public.admin_announce_add(text), public.admin_announce_off(bigint) from public, anon;
grant execute on function public.admin_announce_add(text), public.admin_announce_off(bigint) to authenticated;
