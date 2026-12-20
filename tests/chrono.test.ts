/**
 * Lot 2, étape 5 : le relevé du critère « un bloc 4×4 en moins de 15 minutes ».
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { admin, connecterParLienMagique, ok, supprimerComptes } from "./support/supabase";
import { chargerEdition, creerBloc, enregistrerPrescription } from "@/lib/coach/bloc";
import { chronometrerBloc, mesurerCreation, rapport } from "../scripts/chrono";

const t0 = new Date("2027-01-04T09:00:00Z");
const min = (m: number) => new Date(t0.getTime() + m * 60_000);

describe("mesurerCreation", () => {
  it("prend la dernière séance écrite comme fin", () => {
    const r = mesurerCreation(t0, [
      { semaine: 1, numero: 1, ecriteLe: min(3) },
      { semaine: 1, numero: 2, ecriteLe: min(12.5) },
      { semaine: 2, numero: 1, ecriteLe: min(3) },
      { semaine: 2, numero: 2, ecriteLe: min(12.5) },
    ]);
    expect(r.dureeMs).toBe(12.5 * 60_000);
    expect(r.complet).toBe(true);
    expect(r.tenu).toBe(true);
    expect(r.parSemaine).toEqual([
      { semaine: 1, ecrites: 2, total: 2, minute: 12.5 },
      { semaine: 2, ecrites: 2, total: 2, minute: 12.5 },
    ]);
  });

  it("15 minutes pile ne tient pas le critère", () => {
    expect(mesurerCreation(t0, [{ semaine: 1, numero: 1, ecriteLe: min(15) }]).tenu).toBe(false);
  });

  it("un bloc incomplet n'est pas jugé, même rapide", () => {
    const r = mesurerCreation(t0, [
      { semaine: 1, numero: 1, ecriteLe: min(2) },
      { semaine: 1, numero: 2, ecriteLe: null },
    ]);
    expect(r.complet).toBe(false);
    expect(r.tenu).toBe(false);
    expect(r.ecrites).toBe(1);
  });

  it("aucune séance écrite : ni fin ni durée", () => {
    const r = mesurerCreation(t0, [{ semaine: 1, numero: 1, ecriteLe: null }]);
    expect(r.fin).toBeNull();
    expect(r.dureeMs).toBeNull();
  });
});

describe("chronometrerBloc, sur la base", () => {
  const run = Date.now().toString(36);
  let coach: SupabaseClient;
  let comptes: string[] = [];
  let blocId: string;
  let athlete: string;
  let squat: string;

  beforeAll(async () => {
    squat = ok(await admin.from("exercice").select("id").eq("nom", "Squat Comp").single()).id;
    const c = await connecterParLienMagique(`chrono-c-${run}@test.local`);
    coach = c.client;
    comptes = [c.userId];
    ok(await admin.from("coach").insert({ user_id: c.userId, nom: `Coach ${run}` }));
    athlete = ok(await admin.from("athlete").insert({ nom: `Chrono ${run}` }).select("id").single()).id;
    blocId = await creerBloc(coach, { athleteId: athlete, nom: `Chrono ${run}`, type: "Force", objectif: "", dateDebut: "2027-01-04", nbSemaines: 2, nbSeances: 2 });
  });

  afterAll(async () => {
    await admin.from("athlete").delete().eq("id", athlete);
    await supprimerComptes(comptes);
  });

  it("compte les séances écrites et date la dernière", async () => {
    const avant = await chronometrerBloc(admin, blocId);
    expect(avant.releve.ecrites).toBe(0);
    expect(rapport(avant)).toContain("Aucune séance écrite");

    // Séance 1 de la semaine 1 avec un incrément : la semaine 2 se génère dans le même enregistrement.
    const s11 = (await chargerEdition(coach, blocId, 1, 1))!.ouverte!.id;
    await enregistrerPrescription(coach, s11, "Squat", [{ exerciceId: squat, format: "3x3", cibles: "@7", increments: "+1 RPE" }], { generer: true });
    const milieu = await chronometrerBloc(admin, `Chrono ${run}`);
    expect(milieu.releve.ecrites).toBe(2);
    expect(rapport(milieu)).toContain("pas encore mesurable, 2 séance(s) non écrite(s)");

    const s12 = (await chargerEdition(coach, blocId, 1, 2))!.ouverte!.id;
    await enregistrerPrescription(coach, s12, "Squat 2", [{ exerciceId: squat, format: "4x4", cibles: "@6", increments: "+1 RPE" }], { generer: true });
    const fin = await chronometrerBloc(admin, blocId);
    expect(fin.bloc.taille).toBe("2 × 2");
    expect(fin.releve.complet).toBe(true);
    expect(fin.releve.tenu).toBe(true);
    expect(fin.releve.dureeMs).toBeLessThan(60_000);
    expect(rapport(fin)).toContain("Critère < 15 min : TENU");
  });

  it("un nom introuvable est refusé", async () => {
    await expect(chronometrerBloc(admin, "nom qui n'existe pas " + run)).rejects.toThrow("0 trouvé(s)");
  });
});
