export type CibleType = "rpe" | "kg" | "pourcentage_max" | "backoff" | "par_haltere" | "libre";

export function nombreFr(n: number | string | null | undefined): string {
  if (n === null || n === undefined || n === "") return "";
  return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(Number(n));
}

/**
 * La cible telle que l'athlète la lit. Jamais de charge calculée : un pourcentage ou un
 * back-off s'affichent comme tels, et c'est l'athlète qui choisit sa charge.
 */
export function libelleCible(type: CibleType, valeur: number | string | null): string | null {
  const v = nombreFr(valeur);
  switch (type) {
    case "rpe":
      return `@${v}`;
    case "kg":
      return `${v} kg`;
    case "par_haltere":
      return `${v} kg par haltère`;
    case "pourcentage_max":
      return `${v} % du max`;
    case "backoff":
      return `${Number(valeur) > 0 ? "+" : "−"}${nombreFr(Math.abs(Number(valeur)))} % de la série précédente`;
    case "libre":
      return null;
  }
}

/** Accepte « 62,5 » comme « 62.5 ». Chaîne vide → null. */
export function lireNombre(saisie: FormDataEntryValue | string | number | null | undefined): number | null {
  if (saisie === null || saisie === undefined) return null;
  const texte = String(saisie).trim().replace(",", ".");
  if (texte === "") return null;
  const n = Number(texte);
  return Number.isFinite(n) ? n : NaN;
}
