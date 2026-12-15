"use server";

import { clientServeur } from "@/lib/supabase/serveur";

export type EtatEnvoi = { statut: "attente" | "envoye" | "erreur"; message?: string; email?: string };

export async function envoyerLien(_precedent: EtatEnvoi, donnees: FormData): Promise<EtatEnvoi> {
  const email = String(donnees.get("email") ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { statut: "erreur", message: "Cette adresse e-mail ne semble pas valide.", email };
  }

  const supabase = await clientServeur();
  // shouldCreateUser: false — seul un compte ouvert par le coach reçoit un lien.
  const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: false } });

  if (error?.status === 429) {
    return { statut: "erreur", message: "Trop de demandes d'affilée. Réessaie dans une minute.", email };
  }
  if (error && error.code !== "otp_disabled" && error.code !== "signup_disabled" && error.status !== 422 && error.status !== 400) {
    return { statut: "erreur", message: "L'envoi a échoué. Réessaie dans un instant.", email };
  }
  // Même réponse que l'adresse ait un accès ou non : on ne révèle pas qui a un compte.
  return { statut: "envoye", email };
}
