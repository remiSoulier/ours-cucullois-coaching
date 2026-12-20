/**
 * Bibliothèque d'exercices : les variantes et leur consigne par défaut. Elle sert à retrouver un
 * nom déjà utilisé, jamais à proposer un exercice. Sans dépendance à Next (tests, futur MCP).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { SaisieInvalide } from "@/lib/coach/bloc";

export const MOUVEMENTS = ["squat", "bench", "deadlift", "accessoire"] as const;
export type Mouvement = (typeof MOUVEMENTS)[number];
export const NOM_MOUVEMENT: Record<Mouvement, string> = { squat: "Squat", bench: "Bench", deadlift: "Deadlift", accessoire: "Accessoire" };

export type Variante = { id: string; nom: string; mouvement: Mouvement; consigne: string | null; nbBlocs: number };
export type SaisieVariante = { nom: string; mouvement: string; consigne: string };

export const estMouvement = (m: unknown): m is Mouvement => typeof m === "string" && (MOUVEMENTS as readonly string[]).includes(m);

/** Les variantes, par mouvement puis par nom, avec le nombre de blocs où chacune est posée. */
export async function chargerBibliotheque(sb: SupabaseClient, mouvement?: Mouvement | null): Promise<Variante[]> {
  let q = sb.from("exercice").select("id, nom, mouvement_parent, consigne_defaut");
  if (mouvement) q = q.eq("mouvement_parent", mouvement);
  const [{ data, error }, { data: usage, error: e2 }] = await Promise.all([q, sb.rpc("usage_exercices")]);
  if (error) throw error;
  if (e2) throw e2;
  const nb = new Map((usage as { exercice_id: string; nb_blocs: number }[]).map((u) => [u.exercice_id, Number(u.nb_blocs)]));
  return data
    .map((e) => ({ id: e.id, nom: e.nom, mouvement: e.mouvement_parent as Mouvement, consigne: e.consigne_defaut, nbBlocs: nb.get(e.id) ?? 0 }))
    .sort((a, b) => MOUVEMENTS.indexOf(a.mouvement) - MOUVEMENTS.indexOf(b.mouvement) || a.nom.localeCompare(b.nom, "fr"));
}

function verifier(v: SaisieVariante): { nom: string; mouvement: Mouvement; consigne: string | null } {
  const nom = v.nom.trim().replace(/\s+/g, " ");
  if (!nom) throw new SaisieInvalide("Donne un nom à la variante.");
  if (nom.length > 80) throw new SaisieInvalide("Nom trop long (80 caractères au plus).");
  if (!estMouvement(v.mouvement)) throw new SaisieInvalide("Choisis le mouvement parent.");
  return { nom, mouvement: v.mouvement, consigne: v.consigne.trim() || null };
}

function nomPris(e: { code?: string }, nom: string): never {
  if (e.code === "23505") throw new SaisieInvalide(`« ${nom} » existe déjà dans la bibliothèque.`);
  throw e;
}

export async function ajouterVariante(sb: SupabaseClient, v: SaisieVariante): Promise<string> {
  const ok = verifier(v);
  const { data, error } = await sb.from("exercice").insert({ nom: ok.nom, mouvement_parent: ok.mouvement, consigne_defaut: ok.consigne }).select("id").single();
  if (error) nomPris(error, ok.nom);
  return data.id;
}

/** Les séances qui reprenaient l'ancienne consigne la gardent (voir modifier_exercice). */
export async function modifierVariante(sb: SupabaseClient, id: string, v: SaisieVariante): Promise<void> {
  const ok = verifier(v);
  const { error } = await sb.rpc("modifier_exercice", { p_id: id, p_nom: ok.nom, p_mouvement: ok.mouvement, p_consigne: ok.consigne ?? "" });
  if (error) nomPris(error, ok.nom);
}

/** Seulement une variante posée nulle part : ni dans un bloc, ni dans un template. */
export async function supprimerVariante(sb: SupabaseClient, id: string): Promise<void> {
  const { data: templates, error } = await sb.from("template").select("nom, contenu");
  if (error) throw error;
  const t = templates.find((x) => JSON.stringify(x.contenu).includes(id));
  if (t) throw new SaisieInvalide(`Variante utilisée dans le template « ${t.nom} » : retire-la d'abord.`);
  const { data, error: e2 } = await sb.from("exercice").delete().eq("id", id).select("id");
  if (e2?.code === "23503") throw new SaisieInvalide("Variante déjà posée dans un bloc : elle reste dans la bibliothèque.");
  if (e2) throw e2;
  if (!data.length) throw new SaisieInvalide("Variante introuvable.");
}
