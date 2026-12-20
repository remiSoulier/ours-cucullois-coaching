"use server";

import { redirect } from "next/navigation";
import { refresh } from "next/cache";
import { clientServeur } from "@/lib/supabase/serveur";
import { exigerRole } from "@/lib/role";
import { creerDepuisTemplate, dupliquerBloc, enregistrerTemplate } from "@/lib/coach/modeles";
import { creerBloc, enregistrerPrescription, modifierCadre, publierBloc, SaisieInvalide, supprimerBrouillon, type LigneSaisie } from "@/lib/coach/bloc";

export type Etat = { message: string | null; ok?: boolean };

function message(e: unknown): string {
  if (e instanceof SaisieInvalide) return e.message;
  console.error(e);
  return "L'enregistrement a échoué. Réessaie.";
}

const texte = (f: FormData, cle: string) => String(f.get(cle) ?? "");

/** Crée un brouillon vide, ou depuis un modèle : `source` vaut « bloc:<id> » ou « template:<id> ». */
export async function actionCreerBloc(_: Etat, f: FormData): Promise<Etat> {
  await exigerRole("coach");
  const source = texte(f, "source");
  const destination = { athleteId: texte(f, "athlete"), nom: texte(f, "nom"), type: texte(f, "type"), objectif: texte(f, "objectif"), dateDebut: texte(f, "date_debut") };
  let id: string;
  let videes = 0;
  try {
    const sb = await clientServeur();
    if (!destination.athleteId) throw new SaisieInvalide("Choisis l'athlète.");
    if (source.startsWith("bloc:")) ({ id, videes } = await dupliquerBloc(sb, source.slice(5), destination));
    else if (source.startsWith("template:")) ({ id, videes } = await creerDepuisTemplate(sb, source.slice(9), destination));
    else id = await creerBloc(sb, { ...destination, nbSemaines: Number(texte(f, "nb_semaines")), nbSeances: Number(texte(f, "nb_seances")) });
  } catch (e) {
    return { message: message(e) };
  }
  redirect(`/coach/bloc/${id}?semaine=1&seance=1${videes ? `&kg=${videes}` : ""}`);
}

export async function actionEnregistrerTemplate(blocId: string, nom: string): Promise<Etat> {
  await exigerRole("coach");
  try {
    const r = await enregistrerTemplate(await clientServeur(), blocId, nom);
    return { message: `Template « ${nom.trim()} » enregistré${r.videes ? `, ${r.videes} cible${r.videes > 1 ? "s" : ""} en kg vidée${r.videes > 1 ? "s" : ""}` : ""}.`, ok: true };
  } catch (e) {
    return { message: message(e) };
  }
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

export async function actionEnregistrerSeance(seanceId: string, nom: string, lignes: LigneSaisie[], generer = false): Promise<Etat> {
  await exigerRole("coach");
  let r;
  try {
    r = await enregistrerPrescription(await clientServeur(), seanceId, nom, lignes, { generer });
  } catch (e) {
    return { message: message(e) };
  }
  refresh();
  const liste = (ws: number[]) => (ws.length === 1 ? `semaine ${ws[0]}` : `semaines ${ws.slice(0, -1).join(", ")} et ${ws.at(-1)}`);
  let texte = generer ? (r.generees.length ? `Semaine 1 enregistrée, ${liste(r.generees)} générée${r.generees.length > 1 ? "s" : ""}.` : "Semaine 1 enregistrée.") : "Séance enregistrée.";
  if (r.laissees.length) texte += ` ${liste(r.laissees).replace(/^s/, "S")} laissée${r.laissees.length > 1 ? "s" : ""} telle${r.laissees.length > 1 ? "s" : ""} quelle${r.laissees.length > 1 ? "s" : ""} : l'athlète y a déjà saisi.`;
  return { message: texte, ok: true };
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
