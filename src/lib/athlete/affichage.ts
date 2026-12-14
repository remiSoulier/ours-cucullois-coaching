import { libelleCible, nombreFr } from "@/lib/cible";
import type { ExerciceSeance, Groupe } from "@/lib/athlete/donnees";

/** « 3 × 5 · @7 », « 1 × 3 · 120 kg », « 3 × 8 » */
export function resumeGroupe(g: Pick<Groupe, "nb_series" | "reps" | "cible_type" | "cible_valeur">): string {
  const cible = libelleCible(g.cible_type, g.cible_valeur);
  return `${g.nb_series} × ${g.reps}${cible ? ` · ${cible}` : ""}`;
}

export function resumeExercice(e: Pick<ExerciceSeance, "groupes">): string {
  return e.groupes.map(resumeGroupe).join(" puis ");
}

/** « 3 séries de 4 », « 1 série de 3 » */
export function seriesDe(g: Pick<Groupe, "nb_series" | "reps">): string {
  return `${g.nb_series} série${g.nb_series > 1 ? "s" : ""} de ${g.reps}`;
}

type Ligne = { reps: number | null; charge: number | null; rpe: number | null };

function ligneTexte(l: Ligne): string {
  const reps = l.reps ?? "—";
  const charge = l.charge !== null ? `${nombreFr(l.charge)} kg` : "—";
  return `${reps} × ${charge}${l.rpe !== null ? ` @${nombreFr(l.rpe)}` : ""}`;
}

/** « 4 × 57,5 kg @7 sur les 3 séries » ou « 3 × 60 kg @6, 4 × 55 kg @7, 4 × 55 kg @7 » */
export function resumeSemainePrecedente(lignes: Ligne[]): string | null {
  if (!lignes.length) return null;
  const textes = lignes.map(ligneTexte);
  if (lignes.length > 1 && textes.every((t) => t === textes[0])) return `${textes[0]} sur les ${lignes.length} séries`;
  return textes.join(", ");
}

/** Version courte pour la grille du coach : « 1 × 3 @7 », « 2 × 4 −10 % », « 3 × 10 20 kg/hal. » */
export function resumeGroupeCourt(g: Pick<Groupe, "nb_series" | "reps" | "cible_type" | "cible_valeur">): string {
  const v = g.cible_valeur;
  const cible =
    v === null
      ? null
      : g.cible_type === "rpe"
        ? `@${nombreFr(v)}`
        : g.cible_type === "kg"
          ? `${nombreFr(v)} kg`
          : g.cible_type === "par_haltere"
            ? `${nombreFr(v)} kg/hal.`
            : g.cible_type === "pourcentage_max"
              ? `${nombreFr(v)} %`
              : g.cible_type === "backoff"
                ? `${v > 0 ? "+" : "−"}${nombreFr(Math.abs(v))} %`
                : null;
  return `${g.nb_series} × ${g.reps}${cible ? ` · ${cible}` : ""}`;
}

/** « 3 × 62,5 @7 » */
export function ligneRealisee(s: { reps: number | null; charge: number | null; rpe: number | null }): string {
  return `${s.reps ?? "—"} × ${s.charge !== null ? nombreFr(s.charge) : "—"}${s.rpe !== null ? ` @${nombreFr(s.rpe)}` : ""}`;
}
