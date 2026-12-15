import "server-only";
import { AwsClient } from "aws4fetch";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Vidéos de série sur un stockage compatible S3 : Cloudflare R2 en production, le stockage de la
 * stack Supabase en local. Le seau est privé ; on n'y accède que par des URL signées à durée limitée.
 */
const DUREE_URL_SECONDES = 15 * 60;

function config() {
  const endpoint = process.env.VIDEO_S3_ENDPOINT;
  const bucket = process.env.VIDEO_S3_BUCKET;
  const accessKeyId = process.env.VIDEO_S3_ACCESS_KEY_ID;
  const secretAccessKey = process.env.VIDEO_S3_SECRET_ACCESS_KEY;
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) throw new Error("Stockage vidéo non configuré (VIDEO_S3_*).");
  return {
    endpoint: endpoint.replace(/\/$/, ""),
    bucket,
    client: new AwsClient({ accessKeyId, secretAccessKey, service: "s3", region: process.env.VIDEO_S3_REGION || "auto" }),
  };
}

function urlObjet(cle: string): { url: URL; client: AwsClient } {
  const { endpoint, bucket, client } = config();
  const chemin = cle.split("/").map(encodeURIComponent).join("/");
  return { url: new URL(`${endpoint}/${bucket}/${chemin}`), client };
}

export async function urlSignee(methode: "GET" | "PUT", cle: string): Promise<string> {
  const { url, client } = urlObjet(cle);
  url.searchParams.set("X-Amz-Expires", String(DUREE_URL_SECONDES));
  const signee = await client.sign(new Request(url, { method: methode }), { aws: { signQuery: true } });
  return signee.url;
}

export async function supprimerObjet(cle: string): Promise<void> {
  const { url, client } = urlObjet(cle);
  const r = await client.fetch(url, { method: "DELETE" });
  if (!r.ok && r.status !== 404) throw new Error(`Suppression de la vidéo refusée (${r.status}).`);
}

/** Préfixe des clés autorisées pour une série : <athlete>/<serie>/ */
export function prefixeCle(athleteId: string, serieId: string): string {
  return `${athleteId}/${serieId}/`;
}

const EXTENSIONS: Record<string, string> = { "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm", "video/3gpp": "3gp" };

export function nouvelleCle(athleteId: string, serieId: string, typeMime: string): string {
  return `${prefixeCle(athleteId, serieId)}${Date.now()}.${EXTENSIONS[typeMime] ?? "mp4"}`;
}

/**
 * La série telle que l'utilisateur connecté peut la lire (règles d'accès), avec son athlète
 * et sa semaine. null si elle n'existe pas ou ne lui est pas visible.
 */
export async function serieVisible(sb: SupabaseClient, serieId: string) {
  const { data, error } = await sb
    .from("serie_realisee")
    .select("id, index_serie, reps, charge, rpe, note, video_url, groupe:groupe_series_id (seance:seance_id (semaine, bloc:bloc_id (athlete_id, date_debut)))")
    .eq("id", serieId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const groupe = (Array.isArray(data.groupe) ? data.groupe[0] : data.groupe) as { seance: unknown };
  const seance = (Array.isArray(groupe.seance) ? groupe.seance[0] : groupe.seance) as { semaine: number; bloc: unknown };
  const bloc = (Array.isArray(seance.bloc) ? seance.bloc[0] : seance.bloc) as { athlete_id: string; date_debut: string };
  return { serie: data, athleteId: bloc.athlete_id, semaine: seance.semaine, dateDebut: bloc.date_debut };
}
