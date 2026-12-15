# L'Ours Cucullois — suivi de force athlétique

Remplace les Google Sheets de programmation : le coach écrit les blocs, les athlètes saisissent
leurs séances et leurs retours depuis leur téléphone.

Stack : Next.js (TypeScript, Tailwind, PWA) · Supabase (Postgres, lien magique, règles d'accès
dans la base) · Cloudflare R2 pour les vidéos · Vercel.

## En local

Prérequis : Docker et Node 24 (`.nvmrc` ; `nvm use` dans le dossier).

```bash
npm run db:start   # stack Supabase locale (conteneurs)
npm run db:reset   # rejoue toutes les migrations puis supabase/seed.sql
npm run env:local  # écrit .env.local depuis la stack locale
npm test           # isolation entre athlètes et authentification, à faire passer avant toute mise en ligne
npm run dev        # app sur http://127.0.0.1:3100 (boîte mail locale : http://127.0.0.1:54324)
```

Les scripts lancent Next et Vitest avec le Node qui exécute npm (`$npm_node_execpath`), pour ne
jamais dépendre d'un `node` trouvé dans un `node_modules/.bin` d'un dossier parent.

## Accès

Les inscriptions libres sont fermées. Un compte n'existe que s'il est ouvert par l'administration :

```bash
npm run acces -- coach "Rémi" adresse@exemple.fr
npm run acces -- athlete "Mathis" adresse@exemple.fr
```

La personne se connecte ensuite par lien magique (valable 15 minutes, usage unique). Le gabarit
d'e-mail est dans `supabase/templates/lien-magique.html` : à recopier dans le tableau de bord
Supabase de production (Authentication › Email Templates › Magic Link).

- `supabase/migrations/` : migrations versionnées, toujours additives (jamais de colonne
  supprimée ou renommée une fois déployée).
- `supabase/seed.sql` : les quatre athlètes et la bibliothèque d'exercices, rien d'autre.
- `tests/isolation.test.ts` : se connecte par lien magique en athlète A et vérifie qu'il ne lit
  ni n'écrit rien de l'athlète B ; vérifie aussi les droits du coach et d'un visiteur anonyme.

## Vidéos de série

Les vidéos vont directement du téléphone au stockage, par une URL signée valable 15 minutes ;
le seau reste privé. Les clés sont rangées en `<athlete>/<serie>/<horodatage>.<ext>`, et le serveur
refuse de signer une clé hors du préfixe de la série.

- **En local** : le stockage S3 de la stack Supabase (seau `videos`, déclaré dans `supabase/config.jsonc`).
  `npm run env:local` écrit les variables `VIDEO_S3_*`. Si le seau manque : `npx supabase seed buckets`.
- **En production** : Cloudflare R2. Créer un seau privé, une clé API R2 limitée à ce seau, et renseigner
  `VIDEO_S3_ENDPOINT` (`https://<account_id>.r2.cloudflarestorage.com`), `VIDEO_S3_REGION=auto`,
  `VIDEO_S3_BUCKET`, `VIDEO_S3_ACCESS_KEY_ID`, `VIDEO_S3_SECRET_ACCESS_KEY` dans Vercel.
  Règle CORS du seau : origine = l'URL de l'app, méthodes `PUT` et `GET`, en-tête `Content-Type`.
