-- Règles d'accès du lot 1, posées dans la base (row level security).
--
-- Coach   : lit tout, écrit le prescrit (athlete, bloc, seance, groupe_series, regle_progression,
--           exercice, competition). N'écrit jamais dans serie_realisee. Sur retour_seance,
--           ne peut changer que lu_le.
-- Athlète : lit sa fiche, ses blocs PUBLIÉS et ce qu'ils contiennent, ses compétitions et la
--           bibliothèque. Écrit son réalisé (serie_realisee) et ses retours (retour_seance),
--           rien d'autre.
-- Anonyme : rien.

-- ---------------------------------------------------------------------------
-- Fonctions d'aide. security definer pour ne pas repasser par les règles des tables
-- qu'elles lisent (pas de récursion, et une seule requête par vérification).
-- ---------------------------------------------------------------------------

create function public.est_coach() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.coach where user_id = (select auth.uid()));
$$;

create function public.mon_athlete_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.athlete where user_id = (select auth.uid());
$$;

create function public.bloc_publie_a_moi(p_bloc_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.bloc b
    join public.athlete a on a.id = b.athlete_id
    where b.id = p_bloc_id and b.etat = 'publie' and a.user_id = (select auth.uid())
  );
$$;

create function public.seance_publiee_a_moi(p_seance_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.seance s
    join public.bloc b on b.id = s.bloc_id
    join public.athlete a on a.id = b.athlete_id
    where s.id = p_seance_id and b.etat = 'publie' and a.user_id = (select auth.uid())
  );
$$;

create function public.groupe_publie_a_moi(p_groupe_series_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.groupe_series g
    join public.seance s on s.id = g.seance_id
    join public.bloc b on b.id = s.bloc_id
    join public.athlete a on a.id = b.athlete_id
    where g.id = p_groupe_series_id and b.etat = 'publie' and a.user_id = (select auth.uid())
  );
$$;

revoke execute on function
  public.est_coach(), public.mon_athlete_id(), public.bloc_publie_a_moi(uuid),
  public.seance_publiee_a_moi(uuid), public.groupe_publie_a_moi(uuid)
  from public, anon;
grant execute on function
  public.est_coach(), public.mon_athlete_id(), public.bloc_publie_a_moi(uuid),
  public.seance_publiee_a_moi(uuid), public.groupe_publie_a_moi(uuid)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Privilèges : rien pour anon, le reste est filtré ligne à ligne par les règles.
-- ---------------------------------------------------------------------------

revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;

alter table public.coach             enable row level security;
alter table public.athlete           enable row level security;
alter table public.bloc              enable row level security;
alter table public.seance            enable row level security;
alter table public.exercice          enable row level security;
alter table public.groupe_series     enable row level security;
alter table public.regle_progression enable row level security;
alter table public.serie_realisee    enable row level security;
alter table public.retour_seance     enable row level security;
alter table public.competition       enable row level security;

-- coach ---------------------------------------------------------------------
create policy coach_lecture on public.coach for select to authenticated
  using (user_id = (select auth.uid()) or (select public.est_coach()));
-- aucune écriture : le compte coach se pose en administration

-- athlete -------------------------------------------------------------------
create policy athlete_lecture on public.athlete for select to authenticated
  using ((select public.est_coach()) or user_id = (select auth.uid()));
create policy athlete_ecriture_coach on public.athlete for all to authenticated
  using ((select public.est_coach())) with check ((select public.est_coach()));

-- bloc : l'athlète ne voit jamais un brouillon ------------------------------
create policy bloc_lecture on public.bloc for select to authenticated
  using ((select public.est_coach())
         or (etat = 'publie' and athlete_id = (select public.mon_athlete_id())));
create policy bloc_ecriture_coach on public.bloc for all to authenticated
  using ((select public.est_coach())) with check ((select public.est_coach()));

-- seance --------------------------------------------------------------------
create policy seance_lecture on public.seance for select to authenticated
  using ((select public.est_coach()) or public.bloc_publie_a_moi(bloc_id));
create policy seance_ecriture_coach on public.seance for all to authenticated
  using ((select public.est_coach())) with check ((select public.est_coach()));

-- exercice : bibliothèque lisible par tous les comptes ----------------------
create policy exercice_lecture on public.exercice for select to authenticated
  using (true);
create policy exercice_ecriture_coach on public.exercice for all to authenticated
  using ((select public.est_coach())) with check ((select public.est_coach()));

-- groupe_series : règle 1, l'athlète n'y écrit jamais -----------------------
create policy groupe_series_lecture on public.groupe_series for select to authenticated
  using ((select public.est_coach()) or public.seance_publiee_a_moi(seance_id));
create policy groupe_series_ecriture_coach on public.groupe_series for all to authenticated
  using ((select public.est_coach())) with check ((select public.est_coach()));

-- regle_progression : outil du coach ----------------------------------------
create policy regle_progression_coach on public.regle_progression for all to authenticated
  using ((select public.est_coach())) with check ((select public.est_coach()));

-- serie_realisee : règle 1, le coach n'y écrit jamais -----------------------
create policy serie_realisee_lecture on public.serie_realisee for select to authenticated
  using ((select public.est_coach()) or public.groupe_publie_a_moi(groupe_series_id));
create policy serie_realisee_insert_athlete on public.serie_realisee for insert to authenticated
  with check (public.groupe_publie_a_moi(groupe_series_id));
create policy serie_realisee_update_athlete on public.serie_realisee for update to authenticated
  using (public.groupe_publie_a_moi(groupe_series_id))
  with check (public.groupe_publie_a_moi(groupe_series_id));
create policy serie_realisee_delete_athlete on public.serie_realisee for delete to authenticated
  using (public.groupe_publie_a_moi(groupe_series_id));

-- retour_seance -------------------------------------------------------------
create policy retour_seance_lecture on public.retour_seance for select to authenticated
  using ((select public.est_coach()) or public.seance_publiee_a_moi(seance_id));
create policy retour_seance_insert_athlete on public.retour_seance for insert to authenticated
  with check (public.seance_publiee_a_moi(seance_id));
create policy retour_seance_update_athlete on public.retour_seance for update to authenticated
  using (public.seance_publiee_a_moi(seance_id))
  with check (public.seance_publiee_a_moi(seance_id));
create policy retour_seance_update_coach on public.retour_seance for update to authenticated
  using ((select public.est_coach())) with check ((select public.est_coach()));

-- Le coach ne touche que lu_le ; l'athlète ne touche jamais lu_le.
create function public.garder_colonnes_retour() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (select auth.role()) = 'service_role' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.lu_le := null;
  elsif public.est_coach() then
    if (new.seance_id, new.rpe_seance, new.douleur, new.sommeil, new.commentaire)
       is distinct from (old.seance_id, old.rpe_seance, old.douleur, old.sommeil, old.commentaire) then
      raise exception 'Le coach ne peut que marquer un retour comme lu' using errcode = '42501';
    end if;
  else
    if new.lu_le is distinct from old.lu_le or new.seance_id <> old.seance_id then
      raise exception 'Seul le coach marque un retour comme lu' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
create trigger garder_colonnes_retour before insert or update on public.retour_seance
  for each row execute function public.garder_colonnes_retour();

-- competition ---------------------------------------------------------------
create policy competition_lecture on public.competition for select to authenticated
  using ((select public.est_coach()) or athlete_id = (select public.mon_athlete_id()));
create policy competition_ecriture_coach on public.competition for all to authenticated
  using ((select public.est_coach())) with check ((select public.est_coach()));
