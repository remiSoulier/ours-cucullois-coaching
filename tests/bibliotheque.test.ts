/**
 * Lot 2, étape 2 : la bibliothèque d'exercices, tenue par le coach.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { admin, connecterParLienMagique, ok, supprimerComptes } from "./support/supabase";
import { SaisieInvalide } from "@/lib/coach/bloc";
import { ajouterVariante, chargerBibliotheque, modifierVariante, supprimerVariante } from "@/lib/coach/bibliotheque";

const run = Date.now().toString(36);
let A: SupabaseClient;
let coach: SupabaseClient;
let comptes: string[] = [];
let athleteA: string;
let posee: string; // variante posée dans un bloc

beforeAll(async () => {
  const a = await connecterParLienMagique(`biblio-a-${run}@test.local`);
  const c = await connecterParLienMagique(`biblio-c-${run}@test.local`);
  A = a.client;
  coach = c.client;
  comptes = [a.userId, c.userId];
  ok(await admin.from("coach").insert({ user_id: c.userId, nom: `Coach ${run}` }));
  athleteA = ok(await admin.from("athlete").insert({ nom: `Biblio A ${run}`, user_id: a.userId }).select("id").single()).id;
});

afterAll(async () => {
  await admin.from("athlete").delete().eq("id", athleteA); // emporte blocs, séances et groupes
  await admin.from("template").delete().like("nom", `%${run}%`);
  await admin.from("exercice").delete().like("nom", `%${run}%`);
  await admin.from("coach").delete().in("user_id", comptes);
  await supprimerComptes(comptes);
});

describe("bibliothèque", () => {
  it("le coach ajoute une variante, nom nettoyé, consigne facultative", async () => {
    posee = await ajouterVariante(coach, { nom: `  Squat  Pin ${run} `, mouvement: "squat", consigne: "Ancienne consigne." });
    const v = ok(await admin.from("exercice").select("nom, mouvement_parent, consigne_defaut").eq("id", posee).single());
    expect(v).toEqual({ nom: `Squat Pin ${run}`, mouvement_parent: "squat", consigne_defaut: "Ancienne consigne." });
  });

  it("refuse un nom déjà pris, un nom vide ou un mouvement inconnu, avec un message clair", async () => {
    await expect(ajouterVariante(coach, { nom: `Squat Pin ${run}`, mouvement: "squat", consigne: "" })).rejects.toThrow(/existe déjà/);
    await expect(ajouterVariante(coach, { nom: `squat PIN ${run}`, mouvement: "squat", consigne: "" })).rejects.toThrow(/existe déjà/); // casse ignorée
    await expect(ajouterVariante(coach, { nom: " ", mouvement: "squat", consigne: "" })).rejects.toBeInstanceOf(SaisieInvalide);
    await expect(ajouterVariante(coach, { nom: `X ${run}`, mouvement: "jambes", consigne: "" })).rejects.toBeInstanceOf(SaisieInvalide);
  });

  it("l'athlète lit la bibliothèque mais n'y écrit rien", async () => {
    expect(ok(await A.from("exercice").select("id").eq("id", posee))).toHaveLength(1);
    expect((await A.from("exercice").insert({ nom: `Pirate ${run}`, mouvement_parent: "squat" })).error).not.toBeNull();
    await expect(modifierVariante(A, posee, { nom: "Piraté", mouvement: "squat", consigne: "" })).rejects.toMatchObject({ code: "42501" });
    expect(ok(await admin.from("exercice").select("nom").eq("id", posee).single()).nom).toBe(`Squat Pin ${run}`);
  });

  it("compte les blocs où chaque variante est posée", async () => {
    const blocs = ok(await admin.from("bloc").insert([1, 2].map((i) => ({ athlete_id: athleteA, nom: `B${i}`, date_debut: "2027-06-07", nb_semaines: 1, nb_seances: 2 }))).select("id"));
    const seances = ok(await admin.from("seance").insert(blocs.flatMap((b) => [1, 2].map((n) => ({ bloc_id: b.id, semaine: 1, numero: n })))).select("id"));
    // posée dans 3 séances de 2 blocs : une reprend la consigne de la bibliothèque, une a la sienne
    ok(await admin.from("groupe_series").insert(seances.slice(0, 3).map((s, i) => ({ seance_id: s.id, exercice_id: posee, ordre: 1, nb_series: 3, reps: 3, cible_type: "libre", consigne: i === 1 ? "La mienne." : null }))));
    const v = (await chargerBibliotheque(coach, "squat")).find((x) => x.id === posee);
    expect(v?.nbBlocs).toBe(2);
    expect((await chargerBibliotheque(coach, "bench")).some((x) => x.id === posee)).toBe(false);
  });

  it("changer la consigne ne réécrit pas les séances déjà posées", async () => {
    await modifierVariante(coach, posee, { nom: `Squat Pin bas ${run}`, mouvement: "squat", consigne: "Nouvelle consigne." });
    const groupes = ok(await admin.from("groupe_series").select("consigne").eq("exercice_id", posee));
    expect(groupes.map((g) => g.consigne).sort()).toEqual(["Ancienne consigne.", "Ancienne consigne.", "La mienne."]);
    expect(ok(await admin.from("exercice").select("nom, consigne_defaut").eq("id", posee).single())).toEqual({ nom: `Squat Pin bas ${run}`, consigne_defaut: "Nouvelle consigne." });
  });

  it("supprime une variante posée nulle part, refuse les autres", async () => {
    await expect(supprimerVariante(coach, posee)).rejects.toThrow(/déjà posée dans un bloc/);
    const libre = await ajouterVariante(coach, { nom: `Libre ${run}`, mouvement: "accessoire", consigne: "" });
    ok(await admin.from("template").insert({ nom: `T ${run}`, nb_semaines: 1, nb_seances: 1, contenu: { seances: [{ semaine: 1, numero: 1, groupes: [{ exercice_id: libre }] }] } }));
    await expect(supprimerVariante(coach, libre)).rejects.toThrow(/template « T /);
    await admin.from("template").delete().eq("nom", `T ${run}`);
    await supprimerVariante(coach, libre);
    expect(ok(await admin.from("exercice").select("id").eq("id", libre))).toHaveLength(0);
  });
});
