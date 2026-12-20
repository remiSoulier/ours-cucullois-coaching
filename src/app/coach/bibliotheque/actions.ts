"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { clientServeur } from "@/lib/supabase/serveur";
import { exigerRole } from "@/lib/role";
import { SaisieInvalide } from "@/lib/coach/bloc";
import { ajouterVariante, estMouvement, modifierVariante, supprimerVariante, type SaisieVariante } from "@/lib/coach/bibliotheque";

/** En cas d'erreur, la saisie revient avec le message pour remplir à nouveau le formulaire. */
export type EtatVariante = { message: string | null; ok?: boolean; saisie?: SaisieVariante };

function message(e: unknown): string {
  if (e instanceof SaisieInvalide) return e.message;
  console.error(e);
  return "L'enregistrement a échoué. Réessaie.";
}

const lire = (f: FormData): SaisieVariante => ({ nom: String(f.get("nom") ?? ""), mouvement: String(f.get("mouvement") ?? ""), consigne: String(f.get("consigne") ?? "") });

const retour = (f: FormData) => {
  const m = f.get("filtre");
  return estMouvement(m) ? `/coach/bibliotheque?mouvement=${m}` : "/coach/bibliotheque";
};

export async function actionAjouterVariante(_: EtatVariante, f: FormData): Promise<EtatVariante> {
  await exigerRole("coach");
  const saisie = lire(f);
  try {
    await ajouterVariante(await clientServeur(), saisie);
  } catch (e) {
    return { message: message(e), saisie };
  }
  refresh();
  return { message: `« ${saisie.nom.trim()} » ajoutée à la bibliothèque.`, ok: true };
}

export async function actionModifierVariante(_: EtatVariante, f: FormData): Promise<EtatVariante> {
  await exigerRole("coach");
  const saisie = lire(f);
  try {
    await modifierVariante(await clientServeur(), String(f.get("id") ?? ""), saisie);
  } catch (e) {
    return { message: message(e), saisie };
  }
  redirect(retour(f));
}

export async function actionSupprimerVariante(_: EtatVariante, f: FormData): Promise<EtatVariante> {
  await exigerRole("coach");
  try {
    await supprimerVariante(await clientServeur(), String(f.get("id") ?? ""));
  } catch (e) {
    return { message: message(e) };
  }
  redirect(retour(f));
}
