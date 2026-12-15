-- Lot 1 : le bloc vit dans l'app.
-- Prescrit (bloc, seance, groupe_series) et réalisé (serie_realisee, retour_seance)
-- sont des tables distinctes. Les règles d'accès sont dans la migration suivante.
-- Toutes les migrations sont additives : on ne supprime ni ne renomme jamais une colonne.

-- ---------------------------------------------------------------------------
-- Personnes
-- ---------------------------------------------------------------------------

-- Ajout au modèle validé le 2026-12-14 : identifie le compte coach pour les règles d'accès.
create table public.coach (
  id       uuid primary key default gen_random_uuid(),
  user_id  uuid not null unique references auth.users (id) on delete cascade,
  nom      text not null,
  cree_le  timestamptz not null default now()
);

create table public.athlete (
  id              uuid primary key default gen_random_uuid(),
  nom             text not null,
  categorie       text,
  poids_de_corps  numeric(5, 2) check (poids_de_corps > 0),
  -- null tant que l'athlète n'a pas encore reçu son accès
  user_id         uuid unique references auth.users (id) on delete set null,
  cree_le         timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Prescrit
-- ---------------------------------------------------------------------------

create table public.bloc (
  id           uuid primary key default gen_random_uuid(),
  athlete_id   uuid not null references public.athlete (id) on delete cascade,
  nom          text not null,
  type         text,
  objectif     text,
  date_debut   date not null,
  date_fin     date,
  nb_semaines  integer not null check (nb_semaines between 1 and 52),
  nb_seances   integer not null check (nb_seances between 1 and 14),
  etat         text not null default 'brouillon' check (etat in ('brouillon', 'publie')),
  cree_le      timestamptz not null default now(),
  check (date_fin is null or date_fin >= date_debut)
);
create index bloc_athlete_id_idx on public.bloc (athlete_id);

create table public.seance (
  id             uuid primary key default gen_random_uuid(),
  bloc_id        uuid not null references public.bloc (id) on delete cascade,
  semaine        integer not null check (semaine >= 1),
  numero         integer not null check (numero >= 1),
  nom            text,
  -- posée par la base à la première série saisie ou au retour, jamais à la main
  date_realisee  date,
  cree_le        timestamptz not null default now(),
  unique (bloc_id, semaine, numero)
);

-- Bibliothèque partagée par tous les blocs. Sert à retrouver un nom et sa consigne, rien d'autre.
create table public.exercice (
  id                uuid primary key default gen_random_uuid(),
  nom               text not null unique,
  mouvement_parent  text not null check (mouvement_parent in ('squat', 'bench', 'deadlift', 'accessoire')),
  consigne_defaut   text,
  cree_le           timestamptz not null default now()
);

-- Le pivot : porte la prescription et engendre les lignes de saisie (une par série).
create table public.groupe_series (
  id            uuid primary key default gen_random_uuid(),
  seance_id     uuid not null references public.seance (id) on delete cascade,
  exercice_id   uuid not null references public.exercice (id) on delete restrict,
  ordre         integer not null check (ordre >= 1),
  nb_series     integer not null check (nb_series between 1 and 20),
  reps          integer not null check (reps between 1 and 100),
  cible_type    text not null check (cible_type in ('rpe', 'kg', 'pourcentage_max', 'backoff', 'par_haltere', 'libre')),
  -- rpe : 1 à 10 · kg et par_haltere : kg · pourcentage_max : % du max · backoff : % signé (-10 = -10 %)
  cible_valeur  numeric(6, 2),
  consigne      text,
  cree_le       timestamptz not null default now(),
  unique (seance_id, ordre) deferrable initially deferred,
  -- coalesce : une contrainte qui vaut NULL est acceptée par Postgres, on la force à false.
  constraint cible_valeur_coherente check (coalesce(
    case cible_type
      when 'libre'           then cible_valeur is null
      when 'rpe'             then cible_valeur between 1 and 10
      when 'kg'              then cible_valeur > 0
      when 'par_haltere'     then cible_valeur > 0
      when 'pourcentage_max' then cible_valeur > 0 and cible_valeur <= 150
      when 'backoff'         then cible_valeur > -100 and cible_valeur < 100 and cible_valeur <> 0
    end, false)
  )
);
create index groupe_series_exercice_id_idx on public.groupe_series (exercice_id);

-- Créée dès ce lot pour accueillir la génération des semaines, non exploitée.
create table public.regle_progression (
  id                uuid primary key default gen_random_uuid(),
  groupe_series_id  uuid not null references public.groupe_series (id) on delete cascade,
  semaine           integer not null check (semaine >= 1),
  increment         numeric(6, 2) not null,
  cree_le           timestamptz not null default now(),
  unique (groupe_series_id, semaine)
);

-- ---------------------------------------------------------------------------
-- Réalisé
-- ---------------------------------------------------------------------------

create table public.serie_realisee (
  id                uuid primary key default gen_random_uuid(),
  -- restrict : effacer une prescription ne doit jamais effacer ce que l'athlète a fait
  groupe_series_id  uuid not null references public.groupe_series (id) on delete restrict,
  index_serie       integer not null check (index_serie >= 1),
  reps              integer check (reps >= 0),
  charge            numeric(6, 2) check (charge >= 0),
  rpe               numeric(3, 1) check (rpe between 1 and 10),
  note              text,
  -- clé de l'objet dans R2, jamais une URL publique ; null = pas de vidéo
  video_url         text,
  cree_le           timestamptz not null default now(),
  modifie_le        timestamptz not null default now(),
  -- une ligne, donc une vidéo au plus, par série
  unique (groupe_series_id, index_serie)
);

create table public.retour_seance (
  id           uuid primary key default gen_random_uuid(),
  seance_id    uuid not null unique references public.seance (id) on delete restrict,
  rpe_seance   numeric(3, 1) check (rpe_seance between 1 and 10),
  douleur      text,               -- null = pas de gêne signalée
  sommeil      integer check (sommeil between 1 and 5),   -- « sommeil et forme »
  commentaire  text,
  -- Ajout au modèle validé le 2026-12-14 : seule colonne que le coach écrit ici.
  lu_le        timestamptz,
  cree_le      timestamptz not null default now(),
  modifie_le   timestamptz not null default now()
);

create table public.competition (
  id             uuid primary key default gen_random_uuid(),
  athlete_id     uuid not null references public.athlete (id) on delete cascade,
  date           date not null,
  categorie      text,
  squat          numeric(6, 2),
  bench          numeric(6, 2),
  deadlift       numeric(6, 2),
  total          numeric(6, 2),
  bloc_prepa_id  uuid references public.bloc (id) on delete set null,
  cree_le        timestamptz not null default now()
);
create index competition_athlete_id_idx on public.competition (athlete_id);
create index competition_bloc_prepa_id_idx on public.competition (bloc_prepa_id);

-- ---------------------------------------------------------------------------
-- Cohérence prescrit / réalisé
-- ---------------------------------------------------------------------------

-- Une séance reste dans le cadre de son bloc.
create function public.verifier_seance_dans_bloc() returns trigger
language plpgsql set search_path = '' as $$
declare b public.bloc;
begin
  select * into b from public.bloc where id = new.bloc_id;
  if new.semaine > b.nb_semaines or new.numero > b.nb_seances then
    raise exception 'Séance S%-%: hors du cadre du bloc (% semaines × % séances)',
      new.semaine, new.numero, b.nb_semaines, b.nb_seances using errcode = '23514';
  end if;
  return new;
end $$;
create trigger seance_dans_bloc before insert or update of bloc_id, semaine, numero
  on public.seance for each row execute function public.verifier_seance_dans_bloc();

create function public.verifier_cadre_bloc() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.seance s where s.bloc_id = new.id
             and (s.semaine > new.nb_semaines or s.numero > new.nb_seances)) then
    raise exception 'Des séances existent hors du nouveau cadre du bloc' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger cadre_bloc before update of nb_semaines, nb_seances
  on public.bloc for each row execute function public.verifier_cadre_bloc();

-- Règle 3 : autant de lignes de saisie que de séries prescrites, ni plus ni moins.
create function public.verifier_serie_dans_groupe() returns trigger
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  select nb_series into n from public.groupe_series where id = new.groupe_series_id;
  if new.index_serie > n then
    raise exception 'Série % : le groupe n''en prescrit que %', new.index_serie, n using errcode = '23514';
  end if;
  return new;
end $$;
create trigger serie_dans_groupe before insert or update of groupe_series_id, index_serie
  on public.serie_realisee for each row execute function public.verifier_serie_dans_groupe();

create function public.verifier_nb_series() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.serie_realisee r
             where r.groupe_series_id = new.id and r.index_serie > new.nb_series) then
    raise exception 'Des séries ont déjà été saisies au-delà de % séries', new.nb_series using errcode = '23514';
  end if;
  return new;
end $$;
create trigger nb_series_couvre_le_realise before update of nb_series
  on public.groupe_series for each row execute function public.verifier_nb_series();

-- date_realisee : posée à la première série saisie ou au retour, par la base.
-- security definer car l'athlète n'a aucun droit d'écriture sur seance.
create function public.marquer_seance_realisee() returns trigger
language plpgsql security definer set search_path = '' as $$
declare sid uuid;
begin
  if tg_table_name = 'serie_realisee' then
    select seance_id into sid from public.groupe_series where id = new.groupe_series_id;
  else
    sid := new.seance_id;
  end if;
  update public.seance set date_realisee = current_date
   where id = sid and date_realisee is null;
  return new;
end $$;
create trigger seance_realisee_par_serie after insert on public.serie_realisee
  for each row execute function public.marquer_seance_realisee();
create trigger seance_realisee_par_retour after insert on public.retour_seance
  for each row execute function public.marquer_seance_realisee();

create function public.toucher_modifie_le() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.modifie_le := now();
  return new;
end $$;
create trigger modifie_le before update on public.serie_realisee
  for each row execute function public.toucher_modifie_le();
create trigger modifie_le before update on public.retour_seance
  for each row execute function public.toucher_modifie_le();
