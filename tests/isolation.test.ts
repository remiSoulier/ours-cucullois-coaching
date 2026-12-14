/**
 * Test d'isolation : à faire passer avant toute mise en ligne.
 *
 * Deux athlètes A et B, un coach. Connecté par lien magique en tant que A, on vérifie que
 * A ne lit aucune donnée de B, et que chacun n'écrit que ce que les règles lui permettent.
 * Les données sont posées par l'admin (service role) et supprimées à la fin.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { admin, anonyme, connecterParLienMagique, ok, supprimerComptes } from "./support/supabase";

const run = Date.now().toString(36);

type Monde = {
  athleteA: string;
  athleteB: string;
  blocA: string;
  blocABrouillon: string;
  blocB: string;
  blocBBrouillon: string;
  seanceA: string;
  seanceB: string;
  seanceABrouillon: string;
  groupeA: string;
  groupeB: string;
  serieB: string;
  retourB: string;
  competitionB: string;
  regleB: string;
};

let A: SupabaseClient;
let coach: SupabaseClient;
let comptes: string[] = [];
let m: Monde;
let exerciceId: string;

async function poserBloc(athleteId: string, etat: "brouillon" | "publie") {
  const bloc = ok(
    await admin
      .from("bloc")
      .insert({ athlete_id: athleteId, nom: `Bloc test ${run}`, type: "Construction", date_debut: "2026-12-14", nb_semaines: 4, nb_seances: 4, etat })
      .select("id")
      .single(),
  );
  const seance = ok(await admin.from("seance").insert({ bloc_id: bloc.id, semaine: 1, numero: 1, nom: "Séance 1" }).select("id").single());
  const groupe = ok(
    await admin
      .from("groupe_series")
      .insert({ seance_id: seance.id, exercice_id: exerciceId, ordre: 1, nb_series: 3, reps: 5, cible_type: "rpe", cible_valeur: 7 })
      .select("id")
      .single(),
  );
  return { bloc: bloc.id as string, seance: seance.id as string, groupe: groupe.id as string };
}

beforeAll(async () => {
  exerciceId = ok(await admin.from("exercice").select("id").eq("nom", "Squat Comp").single()).id;

  const a = await connecterParLienMagique(`athlete-a-${run}@test.local`);
  const b = await connecterParLienMagique(`athlete-b-${run}@test.local`);
  const c = await connecterParLienMagique(`coach-${run}@test.local`);
  A = a.client;
  coach = c.client;
  comptes = [a.userId, b.userId, c.userId];

  ok(await admin.from("coach").insert({ user_id: c.userId, nom: `Coach test ${run}` }));
  const athleteA = ok(await admin.from("athlete").insert({ nom: `Athlète A ${run}`, user_id: a.userId }).select("id").single()).id;
  const athleteB = ok(await admin.from("athlete").insert({ nom: `Athlète B ${run}`, user_id: b.userId }).select("id").single()).id;

  const pubA = await poserBloc(athleteA, "publie");
  const brouA = await poserBloc(athleteA, "brouillon");
  const pubB = await poserBloc(athleteB, "publie");
  const brouB = await poserBloc(athleteB, "brouillon");

  const serieB = ok(
    await admin.from("serie_realisee").insert({ groupe_series_id: pubB.groupe, index_serie: 1, reps: 5, charge: 140, rpe: 7, note: "note de B", video_url: `videos/${athleteB}/x.mp4` }).select("id").single(),
  ).id;
  const retourB = ok(await admin.from("retour_seance").insert({ seance_id: pubB.seance, rpe_seance: 8, douleur: "genou de B", sommeil: 3, commentaire: "retour de B" }).select("id").single()).id;
  const competitionB = ok(await admin.from("competition").insert({ athlete_id: athleteB, date: "2027-03-01", categorie: "-93", total: 600 }).select("id").single()).id;
  ok(await admin.from("competition").insert({ athlete_id: athleteA, date: "2027-03-01", categorie: "-83", total: 500 }));
  const regleB = ok(await admin.from("regle_progression").insert({ groupe_series_id: pubB.groupe, semaine: 2, increment: 1 }).select("id").single()).id;

  m = {
    athleteA, athleteB,
    blocA: pubA.bloc, blocABrouillon: brouA.bloc, blocB: pubB.bloc, blocBBrouillon: brouB.bloc,
    seanceA: pubA.seance, seanceB: pubB.seance, seanceABrouillon: brouA.seance,
    groupeA: pubA.groupe, groupeB: pubB.groupe,
    serieB, retourB, competitionB, regleB,
  };
});

afterAll(async () => {
  if (m) {
    const athletes = [m.athleteA, m.athleteB];
    const blocs = ok(await admin.from("bloc").select("id").in("athlete_id", athletes)).map((b) => b.id);
    const seances = ok(await admin.from("seance").select("id").in("bloc_id", blocs)).map((s) => s.id);
    const groupes = ok(await admin.from("groupe_series").select("id").in("seance_id", seances)).map((g) => g.id);
    await admin.from("serie_realisee").delete().in("groupe_series_id", groupes);
    await admin.from("retour_seance").delete().in("seance_id", seances);
    await admin.from("athlete").delete().in("id", athletes);
  }
  await admin.from("coach").delete().in("user_id", comptes);
  await supprimerComptes(comptes);
});

describe("athlète A connecté : lecture", () => {
  it("ne lit que sa propre fiche", async () => {
    const lignes = ok(await A.from("athlete").select("id"));
    expect(lignes.map((l) => l.id)).toEqual([m.athleteA]);
  });

  it("ne lit que ses blocs publiés : ni ceux de B, ni ses brouillons", async () => {
    const lignes = ok(await A.from("bloc").select("id"));
    expect(lignes.map((l) => l.id)).toEqual([m.blocA]);
  });

  it("ne lit que les séances de ses blocs publiés", async () => {
    const lignes = ok(await A.from("seance").select("id"));
    expect(lignes.map((l) => l.id)).toEqual([m.seanceA]);
  });

  it("ne lit que les groupes de séries de ses blocs publiés", async () => {
    const lignes = ok(await A.from("groupe_series").select("id"));
    expect(lignes.map((l) => l.id)).toEqual([m.groupeA]);
  });

  it("ne lit aucune série réalisée de B", async () => {
    expect(ok(await A.from("serie_realisee").select("id"))).toEqual([]);
    expect(ok(await A.from("serie_realisee").select("id").eq("id", m.serieB))).toEqual([]);
  });

  it("ne lit aucun retour de B", async () => {
    expect(ok(await A.from("retour_seance").select("id"))).toEqual([]);
    expect(ok(await A.from("retour_seance").select("id").eq("id", m.retourB))).toEqual([]);
  });

  it("ne lit que ses compétitions", async () => {
    const lignes = ok(await A.from("competition").select("id, athlete_id"));
    expect(lignes.length).toBe(1);
    expect(lignes[0].athlete_id).toBe(m.athleteA);
    expect(lignes.map((l) => l.id)).not.toContain(m.competitionB);
  });

  it("ne lit ni les règles de progression ni la table coach", async () => {
    expect(ok(await A.from("regle_progression").select("id"))).toEqual([]);
    expect(ok(await A.from("coach").select("id"))).toEqual([]);
  });

  it("ne trouve rien de B même en le demandant par identifiant", async () => {
    expect(ok(await A.from("athlete").select("id").eq("id", m.athleteB))).toEqual([]);
    expect(ok(await A.from("bloc").select("id").in("id", [m.blocB, m.blocBBrouillon, m.blocABrouillon]))).toEqual([]);
    expect(ok(await A.from("seance").select("id").in("id", [m.seanceB, m.seanceABrouillon]))).toEqual([]);
    expect(ok(await A.from("groupe_series").select("id").eq("id", m.groupeB))).toEqual([]);
  });

  it("lit la bibliothèque d'exercices", async () => {
    const lignes = ok(await A.from("exercice").select("nom"));
    expect(lignes.map((l) => l.nom)).toContain("Squat Comp");
  });
});

describe("athlète A connecté : écriture", () => {
  it("saisit son réalisé, une ligne par série prescrite, ni plus", async () => {
    for (const index_serie of [1, 2, 3]) {
      ok(await A.from("serie_realisee").insert({ groupe_series_id: m.groupeA, index_serie, reps: 5, charge: 100, rpe: 7 }));
    }
    const quatrieme = await A.from("serie_realisee").insert({ groupe_series_id: m.groupeA, index_serie: 4, reps: 5, charge: 100 });
    expect(quatrieme.error).not.toBeNull();
  });

  it("la première série saisie pose la date de réalisation de la séance", async () => {
    const s = ok(await A.from("seance").select("date_realisee").eq("id", m.seanceA).single());
    expect(s.date_realisee).not.toBeNull();
  });

  it("supprime la vidéo d'une de ses séries", async () => {
    ok(await A.from("serie_realisee").update({ video_url: "videos/a/1.mp4" }).eq("groupe_series_id", m.groupeA).eq("index_serie", 1));
    const r = ok(await A.from("serie_realisee").update({ video_url: null }).eq("groupe_series_id", m.groupeA).eq("index_serie", 1).select("video_url"));
    expect(r).toEqual([{ video_url: null }]);
  });

  it("envoie son retour de séance, sans pouvoir le marquer lu", async () => {
    const r = ok(await A.from("retour_seance").insert({ seance_id: m.seanceA, rpe_seance: 8, sommeil: 4, commentaire: "ok", lu_le: new Date().toISOString() }).select("lu_le").single());
    expect(r.lu_le).toBeNull();
    const maj = await A.from("retour_seance").update({ lu_le: new Date().toISOString() }).eq("seance_id", m.seanceA);
    expect(maj.error).not.toBeNull();
  });

  it("n'écrit rien chez B", async () => {
    const serie = await A.from("serie_realisee").insert({ groupe_series_id: m.groupeB, index_serie: 2, reps: 1, charge: 1 });
    expect(serie.error).not.toBeNull();

    const retour = await A.from("retour_seance").insert({ seance_id: m.seanceABrouillon, commentaire: "brouillon" });
    expect(retour.error).not.toBeNull();

    const majSerie = ok(await A.from("serie_realisee").update({ charge: 1 }).eq("id", m.serieB).select("id"));
    expect(majSerie).toEqual([]);
    const supSerie = ok(await A.from("serie_realisee").delete().eq("id", m.serieB).select("id"));
    expect(supSerie).toEqual([]);
    const majRetour = ok(await A.from("retour_seance").update({ commentaire: "écrasé" }).eq("id", m.retourB).select("id"));
    expect(majRetour).toEqual([]);

    const serieIntacte = ok(await admin.from("serie_realisee").select("charge").eq("id", m.serieB).single());
    expect(Number(serieIntacte.charge)).toBe(140);
    const retourIntact = ok(await admin.from("retour_seance").select("commentaire").eq("id", m.retourB).single());
    expect(retourIntact.commentaire).toBe("retour de B");
  });

  it("n'écrit jamais dans le prescrit, même le sien", async () => {
    const groupe = ok(await A.from("groupe_series").update({ cible_valeur: 6 }).eq("id", m.groupeA).select("id"));
    expect(groupe).toEqual([]);
    const nouveauGroupe = await A.from("groupe_series").insert({ seance_id: m.seanceA, exercice_id: exerciceId, ordre: 2, nb_series: 1, reps: 1, cible_type: "libre" });
    expect(nouveauGroupe.error).not.toBeNull();
    const bloc = ok(await A.from("bloc").update({ nom: "renommé" }).eq("id", m.blocA).select("id"));
    expect(bloc).toEqual([]);
    const seance = ok(await A.from("seance").update({ nom: "renommée" }).eq("id", m.seanceA).select("id"));
    expect(seance).toEqual([]);
    const fiche = ok(await A.from("athlete").update({ poids_de_corps: 70 }).eq("id", m.athleteA).select("id"));
    expect(fiche).toEqual([]);
    const exo = await A.from("exercice").insert({ nom: `Exo A ${run}`, mouvement_parent: "accessoire" });
    expect(exo.error).not.toBeNull();
    const compet = await A.from("competition").insert({ athlete_id: m.athleteA, date: "2027-01-01" });
    expect(compet.error).not.toBeNull();
  });
});

describe("coach connecté", () => {
  it("lit les deux athlètes, leurs brouillons et leur réalisé", async () => {
    const athletes = ok(await coach.from("athlete").select("id").in("id", [m.athleteA, m.athleteB]));
    expect(athletes.length).toBe(2);
    const blocs = ok(await coach.from("bloc").select("id").in("athlete_id", [m.athleteA, m.athleteB]));
    expect(blocs.length).toBe(4);
    const serie = ok(await coach.from("serie_realisee").select("id").eq("id", m.serieB));
    expect(serie.length).toBe(1);
  });

  it("n'écrit jamais de série réalisée", async () => {
    const r = await coach.from("serie_realisee").insert({ groupe_series_id: m.groupeB, index_serie: 2, reps: 5, charge: 100 });
    expect(r.error).not.toBeNull();
    const maj = ok(await coach.from("serie_realisee").update({ charge: 1 }).eq("id", m.serieB).select("id"));
    expect(maj).toEqual([]);
  });

  it("marque un retour comme lu, sans pouvoir en changer le contenu", async () => {
    const lu = ok(await coach.from("retour_seance").update({ lu_le: new Date().toISOString() }).eq("id", m.retourB).select("lu_le").single());
    expect(lu.lu_le).not.toBeNull();
    const ecrase = await coach.from("retour_seance").update({ commentaire: "réécrit" }).eq("id", m.retourB);
    expect(ecrase.error).not.toBeNull();
  });

  it("ne peut pas réduire le nombre de séries sous ce qui a déjà été saisi", async () => {
    const r = await coach.from("groupe_series").update({ nb_series: 2 }).eq("id", m.groupeA);
    expect(r.error).not.toBeNull();
  });

  it("ne peut pas poser une cible sans type, ni une valeur hors de son type", async () => {
    const sansValeur = await coach.from("groupe_series").insert({ seance_id: m.seanceA, exercice_id: exerciceId, ordre: 5, nb_series: 3, reps: 5, cible_type: "rpe" });
    expect(sansValeur.error).not.toBeNull();
    const typeLibre = await coach.from("groupe_series").insert({ seance_id: m.seanceA, exercice_id: exerciceId, ordre: 5, nb_series: 3, reps: 5, cible_type: "@7", cible_valeur: 7 });
    expect(typeLibre.error).not.toBeNull();
  });
});

describe("visiteur non connecté", () => {
  it("ne lit rien, pas même la bibliothèque", async () => {
    const v = anonyme();
    for (const table of ["athlete", "bloc", "seance", "groupe_series", "serie_realisee", "retour_seance", "competition", "exercice", "coach"]) {
      const r = await v.from(table).select("id");
      expect(r.data ?? [], table).toEqual([]);
    }
  });
});
