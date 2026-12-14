/**
 * Critère de fin du lot 1 : un compte athlète de test mène un bloc de 4 semaines × 4 séances
 * de bout en bout, avec le code même des écrans (src/lib/athlete/donnees.ts), connecté par
 * lien magique, et ne peut rien lire d'un autre athlète.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { admin, connecterParLienMagique, ok, supprimerComptes } from "./support/supabase";
import { ajouterJours } from "@/lib/dates";
import {
  chargerBlocCourant,
  chargerSeance,
  chargerSemaine,
  enregistrerSerie,
  envoyerRetour,
  SaisieRefusee,
  type Seance,
} from "@/lib/athlete/donnees";

const run = Date.now().toString(36);
const DEBUT = "2027-01-04"; // un lundi
const jourDeSemaine = (semaine: number) => ajouterJours(DEBUT, 7 * (semaine - 1) + 2);
const APRES_LE_BLOC = ajouterJours(DEBUT, 7 * 4 + 1);

let A: SupabaseClient;
let B: SupabaseClient;
let comptes: string[] = [];
let athleteA: string;
let athleteB: string;
let blocId: string;
const exo: Record<string, string> = {};

type GroupePrescrit = { exercice: string; nb_series: number; reps: number; cible_type: string; cible_valeur: number | null };

// Prescription de la semaine w. Formats relevés dans les sheets : 1x3 puis 2x4 en back-off,
// charges montantes en groupes d'une série, +5 kg par semaine, +1 RPE par semaine, accessoires libres.
function prescription(numero: number, w: number): GroupePrescrit[] {
  switch (numero) {
    case 1:
      return [
        { exercice: "Squat Comp", nb_series: 1, reps: 3, cible_type: "rpe", cible_valeur: Math.min(5 + w, 8) },
        { exercice: "Squat Comp", nb_series: 2, reps: 4, cible_type: "backoff", cible_valeur: -10 },
        { exercice: "Romanian Deadlift", nb_series: 3, reps: 8, cible_type: "libre", cible_valeur: null },
      ];
    case 2:
      return [
        { exercice: "Bench Comp", nb_series: 3, reps: 5, cible_type: "kg", cible_valeur: 50 + 5 * (w - 1) },
        { exercice: "Bench Haltères", nb_series: 3, reps: 10, cible_type: "par_haltere", cible_valeur: 20 },
      ];
    case 3:
      return [
        { exercice: "Deadlift Comp", nb_series: 1, reps: 3, cible_type: "kg", cible_valeur: 120 + 5 * (w - 1) },
        { exercice: "Deadlift Comp", nb_series: 1, reps: 3, cible_type: "kg", cible_valeur: 130 + 5 * (w - 1) },
        { exercice: "Deadlift Comp", nb_series: 1, reps: 3, cible_type: "kg", cible_valeur: 140 + 5 * (w - 1) },
        { exercice: "Hip Thrust", nb_series: 3, reps: 8, cible_type: "libre", cible_valeur: null },
      ];
    default:
      return [
        { exercice: "Overhead Press", nb_series: 4, reps: 6, cible_type: "pourcentage_max", cible_valeur: 70 },
        { exercice: "Tirage vertical", nb_series: 3, reps: 10, cible_type: "libre", cible_valeur: null },
      ];
  }
}

async function poserBloc(athleteId: string): Promise<string> {
  const bloc = ok(
    await admin
      .from("bloc")
      .insert({ athlete_id: athleteId, nom: `Bloc 4x4 ${run}`, type: "Construction", objectif: "Test de bout en bout", date_debut: DEBUT, date_fin: ajouterJours(DEBUT, 27), nb_semaines: 4, nb_seances: 4, etat: "publie" })
      .select("id")
      .single(),
  ).id as string;
  for (let w = 1; w <= 4; w++) {
    for (let n = 1; n <= 4; n++) {
      const seance = ok(await admin.from("seance").insert({ bloc_id: bloc, semaine: w, numero: n }).select("id").single()).id;
      const groupes = prescription(n, w).map((g, i) => ({
        seance_id: seance,
        exercice_id: exo[g.exercice],
        ordre: i + 1,
        nb_series: g.nb_series,
        reps: g.reps,
        cible_type: g.cible_type,
        cible_valeur: g.cible_valeur,
      }));
      ok(await admin.from("groupe_series").insert(groupes));
    }
  }
  return bloc;
}

beforeAll(async () => {
  for (const e of ok(await admin.from("exercice").select("id, nom"))) exo[e.nom] = e.id;

  const a = await connecterParLienMagique(`bloc-a-${run}@test.local`);
  const b = await connecterParLienMagique(`bloc-b-${run}@test.local`);
  A = a.client;
  B = b.client;
  comptes = [a.userId, b.userId];
  athleteA = ok(await admin.from("athlete").insert({ nom: `Athlète 4x4 A ${run}`, user_id: a.userId }).select("id").single()).id;
  athleteB = ok(await admin.from("athlete").insert({ nom: `Athlète 4x4 B ${run}`, user_id: b.userId }).select("id").single()).id;
  blocId = await poserBloc(athleteA);
});

afterAll(async () => {
  const athletes = [athleteA, athleteB].filter(Boolean);
  const blocs = ok(await admin.from("bloc").select("id").in("athlete_id", athletes)).map((x) => x.id);
  const seances = ok(await admin.from("seance").select("id").in("bloc_id", blocs)).map((x) => x.id);
  const groupes = ok(await admin.from("groupe_series").select("id").in("seance_id", seances)).map((x) => x.id);
  await admin.from("serie_realisee").delete().in("groupe_series_id", groupes);
  await admin.from("retour_seance").delete().in("seance_id", seances);
  await admin.from("athlete").delete().in("id", athletes);
  await supprimerComptes(comptes);
});

/** L'athlète fait la séance comme à l'écran : chaque ligne générée, dans l'ordre. */
async function faireLaSeance(seance: Seance, jour: string) {
  let lignes = 0;
  for (const ex of seance.exercices) {
    for (const g of ex.groupes) {
      for (let i = 1; i <= g.nb_series; i++) {
        const charge = g.cible_type === "kg" || g.cible_type === "par_haltere" ? g.cible_valeur : 40 + seance.semaine;
        await enregistrerSerie(A, { groupeId: g.id, indexSerie: i, reps: g.reps, charge: String(charge).replace(".", ","), rpe: 7.5 }, jour);
        lignes++;
      }
      // Pas une ligne de plus que la prescription.
      await expect(enregistrerSerie(A, { groupeId: g.id, indexSerie: g.nb_series + 1, reps: 1, charge: 1, rpe: 7 }, jour)).rejects.toThrow(SaisieRefusee);
    }
  }
  return lignes;
}

describe("un athlète mène un bloc de 4 semaines × 4 séances", () => {
  it("trouve son bloc en cours", async () => {
    const bloc = await chargerBlocCourant(A, jourDeSemaine(1));
    expect(bloc?.id).toBe(blocId);
  });

  for (let w = 1; w <= 4; w++) {
    it(`semaine ${w} : saisit ses 4 séances et envoie ses 4 retours`, async () => {
      const jour = jourDeSemaine(w);
      const bloc = (await chargerBlocCourant(A, jour))!;
      const avant = await chargerSemaine(A, bloc, w, jour);
      expect(avant.etat).toBe("en_cours");
      expect(avant.seances.map((s) => s.etat)).toEqual(["a_faire", "a_faire", "a_faire", "a_faire"]);

      for (const s of avant.seances) {
        const seance = (await chargerSeance(A, s.id, jour))!;
        expect(seance.modifiable).toBe(true);

        // Les lignes de saisie viennent de nb_series : 1x3 puis 2x4 = un exercice, deux groupes, 3 lignes.
        const attendues = prescription(s.numero, w).reduce((n, g) => n + g.nb_series, 0);
        expect(seance.exercices.flatMap((e) => e.groupes).reduce((n, g) => n + g.nb_series, 0)).toBe(attendues);
        if (s.numero === 1) expect(seance.exercices[0].groupes).toHaveLength(2);
        if (s.numero === 3) expect(seance.exercices[0].groupes.map((g) => g.cible_valeur)).toEqual([120, 130, 140].map((c) => c + 5 * (w - 1)));

        // Semaine précédente en gris, à partir de la semaine 2.
        if (w > 1) expect(seance.exercices.every((e) => e.semainePrecedente.length > 0)).toBe(true);
        else expect(seance.exercices.every((e) => e.semainePrecedente.length === 0)).toBe(true);

        expect(await faireLaSeance(seance, jour)).toBe(attendues);

        const commencee = await chargerSemaine(A, bloc, w, jour);
        expect(commencee.seances.find((x) => x.id === s.id)?.etat).toBe("commencee");

        const retour = await envoyerRetour(A, { seanceId: s.id, rpeSeance: 8, sommeil: 4, douleur: s.numero === 3 ? "lombaires, 2/5" : null, commentaire: `S${w} séance ${s.numero}` }, jour);
        expect(retour.rpe_seance).toBe(8);
      }

      const apres = await chargerSemaine(A, bloc, w, jour);
      expect(apres.faites).toBe(4);
      expect(apres.seances.every((s) => s.date_realisee !== null)).toBe(true);
    });
  }

  it("relit tout le bloc une fois terminé : 16 séances faites, plus rien de modifiable", async () => {
    const bloc = (await chargerBlocCourant(A, APRES_LE_BLOC))!;
    for (let w = 1; w <= 4; w++) {
      const semaine = await chargerSemaine(A, bloc, w, APRES_LE_BLOC);
      expect(semaine.etat).toBe("passee");
      expect(semaine.faites).toBe(4);
    }
    const series = ok(await A.from("serie_realisee").select("id"));
    expect(series.length).toBe(4 * (6 + 6 + 6 + 7));
  });
});

describe("calendrier : on ne saisit que la semaine en cours", () => {
  it("refuse une saisie dans une semaine passée ou à venir", async () => {
    const bloc = (await chargerBlocCourant(A, jourDeSemaine(2)))!;
    const s1 = (await chargerSemaine(A, bloc, 1, jourDeSemaine(2))).seances[0];
    const seance1 = (await chargerSeance(A, s1.id, jourDeSemaine(2)))!;
    expect(seance1.modifiable).toBe(false);
    const g = seance1.exercices[0].groupes[0];
    await expect(enregistrerSerie(A, { groupeId: g.id, indexSerie: 1, reps: 3, charge: 999, rpe: 9 }, jourDeSemaine(2))).rejects.toThrow(/terminée/);
    await expect(envoyerRetour(A, { seanceId: s1.id, rpeSeance: 9, sommeil: 1, douleur: null, commentaire: "réécrit" }, jourDeSemaine(2))).rejects.toThrow(/terminée/);

    const s4 = (await chargerSemaine(A, bloc, 4, jourDeSemaine(2))).seances[0];
    const seance4 = (await chargerSeance(A, s4.id, jourDeSemaine(2)))!;
    await expect(enregistrerSerie(A, { groupeId: seance4.exercices[0].groupes[0].id, indexSerie: 1, reps: 3, charge: 100, rpe: 7 }, jourDeSemaine(2))).rejects.toThrow(/pas encore ouverte/);
  });
});

describe("isolation : l'athlète B ne voit rien du bloc de A", () => {
  it("n'a aucun bloc, et ne charge aucune séance de A même par identifiant", async () => {
    expect(await chargerBlocCourant(B, jourDeSemaine(1))).toBeNull();
    const seances = ok(await admin.from("seance").select("id").eq("bloc_id", blocId));
    for (const s of seances) expect(await chargerSeance(B, s.id, jourDeSemaine(1))).toBeNull();
  });

  it("ne peut rien saisir dans le bloc de A", async () => {
    const g = ok(await admin.from("groupe_series").select("id, seance:seance_id!inner(bloc_id, semaine)").eq("seance.bloc_id", blocId).eq("seance.semaine", 1).limit(1).single());
    await expect(enregistrerSerie(B, { groupeId: g.id, indexSerie: 1, reps: 1, charge: 1, rpe: 7 }, jourDeSemaine(1))).rejects.toThrow(/introuvable/);
  });
});
