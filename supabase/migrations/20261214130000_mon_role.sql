-- Rôle du compte connecté, pour l'aiguillage des écrans. Les droits eux-mêmes restent
-- portés par les règles d'accès : ce rôle ne sert qu'à choisir quelle interface montrer.
create function public.mon_role() returns text
language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from public.coach   where user_id = (select auth.uid())) then 'coach'
    when exists (select 1 from public.athlete where user_id = (select auth.uid())) then 'athlete'
  end;
$$;

revoke execute on function public.mon_role() from public, anon;
grant execute on function public.mon_role() to authenticated;
