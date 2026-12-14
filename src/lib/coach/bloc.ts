/**
 * Création et écriture d'un bloc par le coach. Tout se saisit à la main, semaine par semaine :
 * pas de génération ni de copie au lot 1. Sans dépendance à Next, pour que les tests (et plus
 * tard un serveur MCP) appellent le même code.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { ajouterJours } from "@/lib/dates";
import { premier, regrouper, type GroupeBrut, type Groupe } from "@/lib/athlete/donnees";
import { ecrireLigne, lireLigne } from "@/lib/coach/format";

export class SaisieInvalide extends Error {}

export type CadreBloc = {
  athleteId: string;
  nom: string;
  type?: string | null;
  objectif?: string | null;
  dateDebut: string;
  nbSemaines: number;
  nbSeances: number;
};

function verifierCadre(c: Omit<CadreBloc, "athleteId">) {
  if (!c.nom.trim()) throw new SaisieInvalide("Donne un nom au bloc.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.dateDebut) || Number.isNaN(Date.parse(c.dateDebut))) throw new SaisieInvalide("Date de début invalide.");
  if (!Number.isInteger(c.nbSemaines) || c.nbSemaines < 1 || c.nbSemaines > 52) throw new SaisieInvalide("De 1 à 52 semaines.");
  if (!Number.isInteger(c.nbSeances) || c.nbSeances < 1 || c.nbSeances > 14) throw new SaisieInvalide("De 1 à 14 séances par semaine.");
}

const dateFin = (debut: string, semaines: number) => ajouterJours(debut, 7 * semaines - 1);

/** Crée le bloc en brouillon, avec ses séances vides : semaines × séances, prêtes à remplir. */
export async function creerBloc(sb: SupabaseClient, c: CadreBloc): Promise<string> {
  verifierCadre(c);
  const { data: bloc, error } = await sb
    .from("bloc")
    .insert({
      athlete_id: c.athleteId,
      nom: c.nom.trim(),
      type: c.type?.trim() || null,
      objectif: c.objectif?.trim() || null,
      date_debut: c.dateDebut,
      date_fin: dateFin(c.dateDebut, c.nbSemaines),
      nb_semaines: c.nbSemaines,
      nb_seances: c.nbSeances,
      etat: "brouillon",
    })
    .select("id")
    .single();
  if (error) throw error;

  const seances = Array.from({ length: c.nbSemaines * c.nbSeances }, (_, i) => ({
    bloc_id: bloc.id,
    semaine: Math.floor(i / c.nbSeances) + 1,
    numero: (i % c.nbSeances) + 1,
  }));
  const { error: e2 } = await sb.from("seance").insert(seances);
  if (e2) {
    await sb.from("bloc").delete().eq("id", bloc.id);
    throw e2;
  }
  return bloc.id as string;
}

/** Nom, type, objectif et date de début. Le nombre de semaines et de séances est fixé à la création. */
export async function modifierCadre(sb: SupabaseClient, blocId: string, c: { nom: string; type?: string | null; objectif?: string | null; dateDebut: string }) {
  const { data: bloc, error } = await sb.from("bloc").select("nb_semaines, nb_seances").eq("id", blocId).maybeSingle();
  if (error) throw error;
  if (!bloc) throw new SaisieInvalide("Bloc introuvable.");
  verifierCadre({ ...c, nbSemaines: bloc.nb_semaines, nbSeances: bloc.nb_seances });
  const { error: e2 } = await sb
    .from("bloc")
    .update({ nom: c.nom.trim(), type: c.type?.trim() || null, objectif: c.objectif?.trim() || null, date_debut: c.dateDebut, date_fin: dateFin(c.dateDebut, bloc.nb_semaines) })
    .eq("id", blocId);
  if (e2) throw e2;
}

export async function publierBloc(sb: SupabaseClient, blocId: string) {
  const { data, error } = await sb.from("bloc").update({ etat: "publie" }).eq("id", blocId).select("id");
  if (error) throw error;
  if (!data?.length) throw new SaisieInvalide("Bloc introuvable.");
}

/** Supprime un brouillon (jamais vu par l'athlète, donc sans réalisé). */
export async function supprimerBrouillon(sb: SupabaseClient, blocId: string) {
  const { data, error } = await sb.from("bloc").delete().eq("id", blocId).eq("etat", "brouillon").select("id");
  if (error) throw error;
  if (!data?.length) throw new SaisieInvalide("Seul un brouillon se supprime.");
}

// ---------------------------------------------------------------------------
// Une séance : lignes d'exercice, telles que le coach les saisit
// ---------------------------------------------------------------------------

export type LigneSaisie = { exerciceId: string; format: string; cibles: string; consigne?: string | null };

/** Lignes → groupes ordonnés. Lève SaisieInvalide avec le numéro de ligne fautive. */
export function lignesEnGroupes(lignes: LigneSaisie[]) {
  const groupes: { exercice_id: string; ordre: number; nb_series: number; reps: number; cible_type: string; cible_valeur: number | null; consigne: string | null }[] = [];
  lignes.forEach((l, i) => {
    if (!l.exerciceId) throw new SaisieInvalide(`Ligne ${i + 1} : choisis un exercice.`);
    const lu = lireLigne(l.format, l.cibles);
    if (!lu.ok) throw new SaisieInvalide(`Ligne ${i + 1} : ${lu.message}`);
    for (const g of lu.valeur) {
      groupes.push({ exercice_id: l.exerciceId, ordre: groupes.length + 1, ...g, consigne: l.consigne?.trim() || null });
    }
  });
  return groupes;
}

/** Remplace la prescription d'une séance, en une transaction. Refusé si l'athlète a déjà saisi. */
export async function enregistrerPrescription(sb: SupabaseClient, seanceId: string, nom: string | null, lignes: LigneSaisie[]) {
  const groupes = lignesEnGroupes(lignes);
  const { error } = await sb.rpc("remplacer_prescription", { p_seance: seanceId, p_nom: nom ?? "", p_groupes: groupes });
  if (error) {
    if (error.code === "23514" && /déjà saisi/.test(error.message)) throw new SaisieInvalide("L'athlète a déjà saisi des séries dans cette séance : sa prescription ne change plus.");
    if (error.code === "P0002") throw new SaisieInvalide("Séance introuvable.");
    throw error;
  }
}

/** Ce qu'il faut pour l'écran d'édition : le bloc, ses séances, la séance ouverte en lignes. */
export async function chargerEdition(sb: SupabaseClient, blocId: string, semaine: number, numero: number) {
  const { data: bloc, error } = await sb
    .from("bloc")
    .select("id, nom, type, objectif, date_debut, nb_semaines, nb_seances, etat, athlete:athlete_id (id, nom)")
    .eq("id", blocId)
    .maybeSingle();
  if (error) throw error;
  if (!bloc) return null;
  const w = Math.min(Math.max(semaine || 1, 1), bloc.nb_semaines);
  const n = Math.min(Math.max(numero || 1, 1), bloc.nb_seances);

  const [{ data: seances, error: e2 }, { data: exercices, error: e3 }] = await Promise.all([
    sb
      .from("seance")
      .select(
        `id, semaine, numero, nom,
         groupes:groupe_series (id, ordre, nb_series, reps, cible_type, cible_valeur, consigne,
           exercice:exercice_id (id, nom, consigne_defaut),
           series:serie_realisee (id, index_serie, reps, charge, rpe, note, video_url))`,
      )
      .eq("bloc_id", blocId)
      .order("semaine")
      .order("numero"),
    sb.from("exercice").select("id, nom, mouvement_parent, consigne_defaut").order("nom"),
  ]);
  if (e2) throw e2;
  if (e3) throw e3;

  const parSeance = (seances ?? []).map((s) => {
    const exos = regrouper((s.groupes ?? []) as unknown as GroupeBrut[]);
    return {
      id: s.id as string,
      semaine: s.semaine as number,
      numero: s.numero as number,
      nom: s.nom as string | null,
      exercices: exos,
      commencee: exos.some((e) => e.groupes.some((g: Groupe) => g.series.length > 0)),
    };
  });
  const ouverte = parSeance.find((s) => s.semaine === w && s.numero === n) ?? null;

  return {
    bloc: { ...bloc, athlete: premier(bloc.athlete) as { id: string; nom: string } },
    semaine: w,
    numero: n,
    seances: parSeance.map(({ id, semaine, numero, nom, exercices, commencee }) => ({ id, semaine, numero, nom, nbExercices: exercices.length, commencee })),
    exercices: (exercices ?? []) as { id: string; nom: string; mouvement_parent: string; consigne_defaut: string | null }[],
    ouverte: ouverte && {
      id: ouverte.id,
      nom: ouverte.nom,
      commencee: ouverte.commencee,
      lignes: ouverte.exercices.map((e) => {
        // Consigne propre à la séance seulement si elle diffère de celle de la bibliothèque.
        const consigneLib = (exercices ?? []).find((x) => x.id === e.exerciceId)?.consigne_defaut ?? null;
        const consigne = e.consigne && e.consigne !== consigneLib ? e.consigne : "";
        return { exerciceId: e.exerciceId, ...ecrireLigne(e.groupes), consigne };
      }),
    },
    /** La même séance (numéro) dans les autres semaines, pour l'aperçu. */
    memeSeance: parSeance.filter((s) => s.numero === n).map((s) => ({ semaine: s.semaine, exercices: s.exercices.map((e) => ({ exerciceId: e.exerciceId, nom: e.nom, groupes: e.groupes })) })),
  };
}

export type Edition = NonNullable<Awaited<ReturnType<typeof chargerEdition>>>;
