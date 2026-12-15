/**
 * Saisie du coach : un format (« 3x3 », « 1x3 puis 2x4 ») et une cible (« @6 », « 120 puis 130 »,
 * « @7 puis -10 % ») deviennent des groupes de séries. Chaque morceau séparé par « puis » est un
 * groupe : des séries identiques forment un groupe, des charges montantes un groupe par série.
 */
import { nombreFr, type CibleType } from "@/lib/cible";

export type GroupeSaisi = { nb_series: number; reps: number; cible_type: CibleType; cible_valeur: number | null };
export type Cible = { type: CibleType; valeur: number | null };
export type Lecture<T> = { ok: true; valeur: T } | { ok: false; message: string };

const SEPARATEUR = /\s*(?:puis|\+|,|;)\s*/i;

function nombre(s: string): number {
  return Number(s.replace(",", ".").replace("−", "-").trim());
}

/** « 1x3 puis 2x4 » → [{ nb_series: 1, reps: 3 }, { nb_series: 2, reps: 4 }] */
export function lireFormat(texte: string): Lecture<{ nb_series: number; reps: number }[]> {
  const morceaux = texte.trim().split(SEPARATEUR).filter(Boolean);
  if (!morceaux.length) return { ok: false, message: "Format manquant : par exemple 3x5, ou 1x3 puis 2x4." };
  const groupes = [];
  for (const m of morceaux) {
    const r = m.match(/^(\d+)\s*[x×*]\s*(\d+)$/i);
    if (!r) return { ok: false, message: `« ${m} » : écrire séries x répétitions, par exemple 3x5.` };
    const nb_series = Number(r[1]);
    const reps = Number(r[2]);
    if (nb_series < 1 || nb_series > 20) return { ok: false, message: `« ${m} » : de 1 à 20 séries par groupe.` };
    if (reps < 1 || reps > 100) return { ok: false, message: `« ${m} » : de 1 à 100 répétitions.` };
    groupes.push({ nb_series, reps });
  }
  return { ok: true, valeur: groupes };
}

/**
 * Une cible :
 *   vide ou « libre »         → charge libre
 *   « @7 », « rpe 7,5 »       → RPE
 *   « 120 », « 120 kg »       → kg
 *   « 20 kg/hal », « 20/hal »  → kg par haltère
 *   « 70 % »                  → pourcentage du max
 *   « -10 % », « +5 % »       → back-off sur la série précédente (le signe est obligatoire)
 */
export function lireCible(texte: string): Lecture<Cible> {
  const t = texte.trim().toLowerCase().replace(/\s+/g, " ");
  if (t === "" || t === "libre" || t === "—" || t === "-") return { ok: true, valeur: { type: "libre", valeur: null } };

  let m: RegExpMatchArray | null;
  const verifier = (c: Cible): Lecture<Cible> => {
    const v = c.valeur!;
    if (Number.isNaN(v)) return { ok: false, message: `« ${texte.trim()} » : nombre illisible.` };
    if (c.type === "rpe" && (v < 1 || v > 10)) return { ok: false, message: "Un RPE va de 1 à 10." };
    if ((c.type === "kg" || c.type === "par_haltere") && v <= 0) return { ok: false, message: "Une charge est positive." };
    if (c.type === "pourcentage_max" && (v <= 0 || v > 150)) return { ok: false, message: "Un pourcentage du max va de 1 à 150 %." };
    if (c.type === "backoff" && (v === 0 || v <= -100 || v >= 100)) return { ok: false, message: "Un back-off va de -99 % à +99 %, sans 0." };
    return { ok: true, valeur: c };
  };

  if ((m = t.match(/^(?:@|rpe ?)([\d.,]+)$/))) return verifier({ type: "rpe", valeur: nombre(m[1]) });
  if ((m = t.match(/^([\d.,]+) ?(?:kg)? ?(?:\/ ?hal\.?|par halt[èe]re)$/))) return verifier({ type: "par_haltere", valeur: nombre(m[1]) });
  if ((m = t.match(/^([+\-−][\d.,]+) ?%$/))) return verifier({ type: "backoff", valeur: nombre(m[1]) });
  if ((m = t.match(/^([\d.,]+) ?%(?: ?du max)?$/))) return verifier({ type: "pourcentage_max", valeur: nombre(m[1]) });
  if ((m = t.match(/^([\d.,]+) ?(?:kg)?$/))) return verifier({ type: "kg", valeur: nombre(m[1]) });
  return { ok: false, message: `« ${texte.trim()} » : cible non reconnue. Exemples : @7, 120 kg, 70 %, -10 %, 20 kg/hal, ou vide pour libre.` };
}

/** Format + cibles → groupes. Une seule cible vaut pour tous les groupes ; sinon, une par groupe. */
export function lireLigne(format: string, cibles: string): Lecture<GroupeSaisi[]> {
  const f = lireFormat(format);
  if (!f.ok) return f;
  const textes = cibles.trim() === "" ? [""] : cibles.trim().split(/\s*(?:puis|;)\s*/i);
  if (textes.length !== 1 && textes.length !== f.valeur.length) {
    return { ok: false, message: `${f.valeur.length} groupe${f.valeur.length > 1 ? "s" : ""} dans le format, ${textes.length} cibles : en donner une seule, ou une par groupe.` };
  }
  const groupes: GroupeSaisi[] = [];
  for (const [i, g] of f.valeur.entries()) {
    const c = lireCible(textes.length === 1 ? textes[0] : textes[i]);
    if (!c.ok) return c;
    if (c.valeur.type === "backoff" && i === 0) return { ok: false, message: "Le premier groupe ne peut pas être un back-off : il n'a pas de série précédente." };
    groupes.push({ ...g, cible_type: c.valeur.type, cible_valeur: c.valeur.valeur });
  }
  return { ok: true, valeur: groupes };
}

/** L'inverse, pour rouvrir une séance enregistrée : groupes → texte du format et des cibles. */
export function ecrireCible(type: CibleType, valeur: number | null): string {
  if (type === "libre" || valeur === null) return "";
  const v = nombreFr(valeur);
  switch (type) {
    case "rpe":
      return `@${v}`;
    case "kg":
      return `${v} kg`;
    case "par_haltere":
      return `${v} kg/hal`;
    case "pourcentage_max":
      return `${v} %`;
    case "backoff":
      return `${valeur > 0 ? "+" : ""}${v} %`;
  }
}

export function ecrireLigne(groupes: Pick<GroupeSaisi, "nb_series" | "reps" | "cible_type" | "cible_valeur">[]): { format: string; cibles: string } {
  const format = groupes.map((g) => `${g.nb_series}x${g.reps}`).join(" puis ");
  const cibles = groupes.map((g) => ecrireCible(g.cible_type, g.cible_valeur));
  return { format, cibles: cibles.every((c) => c === cibles[0]) ? cibles[0] : cibles.join(" puis ") };
}
