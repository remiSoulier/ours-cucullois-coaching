-- Lot 2 : construire vite.
--
-- 1. Table template (écart au modèle validé le 2026-12-15) : un bloc type, sans athlète ni dates,
--    dont le contenu (séances, groupes, incréments) est stocké en JSON. Les cibles en kg y sont
--    déjà vidées (passées en « libre ») : l'app ne propose jamais de charge.
-- 2. Fonction ecrire_seances : écrit la prescription de plusieurs séances et leurs règles de
--    progression dans une seule transaction (génération des semaines 2 à n, duplication).
--
-- Additif : aucune colonne supprimée ni renommée, remplacer_prescription reste en place.

create table public.template (
  id           uuid primary key default gen_random_uuid(),
  nom          text not null check (btrim(nom) <> ''),
  type         text,
  objectif     text,
  nb_semaines  integer not null check (nb_semaines between 1 and 52),
  nb_seances   integer not null check (nb_seances between 1 and 14),
  -- { "seances": [ { "semaine", "numero", "nom", "groupes": [ { "exercice_id", "ordre", "nb_series",
  --   "reps", "cible_type", "cible_valeur", "consigne", "regles": [ { "semaine", "increment" } ] } ] } ] }
  -- coalesce : une contrainte qui vaut NULL est acceptée par Postgres, on la force à false.
  contenu      jsonb not null constraint contenu_a_des_seances
                 check (coalesce(jsonb_typeof(contenu -> 'seances') = 'array', false)),
  cree_le      timestamptz not null default now()
);

alter table public.template enable row level security;

-- Outil du coach : l'athlète ne voit aucun template.
create policy template_coach on public.template for all to authenticated
  using ((select public.est_coach())) with check ((select public.est_coach()));

-- ---------------------------------------------------------------------------

-- p_seances : [ { "seance_id", "nom", "groupes": [ { ...groupe_series, "regles": [ { "semaine", "increment" } ] } ] } ]
-- Tout ou rien : une séance déjà commencée par l'athlète fait échouer l'ensemble.
-- Droits de l'appelant (security invoker) : les règles d'accès s'appliquent telles quelles.
create function public.ecrire_seances(p_seances jsonb)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  s jsonb;
  g jsonb;
  v_seance uuid;
  v_groupe uuid;
begin
  if not public.est_coach() then
    raise exception 'Seul le coach écrit la prescription' using errcode = '42501';
  end if;

  for s in select * from jsonb_array_elements(coalesce(p_seances, '[]'::jsonb)) loop
    v_seance := (s ->> 'seance_id')::uuid;

    update public.seance set nom = nullif(btrim(s ->> 'nom'), '') where id = v_seance;
    if not found then
      raise exception 'Séance introuvable' using errcode = 'P0002';
    end if;

    if exists (
      select 1 from public.serie_realisee r
      join public.groupe_series gs on gs.id = r.groupe_series_id
      where gs.seance_id = v_seance
    ) then
      raise exception 'L''athlète a déjà saisi des séries dans cette séance' using errcode = '23514';
    end if;

    -- Les règles de progression partent avec leurs groupes (on delete cascade).
    delete from public.groupe_series where seance_id = v_seance;

    for g in select * from jsonb_array_elements(coalesce(s -> 'groupes', '[]'::jsonb)) loop
      insert into public.groupe_series (seance_id, exercice_id, ordre, nb_series, reps, cible_type, cible_valeur, consigne)
      values (v_seance,
              (g ->> 'exercice_id')::uuid,
              (g ->> 'ordre')::integer,
              (g ->> 'nb_series')::integer,
              (g ->> 'reps')::integer,
              g ->> 'cible_type',
              (g ->> 'cible_valeur')::numeric,
              nullif(btrim(g ->> 'consigne'), ''))
      returning id into v_groupe;

      insert into public.regle_progression (groupe_series_id, semaine, increment)
      select v_groupe, (r ->> 'semaine')::integer, (r ->> 'increment')::numeric
      from jsonb_array_elements(coalesce(g -> 'regles', '[]'::jsonb)) as r;
    end loop;
  end loop;
end $$;

revoke all on function public.ecrire_seances(jsonb) from public, anon;
grant execute on function public.ecrire_seances(jsonb) to authenticated;
