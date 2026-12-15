import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { clientServeur } from "@/lib/supabase/serveur";

export type Role = "coach" | "athlete";

export type Session = { userId: string; email: string | null; role: Role | null };

/**
 * Compte connecté et son rôle, une fois par requête. Le rôle ne sert qu'à choisir
 * l'interface : les droits réels sont dans les règles d'accès de la base.
 */
export const sessionCourante = cache(async (): Promise<Session | null> => {
  const supabase = await clientServeur();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims) return null;
  const { data: role } = await supabase.rpc("mon_role");
  return {
    userId: data.claims.sub,
    email: (data.claims.email as string | undefined) ?? null,
    role: (role as Role | null) ?? null,
  };
});

/** Page réservée à un rôle : sinon retour à la connexion ou à l'accueil, qui réaiguille. */
export async function exigerRole(role: Role): Promise<Session> {
  const session = await sessionCourante();
  if (!session) redirect("/connexion");
  if (session.role !== role) redirect("/");
  return session;
}

export function accueilDuRole(role: Role | null): string {
  if (role === "coach") return "/coach";
  if (role === "athlete") return "/athlete";
  return "/sans-acces";
}
