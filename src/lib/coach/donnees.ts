/**
 * Côté coach : tableau de bord, grille d'un bloc, retours à lire.
 *
 * Lecture seule sur le réalisé : le coach lit tout (règles d'accès), n'écrit que la prescription
 * et la date de lecture d'un retour. Sans dépendance à Next, pour que les tests appellent ce code.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { datesSemaine, etatSemaine, premier, regrouper, semaineDuJour, type EtatSemaine, type GroupeBrut, type Groupe } from "@/lib/athlete/donnees";

type RetourBrut = { id: string; rpe_seance: number | null; sommeil: number | null; douleur: string | null; commentaire: string | null; lu_le: string | null; cree_le: string };
type SeanceBrute = { id: string; semaine: number; numero: number; nom: string | null; date_realisee: string | null; retour: RetourBrut | RetourBrut[] | null };
type BlocBrut = { id: string; nom: string; type: string | null; date_debut: string; date_fin: string | null; nb_semaines: number; nb_seances: number; etat: "brouillon" | "publie"; seances: SeanceBrute[] };

export type Badge = { libelle: string; ton: "alerte" | "noir" | "vert" | "neutre" };

// ---------------------------------------------------------------------------
// Tableau de bord
// ---------------------------------------------------------------------------

/** Le bloc à suivre : le dernier publié déjà commencé, sinon le prochain publié. */
function blocCourant<B extends { etat: string; date_debut: string }>(blocs: B[], jour: string): B | null {
  const publies = blocs.filter((b) => b.etat === "publie").sort((a, b) => b.date_debut.localeCompare(a.date_debut));
  return publies.find((b) => b.date_debut <= jour) ?? publies.at(-1) ?? null;
}

export async function chargerTableau(sb: SupabaseClient, jour: string) {
  const [athletesR, retoursR] = await Promise.all([
    sb
      .from("athlete")
      .select(
        `id, nom, user_id,
         blocs:bloc (id, nom, type, date_debut, date_fin, nb_semaines, nb_seances, etat,
           seances:seance (id, semaine, numero, nom, date_realisee,
             retour:retour_seance (id, rpe_seance, sommeil, douleur, commentaire, lu_le, cree_le)))`,
      )
      .order("nom"),
    sb
      .from("retour_seance")
      .select(
        `id, rpe_seance, sommeil, douleur, commentaire, cree_le,
         seance:seance_id (id, semaine, numero, nom,
           bloc:bloc_id (id, nom, athlete:athlete_id (id, nom)),
           groupes:groupe_series (series:serie_realisee (video_url)))`,
      )
      .is("lu_le", null)
      .order("cree_le", { ascending: false }),
  ]);
  if (athletesR.error) throw athletesR.error;
  if (retoursR.error) throw retoursR.error;

  const athletes = (athletesR.data ?? []).map((a) => {
    const blocs = (a.blocs ?? []) as unknown as BlocBrut[];
    const bloc = blocCourant(blocs, jour);
    const brouillons = blocs.filter((b) => b.etat === "brouillon").length;
    if (!bloc) return { id: a.id as string, nom: a.nom as string, acces: Boolean(a.user_id), bloc: null, brouillons, badge: { libelle: "Pas de bloc", ton: "neutre" } as Badge };

    const seances = bloc.seances.map((s) => ({ ...s, retour: premier(s.retour) }));
    const semaine = semaineDuJour(bloc, jour);
    const faites = seances.filter((s) => s.retour || s.date_realisee).length;
    const enRetard = seances.filter((s) => !s.retour && !s.date_realisee && etatSemaine(bloc.date_debut, s.semaine, jour) === "passee").length;
    const nonLus = seances.filter((s) => s.retour && !s.retour.lu_le);
    const gene = nonLus.some((s) => s.retour!.douleur);
    const derniere = seances.filter((s) => s.date_realisee).sort((x, y) => y.date_realisee!.localeCompare(x.date_realisee!) || y.semaine - x.semaine)[0];

    const badge: Badge = gene
      ? { libelle: "Gêne", ton: "alerte" }
      : nonLus.length
        ? { libelle: `${nonLus.length} retour${nonLus.length > 1 ? "s" : ""}`, ton: "noir" }
        : enRetard
          ? { libelle: `${enRetard} en retard`, ton: "alerte" }
          : { libelle: "À jour", ton: "vert" };

    return {
      id: a.id as string,
      nom: a.nom as string,
      acces: Boolean(a.user_id),
      brouillons,
      badge,
      bloc: {
        id: bloc.id,
        nom: bloc.nom,
        type: bloc.type,
        nb_semaines: bloc.nb_semaines,
        semaine,
        commence: bloc.date_debut <= jour,
        progression: seances.length ? faites / seances.length : 0,
        derniere: derniere ? { date: derniere.date_realisee!, rpe: derniere.retour?.rpe_seance ?? null } : null,
      },
    };
  });

  const retours = (retoursR.data ?? []).map((r) => {
    const seance = premier(r.seance) as unknown as {
      id: string; semaine: number; numero: number; nom: string | null;
      bloc: { id: string; nom: string; athlete: { id: string; nom: string } };
      groupes: { series: { video_url: string | null }[] }[];
    };
    const bloc = premier(seance.bloc)!;
    const athlete = premier(bloc.athlete)!;
    return {
      id: r.id as string,
      rpe_seance: r.rpe_seance === null ? null : Number(r.rpe_seance),
      sommeil: r.sommeil as number | null,
      douleur: r.douleur as string | null,
      commentaire: r.commentaire as string | null,
      cree_le: r.cree_le as string,
      videos: (seance.groupes ?? []).flatMap((g) => g.series ?? []).filter((s) => s.video_url).length,
      seance: { id: seance.id, semaine: seance.semaine, numero: seance.numero, nom: seance.nom },
      bloc: { id: bloc.id, nom: bloc.nom },
      athlete,
    };
  });

  return {
    athletes,
    retours,
    blocsEnCours: athletes.filter((a) => a.bloc?.commence).length,
  };
}

export type Tableau = Awaited<ReturnType<typeof chargerTableau>>;

/** Le coach a lu ce retour. Seule colonne qu'il peut modifier dans retour_seance. */
export async function marquerLu(sb: SupabaseClient, retourId: string): Promise<void> {
  const { data, error } = await sb.from("retour_seance").update({ lu_le: new Date().toISOString() }).eq("id", retourId).select("id");
  if (error) throw error;
  if (!data?.length) throw new Error("Retour introuvable ou non modifiable.");
}

// ---------------------------------------------------------------------------
// Grille d'un bloc : une séance (numéro), toutes les semaines côte à côte
// ---------------------------------------------------------------------------

export type CelluleGrille = { groupes: Groupe[] } | null;

export type LigneGrille = {
  cle: string;
  nom: string;
  consigne: string | null;
  /** Prescription de la première semaine où l'exercice apparaît, pour la colonne de gauche. */
  reference: Groupe[];
  cellules: CelluleGrille[];
};

export async function chargerGrille(sb: SupabaseClient, athleteId: string, jour: string, blocId?: string | null, numero?: number | null) {
  const { data: athlete, error: e1 } = await sb.from("athlete").select("id, nom").eq("id", athleteId).maybeSingle();
  if (e1) throw e1;
  if (!athlete) return null;

  const { data: blocsBruts, error: e2 } = await sb
    .from("bloc")
    .select("id, nom, type, objectif, date_debut, date_fin, nb_semaines, nb_seances, etat")
    .eq("athlete_id", athleteId)
    .order("date_debut", { ascending: false });
  if (e2) throw e2;
  const blocs = (blocsBruts ?? []) as (Omit<BlocBrut, "seances"> & { objectif: string | null })[];
  const bloc = (blocId ? blocs.find((b) => b.id === blocId) : null) ?? blocCourant(blocs, jour) ?? blocs[0] ?? null;
  if (!bloc) return { athlete, blocs, bloc: null, numero: 1, semaines: [], lignes: [] as LigneGrille[] };

  const n = numero && numero >= 1 && numero <= bloc.nb_seances ? numero : 1;
  const { data: seancesBrutes, error: e3 } = await sb
    .from("seance")
    .select(
      `id, semaine, numero, nom, date_realisee,
       groupes:groupe_series (id, ordre, nb_series, reps, cible_type, cible_valeur, consigne,
         exercice:exercice_id (id, nom, consigne_defaut),
         series:serie_realisee (id, index_serie, reps, charge, rpe, note, video_url)),
       retour:retour_seance (id, rpe_seance, sommeil, douleur, commentaire, lu_le, cree_le)`,
    )
    .eq("bloc_id", bloc.id)
    .eq("numero", n)
    .order("semaine");
  if (e3) throw e3;

  const semaines: {
    semaine: number; debut: string; fin: string; etat: EtatSemaine;
    seance: { id: string; nom: string | null; date_realisee: string | null; retour: RetourBrut | null } | null;
  }[] = Array.from({ length: bloc.nb_semaines }, (_, i) => ({ semaine: i + 1, ...datesSemaine(bloc.date_debut, i + 1), etat: etatSemaine(bloc.date_debut, i + 1, jour), seance: null }));

  // Lignes : un exercice de la séance, rapproché d'une semaine à l'autre par son nom
  // et son rang (le deuxième « Squat Comp » d'une séance reste sur la deuxième ligne Squat Comp).
  const lignes = new Map<string, LigneGrille>();
  for (const s of seancesBrutes ?? []) {
    const w = s.semaine as number;
    if (w < 1 || w > bloc.nb_semaines) continue;
    semaines[w - 1].seance = { id: s.id, nom: s.nom, date_realisee: s.date_realisee, retour: premier(s.retour as RetourBrut | RetourBrut[] | null) };
    const vus = new Map<string, number>();
    for (const ex of regrouper((s.groupes ?? []) as unknown as GroupeBrut[])) {
      const rang = (vus.get(ex.exerciceId) ?? 0) + 1;
      vus.set(ex.exerciceId, rang);
      const cle = `${ex.exerciceId}#${rang}`;
      if (!lignes.has(cle)) lignes.set(cle, { cle, nom: ex.nom, consigne: ex.consigne, reference: ex.groupes, cellules: Array(bloc.nb_semaines).fill(null) });
      lignes.get(cle)!.cellules[w - 1] = { groupes: ex.groupes };
    }
  }

  return {
    athlete,
    blocs,
    bloc,
    numero: n,
    semaines,
    lignes: [...lignes.values()],
  };
}

export type Grille = NonNullable<Awaited<ReturnType<typeof chargerGrille>>>;
