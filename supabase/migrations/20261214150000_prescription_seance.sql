-- Étape 5 : le coach écrit la prescription d'une séance d'un seul coup.
--
-- Remplacer les groupes d'une séance demande un DELETE puis un INSERT ; par l'API, ce seraient
-- deux requêtes, et un échec entre les deux laisserait la séance vide. Cette fonction fait les
-- deux dans une seule transaction. Elle s'exécute avec les droits de l'appelant (security invoker) :
-- les règles d'accès de groupe_series et seance s'appliquent telles quelles.
-- Pas de nouvelle table ni de nouvelle colonne.

create function public.remplacer_prescription(p_seance uuid, p_nom text, p_groupes jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if not public.est_coach() then
    raise exception 'Seul le coach écrit la prescription' using errcode = '42501';
  end if;

  update public.seance set nom = nullif(btrim(p_nom), '') where id = p_seance;
  if not found then
    raise exception 'Séance introuvable' using errcode = 'P0002';
  end if;

  -- Une séance déjà commencée garde sa prescription : le réalisé s'y rattache.
  if exists (
    select 1 from public.serie_realisee s
    join public.groupe_series g on g.id = s.groupe_series_id
    where g.seance_id = p_seance
  ) then
    raise exception 'L''athlète a déjà saisi des séries dans cette séance' using errcode = '23514';
  end if;

  delete from public.groupe_series where seance_id = p_seance;

  insert into public.groupe_series (seance_id, exercice_id, ordre, nb_series, reps, cible_type, cible_valeur, consigne)
  select p_seance,
         (g ->> 'exercice_id')::uuid,
         (g ->> 'ordre')::integer,
         (g ->> 'nb_series')::integer,
         (g ->> 'reps')::integer,
         g ->> 'cible_type',
         (g ->> 'cible_valeur')::numeric,
         nullif(btrim(g ->> 'consigne'), '')
  from jsonb_array_elements(coalesce(p_groupes, '[]'::jsonb)) as g;
end $$;

revoke all on function public.remplacer_prescription(uuid, text, jsonb) from public, anon;
grant execute on function public.remplacer_prescription(uuid, text, jsonb) to authenticated;
