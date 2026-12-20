/**
 * Relevé du critère du lot 2 : un bloc 4 semaines × 4 séances se crée en moins de 15 minutes.
 * Il mesure le temps entre la création du brouillon et l'enregistrement de la dernière séance.
 * Il n'ajoute rien à la base. Il lit deux horodatages qui existent déjà :
 *   - bloc.cree_le : le clic sur « Créer le brouillon » ;
 *   - groupe_series.cree_le : réécrit à chaque enregistrement d'une séance. Son max est donc
 *     le dernier enregistrement de cette séance.
 * À lancer juste après avoir fini : retoucher une séance plus tard repousse la fin du relevé.
 *
 *   npm run chrono                     le dernier bloc créé
 *   npm run chrono -- "Bloc 3"         un bloc par son nom (un seul doit porter ce nom)
 *   npm run chrono -- <id du bloc>
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { pathToFileURL } from "node:url";

export const LIMITE_MINUTES = 15;

export type SeanceChrono = { semaine: number; numero: number; ecriteLe: Date | null };

export type Releve = {
  debut: Date;
  fin: Date | null;
  dureeMs: number | null;
  ecrites: number;
  total: number;
  complet: boolean;
  tenu: boolean;
  /** Dernier enregistrement de chaque semaine, en minutes depuis le début. */
  parSemaine: { semaine: number; ecrites: number; total: number; minute: number | null }[];
};

/** Partie pure : à partir des horodatages, la durée et le verdict. */
export function mesurerCreation(debut: Date, seances: SeanceChrono[]): Releve {
  const ecrites = seances.filter((s) => s.ecriteLe);
  const fin = ecrites.length ? new Date(Math.max(...ecrites.map((s) => s.ecriteLe!.getTime()))) : null;
  const dureeMs = fin ? Math.max(0, fin.getTime() - debut.getTime()) : null;
  const complet = seances.length > 0 && ecrites.length === seances.length;
  const semaines = [...new Set(seances.map((s) => s.semaine))].sort((a, b) => a - b);
  return {
    debut,
    fin,
    dureeMs,
    ecrites: ecrites.length,
    total: seances.length,
    complet,
    tenu: complet && dureeMs !== null && dureeMs < LIMITE_MINUTES * 60_000,
    parSemaine: semaines.map((semaine) => {
      const de = seances.filter((s) => s.semaine === semaine);
      const ok = de.filter((s) => s.ecriteLe);
      const max = ok.length ? Math.max(...ok.map((s) => s.ecriteLe!.getTime())) : null;
      return { semaine, ecrites: ok.length, total: de.length, minute: max === null ? null : (max - debut.getTime()) / 60_000 };
    }),
  };
}

export function duree(ms: number): string {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`;
}

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function chronometrerBloc(admin: SupabaseClient, ref?: string) {
  let requete = admin.from("bloc").select("id, nom, cree_le, nb_semaines, nb_seances, athlete:athlete_id (nom)");
  if (ref && ID.test(ref)) requete = requete.eq("id", ref);
  else if (ref) requete = requete.eq("nom", ref);
  else requete = requete.order("cree_le", { ascending: false }).limit(1);
  const { data: blocs, error } = await requete;
  if (error) throw error;
  if (blocs.length !== 1) {
    throw new Error(ref ? `Bloc « ${ref} » : ${blocs.length} trouvé(s), il en faut exactement un. Donne son id.` : "Aucun bloc dans la base.");
  }
  const bloc = blocs[0];

  const { data: seances, error: e2 } = await admin.from("seance").select("id, semaine, numero, groupe_series (cree_le)").eq("bloc_id", bloc.id);
  if (e2) throw e2;
  const releve = mesurerCreation(
    new Date(bloc.cree_le),
    seances.map((s) => {
      const t = (s.groupe_series as { cree_le: string }[]).map((g) => new Date(g.cree_le).getTime());
      return { semaine: s.semaine, numero: s.numero, ecriteLe: t.length ? new Date(Math.max(...t)) : null };
    }),
  );
  const athlete = Array.isArray(bloc.athlete) ? bloc.athlete[0] : bloc.athlete;
  return { bloc: { id: bloc.id as string, nom: bloc.nom as string, athlete: (athlete as { nom: string } | null)?.nom ?? "?", taille: `${bloc.nb_semaines} × ${bloc.nb_seances}` }, releve };
}

function heure(d: Date) {
  return d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

export function rapport({ bloc, releve: r }: Awaited<ReturnType<typeof chronometrerBloc>>): string {
  const l = [`Bloc « ${bloc.nom} » — ${bloc.athlete} (${bloc.taille})`, `Brouillon créé         ${r.debut.toLocaleDateString("fr-FR")} à ${heure(r.debut)}`];
  if (!r.fin) return [...l, "Aucune séance écrite pour l'instant."].join("\n");
  l.push(`Dernière séance écrite ${heure(r.fin)}`);
  l.push(`Séances écrites        ${r.ecrites}/${r.total}`);
  l.push(`Durée                  ${duree(r.dureeMs!)}`);
  l.push("");
  for (const s of r.parSemaine) {
    l.push(`  semaine ${s.semaine} : ${s.ecrites}/${s.total}${s.minute === null ? "" : `, dernière à +${duree(s.minute * 60_000)}`}`);
  }
  l.push("");
  if (!r.complet) l.push(`Critère : pas encore mesurable, ${r.total - r.ecrites} séance(s) non écrite(s).`);
  else l.push(`Critère < ${LIMITE_MINUTES} min : ${r.tenu ? "TENU" : "NON TENU"}`);
  return l.join("\n");
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const cle = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !cle) throw new Error("NEXT_PUBLIC_SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont requis (.env.local).");
  const admin = createClient(url, cle, { auth: { persistSession: false, autoRefreshToken: false } });
  console.log(rapport(await chronometrerBloc(admin, process.argv[2])));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
