/**
 * Lot 2 : dupliquer un bloc, l'enregistrer comme template, créer un bloc depuis un template.
 *
 * Tout est repris (séances, formats, consignes, RPE, %, back-off, incréments) sauf les charges :
 * une cible en kg ou en kg par haltère devient « libre », à ressaisir. L'app ne propose jamais de
 * charge, ni d'un athlète à l'autre, ni d'un bloc au suivant. Sans dépendance à Next.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { creerBloc, SaisieInvalide } from "@/lib/coach/bloc";

export type GroupeModele = {
  exercice_id: string;
  ordre: number;
  nb_series: number;
  reps: number;
  cible_type: string;
  cible_valeur: number | null;
  consigne: string | null;
  regles: { semaine: number; increment: number }[];
};
export type SeanceModele = { semaine: number; numero: number; nom: string | null; groupes: GroupeModele[] };
export type Modele = { nom: string; type: string | null; objectif: string | null; nb_semaines: number; nb_seances: number; seances: SeanceModele[] };

const CHARGES = new Set(["kg", "par_haltere"]);

/** Vide les charges : kg et kg/hal. passent en libre. Renvoie le nombre de groupes vidés. */
function sansCharges(seances: SeanceModele[]): { seances: SeanceModele[]; videes: number } {
  let videes = 0;
  const propres = seances.map((s) => ({
    ...s,
    groupes: s.groupes.map((g) => {
      if (!CHARGES.has(g.cible_type)) return g;
      videes++;
      return { ...g, cible_type: "libre", cible_valeur: null };
    }),
  }));
  return { seances: propres, videes };
}

/** Le contenu d'un bloc, séances écrites seulement, charges vidées. */
export async function lireModeleDeBloc(sb: SupabaseClient, blocId: string): Promise<Modele & { videes: number }> {
  const { data: bloc, error } = await sb
    .from("bloc")
    .select(
      `nom, type, objectif, nb_semaines, nb_seances,
       seances:seance (semaine, numero, nom,
         groupes:groupe_series (exercice_id, ordre, nb_series, reps, cible_type, cible_valeur, consigne,
           regles:regle_progression (semaine, increment)))`,
    )
    .eq("id", blocId)
    .maybeSingle();
  if (error) throw error;
  if (!bloc) throw new SaisieInvalide("Bloc introuvable.");
  const seances: SeanceModele[] = (bloc.seances ?? [])
    .filter((s) => (s.groupes ?? []).length > 0)
    .map((s) => ({
      semaine: s.semaine,
      numero: s.numero,
      nom: s.nom,
      groupes: [...s.groupes]
        .sort((a, b) => a.ordre - b.ordre)
        .map((g) => ({
          exercice_id: g.exercice_id,
          ordre: g.ordre,
          nb_series: g.nb_series,
          reps: g.reps,
          cible_type: g.cible_type,
          cible_valeur: g.cible_valeur === null ? null : Number(g.cible_valeur),
          consigne: g.consigne,
          regles: [...(g.regles ?? [])].sort((a, b) => a.semaine - b.semaine).map((r) => ({ semaine: r.semaine, increment: Number(r.increment) })),
        })),
    }))
    .sort((a, b) => a.semaine - b.semaine || a.numero - b.numero);
  const vide = sansCharges(seances);
  return { nom: bloc.nom, type: bloc.type, objectif: bloc.objectif, nb_semaines: bloc.nb_semaines, nb_seances: bloc.nb_seances, seances: vide.seances, videes: vide.videes };
}

export type Destination = { athleteId: string; nom: string; dateDebut: string; type?: string | null; objectif?: string | null };
export type BlocCree = { id: string; videes: number };

/** Crée un brouillon de la taille du modèle et y écrit ses séances, en une transaction pour le contenu. */
async function creerDepuisModele(sb: SupabaseClient, m: Modele, d: Destination): Promise<string> {
  const { data: exos, error: e0 } = await sb.from("exercice").select("id");
  if (e0) throw e0;
  const connus = new Set(exos.map((e) => e.id));
  if (m.seances.some((s) => s.groupes.some((g) => !connus.has(g.exercice_id)))) {
    throw new SaisieInvalide("Un exercice de ce modèle a été retiré de la bibliothèque : remets-le ou corrige le modèle.");
  }

  const id = await creerBloc(sb, {
    athleteId: d.athleteId,
    nom: d.nom,
    type: d.type?.trim() || m.type,
    objectif: d.objectif?.trim() || m.objectif,
    dateDebut: d.dateDebut,
    nbSemaines: m.nb_semaines,
    nbSeances: m.nb_seances,
  });
  try {
    const { data: seances, error } = await sb.from("seance").select("id, semaine, numero").eq("bloc_id", id);
    if (error) throw error;
    const parCle = new Map(seances.map((s) => [`${s.semaine}-${s.numero}`, s.id as string]));
    const envoi = m.seances
      .filter((s) => parCle.has(`${s.semaine}-${s.numero}`))
      .map((s) => ({ seance_id: parCle.get(`${s.semaine}-${s.numero}`), nom: s.nom ?? "", groupes: s.groupes }));
    if (envoi.length) {
      const { error: e2 } = await sb.rpc("ecrire_seances", { p_seances: envoi });
      if (e2) throw e2;
    }
  } catch (e) {
    // Le brouillon vide ne doit pas rester : on revient à l'état d'avant.
    await sb.from("bloc").delete().eq("id", id).eq("etat", "brouillon");
    throw e;
  }
  return id;
}

/** Duplique un bloc (de n'importe quel athlète) en brouillon pour `d.athleteId`. */
export async function dupliquerBloc(sb: SupabaseClient, blocId: string, d: Destination): Promise<BlocCree> {
  const m = await lireModeleDeBloc(sb, blocId);
  return { id: await creerDepuisModele(sb, m, d), videes: m.videes };
}

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

export type ResumeTemplate = { id: string; nom: string; type: string | null; nb_semaines: number; nb_seances: number; ecrites: number; cree_le: string };

export async function enregistrerTemplate(sb: SupabaseClient, blocId: string, nom: string): Promise<{ id: string; videes: number }> {
  if (!nom.trim()) throw new SaisieInvalide("Donne un nom au template.");
  const m = await lireModeleDeBloc(sb, blocId);
  if (!m.seances.length) throw new SaisieInvalide("Ce bloc n'a encore aucune séance écrite.");
  const { data, error } = await sb
    .from("template")
    .insert({ nom: nom.trim(), type: m.type, objectif: m.objectif, nb_semaines: m.nb_semaines, nb_seances: m.nb_seances, contenu: { seances: m.seances, videes: m.videes } })
    .select("id")
    .single();
  if (error) throw error;
  return { id: data.id, videes: m.videes };
}

export async function listerTemplates(sb: SupabaseClient): Promise<ResumeTemplate[]> {
  const { data, error } = await sb.from("template").select("id, nom, type, nb_semaines, nb_seances, contenu, cree_le").order("nom");
  if (error) throw error;
  return data.map((t) => ({
    id: t.id,
    nom: t.nom,
    type: t.type,
    nb_semaines: t.nb_semaines,
    nb_seances: t.nb_seances,
    ecrites: ((t.contenu as { seances: unknown[] }).seances ?? []).length,
    cree_le: t.cree_le,
  }));
}

export async function creerDepuisTemplate(sb: SupabaseClient, templateId: string, d: Destination): Promise<BlocCree> {
  const { data: t, error } = await sb.from("template").select("nom, type, objectif, nb_semaines, nb_seances, contenu").eq("id", templateId).maybeSingle();
  if (error) throw error;
  if (!t) throw new SaisieInvalide("Template introuvable.");
  // Un template est déjà sans charges ; on repasse par sansCharges par prudence.
  const contenu = t.contenu as { seances: SeanceModele[]; videes?: number };
  const { seances } = sansCharges(contenu.seances);
  const m: Modele = { nom: t.nom, type: t.type, objectif: t.objectif, nb_semaines: t.nb_semaines, nb_seances: t.nb_seances, seances };
  // `videes` : charges vidées à l'enregistrement du template, à redonner pour cet athlète.
  return { id: await creerDepuisModele(sb, m, d), videes: Number(contenu.videes ?? 0) };
}

export async function supprimerTemplate(sb: SupabaseClient, templateId: string): Promise<void> {
  const { data, error } = await sb.from("template").delete().eq("id", templateId).select("id");
  if (error) throw error;
  if (!data.length) throw new SaisieInvalide("Template introuvable.");
}
