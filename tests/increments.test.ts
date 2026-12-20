/**
 * Lot 2, étape 3 : la semaine 1 et ses incréments génèrent les semaines 2 à n.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { admin, connecterParLienMagique, ok, supprimerComptes } from "./support/supabase";
import { cibleEnSemaine, ecrireIncrements, lireIncrements, lireLigne, type Pas } from "@/lib/coach/format";
import { chargerEdition, creerBloc, enregistrerPrescription, lignesEnGroupes, publierBloc, SaisieInvalide, type LigneSaisie } from "@/lib/coach/bloc";

/** Cibles des semaines 1 à n d'une ligne, groupe par groupe, en texte court. */
function semaines(format: string, cibles: string, increments: string, n = 4): (number | null)[][] {
  const l = lireLigne(format, cibles);
  if (!l.ok) throw new Error(l.message);
  const inc = lireIncrements(increments, l.valeur, n);
  if (!inc.ok) throw new Error(inc.message);
  return l.valeur.map((g, i) =>
    Array.from({ length: n }, (_, w) => {
      const c = cibleEnSemaine(g, inc.valeur[i], w + 1);
      if (!c.ok) throw new Error(c.message);
      return c.valeur;
    }),
  );
}

describe("incréments : les exemples relevés dans les sheets", () => {
  it("+1 RPE avec palier en semaine 4 : @6, @7, @8, @8 (Diego, bloc 1)", () => {
    expect(semaines("3x3", "@6", "+1 / +1 / 0")).toEqual([[6, 7, 8, 8]]);
  });

  it("+5 kg : 50, 55, 60, 65 (Quentin, bloc 2)", () => {
    expect(semaines("3x5", "50 kg", "+5 kg")).toEqual([[50, 55, 60, 65]]);
  });

  it("+5 kg sur une série montante : 60 / 67,5 / 75 puis 65 / 72,5 / 80 (Quentin, bloc 3)", () => {
    expect(semaines("1x5 puis 1x5 puis 1x5", "60 puis 67,5 puis 75", "+5", 2)).toEqual([
      [60, 65],
      [67.5, 72.5],
      [75, 80],
    ]);
  });

  it("+10 kg : 210, 220 (Lyam, bloc 19)", () => {
    expect(semaines("1x2", "210", "+10 kg", 2)).toEqual([[210, 220]]);
  });

  it("aucun : 3x8 @8 chaque semaine (accessoires)", () => {
    expect(semaines("3x8", "@8", "aucun")).toEqual([[8, 8, 8, 8]]);
    expect(semaines("3x8", "@8", "")).toEqual([[8, 8, 8, 8]]);
  });
});

describe("incréments : lecture", () => {
  it("le back-off et le libre ignorent un incrément unique", () => {
    expect(semaines("1x3 puis 2x4", "@6 puis -10 %", "+1 RPE")).toEqual([
      [6, 7, 8, 9],
      [-10, -10, -10, -10],
    ]);
  });

  it("un incrément par groupe, avec « puis »", () => {
    expect(semaines("1x3 puis 1x3", "100 puis 110", "+5 puis +2,5")).toEqual([
      [100, 105, 110, 115],
      [110, 112.5, 115, 117.5],
    ]);
  });

  it("une décharge se note avec un pas négatif", () => {
    expect(semaines("3x5", "70 %", "+5 / +5 / −15 %")).toEqual([[70, 75, 80, 65]]);
  });

  it("refuse les incohérences, avec un message clair", () => {
    const rpe = [{ cible_type: "rpe" as const }];
    const pas = (t: string, g: { cible_type: "rpe" | "libre" | "backoff" | "kg" }[] = rpe, n = 4) => lireIncrements(t, g, n);
    expect(pas("+5 kg")).toMatchObject({ ok: false, message: expect.stringMatching(/kg sur une cible en RPE/) });
    expect(pas("+1", [{ cible_type: "libre" }])).toMatchObject({ ok: false });
    expect(pas("+1 puis +1", [{ cible_type: "rpe" }, { cible_type: "backoff" }])).toMatchObject({ ok: false, message: expect.stringMatching(/back-off/) });
    expect(pas("+1 / +1")).toMatchObject({ ok: false, message: expect.stringMatching(/2 pas pour 3 semaines/) });
    expect(pas("+1", rpe, 1)).toMatchObject({ ok: false });
    expect(pas("plus un")).toMatchObject({ ok: false });
    expect(pas("0")).toEqual({ ok: true, valeur: [null] });
  });

  it("refuse une semaine générée hors bornes, ligne et semaine nommées", () => {
    const ligne = (cibles: string, increments: string): LigneSaisie => ({ exerciceId: "x", format: "3x3", cibles, increments });
    expect(() => lignesEnGroupes([ligne("@6", ""), ligne("@8", "+1 RPE")], 4)).toThrow("Ligne 2 : semaine 4 : @11, un RPE va de 1 à 10.");
    expect(() => lignesEnGroupes([ligne("10 kg", "-5 kg")], 4)).toThrow(/semaine 3 : 0 kg/);
  });

  it("se relit à l'identique", () => {
    const cas: [string, string, string][] = [
      ["3x3", "@6", "+1 RPE"],
      ["3x3", "@6", "+1 / +1 / 0 RPE"],
      ["3x5", "50 kg", "+5 kg"],
      ["1x3 puis 2x4", "@6 puis -10 %", "+1 RPE"],
      ["1x3 puis 1x3", "100 kg puis 110 kg", "+5 kg puis +2,5 kg"],
      ["3x10", "20 kg/hal", "+2 kg"],
      ["3x8", "@8", ""],
    ];
    for (const [format, cibles, increments] of cas) {
      const l = lireLigne(format, cibles);
      const inc = l.ok ? lireIncrements(increments, l.valeur, 4) : null;
      expect(inc?.ok).toBe(true);
      if (l.ok && inc?.ok) expect(ecrireIncrements(l.valeur, inc.valeur as Pas[])).toBe(increments);
    }
  });
});

// ---------------------------------------------------------------------------

const run = Date.now().toString(36);
let A: SupabaseClient;
let coach: SupabaseClient;
let comptes: string[] = [];
let athleteA: string;
let blocId: string;
const exo: Record<string, string> = {};

beforeAll(async () => {
  for (const e of ok(await admin.from("exercice").select("id, nom"))) exo[e.nom] = e.id;
  const a = await connecterParLienMagique(`incr-a-${run}@test.local`);
  const c = await connecterParLienMagique(`incr-c-${run}@test.local`);
  A = a.client;
  coach = c.client;
  comptes = [a.userId, c.userId];
  ok(await admin.from("coach").insert({ user_id: c.userId, nom: `Coach ${run}` }));
  athleteA = ok(await admin.from("athlete").insert({ nom: `Incr A ${run}`, user_id: a.userId }).select("id").single()).id;
  // Bloc commencé aujourd'hui moins 14 jours : la semaine 3 est en cours, l'athlète peut y saisir.
  const debut = new Date(Date.now() - 14 * 864e5).toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
  const lundi = new Date(`${debut}T12:00:00Z`);
  lundi.setUTCDate(lundi.getUTCDate() - ((lundi.getUTCDay() + 6) % 7));
  blocId = await creerBloc(coach, { athleteId: athleteA, nom: "Incréments", dateDebut: lundi.toISOString().slice(0, 10), nbSemaines: 4, nbSeances: 2 });
});

afterAll(async () => {
  const seances = ok(await admin.from("seance").select("id").eq("bloc_id", blocId)).map((s) => s.id);
  const groupes = ok(await admin.from("groupe_series").select("id").in("seance_id", seances)).map((g) => g.id);
  await admin.from("serie_realisee").delete().in("groupe_series_id", groupes);
  await admin.from("athlete").delete().eq("id", athleteA);
  await admin.from("coach").delete().in("user_id", comptes);
  await supprimerComptes(comptes);
});

const seanceS1 = (): LigneSaisie[] => [
  { exerciceId: exo["Squat Pause 2 ct"], format: "3x3", cibles: "@6", increments: "+1 / +1 / 0", consigne: "" },
  { exerciceId: exo["Bench tempo 3-2-0"], format: "1x3 puis 2x4", cibles: "@6 puis -10 %", increments: "+1 RPE", consigne: "Coudes serrés." },
  { exerciceId: exo["Tirage vertical"], format: "3x8", cibles: "", increments: "", consigne: "" },
];

async function cibles(semaine: number, numero = 1) {
  const e = (await chargerEdition(coach, blocId, semaine, numero))!;
  return e.ouverte!.lignes.map((l) => l.cibles);
}

describe("génération des semaines 2 à n", () => {
  it("enregistrer sans générer laisse les semaines suivantes vides", async () => {
    const e = (await chargerEdition(coach, blocId, 1, 1))!;
    const r = await enregistrerPrescription(coach, e.ouverte!.id, "Squat / Bench", seanceS1());
    expect(r).toEqual({ generees: [], laissees: [] });
    expect(await cibles(2)).toEqual([]);
  });

  it("la semaine 1 rouverte réaffiche ses incréments", async () => {
    const e = (await chargerEdition(coach, blocId, 1, 1))!;
    expect(e.ouverte!.lignes.map((l) => l.increments)).toEqual(["+1 / +1 / 0 RPE", "+1 RPE", ""]);
  });

  it("générer écrit la même séance des semaines 2 à 4, nom et consignes compris", async () => {
    const e = (await chargerEdition(coach, blocId, 1, 1))!;
    const r = await enregistrerPrescription(coach, e.ouverte!.id, "Squat / Bench", seanceS1(), { generer: true });
    expect(r).toEqual({ generees: [2, 3, 4], laissees: [] });
    expect(await cibles(2)).toEqual(["@7", "@7 puis -10 %", ""]);
    expect(await cibles(3)).toEqual(["@8", "@8 puis -10 %", ""]);
    expect(await cibles(4)).toEqual(["@8", "@9 puis -10 %", ""]);
    const s4 = (await chargerEdition(coach, blocId, 4, 1))!;
    expect(s4.ouverte!.nom).toBe("Squat / Bench");
    expect(s4.ouverte!.lignes.map((l) => l.consigne)).toEqual(["", "Coudes serrés.", ""]);
    expect(s4.ouverte!.lignes.every((l) => l.increments === "")).toBe(true); // les règles restent sur la semaine 1
    expect(await cibles(1, 2)).toEqual([]); // la séance 2 n'est pas touchée
  });

  it("une semaine générée se modifie seule ; ses incréments sont refusés", async () => {
    const s3 = (await chargerEdition(coach, blocId, 3, 1))!;
    await enregistrerPrescription(coach, s3.ouverte!.id, "Squat / Bench", [{ exerciceId: exo["Squat Pause 2 ct"], format: "3x2", cibles: "@8,5" }]);
    expect(await cibles(3)).toEqual(["@8,5"]);
    expect(await cibles(4)).toEqual(["@8", "@9 puis -10 %", ""]);
    await expect(enregistrerPrescription(coach, s3.ouverte!.id, null, [{ exerciceId: exo["Squat Pause 2 ct"], format: "3x2", cibles: "@8", increments: "+1" }])).rejects.toThrow("Les incréments se donnent en semaine 1.");
  });

  it("une séance commencée par l'athlète est laissée telle quelle, les autres sont générées", async () => {
    await publierBloc(coach, blocId);
    const s3 = (await chargerEdition(coach, blocId, 3, 1))!;
    const g = ok(await admin.from("groupe_series").select("id").eq("seance_id", s3.ouverte!.id).order("ordre"))[0];
    ok(await A.from("serie_realisee").insert({ groupe_series_id: g.id, index_serie: 1, reps: 2, charge: 150, rpe: 8.5 }));
    const e = (await chargerEdition(coach, blocId, 1, 1))!;
    const lignes = seanceS1();
    lignes[0].cibles = "@5";
    const r = await enregistrerPrescription(coach, e.ouverte!.id, "Squat / Bench", lignes, { generer: true });
    expect(r).toEqual({ generees: [2, 4], laissees: [3] });
    expect(await cibles(3)).toEqual(["@8,5"]);
    expect(await cibles(4)).toEqual(["@7", "@9 puis -10 %", ""]);
  });

  it("l'athlète ne peut ni enregistrer ni générer", async () => {
    const e = (await chargerEdition(coach, blocId, 1, 2))!;
    await expect(enregistrerPrescription(A, e.ouverte!.id, null, seanceS1(), { generer: true })).rejects.toThrow();
    expect(await cibles(1, 2)).toEqual([]);
  });
});

it("SaisieInvalide reste la classe des refus de saisie", () => {
  expect(() => lignesEnGroupes([{ exerciceId: "", format: "3x3", cibles: "" }])).toThrow(SaisieInvalide);
});
