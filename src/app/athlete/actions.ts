"use server";

import { redirect } from "next/navigation";
import { clientServeur } from "@/lib/supabase/serveur";
import { aujourdhuiParis } from "@/lib/dates";
import { enregistrerSerie, envoyerRetour, SaisieRefusee, type SaisieRetour, type SaisieSerie, type SerieRealisee } from "@/lib/athlete/donnees";

export type Resultat<T> = { ok: true; valeur: T } | { ok: false; message: string };

function messageErreur(e: unknown): string {
  if (e instanceof SaisieRefusee) return e.message;
  console.error(e);
  return "L'enregistrement a échoué. Vérifie ta connexion et réessaie.";
}

export async function actionEnregistrerSerie(saisie: SaisieSerie): Promise<Resultat<SerieRealisee>> {
  try {
    const sb = await clientServeur();
    return { ok: true, valeur: await enregistrerSerie(sb, saisie, aujourdhuiParis()) };
  } catch (e) {
    return { ok: false, message: messageErreur(e) };
  }
}

export async function actionEnvoyerRetour(saisie: SaisieRetour & { semaine: number }): Promise<Resultat<never>> {
  try {
    const sb = await clientServeur();
    await envoyerRetour(sb, saisie, aujourdhuiParis());
  } catch (e) {
    return { ok: false, message: messageErreur(e) };
  }
  redirect(`/athlete?semaine=${saisie.semaine}&retour=envoye`);
}
