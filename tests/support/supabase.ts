import { execSync } from "node:child_process";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Clés de la stack locale, lues depuis `supabase status` : aucun secret dans le dépôt.
function lireEnvLocal(): { url: string; anonKey: string; serviceKey: string; mailpitUrl: string } {
  const sortie = execSync("npx supabase status -o env", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  const vars = Object.fromEntries(
    sortie
      .split("\n")
      .map((l) => l.match(/^([A-Z0-9_]+)="?([^"]*)"?$/))
      .filter((m): m is RegExpMatchArray => m !== null)
      .map((m) => [m[1], m[2]]),
  );
  const url = vars.API_URL;
  const anonKey = vars.ANON_KEY ?? vars.PUBLISHABLE_KEY;
  const serviceKey = vars.SERVICE_ROLE_KEY ?? vars.SECRET_KEY;
  if (!url || !anonKey || !serviceKey) {
    throw new Error("Stack Supabase locale introuvable : lancer `npx supabase start`.");
  }
  // Stockage vidéo : le S3 de la stack locale, comme `npm run env:local` le configure pour l'app.
  process.env.VIDEO_S3_ENDPOINT ??= vars.STORAGE_S3_URL;
  process.env.VIDEO_S3_REGION ??= vars.S3_PROTOCOL_REGION;
  process.env.VIDEO_S3_ACCESS_KEY_ID ??= vars.S3_PROTOCOL_ACCESS_KEY_ID;
  process.env.VIDEO_S3_SECRET_ACCESS_KEY ??= vars.S3_PROTOCOL_ACCESS_KEY_SECRET;
  process.env.VIDEO_S3_BUCKET ??= "videos";
  return { url, anonKey, serviceKey, mailpitUrl: vars.MAILPIT_URL };
}

export const env = lireEnvLocal();

const sansSession = { auth: { persistSession: false, autoRefreshToken: false } };

export const admin = createClient(env.url, env.serviceKey, sansSession);

export function anonyme(): SupabaseClient {
  return createClient(env.url, env.anonKey, sansSession);
}

/** Crée un compte et le connecte par lien magique, comme le ferait le navigateur. */
export async function connecterParLienMagique(email: string): Promise<{ client: SupabaseClient; userId: string }> {
  const { data: cree, error: e1 } = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (e1 || !cree.user) throw e1 ?? new Error("compte non créé");

  const { data: lien, error: e2 } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (e2) throw e2;

  const client = anonyme();
  const { error: e3 } = await client.auth.verifyOtp({ token_hash: lien.properties.hashed_token, type: "email" });
  if (e3) throw e3;

  return { client, userId: cree.user.id };
}

export async function supprimerComptes(ids: string[]) {
  for (const id of ids) await admin.auth.admin.deleteUser(id);
}

/** Échoue avec le message Supabase plutôt qu'un `undefined` muet. */
export function ok<R extends { data: unknown; error: { message: string } | null }>(r: R): NonNullable<R["data"]> {
  if (r.error) throw new Error(r.error.message);
  return r.data as NonNullable<R["data"]>;
}
