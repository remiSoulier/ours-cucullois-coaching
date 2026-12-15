"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { clientServeur } from "@/lib/supabase/serveur";
import { exigerRole } from "@/lib/role";
import { creerBloc, enregistrerPrescription, modifierCadre, publierBloc, SaisieInvalide, supprimerBrouillon, type LigneSaisie } from "@/lib/coach/bloc";

export type Etat = { message: string | null; ok?: boolean };

function message(e: unknown): string {
  if (e instanceof SaisieInvalide) return e.message;
  console.error(e);
  return "L'enregistrement a échoué. Réessaie.";
}

const texte = (f: FormData, cle: string) => String(f.get(cle) ?? "");

export async function actionCreerBloc(_: Etat, f: FormData): Promise<Etat> {
  await exigerRole("coach");
  let id: string;
  try {
    id = await creerBloc(await clientServeur(), {
      athleteId: texte(f, "athlete"),
      nom: texte(f, "nom"),
      type: texte(f, "type"),
      objectif: texte(f, "objectif"),
      dateDebut: texte(f, "date_debut"),
      nbSemaines: Number(texte(f, "nb_semaines")),
      nbSeances: Number(texte(f, "nb_seances")),
    });
  } catch (e) {
    return { message: message(e) };
  }
  redirect(`/coach/bloc/${id}?semaine=1&seance=1`);
}

export async function actionModifierCadre(_: Etat, f: FormData): Promise<Etat> {
  await exigerRole("coach");
  try {
    await modifierCadre(await clientServeur(), texte(f, "bloc"), { nom: texte(f, "nom"), type: texte(f, "type"), objectif: texte(f, "objectif"), dateDebut: texte(f, "date_debut") });
  } catch (e) {
    return { message: message(e) };
  }
  refresh();
  return { message: "Cadre enregistré.", ok: true };
}

export async function actionEnregistrerSeance(seanceId: string, nom: string, lignes: LigneSaisie[]): Promise<Etat> {
  await exigerRole("coach");
  try {
    await enregistrerPrescription(await clientServeur(), seanceId, nom, lignes);
  } catch (e) {
    return { message: message(e) };
  }
  refresh();
  return { message: "Séance enregistrée.", ok: true };
}

export async function actionPublier(blocId: string): Promise<Etat> {
  await exigerRole("coach");
  try {
    await publierBloc(await clientServeur(), blocId);
  } catch (e) {
    return { message: message(e) };
  }
  refresh();
  return { message: "Bloc publié.", ok: true };
}

export async function actionSupprimerBrouillon(blocId: string, athleteId: string): Promise<Etat> {
  await exigerRole("coach");
  try {
    await supprimerBrouillon(await clientServeur(), blocId);
  } catch (e) {
    return { message: message(e) };
  }
  redirect(`/coach/athlete/${athleteId}`);
}
