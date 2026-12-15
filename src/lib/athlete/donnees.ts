/**
 * Côté athlète : lecture du bloc, de la semaine et de la séance, saisie du réalisé et du retour.
 *
 * Aucune dépendance à Next : les écrans et les tests appellent ce même code, avec le client
 * Supabase de l'athlète connecté. Les droits sont ceux de la base (règles d'accès) ; ce module
 * ajoute seulement la règle de calendrier : on ne saisit que dans la semaine en cours.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { ajouterJours, joursEntre } from "@/lib/dates";
import { lireNombre, type CibleType } from "@/lib/cible";

export type EtatSemaine = "passee" | "en_cours" | "a_venir";
export type EtatSeance = "faite" | "commencee" | "a_faire" | "manquee" | "a_venir";

export type Bloc = {
  id: string;
  nom: string;
  type: string | null;
  objectif: string | null;
  date_debut: string;
  date_fin: string | null;
  nb_semaines: number;
  nb_seances: number;
};

export type SerieRealisee = {
  id: string;
  index_serie: number;
  reps: number | null;
  charge: number | null;
  rpe: number | null;
  note: string | null;
  video_url: string | null;
};

export type Groupe = {
  id: string;
  ordre: number;
  nb_series: number;
  reps: number;
  cible_type: CibleType;
  cible_valeur: number | null;
  consigne: string | null;
  series: SerieRealisee[];
};

/** Un exercice de la séance : un ou plusieurs groupes consécutifs du même exercice (1x3 puis 2x4). */
export type ExerciceSeance = {
  exerciceId: string;
  nom: string;
  consigne: string | null;
  groupes: Groupe[];
  /** Ce que l'athlète a fait la semaine précédente sur le même exercice, même séance. */
  semainePrecedente: { reps: number | null; charge: number | null; rpe: number | null }[];
};

export type Retour = {
  id: string;
  rpe_seance: number | null;
  douleur: string | null;
  sommeil: number | null;
  commentaire: string | null;
};

export class SaisieRefusee extends Error {}

// ---------------------------------------------------------------------------
// Calendrier
// ---------------------------------------------------------------------------

export function datesSemaine(dateDebut: string, semaine: number): { debut: string; fin: string } {
  const debut = ajouterJours(dateDebut, 7 * (semaine - 1));
  return { debut, fin: ajouterJours(debut, 6) };
}

export function etatSemaine(dateDebut: string, semaine: number, jour: string): EtatSemaine {
  const { debut, fin } = datesSemaine(dateDebut, semaine);
  if (jour < debut) return "a_venir";
  if (jour > fin) return "passee";
  return "en_cours";
}

/** Semaine du bloc qui contient ce jour, ramenée entre 1 et nb_semaines. */
export function semaineDuJour(bloc: Pick<Bloc, "date_debut" | "nb_semaines">, jour: string): number {
  const n = Math.floor(joursEntre(bloc.date_debut, jour) / 7) + 1;
  return Math.min(Math.max(n, 1), bloc.nb_semaines);
}

// ---------------------------------------------------------------------------
// Lecture
// ---------------------------------------------------------------------------

const COLONNES_BLOC = "id, nom, type, objectif, date_debut, date_fin, nb_semaines, nb_seances";

/** Le bloc publié en cours : le dernier commencé, sinon le prochain à commencer. */
export async function chargerBlocCourant(sb: SupabaseClient, jour: string): Promise<Bloc | null> {
  const { data, error } = await sb.from("bloc").select(COLONNES_BLOC).eq("etat", "publie").order("date_debut", { ascending: false });
  if (error) throw error;
  const blocs = (data ?? []) as Bloc[];
  return blocs.find((b) => b.date_debut <= jour) ?? blocs.at(-1) ?? null;
}

export async function chargerAccueil(sb: SupabaseClient, jour: string) {
  const [fiche, bloc, competition] = await Promise.all([
    sb.from("athlete").select("nom").maybeSingle(),
    chargerBlocCourant(sb, jour),
    sb.from("competition").select("date, categorie").gte("date", jour).order("date").limit(1).maybeSingle(),
  ]);
  return { nom: (fiche.data?.nom as string | undefined) ?? null, bloc, competition: competition.data as { date: string; categorie: string | null } | null };
}

function exercicesDistincts(groupes: { exercice_id: string; ordre: number }[]): number {
  const tries = [...groupes].sort((a, b) => a.ordre - b.ordre);
  return tries.filter((g, i) => i === 0 || g.exercice_id !== tries[i - 1].exercice_id).length;
}

export async function chargerSemaine(sb: SupabaseClient, bloc: Bloc, semaine: number, jour: string) {
  const { data, error } = await sb
    .from("seance")
    .select("id, numero, nom, date_realisee, retour:retour_seance(rpe_seance), groupes:groupe_series(exercice_id, ordre)")
    .eq("bloc_id", bloc.id)
    .eq("semaine", semaine)
    .order("numero");
  if (error) throw error;

  const etat = etatSemaine(bloc.date_debut, semaine, jour);
  const seances = (data ?? []).map((s) => {
    const retour = (Array.isArray(s.retour) ? s.retour[0] : s.retour) as { rpe_seance: number | null } | null;
    let etatSeance: EtatSeance;
    if (retour) etatSeance = "faite";
    else if (s.date_realisee) etatSeance = etat === "passee" ? "faite" : "commencee";
    else if (etat === "passee") etatSeance = "manquee";
    else if (etat === "a_venir") etatSeance = "a_venir";
    else etatSeance = "a_faire";
    return {
      id: s.id as string,
      numero: s.numero as number,
      nom: (s.nom as string | null) ?? `Séance ${s.numero}`,
      date_realisee: s.date_realisee as string | null,
      rpe_seance: retour?.rpe_seance ?? null,
      nb_exercices: exercicesDistincts((s.groupes ?? []) as { exercice_id: string; ordre: number }[]),
      etat: etatSeance,
    };
  });
  return { semaine, etat, ...datesSemaine(bloc.date_debut, semaine), seances, faites: seances.filter((s) => s.etat === "faite").length };
}

const SELECTION_SEANCE = `
  id, semaine, numero, nom, date_realisee,
  bloc:bloc_id (${COLONNES_BLOC}),
  groupes:groupe_series (
    id, ordre, nb_series, reps, cible_type, cible_valeur, consigne,
    exercice:exercice_id (id, nom, consigne_defaut),
    series:serie_realisee (id, index_serie, reps, charge, rpe, note, video_url)
  ),
  retour:retour_seance (id, rpe_seance, douleur, sommeil, commentaire)
`;

export type GroupeBrut = Omit<Groupe, "series"> & {
  exercice: { id: string; nom: string; consigne_defaut: string | null };
  series: SerieRealisee[];
};

export function premier<T>(v: T | T[] | null | undefined): T | null {
  return (Array.isArray(v) ? v[0] : v) ?? null;
}

function enNombre<T extends Record<string, unknown>>(ligne: T, cles: (keyof T)[]): T {
  const copie = { ...ligne };
  for (const c of cles) if (copie[c] !== null && copie[c] !== undefined) (copie as Record<keyof T, unknown>)[c] = Number(copie[c]);
  return copie;
}

/** Regroupe les groupes consécutifs du même exercice. */
export function regrouper(groupes: GroupeBrut[]): Omit<ExerciceSeance, "semainePrecedente">[] {
  const tries = [...groupes].sort((a, b) => a.ordre - b.ordre);
  const exercices: Omit<ExerciceSeance, "semainePrecedente">[] = [];
  for (const g of tries) {
    const groupe: Groupe = {
      id: g.id,
      ordre: g.ordre,
      nb_series: g.nb_series,
      reps: g.reps,
      cible_type: g.cible_type,
      cible_valeur: g.cible_valeur === null ? null : Number(g.cible_valeur),
      consigne: g.consigne,
      series: [...(g.series ?? [])].map((s) => enNombre(s, ["charge", "rpe"])).sort((a, b) => a.index_serie - b.index_serie),
    };
    const dernier = exercices.at(-1);
    if (dernier && dernier.exerciceId === g.exercice.id) dernier.groupes.push(groupe);
    else exercices.push({ exerciceId: g.exercice.id, nom: g.exercice.nom, consigne: g.consigne ?? g.exercice.consigne_defaut, groupes: [groupe] });
  }
  return exercices;
}

export async function chargerSeance(sb: SupabaseClient, seanceId: string, jour: string) {
  const { data, error } = await sb.from("seance").select(SELECTION_SEANCE).eq("id", seanceId).maybeSingle();
  if (error) throw error;
  if (!data) return null;

  const bloc = premier(data.bloc) as Bloc;
  const exercices = regrouper((data.groupes ?? []) as unknown as GroupeBrut[]);

  // Semaine précédente, même séance : ce que l'athlète a fait, affiché en gris.
  const precedentes = new Map<string, ExerciceSeance["semainePrecedente"]>();
  if (data.semaine > 1) {
    const { data: avant } = await sb.from("seance").select(SELECTION_SEANCE).eq("bloc_id", bloc.id).eq("semaine", data.semaine - 1).eq("numero", data.numero).maybeSingle();
    for (const ex of regrouper(((avant?.groupes ?? []) as unknown as GroupeBrut[]))) {
      const lignes = ex.groupes.flatMap((g) => g.series.map((s) => ({ reps: s.reps, charge: s.charge, rpe: s.rpe })));
      if (lignes.length && !precedentes.has(ex.exerciceId)) precedentes.set(ex.exerciceId, lignes);
    }
  }

  const etat = etatSemaine(bloc.date_debut, data.semaine, jour);
  return {
    id: data.id as string,
    semaine: data.semaine as number,
    numero: data.numero as number,
    nom: (data.nom as string | null) ?? `Séance ${data.numero}`,
    date_realisee: data.date_realisee as string | null,
    bloc,
    etat,
    modifiable: etat === "en_cours",
    exercices: exercices.map((e) => ({ ...e, semainePrecedente: precedentes.get(e.exerciceId) ?? [] })),
    retour: (() => {
      const r = premier(data.retour) as Retour | null;
      return r ? enNombre(r, ["rpe_seance"]) : null;
    })(),
  };
}

export type Seance = NonNullable<Awaited<ReturnType<typeof chargerSeance>>>;

// ---------------------------------------------------------------------------
// Écriture : réalisé et retour, uniquement dans la semaine en cours
// ---------------------------------------------------------------------------

async function verifierSemaineOuverte(sb: SupabaseClient, filtre: { seanceId: string } | { groupeId: string }, jour: string) {
  const requete =
    "seanceId" in filtre
      ? sb.from("seance").select("semaine, bloc:bloc_id (date_debut)").eq("id", filtre.seanceId).maybeSingle()
      : sb.from("groupe_series").select("nb_series, seance:seance_id (semaine, bloc:bloc_id (date_debut))").eq("id", filtre.groupeId).maybeSingle();
  const { data, error } = await requete;
  if (error) throw error;
  if (!data) throw new SaisieRefusee("Séance introuvable.");
  const seance = ("seance" in data ? premier(data.seance) : data) as { semaine: number; bloc: { date_debut: string } | { date_debut: string }[] };
  const bloc = premier(seance.bloc)!;
  const etat = etatSemaine(bloc.date_debut, seance.semaine, jour);
  if (etat === "passee") throw new SaisieRefusee("Cette semaine est terminée : elle se relit, elle ne se modifie plus.");
  if (etat === "a_venir") throw new SaisieRefusee("Cette semaine n'est pas encore ouverte.");
  return data as { nb_series?: number };
}

export type SaisieSerie = {
  groupeId: string;
  indexSerie: number;
  reps: number | string | null;
  charge: number | string | null;
  rpe: number | string | null;
  note?: string | null;
};

export async function enregistrerSerie(sb: SupabaseClient, saisie: SaisieSerie, jour: string): Promise<SerieRealisee> {
  const groupe = await verifierSemaineOuverte(sb, { groupeId: saisie.groupeId }, jour);
  if (!Number.isInteger(saisie.indexSerie) || saisie.indexSerie < 1 || saisie.indexSerie > (groupe.nb_series ?? 0)) {
    throw new SaisieRefusee(`Série ${saisie.indexSerie} : hors de la prescription.`);
  }
  const reps = lireNombre(saisie.reps);
  const charge = lireNombre(saisie.charge);
  const rpe = lireNombre(saisie.rpe);
  if (reps !== null && (!Number.isInteger(reps) || reps < 0)) throw new SaisieRefusee("Répétitions : un nombre entier.");
  if (charge !== null && (Number.isNaN(charge) || charge < 0)) throw new SaisieRefusee("Charge : un nombre en kilos.");
  if (rpe !== null && (Number.isNaN(rpe) || rpe < 1 || rpe > 10)) throw new SaisieRefusee("RPE : entre 1 et 10.");

  const { data, error } = await sb
    .from("serie_realisee")
    .upsert(
      { groupe_series_id: saisie.groupeId, index_serie: saisie.indexSerie, reps, charge, rpe, note: saisie.note?.trim() || null },
      { onConflict: "groupe_series_id,index_serie" },
    )
    .select("id, index_serie, reps, charge, rpe, note, video_url")
    .single();
  if (error) throw error;
  return enNombre(data as SerieRealisee, ["charge", "rpe"]);
}

export type SaisieRetour = {
  seanceId: string;
  rpeSeance: number | string | null;
  sommeil: number | string | null;
  douleur: string | null;
  commentaire: string | null;
};

export async function envoyerRetour(sb: SupabaseClient, saisie: SaisieRetour, jour: string): Promise<Retour> {
  await verifierSemaineOuverte(sb, { seanceId: saisie.seanceId }, jour);
  const rpe = lireNombre(saisie.rpeSeance);
  const sommeil = lireNombre(saisie.sommeil);
  if (rpe === null || Number.isNaN(rpe) || rpe < 1 || rpe > 10) throw new SaisieRefusee("Choisis la difficulté de la séance.");
  if (sommeil !== null && (!Number.isInteger(sommeil) || sommeil < 1 || sommeil > 5)) throw new SaisieRefusee("Sommeil et forme : de 1 à 5.");

  const { data, error } = await sb
    .from("retour_seance")
    .upsert(
      { seance_id: saisie.seanceId, rpe_seance: rpe, sommeil, douleur: saisie.douleur?.trim() || null, commentaire: saisie.commentaire?.trim() || null },
      { onConflict: "seance_id" },
    )
    .select("id, rpe_seance, douleur, sommeil, commentaire")
    .single();
  if (error) throw error;
  return enNombre(data as Retour, ["rpe_seance"]);
}
