-- Seed : les quatre athlètes suivis et la bibliothèque d'exercices. Rien d'autre.
-- Idempotent : peut être rejoué sans créer de doublon.
--
-- Athlètes : noms du cahier des charges. Catégorie, poids de corps et compte (user_id) sont
-- laissés vides : ils ne sont pas connus ici et se renseignent à l'ouverture des accès.
-- Bibliothèque : les variantes relevées dans les sheets (cahier des charges) et dans la
-- maquette de la bibliothèque, avec leur consigne par défaut quand elle existe.

insert into public.athlete (nom)
select v.nom
from (values ('Quentin Grellier'), ('Diego Cadyck'), ('Mathis'), ('Lyam Boudon')) as v (nom)
where not exists (select 1 from public.athlete a where a.nom = v.nom);

insert into public.exercice (nom, mouvement_parent, consigne_defaut) values
  ('Squat Comp',          'squat',      null),
  ('Squat Pause 2 ct',    'squat',      'Pause 2 temps en bas.'),
  ('Squat Tempo',         'squat',      'Tempo 303.'),
  ('Bench Comp',          'bench',      'Pause stable, sans enfoncer la barre dans la poitrine.'),
  ('Bench Pause',         'bench',      'Cluster 1 min, pause 4 temps.'),
  ('Bench TnG',           'bench',      null),
  ('Bench Haltères',      'bench',      'Bench léger, chercher le plus d''amplitude possible.'),
  ('Bench tempo 3-2-0',   'bench',      '3 s descente, 2 s pause poitrine, montée explosive.'),
  ('Deadlift Comp',       'deadlift',   null),
  ('Deadlift Pause',      'deadlift',   '2 temps sous les genoux.'),
  ('Deadlift Élastique',  'deadlift',   'Bien envoyer les hanches vers l''avant.'),
  ('Romanian Deadlift',   'accessoire', null),
  ('Hip Thrust',          'accessoire', null),
  ('Overhead Press',      'accessoire', null),
  ('Shoulder press',      'accessoire', null),
  ('Tirage vertical',     'accessoire', null),
  ('Extension lombaire',  'accessoire', null),
  ('Extension triceps',   'accessoire', null)
on conflict (nom) do nothing;
