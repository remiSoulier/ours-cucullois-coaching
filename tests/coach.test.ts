/**
 * Côté coach : tableau de bord, retours à lire, grille d'un bloc. Le réalisé est saisi par
 * l'athlète avec le code des écrans athlète ; le coach le relit avec le code des écrans coach.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { admin, connecterParLienMagique, ok, supprimerComptes } from "./support/supabase";
import { ajouterJours } from "@/lib/dates";
import { chargerSeance, enregistrerSerie, envoyerRetour } from "@/lib/athlete/donnees";
import { chargerGrille, chargerTableau, marquerLu } from "@/lib/coach/donnees";

const run = Date.now().toString(36);
const DEBUT = "2027-03-01"; // un lundi
const JOUR_S2 = ajouterJours(DEBUT, 9); // mercredi de la semaine 2

let A: SupabaseClient;
let coach: SupabaseClient;
let comptes: string[] = [];
let athleteA: string;
let athleteSansBloc: string;
let blocId: string;
let brouillonId: string;
const seances: Record<string, string> = {}; // "w-n" -> id
const exo: Record<string, string> = {};

beforeAll(async () => {
  for (const e of ok(await admin.from("exercice").select("id, nom"))) exo[e.nom] = e.id;
  const a = await connecterParLienMagique(`coach-a-${run}@test.local`);
  const c = await connecterParLienMagique(`coach-c-${run}@test.local`);
  A = a.client;
  coach = c.client;
  comptes = [a.userId, c.userId];
  ok(await admin.from("coach").insert({ user_id: c.userId, nom: `Coach ${run}` }));
  athleteA = ok(await admin.from("athlete").insert({ nom: `Grille A ${run}`, user_id: a.userId }).select("id").single()).id;
  athleteSansBloc = ok(await admin.from("athlete").insert({ nom: `Grille sans bloc ${run}` }).select("id").single()).id;

  blocId = ok(await admin.from("bloc").insert({ athlete_id: athleteA, nom: `Bloc grille ${run}`, type: "Construction", date_debut: DEBUT, nb_semaines: 3, nb_seances: 2, etat: "publie" }).select("id").single()).id;
  brouillonId = ok(await admin.from("bloc").insert({ athlete_id: athleteA, nom: `Brouillon ${run}`, date_debut: ajouterJours(DEBUT, 21), nb_semaines: 2, nb_seances: 2, etat: "brouillon" }).select("id").single()).id;
  for (let w = 1; w <= 3; w++) {
    for (let n = 1; n <= 2; n++) {
      const id = ok(await admin.from("seance").insert({ bloc_id: blocId, semaine: w, numero: n }).select("id").single()).id;
      seances[`${w}-${n}`] = id;
      const groupes =
        n === 1
          ? [
              { exercice: "Bench Comp", nb_series: 1, reps: 3, cible_type: "rpe", cible_valeur: 5 + w },
              { exercice: "Bench Comp", nb_series: 2, reps: 4, cible_type: "backoff", cible_valeur: -10 },
              // Semaine 3 seulement : un exercice en plus, qui doit avoir sa ligne.
              ...(w === 3 ? [{ exercice: "Extension triceps", nb_series: 3, reps: 12, cible_type: "libre", cible_valeur: null }] : []),
              { exercice: "Tirage vertical", nb_series: 3, reps: 8, cible_type: "libre", cible_valeur: null },
            ]
          : [{ exercice: "Squat Comp", nb_series: 4, reps: 6, cible_type: "kg", cible_valeur: 50 + 5 * (w - 1) }];
      ok(await admin.from("groupe_series").insert(groupes.map((g, i) => ({ seance_id: id, exercice_id: exo[g.exercice], ordre: i + 1, nb_series: g.nb_series, reps: g.reps, cible_type: g.cible_type, cible_valeur: g.cible_valeur }))));
    }
  }

  // Semaine 1 : séance 1 faite avec retour ; séance 2 manquée. Semaine 2 : séance 1 commencée, retour avec gêne.
  for (const [cle, jour, douleur] of [["1-1", ajouterJours(DEBUT, 1), null], ["2-1", JOUR_S2, "coude droit, 2/5"]] as const) {
    const s = (await chargerSeance(A, seances[cle], jour))!;
    const g = s.exercices[0].groupes[0];
    await enregistrerSerie(A, { groupeId: g.id, indexSerie: 1, reps: 3, charge: "62,5", rpe: 7 }, jour);
    await envoyerRetour(A, { seanceId: s.id, rpeSeance: 8, sommeil: 3, douleur, commentaire: `retour ${cle}` }, jour);
  }
});

afterAll(async () => {
  const ids = Object.values(seances);
  const groupes = ok(await admin.from("groupe_series").select("id").in("seance_id", ids)).map((g) => g.id);
  await admin.from("serie_realisee").delete().in("groupe_series_id", groupes);
  await admin.from("retour_seance").delete().in("seance_id", ids);
  await admin.from("athlete").delete().in("id", [athleteA, athleteSansBloc].filter(Boolean));
  await admin.from("coach").delete().in("user_id", comptes);
  await supprimerComptes(comptes);
});

describe("tableau de bord du coach", () => {
  it("résume chaque athlète : bloc en cours, semaine, progression, badge", async () => {
    const t = await chargerTableau(coach, JOUR_S2);
    const a = t.athletes.find((x) => x.id === athleteA)!;
    expect(a.bloc?.id).toBe(blocId); // le brouillon n'est pas le bloc suivi
    expect(a.brouillons).toBe(1);
    expect(a.bloc?.semaine).toBe(2);
    expect(a.bloc?.progression).toBeCloseTo(2 / 6);
    expect(a.badge).toEqual({ libelle: "Gêne", ton: "alerte" });
    expect(a.bloc?.derniere?.rpe).toBe(8);

    const sans = t.athletes.find((x) => x.id === athleteSansBloc)!;
    expect(sans.bloc).toBeNull();
    expect(sans.acces).toBe(false);
  });

  it("liste les retours non lus, le plus récent d'abord, avec la gêne", async () => {
    const t = await chargerTableau(coach, JOUR_S2);
    const miens = t.retours.filter((r) => r.athlete.id === athleteA);
    expect(miens.map((r) => r.commentaire)).toEqual(["retour 2-1", "retour 1-1"]);
    expect(miens[0].douleur).toBe("coude droit, 2/5");
    expect(miens[0].seance).toMatchObject({ semaine: 2, numero: 1 });
  });

  it("marquer comme lu retire le retour de la liste ; le badge passe ensuite au retard", async () => {
    let t = await chargerTableau(coach, JOUR_S2);
    for (const r of t.retours.filter((x) => x.athlete.id === athleteA)) await marquerLu(coach, r.id);
    t = await chargerTableau(coach, JOUR_S2);
    expect(t.retours.filter((r) => r.athlete.id === athleteA)).toEqual([]);
    // Semaine 1, séance 2 : jamais faite.
    expect(t.athletes.find((x) => x.id === athleteA)!.badge).toEqual({ libelle: "1 en retard", ton: "alerte" });
  });

  it("l'athlète ne voit que lui-même et ne peut rien marquer comme lu", async () => {
    const t = await chargerTableau(A, JOUR_S2);
    expect(t.athletes.map((x) => x.id)).toEqual([athleteA]);
    const retour = ok(await admin.from("retour_seance").select("id").eq("seance_id", seances["2-1"]).single());
    await admin.from("retour_seance").update({ lu_le: null }).eq("id", retour.id);
    await expect(marquerLu(A, retour.id)).rejects.toThrow();
  });
});

describe("grille du bloc", () => {
  it("met les semaines côte à côte pour une séance, prescrit et réalisé", async () => {
    const g = (await chargerGrille(coach, athleteA, JOUR_S2))!;
    expect(g.bloc?.id).toBe(blocId);
    expect(g.numero).toBe(1);
    expect(g.semaines.map((s) => s.etat)).toEqual(["passee", "en_cours", "a_venir"]);

    // 1x3 puis 2x4 : une ligne, deux groupes. L'exercice ajouté en semaine 3 a sa ligne, vide avant.
    expect(g.lignes.map((l) => l.nom)).toEqual(["Bench Comp", "Tirage vertical", "Extension triceps"]);
    const bench = g.lignes[0];
    expect(bench.reference.map((x) => [x.nb_series, x.reps, x.cible_type])).toEqual([[1, 3, "rpe"], [2, 4, "backoff"]]);
    expect(bench.cellules.map((c) => c?.groupes[0].cible_valeur)).toEqual([6, 7, 8]);
    expect(bench.cellules[0]?.groupes[0].series[0]).toMatchObject({ reps: 3, charge: 62.5, rpe: 7 });
    expect(g.lignes[2].cellules.map((c) => c !== null)).toEqual([false, false, true]);
    expect(g.semaines[0].seance?.retour?.commentaire).toBe("retour 1-1");
  });

  it("s'ouvre sur une autre séance ou sur un brouillon", async () => {
    const s2 = (await chargerGrille(coach, athleteA, JOUR_S2, null, 2))!;
    expect(s2.lignes[0].cellules.map((c) => c?.groupes[0].cible_valeur)).toEqual([50, 55, 60]);
    const brouillon = (await chargerGrille(coach, athleteA, JOUR_S2, brouillonId))!;
    expect(brouillon.bloc?.etat).toBe("brouillon");
    expect(brouillon.lignes).toEqual([]);
  });

  it("un athlète inconnu ou hors de portée ne donne rien", async () => {
    expect(await chargerGrille(coach, "00000000-0000-0000-0000-000000000000", JOUR_S2)).toBeNull();
    expect(await chargerGrille(A, athleteSansBloc, JOUR_S2)).toBeNull();
  });
});
