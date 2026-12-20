-- Lot 2, étape 2 : écran Bibliothèque d'exercices. Un index et deux fonctions, ni table ni colonne.

-- « Squat Tempo » et « squat tempo » sont la même variante : l'unicité ignore la casse.
create unique index exercice_nom_unique_casse on public.exercice (lower(nom));

-- Nombre de blocs où chaque exercice est posé (colonne « Usage »). Compté en base : la liste
-- brute des groupes dépasserait vite la limite de lignes d'une requête de l'API.
create function public.usage_exercices()
returns table (exercice_id uuid, nb_blocs bigint)
language sql
stable
security invoker
set search_path = ''
as $$
  select g.exercice_id, count(distinct s.bloc_id)
  from public.groupe_series g
  join public.seance s on s.id = g.seance_id
  group by g.exercice_id
$$;

revoke all on function public.usage_exercices() from public, anon;
grant execute on function public.usage_exercices() to authenticated;

-- Modifie une variante. La consigne par défaut se recopie quand l'exercice est posé dans une
-- séance : les séances qui l'affichaient gardent donc l'ancienne, figée dans groupe_series,
-- au lieu de changer après coup. Tout dans une transaction.
create function public.modifier_exercice(p_id uuid, p_nom text, p_mouvement text, p_consigne text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_ancienne text;
  v_nouvelle text := nullif(btrim(p_consigne), '');
begin
  if not public.est_coach() then
    raise exception 'Seul le coach modifie la bibliothèque' using errcode = '42501';
  end if;

  select consigne_defaut into v_ancienne from public.exercice where id = p_id for update;
  if not found then
    raise exception 'Exercice introuvable' using errcode = 'P0002';
  end if;

  if v_ancienne is not null and v_ancienne is distinct from v_nouvelle then
    update public.groupe_series set consigne = v_ancienne
    where exercice_id = p_id and consigne is null;
  end if;

  update public.exercice
  set nom = btrim(p_nom), mouvement_parent = p_mouvement, consigne_defaut = v_nouvelle
  where id = p_id;
end $$;

revoke all on function public.modifier_exercice(uuid, text, text, text) from public, anon;
grant execute on function public.modifier_exercice(uuid, text, text, text) to authenticated;
