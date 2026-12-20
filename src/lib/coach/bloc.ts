/**
 * Création et écriture d'un bloc par le coach. La semaine 1 se saisit à la main ; au lot 2, ses
 * incréments génèrent les semaines suivantes, qui restent modifiables une par une. Sans dépendance à Next, pour que les tests (et plus
 * tard un serveur MCP) appellent le même code.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { ajouterJours } from "@/lib/dates";
import type { CibleType } from "@/lib/cible";
import { premier, regrouper, type GroupeBrut, type Groupe } from "@/lib/athlete/donnees";
import { cibleEnSemaine, ecrireIncrements, ecrireLigne, lireIncrements, lireLigne, type Pas } from "@/lib/coach/format";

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

export type LigneSaisie = { exerciceId: string; format: string; cibles: string; consigne?: string | null; increments?: string | null };

/** Un groupe prêt pour ecrire_seances. `pas` : incrément par semaine (semaines 2 à n), ou null. */
export type GroupeEcrit = { exercice_id: string; ordre: number; nb_series: number; reps: number; cible_type: CibleType; cible_valeur: number | null; consigne: string | null; pas: Pas; ligne: number };

/**
 * Lignes → groupes ordonnés, avec leurs incréments. Lève SaisieInvalide avec le numéro de ligne
 * fautive. Avec des incréments, chaque semaine générée est vérifiée dès maintenant (RPE ≤ 10…).
 */
export function lignesEnGroupes(lignes: LigneSaisie[], nbSemaines = 1): GroupeEcrit[] {
  const groupes: GroupeEcrit[] = [];
  lignes.forEach((l, i) => {
    if (!l.exerciceId) throw new SaisieInvalide(`Ligne ${i + 1} : choisis un exercice.`);
    const lu = lireLigne(l.format, l.cibles);
    if (!lu.ok) throw new SaisieInvalide(`Ligne ${i + 1} : ${lu.message}`);
    const inc = lireIncrements(l.increments ?? "", lu.valeur, nbSemaines);
    if (!inc.ok) throw new SaisieInvalide(`Ligne ${i + 1} : ${inc.message}`);
    lu.valeur.forEach((g, j) => {
      for (let w = 2; w <= nbSemaines; w++) {
        const c = cibleEnSemaine(g, inc.valeur[j], w);
        if (!c.ok) throw new SaisieInvalide(`Ligne ${i + 1} : ${c.message}`);
      }
      groupes.push({ exercice_id: l.exerciceId, ordre: groupes.length + 1, ...g, consigne: l.consigne?.trim() || null, pas: inc.valeur[j], ligne: i + 1 });
    });
  });
  return groupes;
}

/** Les groupes d'une semaine générée : mêmes séries et consignes, cibles avancées, sans règle. */
export function groupesEnSemaine(groupes: GroupeEcrit[], semaine: number) {
  return groupes.map((g) => {
    const c = cibleEnSemaine(g, g.pas, semaine);
    if (!c.ok) throw new SaisieInvalide(`Ligne ${g.ligne} : ${c.message}`);
    return { ...g, cible_valeur: c.valeur, pas: null };
  });
}

function versBase(groupes: GroupeEcrit[]) {
  return groupes.map((g) => ({
    exercice_id: g.exercice_id,
    ordre: g.ordre,
    nb_series: g.nb_series,
    reps: g.reps,
    cible_type: g.cible_type,
    cible_valeur: g.cible_valeur,
    consigne: g.consigne,
    regles: (g.pas ?? []).map((increment, k) => ({ semaine: k + 2, increment })),
  }));
}

export type ResultatEnregistrement = { generees: number[]; laissees: number[] };

/**
 * Écrit la prescription d'une séance, en une transaction. Refusé si l'athlète y a déjà saisi.
 * En semaine 1, `generer` écrit aussi la même séance des semaines 2 à n depuis les incréments ;
 * une séance que l'athlète a déjà commencée est laissée telle quelle (`laissees`).
 */
export async function enregistrerPrescription(sb: SupabaseClient, seanceId: string, nom: string | null, lignes: LigneSaisie[], options: { generer?: boolean } = {}): Promise<ResultatEnregistrement> {
  const { data: seance, error } = await sb.from("seance").select("id, bloc_id, semaine, numero, bloc:bloc_id (nb_semaines)").eq("id", seanceId).maybeSingle();
  if (error) throw error;
  if (!seance) throw new SaisieInvalide("Séance introuvable.");
  const nbSemaines = (premier(seance.bloc) as { nb_semaines: number }).nb_semaines;
  const avecIncrements = lignes.some((l) => (l.increments ?? "").trim() && !/^(aucun|0|-|—)$/i.test((l.increments ?? "").trim()));
  if (seance.semaine !== 1 && (avecIncrements || options.generer)) throw new SaisieInvalide("Les incréments se donnent en semaine 1.");

  const groupes = lignesEnGroupes(lignes, nbSemaines);
  const envoi = [{ seance_id: seanceId, nom: nom ?? "", groupes: versBase(groupes) }];
  const resultat: ResultatEnregistrement = { generees: [], laissees: [] };

  if (options.generer) {
    const { data: suivantes, error: e2 } = await sb
      .from("seance")
      .select("id, semaine, groupes:groupe_series (series:serie_realisee (id))")
      .eq("bloc_id", seance.bloc_id)
      .eq("numero", seance.numero)
      .gt("semaine", 1)
      .order("semaine");
    if (e2) throw e2;
    for (const s of suivantes ?? []) {
      const commencee = (s.groupes ?? []).some((g: { series: unknown[] }) => g.series.length > 0);
      if (commencee) {
        resultat.laissees.push(s.semaine);
        continue;
      }
      envoi.push({ seance_id: s.id, nom: nom ?? "", groupes: versBase(groupesEnSemaine(groupes, s.semaine)) });
      resultat.generees.push(s.semaine);
    }
  }

  const { error: e3 } = await sb.rpc("ecrire_seances", { p_seances: envoi });
  if (e3) {
    if (e3.code === "23514" && /déjà saisi/.test(e3.message)) throw new SaisieInvalide("L'athlète a déjà saisi des séries dans cette séance : sa prescription ne change plus.");
    if (e3.code === "P0002") throw new SaisieInvalide("Séance introuvable.");
    throw e3;
  }
  return resultat;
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

  // Incréments de la séance ouverte : posés sur ses groupes, une ligne par semaine générée.
  const idsOuverte = (ouverte?.exercices ?? []).flatMap((e) => e.groupes.map((g: Groupe) => g.id));
  const pasParGroupe = new Map<string, number[]>();
  if (idsOuverte.length) {
    const { data: regles, error: e4 } = await sb.from("regle_progression").select("groupe_series_id, semaine, increment").in("groupe_series_id", idsOuverte);
    if (e4) throw e4;
    for (const r of regles ?? []) {
      const pas = pasParGroupe.get(r.groupe_series_id) ?? Array.from({ length: Math.max(bloc.nb_semaines - 1, 0) }, () => 0);
      if (r.semaine >= 2 && r.semaine <= bloc.nb_semaines) pas[r.semaine - 2] = Number(r.increment);
      pasParGroupe.set(r.groupe_series_id, pas);
    }
  }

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
        const pas: Pas[] = e.groupes.map((g: Groupe) => pasParGroupe.get(g.id) ?? null);
        return { exerciceId: e.exerciceId, ...ecrireLigne(e.groupes), consigne, increments: ecrireIncrements(e.groupes, pas) };
      }),
    },
    /** La même séance (numéro) dans les autres semaines, pour l'aperçu. */
    memeSeance: parSeance.filter((s) => s.numero === n).map((s) => ({ semaine: s.semaine, exercices: s.exercices.map((e) => ({ exerciceId: e.exerciceId, nom: e.nom, groupes: e.groupes })) })),
  };
}

export type Edition = NonNullable<Awaited<ReturnType<typeof chargerEdition>>>;
