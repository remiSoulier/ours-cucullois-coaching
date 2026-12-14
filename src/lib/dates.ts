// Dates calendaires au format ISO « AAAA-MM-JJ », sans heure : la comparaison de chaînes suffit.

export function aujourdhuiParis(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
}

export function ajouterJours(iso: string, jours: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + jours);
  return d.toISOString().slice(0, 10);
}

export function joursEntre(debut: string, fin: string): number {
  return Math.round((Date.parse(`${fin}T00:00:00Z`) - Date.parse(`${debut}T00:00:00Z`)) / 86_400_000);
}

const formatJour = new Intl.DateTimeFormat("fr-FR", { weekday: "short", day: "numeric", timeZone: "UTC" });
const formatJourMois = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" });

/** « lun. 14 » */
export function jourCourt(iso: string): string {
  return formatJour.format(new Date(`${iso}T00:00:00Z`));
}

/** « 15 — 21 décembre » ou « 29 décembre — 4 janvier » */
export function plageDates(debut: string, fin: string): string {
  const d = new Date(`${debut}T00:00:00Z`);
  const f = new Date(`${fin}T00:00:00Z`);
  const memeMois = d.getUTCMonth() === f.getUTCMonth();
  return `${memeMois ? d.getUTCDate() : formatJourMois.format(d)} — ${formatJourMois.format(f)}`;
}

const formatHeure = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });
const formatJourParis = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" });

/** Horodatage d'un retour, à l'heure de Paris : « aujourd'hui, 19:42 », « hier, 19:42 », « ven. 11, 20:15 ». */
export function horodatage(instant: string, jour: string): string {
  const d = new Date(instant);
  const date = formatJourParis.format(d);
  const heure = formatHeure.format(d);
  const ecart = joursEntre(date, jour);
  if (ecart === 0) return `aujourd'hui, ${heure}`;
  if (ecart === 1) return `hier, ${heure}`;
  return `${jourCourt(date)}, ${heure}`;
}

/** Le prochain lundi après ce jour (le jour même s'il est un lundi). */
export function prochainLundi(jour: string): string {
  const j = new Date(`${jour}T00:00:00Z`).getUTCDay(); // 0 = dimanche
  return ajouterJours(jour, (8 - j) % 7);
}
