/**
 * Ouverture des accès, réservée à l'administration (clé service role).
 * Les inscriptions libres sont fermées : un compte n'existe que s'il est ouvert ici.
 *
 *   npm run acces -- athlete "Mathis" mathis@exemple.fr
 *   npm run acces -- coach "Rémi" remi@exemple.fr
 *
 * L'athlète se connecte ensuite lui-même depuis l'écran de connexion, par lien magique.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { pathToFileURL } from "node:url";

async function trouverOuCreerCompte(admin: SupabaseClient, email: string): Promise<string> {
  const normalise = email.trim().toLowerCase();
  for (let page = 1; ; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const trouve = data.users.find((u) => u.email?.toLowerCase() === normalise);
    if (trouve) return trouve.id;
    if (data.users.length < 200) break;
  }
  const { data, error } = await admin.auth.admin.createUser({ email: normalise, email_confirm: true });
  if (error || !data.user) throw error ?? new Error("Compte non créé");
  return data.user.id;
}

export async function ouvrirAccesAthlete(admin: SupabaseClient, nom: string, email: string) {
  const { data: athletes, error } = await admin.from("athlete").select("id, user_id").eq("nom", nom);
  if (error) throw error;
  if (athletes.length !== 1) throw new Error(`Athlète « ${nom} » : ${athletes.length} fiche(s) trouvée(s), il en faut exactement une.`);
  const athlete = athletes[0];

  const userId = await trouverOuCreerCompte(admin, email);
  if (athlete.user_id && athlete.user_id !== userId) {
    throw new Error(`« ${nom} » a déjà un autre compte.`);
  }
  const { data: coach } = await admin.from("coach").select("id").eq("user_id", userId).maybeSingle();
  if (coach) throw new Error(`${email} est le compte du coach, pas celui d'un athlète.`);
  const { data: autre } = await admin.from("athlete").select("nom").eq("user_id", userId).neq("id", athlete.id).maybeSingle();
  if (autre) throw new Error(`${email} est déjà le compte de « ${autre.nom} ».`);

  const maj = await admin.from("athlete").update({ user_id: userId }).eq("id", athlete.id);
  if (maj.error) throw maj.error;
  return { athleteId: athlete.id as string, userId };
}

export async function ouvrirAccesCoach(admin: SupabaseClient, nom: string, email: string) {
  const userId = await trouverOuCreerCompte(admin, email);
  const { data: athlete } = await admin.from("athlete").select("nom").eq("user_id", userId).maybeSingle();
  if (athlete) throw new Error(`${email} est déjà le compte de l'athlète « ${athlete.nom} ».`);
  const r = await admin.from("coach").upsert({ user_id: userId, nom }, { onConflict: "user_id" });
  if (r.error) throw r.error;
  return { userId };
}

async function main() {
  const [role, nom, email] = process.argv.slice(2);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const cle = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !cle) throw new Error("NEXT_PUBLIC_SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont requis (.env.local).");
  if (!["athlete", "coach"].includes(role) || !nom || !email) {
    throw new Error('Usage : npm run acces -- athlete|coach "Nom" email');
  }
  const admin = createClient(url, cle, { auth: { persistSession: false, autoRefreshToken: false } });
  if (role === "athlete") await ouvrirAccesAthlete(admin, nom, email);
  else await ouvrirAccesCoach(admin, nom, email);
  console.log(`Accès ${role} ouvert pour « ${nom} » (${email}). Connexion par lien magique depuis /connexion.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
