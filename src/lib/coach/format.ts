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

// ---------------------------------------------------------------------------
// Incréments (lot 2) : la cible de la semaine 1 et un pas par semaine donnent les semaines 2 à n.
// ---------------------------------------------------------------------------

/** Pas d'une semaine à la suivante, pour les semaines 2 à n (longueur n - 1). null = pas de règle. */
export type Pas = number[] | null;

/** Les cibles qui se prêtent à un incrément. Back-off et libre restent identiques chaque semaine. */
const INCREMENTABLE: Partial<Record<CibleType, "rpe" | "kg" | "%">> = { rpe: "rpe", kg: "kg", par_haltere: "kg", pourcentage_max: "%" };
const UNITE: Record<"rpe" | "kg" | "%", string> = { rpe: "RPE", kg: "kg", "%": "%" };

/** Une cible vide qui garde un incrément : cas d'une charge vidée par une duplication. */
const CIBLE_VIDE = "Cible vide avec un incrément : donne la cible de la semaine 1, ou retire l'incrément.";

const arrondi = (v: number) => Math.round(v * 100) / 100;

/** « +1 », « +5 kg », « -2,5 % », « 0 » → un pas et son unité si elle est écrite. */
function lirePas(texte: string): Lecture<{ pas: number; unite: "rpe" | "kg" | "%" | null }> {
  const m = texte.trim().toLowerCase().match(/^([+\-−]?\s*\d+(?:[.,]\d+)?)\s*(rpe|kg|%)?$/);
  if (!m) return { ok: false, message: `« ${texte.trim()} » : incrément non reconnu. Exemples : +1 RPE, +5 kg, +2,5 %, aucun.` };
  return { ok: true, valeur: { pas: nombre(m[1].replace(/\s/g, "")), unite: (m[2] as "rpe" | "kg" | "%" | undefined) ?? null } };
}

const estAucun = (t: string) => /^(?:|aucun|-|—|0)$/i.test(t.trim());

/** Un incrément pour un groupe : un pas répété chaque semaine, ou un pas par semaine séparés par « / ». */
function lireIncrementGroupe(texte: string, g: Pick<GroupeSaisi, "cible_type">, nbSemaines: number): Lecture<Pas> {
  if (estAucun(texte)) return { ok: true, valeur: null };
  const genre = INCREMENTABLE[g.cible_type];
  if (!genre)
    return {
      ok: false,
      message: g.cible_type === "libre" ? CIBLE_VIDE : "Un back-off suit la série précédente : il ne prend pas d'incrément.",
    };
  if (nbSemaines < 2) return { ok: false, message: "Un bloc d'une semaine ne prend pas d'incrément." };
  const morceaux = texte.replace(/kg\s*\/\s*hal\.?/gi, "kg").split(/\s*\/\s*/);
  if (morceaux.length !== 1 && morceaux.length !== nbSemaines - 1) {
    return { ok: false, message: `${morceaux.length} pas pour ${nbSemaines - 1} semaines à générer : en donner un seul, ou un par semaine (semaines 2 à ${nbSemaines}).` };
  }
  const pas: number[] = [];
  for (const m of morceaux) {
    const p = lirePas(m);
    if (!p.ok) return p;
    if (Number.isNaN(p.valeur.pas)) return { ok: false, message: `« ${m.trim()} » : nombre illisible.` };
    if (p.valeur.unite && p.valeur.unite !== genre) return { ok: false, message: `Incrément en ${UNITE[p.valeur.unite]} sur une cible en ${UNITE[genre]}.` };
    pas.push(p.valeur.pas);
  }
  const tous = morceaux.length === 1 ? Array.from({ length: nbSemaines - 1 }, () => pas[0]) : pas;
  return { ok: true, valeur: tous.every((p) => p === 0) ? null : tous };
}

/**
 * Les incréments d'une ligne, groupe par groupe. Un seul incrément vaut pour tous les groupes qui
 * s'y prêtent (le back-off et le libre l'ignorent) ; sinon, un par groupe séparé par « puis ».
 */
export function lireIncrements(texte: string, groupes: Pick<GroupeSaisi, "cible_type">[], nbSemaines: number): Lecture<Pas[]> {
  const textes = estAucun(texte) ? [""] : texte.trim().split(/\s*(?:puis|;)\s*/i);
  if (textes.length !== 1 && textes.length !== groupes.length) {
    return { ok: false, message: `${groupes.length} groupe${groupes.length > 1 ? "s" : ""}, ${textes.length} incréments : en donner un seul, ou un par groupe.` };
  }
  if (textes.length === 1 && !estAucun(textes[0]) && !groupes.some((g) => INCREMENTABLE[g.cible_type])) {
    if (groupes.every((g) => g.cible_type === "libre")) return { ok: false, message: CIBLE_VIDE };
    return { ok: false, message: "Aucun groupe de cette ligne n'a une cible qui se prête à un incrément (RPE, kg, %)." };
  }
  const pas: Pas[] = [];
  for (const g of groupes) {
    const t = textes.length === 1 ? (INCREMENTABLE[g.cible_type] ? textes[0] : "") : textes[pas.length];
    const p = lireIncrementGroupe(t, g, nbSemaines);
    if (!p.ok) return p;
    pas.push(p.valeur);
  }
  return { ok: true, valeur: pas };
}

/** Cible d'un groupe en semaine `semaine`, depuis celle de la semaine 1. Erreur si elle sort des bornes. */
export function cibleEnSemaine(g: Pick<GroupeSaisi, "cible_type" | "cible_valeur">, pas: Pas, semaine: number): Lecture<number | null> {
  if (!pas || g.cible_valeur === null || semaine < 2) return { ok: true, valeur: g.cible_valeur };
  const v = arrondi(g.cible_valeur + pas.slice(0, semaine - 1).reduce((a, b) => a + b, 0));
  const texte = ecrireCible(g.cible_type, v);
  if (g.cible_type === "rpe" && (v < 1 || v > 10)) return { ok: false, message: `semaine ${semaine} : ${texte}, un RPE va de 1 à 10.` };
  if ((g.cible_type === "kg" || g.cible_type === "par_haltere") && v <= 0) return { ok: false, message: `semaine ${semaine} : ${texte}, une charge est positive.` };
  if (g.cible_type === "pourcentage_max" && (v <= 0 || v > 150)) return { ok: false, message: `semaine ${semaine} : ${texte}, un pourcentage du max va de 1 à 150 %.` };
  return { ok: true, valeur: v };
}

/** Pas d'un groupe → texte : « +1 RPE », ou « +1 / +1 / 0 RPE » pour un palier. */
function ecrireIncrementGroupe(type: CibleType, pas: Pas): string {
  if (!pas) return "aucun";
  const unite = UNITE[INCREMENTABLE[type] ?? "kg"];
  const signe = (p: number) => `${p > 0 ? "+" : p < 0 ? "−" : ""}${nombreFr(Math.abs(p))}`;
  return pas.every((p) => p === pas[0]) ? `${signe(pas[0])} ${unite}` : `${pas.map(signe).join(" / ")} ${unite}`;
}

/** L'inverse de lireIncrements, pour rouvrir une semaine 1 enregistrée. */
export function ecrireIncrements(groupes: Pick<GroupeSaisi, "cible_type">[], pas: Pas[]): string {
  if (pas.every((p) => p === null)) return "";
  const textes = groupes.map((g, i) => ecrireIncrementGroupe(g.cible_type, pas[i]));
  const portants = groupes.map((g, i) => (INCREMENTABLE[g.cible_type] ? textes[i] : null)).filter((t): t is string => t !== null);
  // Un seul texte s'il vaut pour tous les groupes qui s'y prêtent, comme à la saisie.
  if (portants.length && portants.every((t) => t === portants[0])) return portants[0];
  return textes.join(" puis ");
}
