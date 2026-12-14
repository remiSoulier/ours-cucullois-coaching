import "server-only";
import { cookies } from "next/headers";
import { io } from "next/cache";
import { createServerClient } from "@supabase/ssr";

/**
 * Client Supabase côté serveur, au nom de l'utilisateur connecté (clé anon + session en cookie).
 * Toutes les lectures et écritures passent par les règles d'accès de la base.
 * Un nouveau client par requête : ne jamais le partager.
 */
export async function clientServeur() {
  const magasin = await cookies();
  // Le client lit l'horloge (expiration du jeton) : rendu à la requête, jamais pré-rendu.
  await io();
  return createServerClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll() {
        return magasin.getAll();
      },
      setAll(aPoser) {
        try {
          aPoser.forEach(({ name, value, options }) => magasin.set(name, value, options));
        } catch {
          // Appelé depuis un composant serveur, où l'on ne peut pas poser de cookie :
          // le proxy rafraîchit la session à chaque requête, on peut l'ignorer.
        }
      },
    },
  });
}
