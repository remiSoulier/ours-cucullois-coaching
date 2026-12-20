/**
 * Lot 2, étape 1 : table template et écriture de plusieurs séances d'un coup (ecrire_seances).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { admin, anonyme, connecterParLienMagique, ok, supprimerComptes } from "./support/supabase";

const run = Date.now().toString(36);
let A: SupabaseClient;
let coach: SupabaseClient;
let comptes: string[] = [];
let athleteA: string;
let blocId: string;
let s1: string;
let s2: string;
let squat: string;
let tirage: string;

const contenu = { seances: [{ semaine: 1, numero: 1, nom: "Squat", groupes: [] }] };

function groupe(exercice_id: string, ordre: number, cible_type: string, cible_valeur: number | null, regles: { semaine: number; increment: number }[] = []) {
  return { exercice_id, ordre, nb_series: 3, reps: 3, cible_type, cible_valeur, consigne: null, regles };
}

beforeAll(async () => {
  const exos = ok(await admin.from("exercice").select("id, nom").in("nom", ["Squat Comp", "Tirage vertical"]));
  squat = exos.find((e) => e.nom === "Squat Comp")!.id;
  tirage = exos.find((e) => e.nom === "Tirage vertical")!.id;
  const a = await connecterParLienMagique(`lot2-a-${run}@test.local`);
  const c = await connecterParLienMagique(`lot2-c-${run}@test.local`);
  A = a.client;
  coach = c.client;
  comptes = [a.userId, c.userId];
  ok(await admin.from("coach").insert({ user_id: c.userId, nom: `Coach ${run}` }));
  athleteA = ok(await admin.from("athlete").insert({ nom: `Lot2 A ${run}`, user_id: a.userId }).select("id").single()).id;
  blocId = ok(await admin.from("bloc").insert({ athlete_id: athleteA, nom: "B", date_debut: "2027-06-07", nb_semaines: 2, nb_seances: 1, etat: "publie" }).select("id").single()).id;
  const seances = ok(await admin.from("seance").insert([{ bloc_id: blocId, semaine: 1, numero: 1 }, { bloc_id: blocId, semaine: 2, numero: 1 }]).select("id, semaine"));
  s1 = seances.find((s) => s.semaine === 1)!.id;
  s2 = seances.find((s) => s.semaine === 2)!.id;
});

afterAll(async () => {
  const groupes = ok(await admin.from("groupe_series").select("id").in("seance_id", [s1, s2])).map((g) => g.id);
  await admin.from("serie_realisee").delete().in("groupe_series_id", groupes);
  await admin.from("athlete").delete().eq("id", athleteA);
  await admin.from("template").delete().like("nom", `%${run}%`);
  await admin.from("coach").delete().in("user_id", comptes);
  await supprimerComptes(comptes);
});

describe("template : outil du coach seul", () => {
  it("le coach crée, lit, modifie et supprime un template", async () => {
    const t = ok(await coach.from("template").insert({ nom: `Force ${run}`, nb_semaines: 4, nb_seances: 4, contenu }).select("id").single());
    expect(ok(await coach.from("template").select("nom").eq("id", t.id))).toHaveLength(1);
    ok(await coach.from("template").update({ objectif: "Pic" }).eq("id", t.id));
    ok(await coach.from("template").delete().eq("id", t.id));
    expect(ok(await admin.from("template").select("id").eq("id", t.id))).toHaveLength(0);
  });

  it("l'athlète et l'anonyme ne lisent ni n'écrivent aucun template", async () => {
    const t = ok(await admin.from("template").insert({ nom: `Caché ${run}`, nb_semaines: 4, nb_seances: 4, contenu }).select("id").single());
    expect(ok(await A.from("template").select("id"))).toHaveLength(0);
    expect(ok(await anonyme().from("template").select("id"))).toHaveLength(0);
    expect((await A.from("template").insert({ nom: `Pirate ${run}`, nb_semaines: 1, nb_seances: 1, contenu })).error).not.toBeNull();
    await A.from("template").delete().eq("id", t.id);
    expect(ok(await admin.from("template").select("id").eq("id", t.id))).toHaveLength(1);
  });

  it("un contenu sans liste de séances est refusé", async () => {
    const r = await coach.from("template").insert({ nom: `Vide ${run}`, nb_semaines: 4, nb_seances: 4, contenu: {} });
    expect(r.error).not.toBeNull();
  });
});

describe("ecrire_seances : plusieurs séances et leurs incréments, tout ou rien", () => {
  it("écrit S1 avec ses règles et S2 générée, en une fois", async () => {
    ok(await coach.rpc("ecrire_seances", {
      p_seances: [
        { seance_id: s1, nom: "Squat", groupes: [groupe(squat, 1, "rpe", 6, [{ semaine: 2, increment: 1 }]), groupe(tirage, 2, "libre", null)] },
        { seance_id: s2, nom: "Squat", groupes: [groupe(squat, 1, "rpe", 7), groupe(tirage, 2, "libre", null)] },
      ],
    }));
    const g1 = ok(await coach.from("groupe_series").select("id, cible_valeur, regle_progression(semaine, increment)").eq("seance_id", s1).order("ordre"));
    expect(g1.map((g) => Number(g.cible_valeur ?? 0))).toEqual([6, 0]);
    expect(g1[0].regle_progression).toEqual([{ semaine: 2, increment: 1 }]);
    const g2 = ok(await coach.from("groupe_series").select("cible_valeur").eq("seance_id", s2).order("ordre"));
    expect(Number(g2[0].cible_valeur)).toBe(7);
  });

  it("réécrire remplace groupes et règles, sans doublon", async () => {
    ok(await coach.rpc("ecrire_seances", { p_seances: [{ seance_id: s1, nom: "", groupes: [groupe(squat, 1, "kg", 100, [{ semaine: 2, increment: 5 }])] }] }));
    const g = ok(await coach.from("groupe_series").select("id, regle_progression(increment)").eq("seance_id", s1));
    expect(g).toHaveLength(1);
    expect(g[0].regle_progression).toEqual([{ increment: 5 }]);
    expect(ok(await admin.from("seance").select("nom").eq("id", s1).single()).nom).toBeNull();
  });

  it("une cible invalide dans la 2e séance annule aussi la 1re", async () => {
    const r = await coach.rpc("ecrire_seances", {
      p_seances: [
        { seance_id: s1, nom: "Changée", groupes: [groupe(squat, 1, "rpe", 8)] },
        { seance_id: s2, nom: "Changée", groupes: [groupe(squat, 1, "rpe", 12)] },
      ],
    });
    expect(r.error).not.toBeNull();
    expect(ok(await admin.from("groupe_series").select("cible_type").eq("seance_id", s1))[0].cible_type).toBe("kg");
    expect(ok(await admin.from("seance").select("nom").eq("id", s2).single()).nom).toBe("Squat");
  });

  it("l'athlète ne peut pas l'appeler", async () => {
    const r = await A.rpc("ecrire_seances", { p_seances: [{ seance_id: s2, nom: "x", groupes: [] }] });
    expect(r.error?.code).toBe("42501");
    expect(ok(await admin.from("groupe_series").select("id").eq("seance_id", s2))).toHaveLength(2);
  });

  it("une séance commencée par l'athlète bloque tout l'envoi", async () => {
    const g = ok(await admin.from("groupe_series").select("id").eq("seance_id", s2).order("ordre"))[0];
    ok(await A.from("serie_realisee").insert({ groupe_series_id: g.id, index_serie: 1, reps: 3, charge: 100 }));
    const r = await coach.rpc("ecrire_seances", {
      p_seances: [
        { seance_id: s1, nom: "Avant", groupes: [groupe(squat, 1, "rpe", 6)] },
        { seance_id: s2, nom: "Après", groupes: [groupe(squat, 1, "rpe", 6)] },
      ],
    });
    expect(r.error?.code).toBe("23514");
    expect(ok(await admin.from("groupe_series").select("cible_type").eq("seance_id", s1))[0].cible_type).toBe("kg");
  });
});
