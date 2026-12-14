/**
 * Étape 5 : le coach crée un bloc, écrit chaque séance à la main, le publie ; l'athlète le reçoit.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { admin, connecterParLienMagique, ok, supprimerComptes } from "./support/supabase";
import { ajouterJours } from "@/lib/dates";
import { lireCible, lireFormat, lireLigne, ecrireLigne } from "@/lib/coach/format";
import { chargerEdition, creerBloc, enregistrerPrescription, modifierCadre, publierBloc, SaisieInvalide, supprimerBrouillon, type LigneSaisie } from "@/lib/coach/bloc";
import { chargerBlocCourant, chargerSeance, enregistrerSerie } from "@/lib/athlete/donnees";

describe("lecture du format et des cibles", () => {
  it("un format = des groupes, séparés par « puis »", () => {
    expect(lireFormat("3x3")).toEqual({ ok: true, valeur: [{ nb_series: 3, reps: 3 }] });
    expect(lireFormat("1x3 puis 2x4")).toEqual({ ok: true, valeur: [{ nb_series: 1, reps: 3 }, { nb_series: 2, reps: 4 }] });
    expect(lireFormat("1 × 3 + 2X4").ok).toBe(true);
    expect(lireFormat("3 séries de 5").ok).toBe(false);
    expect(lireFormat("21x3").ok).toBe(false);
  });

  it("chaque type de cible, jamais une chaîne libre", () => {
    expect(lireCible("@7")).toEqual({ ok: true, valeur: { type: "rpe", valeur: 7 } });
    expect(lireCible("RPE 7,5")).toEqual({ ok: true, valeur: { type: "rpe", valeur: 7.5 } });
    expect(lireCible("62,5 kg")).toEqual({ ok: true, valeur: { type: "kg", valeur: 62.5 } });
    expect(lireCible("120")).toEqual({ ok: true, valeur: { type: "kg", valeur: 120 } });
    expect(lireCible("20 kg/hal")).toEqual({ ok: true, valeur: { type: "par_haltere", valeur: 20 } });
    expect(lireCible("70 %")).toEqual({ ok: true, valeur: { type: "pourcentage_max", valeur: 70 } });
    expect(lireCible("-10%")).toEqual({ ok: true, valeur: { type: "backoff", valeur: -10 } });
    expect(lireCible("−10 %")).toEqual({ ok: true, valeur: { type: "backoff", valeur: -10 } });
    expect(lireCible("")).toEqual({ ok: true, valeur: { type: "libre", valeur: null } });
    expect(lireCible("@11").ok).toBe(false);
    expect(lireCible("lourd").ok).toBe(false);
  });

  it("une cible pour tous les groupes, ou une par groupe", () => {
    const montant = lireLigne("1x3 puis 1x3 puis 1x3", "120 puis 130 puis 140");
    expect(montant.ok && montant.valeur.map((g) => g.cible_valeur)).toEqual([120, 130, 140]);
    const backoff = lireLigne("1x3 puis 2x4", "@7 puis -10 %");
    expect(backoff.ok && backoff.valeur.map((g) => g.cible_type)).toEqual(["rpe", "backoff"]);
    expect(lireLigne("3x8", "").ok).toBe(true);
    expect(lireLigne("1x3 puis 2x4", "@7 puis -10 % puis @8").ok).toBe(false);
    expect(lireLigne("3x3", "-10 %").ok).toBe(false); // back-off sans série précédente
  });

  it("se relit à l'identique", () => {
    for (const [format, cibles] of [["3x3", "@6"], ["1x3 puis 2x4", "@7 puis -10 %"], ["1x3 puis 1x3", "120 kg puis 130 kg"], ["3x8", ""], ["3x10", "20 kg/hal"]]) {
      const lu = lireLigne(format, cibles);
      expect(lu.ok).toBe(true);
      if (lu.ok) expect(ecrireLigne(lu.valeur)).toEqual({ format, cibles });
    }
  });
});

const run = Date.now().toString(36);
const DEBUT = "2027-06-07"; // un lundi
let A: SupabaseClient;
let coach: SupabaseClient;
let comptes: string[] = [];
let athleteA: string;
let blocId: string;
const exo: Record<string, string> = {};

beforeAll(async () => {
  for (const e of ok(await admin.from("exercice").select("id, nom"))) exo[e.nom] = e.id;
  const a = await connecterParLienMagique(`creation-a-${run}@test.local`);
  const c = await connecterParLienMagique(`creation-c-${run}@test.local`);
  A = a.client;
  coach = c.client;
  comptes = [a.userId, c.userId];
  ok(await admin.from("coach").insert({ user_id: c.userId, nom: `Coach ${run}` }));
  athleteA = ok(await admin.from("athlete").insert({ nom: `Création A ${run}`, user_id: a.userId }).select("id").single()).id;
});

afterAll(async () => {
  const blocs = ok(await admin.from("bloc").select("id").eq("athlete_id", athleteA)).map((b) => b.id);
  const seances = ok(await admin.from("seance").select("id").in("bloc_id", blocs)).map((s) => s.id);
  const groupes = ok(await admin.from("groupe_series").select("id").in("seance_id", seances)).map((g) => g.id);
  await admin.from("serie_realisee").delete().in("groupe_series_id", groupes);
  await admin.from("athlete").delete().eq("id", athleteA);
  await admin.from("coach").delete().in("user_id", comptes);
  await supprimerComptes(comptes);
});

const seanceType = (w: number, n: number): LigneSaisie[] =>
  n % 2
    ? [
        { exerciceId: exo["Squat Pause 2 ct"], format: "3x3", cibles: `@${5 + w}` },
        { exerciceId: exo["Bench tempo 3-2-0"], format: "1x3 puis 2x4", cibles: `@${5 + w} puis -10 %`, consigne: "Coudes serrés." },
        { exerciceId: exo["Tirage vertical"], format: "3x8", cibles: "" },
      ]
    : [{ exerciceId: exo["Deadlift Comp"], format: "1x3 puis 1x3 puis 1x3", cibles: `${120 + 5 * w} puis ${130 + 5 * w} puis ${140 + 5 * w}` }];

describe("le coach crée un bloc de 4 × 4 à la main", () => {
  it("crée le cadre en brouillon, avec ses 16 séances vides", async () => {
    blocId = await creerBloc(coach, { athleteId: athleteA, nom: `Bloc 5 ${run}`, type: "Construction", objectif: "Tester la création", dateDebut: DEBUT, nbSemaines: 4, nbSeances: 4 });
    const bloc = ok(await admin.from("bloc").select("etat, date_fin").eq("id", blocId).single());
    expect(bloc).toEqual({ etat: "brouillon", date_fin: ajouterJours(DEBUT, 27) });
    const e = (await chargerEdition(coach, blocId, 1, 1))!;
    expect(e.seances).toHaveLength(16);
    expect(e.ouverte?.lignes).toEqual([]);
  });

  it("le brouillon reste invisible pour l'athlète", async () => {
    expect(await chargerBlocCourant(A, DEBUT)).toBeNull();
    expect(ok(await A.from("seance").select("id").eq("bloc_id", blocId))).toEqual([]);
  });

  it("écrit chacune des 16 séances, semaine par semaine", async () => {
    const e = (await chargerEdition(coach, blocId, 1, 1))!;
    for (const s of e.seances) await enregistrerPrescription(coach, s.id, s.numero % 2 ? "Squat / Bench" : "Deadlift", seanceType(s.semaine, s.numero));

    const s1 = (await chargerEdition(coach, blocId, 3, 1))!;
    expect(s1.ouverte?.nom).toBe("Squat / Bench");
    expect(s1.ouverte?.lignes.map(({ format, cibles, consigne }) => ({ format, cibles, consigne }))).toEqual([
      { format: "3x3", cibles: "@8", consigne: "" },
      { format: "1x3 puis 2x4", cibles: "@8 puis -10 %", consigne: "Coudes serrés." },
      { format: "3x8", cibles: "", consigne: "" },
    ]);
    const groupes = ok(await admin.from("groupe_series").select("id").in("seance_id", e.seances.map((s) => s.id)));
    expect(groupes).toHaveLength(8 * 4 + 8 * 3); // 3x3 + (1x3, 2x4) + 3x8 = 4 groupes ; 3 charges montantes = 3 groupes
  });

  it("une ligne fautive est signalée par son numéro, et rien n'est écrit", async () => {
    const e = (await chargerEdition(coach, blocId, 1, 2))!;
    await expect(enregistrerPrescription(coach, e.ouverte!.id, null, [seanceType(1, 2)[0], { exerciceId: exo["Hip Thrust"], format: "3 séries", cibles: "" }])).rejects.toThrow(/Ligne 2/);
    await expect(enregistrerPrescription(coach, e.ouverte!.id, null, [{ exerciceId: "00000000-0000-0000-0000-000000000000", format: "3x3", cibles: "" }])).rejects.toThrow();
    // La transaction a été annulée : l'ancienne prescription est intacte.
    const apres = (await chargerEdition(coach, blocId, 1, 2))!;
    expect(apres.ouverte?.lignes.map((l) => l.format)).toEqual(["1x3 puis 1x3 puis 1x3"]);
    expect(apres.ouverte?.nom).toBe("Deadlift");
  });

  it("l'athlète ne peut ni créer ni écrire de prescription", async () => {
    await expect(creerBloc(A, { athleteId: athleteA, nom: "Pirate", dateDebut: DEBUT, nbSemaines: 1, nbSeances: 1 })).rejects.toThrow();
    const e = (await chargerEdition(coach, blocId, 1, 1))!;
    await expect(enregistrerPrescription(A, e.ouverte!.id, null, [{ exerciceId: exo["Squat Comp"], format: "1x1", cibles: "@10" }])).rejects.toThrow();
  });

  it("publié, le bloc arrive chez l'athlète tel qu'écrit", async () => {
    await modifierCadre(coach, blocId, { nom: `Bloc 5 ${run}`, type: "Force", objectif: "Tester la création", dateDebut: DEBUT });
    await publierBloc(coach, blocId);
    const bloc = (await chargerBlocCourant(A, DEBUT))!;
    expect(bloc).toMatchObject({ id: blocId, type: "Force" });
    const e = (await chargerEdition(coach, blocId, 1, 1))!;
    const seance = (await chargerSeance(A, e.ouverte!.id, DEBUT))!;
    expect(seance.exercices.map((x) => x.nom)).toEqual(["Squat Pause 2 ct", "Bench tempo 3-2-0", "Tirage vertical"]);
    expect(seance.exercices[0].consigne).toBe("Pause 2 temps en bas."); // consigne de la bibliothèque
    expect(seance.exercices[1].consigne).toBe("Coudes serrés."); // consigne propre à la séance
    expect(seance.exercices[1].groupes.map((g) => g.nb_series)).toEqual([1, 2]);
  });

  it("une séance commencée par l'athlète ne change plus ; les autres oui", async () => {
    const e = (await chargerEdition(coach, blocId, 1, 1))!;
    const seance = (await chargerSeance(A, e.ouverte!.id, DEBUT))!;
    await enregistrerSerie(A, { groupeId: seance.exercices[0].groupes[0].id, indexSerie: 1, reps: 3, charge: 100, rpe: 6 }, DEBUT);
    await expect(enregistrerPrescription(coach, e.ouverte!.id, null, seanceType(1, 1))).rejects.toThrow(SaisieInvalide);
    expect((await chargerEdition(coach, blocId, 1, 1))!.seances.find((s) => s.semaine === 1 && s.numero === 1)?.commencee).toBe(true);

    const s4 = (await chargerEdition(coach, blocId, 4, 1))!;
    await enregistrerPrescription(coach, s4.ouverte!.id, "Squat / Bench", [{ exerciceId: exo["Squat Comp"], format: "1x1", cibles: "@9" }]);
    expect((await chargerEdition(coach, blocId, 4, 1))!.ouverte?.lignes.map((l) => l.cibles)).toEqual(["@9"]);
  });

  it("seul un brouillon se supprime", async () => {
    await expect(supprimerBrouillon(coach, blocId)).rejects.toThrow(SaisieInvalide);
    const autre = await creerBloc(coach, { athleteId: athleteA, nom: "À jeter", dateDebut: DEBUT, nbSemaines: 1, nbSeances: 2 });
    await supprimerBrouillon(coach, autre);
    expect(ok(await admin.from("seance").select("id").eq("bloc_id", autre))).toEqual([]);
  });

  it("refuse un cadre invalide", async () => {
    await expect(creerBloc(coach, { athleteId: athleteA, nom: " ", dateDebut: DEBUT, nbSemaines: 4, nbSeances: 4 })).rejects.toThrow(/nom/);
    await expect(creerBloc(coach, { athleteId: athleteA, nom: "x", dateDebut: DEBUT, nbSemaines: 0, nbSeances: 4 })).rejects.toThrow(/semaines/);
  });
});
