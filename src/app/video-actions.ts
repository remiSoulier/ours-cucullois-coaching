"use server";

import { clientServeur } from "@/lib/supabase/serveur";
import { aujourdhuiParis } from "@/lib/dates";
import { etatSemaine, type SerieRealisee } from "@/lib/athlete/donnees";
import { nouvelleCle, prefixeCle, serieVisible, supprimerObjet, urlSignee } from "@/lib/video";

type Resultat<T> = { ok: true; valeur: T } | { ok: false; message: string };

const COLONNES = "id, index_serie, reps, charge, rpe, note, video_url";

function echec(e: unknown, message = "La vidéo n'a pas pu être traitée. Réessaie."): { ok: false; message: string } {
  console.error(e);
  return { ok: false, message };
}

/** URL signée pour envoyer une vidéo depuis le téléphone, directement vers le stockage. */
export async function preparerEnvoiVideo(serieId: string, typeMime: string): Promise<Resultat<{ url: string; cle: string }>> {
  try {
    if (!typeMime.startsWith("video/")) return { ok: false, message: "Ce fichier n'est pas une vidéo." };
    const sb = await clientServeur();
    const trouvee = await serieVisible(sb, serieId);
    if (!trouvee) return { ok: false, message: "Série introuvable." };
    if (etatSemaine(trouvee.dateDebut, trouvee.semaine, aujourdhuiParis()) !== "en_cours") {
      return { ok: false, message: "On ne joint une vidéo que pendant la semaine en cours." };
    }
    const cle = nouvelleCle(trouvee.athleteId, serieId, typeMime);
    return { ok: true, valeur: { url: await urlSignee("PUT", cle), cle } };
  } catch (e) {
    return echec(e);
  }
}

/** Rattache la vidéo envoyée à la série (une seule par série : l'ancienne est supprimée). */
export async function confirmerVideo(serieId: string, cle: string): Promise<Resultat<SerieRealisee>> {
  try {
    const sb = await clientServeur();
    const trouvee = await serieVisible(sb, serieId);
    if (!trouvee || !cle.startsWith(prefixeCle(trouvee.athleteId, serieId))) return { ok: false, message: "Vidéo refusée." };
    const { data, error } = await sb.from("serie_realisee").update({ video_url: cle }).eq("id", serieId).select(COLONNES).maybeSingle();
    if (error || !data) return echec(error, "Seul l'athlète peut joindre une vidéo à sa série.");
    const ancienne = trouvee.serie.video_url;
    if (ancienne && ancienne !== cle && ancienne.startsWith(prefixeCle(trouvee.athleteId, serieId))) await supprimerObjet(ancienne).catch(console.error);
    return { ok: true, valeur: data as SerieRealisee };
  } catch (e) {
    return echec(e);
  }
}

/** L'athlète retire sa vidéo, à tout moment : la ligne est vidée, le fichier supprimé. */
export async function supprimerVideo(serieId: string): Promise<Resultat<SerieRealisee>> {
  try {
    const sb = await clientServeur();
    const trouvee = await serieVisible(sb, serieId);
    if (!trouvee) return { ok: false, message: "Série introuvable." };
    const { data, error } = await sb.from("serie_realisee").update({ video_url: null }).eq("id", serieId).select(COLONNES).maybeSingle();
    if (error || !data) return echec(error, "Seul l'athlète peut supprimer la vidéo de sa série.");
    const cle = trouvee.serie.video_url;
    if (cle && cle.startsWith(prefixeCle(trouvee.athleteId, serieId))) await supprimerObjet(cle);
    return { ok: true, valeur: data as SerieRealisee };
  } catch (e) {
    return echec(e);
  }
}

/** URL de lecture, valable 15 minutes, pour qui peut lire la série (l'athlète ou le coach). */
export async function lienVideo(serieId: string): Promise<Resultat<string>> {
  try {
    const sb = await clientServeur();
    const trouvee = await serieVisible(sb, serieId);
    const cle = trouvee?.serie.video_url;
    // La clé doit appartenir à cet athlète et à cette série : on ne signe jamais une clé arbitraire.
    if (!trouvee || !cle || !cle.startsWith(prefixeCle(trouvee.athleteId, serieId))) return { ok: false, message: "Vidéo introuvable." };
    return { ok: true, valeur: await urlSignee("GET", cle) };
  } catch (e) {
    return echec(e);
  }
}
