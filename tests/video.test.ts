/**
 * Vidéo de série : stockage privé, URL signées à durée limitée, une vidéo par série,
 * supprimable par l'athlète, invisible pour un autre athlète.
 * En local, le S3 de la stack Supabase tient le rôle de Cloudflare R2 (même protocole).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { admin, connecterParLienMagique, ok, supprimerComptes } from "./support/supabase";
import { aujourdhuiParis } from "@/lib/dates";
import { nouvelleCle, prefixeCle, serieVisible, supprimerObjet, urlSignee } from "@/lib/video";

const run = Date.now().toString(36);
let A: SupabaseClient;
let B: SupabaseClient;
let comptes: string[] = [];
let athleteA: string;
let athleteB: string;
let serieId: string;
let cle: string;
const contenu = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112, 109, 112, 52, 50]); // en-tête mp4

beforeAll(async () => {
  const a = await connecterParLienMagique(`video-a-${run}@test.local`);
  const b = await connecterParLienMagique(`video-b-${run}@test.local`);
  A = a.client;
  B = b.client;
  comptes = [a.userId, b.userId];
  athleteA = ok(await admin.from("athlete").insert({ nom: `Vidéo A ${run}`, user_id: a.userId }).select("id").single()).id;
  athleteB = ok(await admin.from("athlete").insert({ nom: `Vidéo B ${run}`, user_id: b.userId }).select("id").single()).id;
  const exo = ok(await admin.from("exercice").select("id").eq("nom", "Squat Comp").single()).id;
  const bloc = ok(await admin.from("bloc").insert({ athlete_id: athleteA, nom: "Bloc vidéo", date_debut: aujourdhuiParis(), nb_semaines: 1, nb_seances: 1, etat: "publie" }).select("id").single()).id;
  const seance = ok(await admin.from("seance").insert({ bloc_id: bloc, semaine: 1, numero: 1 }).select("id").single()).id;
  const groupe = ok(await admin.from("groupe_series").insert({ seance_id: seance, exercice_id: exo, ordre: 1, nb_series: 1, reps: 3, cible_type: "rpe", cible_valeur: 8 }).select("id").single()).id;
  serieId = ok(await A.from("serie_realisee").insert({ groupe_series_id: groupe, index_serie: 1, reps: 3, charge: 140, rpe: 8 }).select("id").single()).id;
});

afterAll(async () => {
  if (cle) await supprimerObjet(cle).catch(() => {});
  await admin.from("serie_realisee").delete().eq("id", serieId);
  await admin.from("athlete").delete().in("id", [athleteA, athleteB].filter(Boolean));
  await supprimerComptes(comptes);
});

describe("vidéo d'une série", () => {
  it("la série est visible de son athlète, pas d'un autre", async () => {
    const vue = await serieVisible(A, serieId);
    expect(vue?.athleteId).toBe(athleteA);
    expect(await serieVisible(B, serieId)).toBeNull();
  });

  it("la clé est rangée sous l'athlète et la série", () => {
    cle = nouvelleCle(athleteA, serieId, "video/quicktime");
    expect(cle.startsWith(prefixeCle(athleteA, serieId))).toBe(true);
    expect(cle.endsWith(".mov")).toBe(true);
  });

  it("le seau est privé : sans signature, rien ne sort", async () => {
    const r = await fetch(`${process.env.VIDEO_S3_ENDPOINT}/${process.env.VIDEO_S3_BUCKET}/${cle}`);
    expect(r.ok).toBe(false);
  });

  it("envoi par URL signée, rattachement par l'athlète, lecture par URL signée", async () => {
    const put = await urlSignee("PUT", cle);
    expect(put).toContain("X-Amz-Expires=900");
    expect((await fetch(put, { method: "PUT", body: contenu, headers: { "Content-Type": "video/quicktime" } })).ok).toBe(true);

    ok(await A.from("serie_realisee").update({ video_url: cle }).eq("id", serieId).select("id").single());
    const lu = await fetch(await urlSignee("GET", cle));
    expect(lu.ok).toBe(true);
    expect(new Uint8Array(await lu.arrayBuffer())).toEqual(contenu);
  });

  it("une URL signée altérée est refusée", async () => {
    const url = new URL(await urlSignee("GET", cle));
    url.searchParams.set("X-Amz-Signature", "0".repeat(64));
    expect((await fetch(url)).ok).toBe(false);
  });

  it("l'autre athlète ne peut ni lire la ligne ni toucher à la vidéo", async () => {
    const { data } = await B.from("serie_realisee").select("video_url").eq("id", serieId);
    expect(data).toEqual([]);
    const { data: maj } = await B.from("serie_realisee").update({ video_url: null }).eq("id", serieId).select("id");
    expect(maj).toEqual([]);
  });

  it("l'athlète supprime sa vidéo : ligne vidée, fichier effacé", async () => {
    ok(await A.from("serie_realisee").update({ video_url: null }).eq("id", serieId).select("id").single());
    await supprimerObjet(cle);
    expect((await fetch(await urlSignee("GET", cle))).status).toBe(404);
    expect(ok(await A.from("serie_realisee").select("video_url").eq("id", serieId).single()).video_url).toBeNull();
  });
});
