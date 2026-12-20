/**
 * Lot 2, étape 4 : dupliquer un bloc, l'enregistrer comme template, créer depuis un template.
 * Les charges (kg, kg/hal.) ne passent jamais d'un bloc à l'autre.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { admin, connecterParLienMagique, ok, supprimerComptes } from "./support/supabase";
import { chargerEdition, creerBloc, enregistrerPrescription, publierBloc, SaisieInvalide, type LigneSaisie } from "@/lib/coach/bloc";
import { creerDepuisTemplate, dupliquerBloc, enregistrerTemplate, listerTemplates, supprimerTemplate } from "@/lib/coach/modeles";

const run = Date.now().toString(36);
let A: SupabaseClient;
let coach: SupabaseClient;
let comptes: string[] = [];
let athleteA: string;
let athleteB: string;
let source: string;
let copie: string;
let templateId: string;
const exo: Record<string, string> = {};

beforeAll(async () => {
  for (const e of ok(await admin.from("exercice").select("id, nom"))) exo[e.nom] = e.id;
  const a = await connecterParLienMagique(`modele-a-${run}@test.local`);
  const c = await connecterParLienMagique(`modele-c-${run}@test.local`);
  A = a.client;
  coach = c.client;
  comptes = [a.userId, c.userId];
  ok(await admin.from("coach").insert({ user_id: c.userId, nom: `Coach ${run}` }));
  athleteA = ok(await admin.from("athlete").insert({ nom: `Modèle A ${run}`, user_id: a.userId }).select("id").single()).id;
  athleteB = ok(await admin.from("athlete").insert({ nom: `Modèle B ${run}` }).select("id").single()).id;

  source = await creerBloc(coach, { athleteId: athleteA, nom: "Force 1", type: "Force", objectif: "Monter le squat.", dateDebut: "2027-06-07", nbSemaines: 2, nbSeances: 2 });
  const s11 = (await chargerEdition(coach, source, 1, 1))!.ouverte!.id;
  const lignes: LigneSaisie[] = [
    { exerciceId: exo["Squat Comp"], format: "3x3", cibles: "120 kg", increments: "+5 kg" },
    { exerciceId: exo["Bench Comp"], format: "1x3 puis 2x4", cibles: "@7 puis -10 %", increments: "+1 RPE", consigne: "Pause marquée." },
    { exerciceId: exo["Bench Haltères"], format: "3x10", cibles: "20 kg/hal" },
    { exerciceId: exo["Tirage vertical"], format: "3x8", cibles: "" },
  ];
  await enregistrerPrescription(coach, s11, "Squat / Bench", lignes, { generer: true });
});

afterAll(async () => {
  await admin.from("athlete").delete().in("id", [athleteA, athleteB]);
  await admin.from("template").delete().like("nom", `%${run}%`);
  await admin.from("coach").delete().in("user_id", comptes);
  await supprimerComptes(comptes);
});

async function lignes(blocId: string, semaine: number, numero = 1) {
  return (await chargerEdition(coach, blocId, semaine, numero))!.ouverte!;
}

describe("dupliquer un bloc", () => {
  it("vers un autre athlète : même structure, brouillon, charges vidées", async () => {
    const r = await dupliquerBloc(coach, source, { athleteId: athleteB, nom: "Force 1 — Diego", dateDebut: "2027-07-05" });
    copie = r.id;
    expect(r.videes).toBe(4); // squat et haltères, semaines 1 et 2
    const b = ok(await admin.from("bloc").select("athlete_id, nom, type, objectif, nb_semaines, nb_seances, etat, date_debut").eq("id", copie).single());
    expect(b).toEqual({ athlete_id: athleteB, nom: "Force 1 — Diego", type: "Force", objectif: "Monter le squat.", nb_semaines: 2, nb_seances: 2, etat: "brouillon", date_debut: "2027-07-05" });

    const s1 = await lignes(copie, 1);
    expect(s1.nom).toBe("Squat / Bench");
    expect(s1.lignes.map((l) => [l.format, l.cibles, l.increments, l.consigne])).toEqual([
      ["3x3", "", "+5 kg", ""], // la règle reste : elle signale la charge à redonner
      ["1x3 puis 2x4", "@7 puis -10 %", "+1 RPE", "Pause marquée."],
      ["3x10", "", "", ""],
      ["3x8", "", "", ""],
    ]);
    expect((await lignes(copie, 2)).lignes.map((l) => l.cibles)).toEqual(["", "@8 puis -10 %", "", ""]);
    expect(ok(await admin.from("seance").select("id").eq("bloc_id", copie))).toHaveLength(4);
  });

  it("le bloc source ne bouge pas", async () => {
    expect((await lignes(source, 2)).lignes.map((l) => l.cibles)).toEqual(["125 kg", "@8 puis -10 %", "20 kg/hal", ""]);
  });

  it("la charge à redonner bloque l'enregistrement tant qu'elle manque, puis tout se régénère", async () => {
    const s1 = await lignes(copie, 1);
    const telles = s1.lignes.map((l) => ({ ...l }));
    await expect(enregistrerPrescription(coach, s1.id, s1.nom, telles, { generer: true })).rejects.toThrow("Ligne 1 : Cible vide avec un incrément");
    telles[0].cibles = "100 kg";
    telles[2].cibles = "16 kg/hal";
    await enregistrerPrescription(coach, s1.id, s1.nom, telles, { generer: true });
    expect((await lignes(copie, 2)).lignes.map((l) => l.cibles)).toEqual(["105 kg", "@8 puis -10 %", "16 kg/hal", ""]);
  });
});

describe("templates", () => {
  it("enregistrer un bloc comme template : sans charges, sans athlète", async () => {
    const r = await enregistrerTemplate(coach, source, `Force 2×2 ${run}`);
    templateId = r.id;
    expect(r.videes).toBe(4);
    const t = ok(await admin.from("template").select("nom, type, nb_semaines, nb_seances, contenu").eq("id", templateId).single());
    const texte = JSON.stringify(t.contenu);
    expect(texte).not.toMatch(/"cible_type":"(kg|par_haltere)"/);
    expect(texte).not.toMatch(/120|125/);
    expect(texte).not.toContain(athleteA);
    const liste = (await listerTemplates(coach)).find((x) => x.id === templateId);
    expect(liste).toMatchObject({ nom: `Force 2×2 ${run}`, type: "Force", nb_semaines: 2, nb_seances: 2, ecrites: 2 });
  });

  it("créer un bloc depuis le template", async () => {
    const r = await creerDepuisTemplate(coach, templateId, { athleteId: athleteA, nom: "Force 2", dateDebut: "2027-08-02", type: "Force bis" });
    expect(r.videes).toBe(4); // rappel des charges à redonner
    const b = ok(await admin.from("bloc").select("nom, type, objectif, etat").eq("id", r.id).single());
    expect(b).toEqual({ nom: "Force 2", type: "Force bis", objectif: "Monter le squat.", etat: "brouillon" });
    expect((await lignes(r.id, 1)).lignes.map((l) => l.cibles)).toEqual(["", "@7 puis -10 %", "", ""]);
    expect((await lignes(r.id, 1, 2)).lignes).toEqual([]);
  });

  it("un exercice retiré de la bibliothèque : refus clair, aucun bloc créé", async () => {
    const t = ok(
      await admin
        .from("template")
        .insert({ nom: `Cassé ${run}`, nb_semaines: 1, nb_seances: 1, contenu: { seances: [{ semaine: 1, numero: 1, nom: null, groupes: [{ exercice_id: "00000000-0000-0000-0000-000000000000", ordre: 1, nb_series: 3, reps: 3, cible_type: "libre", cible_valeur: null, consigne: null, regles: [] }] }] } })
        .select("id")
        .single(),
    );
    const avant = ok(await admin.from("bloc").select("id").eq("athlete_id", athleteB)).length;
    await expect(creerDepuisTemplate(coach, t.id, { athleteId: athleteB, nom: "X", dateDebut: "2027-08-02" })).rejects.toThrow(/retiré de la bibliothèque/);
    expect(ok(await admin.from("bloc").select("id").eq("athlete_id", athleteB))).toHaveLength(avant);
  });

  it("l'athlète ne duplique rien et n'enregistre aucun template", async () => {
    await publierBloc(coach, source);
    await expect(dupliquerBloc(A, source, { athleteId: athleteA, nom: "Pirate", dateDebut: "2027-08-02" })).rejects.toThrow();
    await expect(enregistrerTemplate(A, source, `Pirate ${run}`)).rejects.toThrow();
    expect(ok(await admin.from("template").select("id").eq("nom", `Pirate ${run}`))).toHaveLength(0);
    expect(ok(await admin.from("bloc").select("id").eq("nom", "Pirate"))).toHaveLength(0);
  });

  it("supprimer un template ne touche pas aux blocs créés depuis", async () => {
    await supprimerTemplate(coach, templateId);
    expect(ok(await admin.from("template").select("id").eq("id", templateId))).toHaveLength(0);
    expect(ok(await admin.from("bloc").select("id").eq("nom", "Force 2"))).toHaveLength(1);
    await expect(supprimerTemplate(coach, templateId)).rejects.toBeInstanceOf(SaisieInvalide);
  });
});
