import { Suspense } from "react";
import Link from "next/link";
import { exigerRole } from "@/lib/role";
import { clientServeur } from "@/lib/supabase/serveur";
import { aujourdhuiParis, jourCourt, joursEntre, plageDates } from "@/lib/dates";
import { nombreFr } from "@/lib/cible";
import { chargerAccueil, chargerSemaine, semaineDuJour, type EtatSeance } from "@/lib/athlete/donnees";
import { EnTeteAthlete } from "@/components/athlete/en-tete";
import { BoutonDeconnexion } from "@/components/deconnexion";

const BADGES: Record<EtatSeance, { libelle: string; classe: string }> = {
  faite: { libelle: "Faite", classe: "bg-vert-pale text-vert-fonce" },
  commencee: { libelle: "En cours", classe: "bg-vert text-white" },
  a_faire: { libelle: "À faire", classe: "bg-fond text-encre-2 border border-bord-champ" },
  manquee: { libelle: "Manquée", classe: "bg-[#FDF3E7] text-[#8A4209]" },
  a_venir: { libelle: "À venir", classe: "bg-fond text-gris" },
};

const fleche = (sens: "g" | "d") => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
    <path d={sens === "g" ? "M10 3.5L5.5 8l4.5 4.5" : "M6 3.5L10.5 8 6 12.5"} />
  </svg>
);

async function TaSemaine({ searchParams }: { searchParams: PageProps<"/athlete">["searchParams"] }) {
  await exigerRole("athlete");
  const params = await searchParams;
  const jour = aujourdhuiParis();
  const sb = await clientServeur();
  const { nom, bloc, competition } = await chargerAccueil(sb, jour);
  const prenom = nom?.split(" ")[0] ?? "";

  if (!bloc) {
    return (
      <>
        <EnTeteAthlete titre={`Salut ${prenom}`} droite={<BoutonDeconnexion />} />
        <section className="px-4 py-8">
          <div className="rounded-xl border border-dashed border-[#D1D0CA] bg-surface px-4 py-4 text-sm leading-relaxed text-gris">
            Pas encore de bloc publié. Il apparaîtra ici dès que Rémi l&apos;aura publié.
          </div>
        </section>
      </>
    );
  }

  const enCours = semaineDuJour(bloc, jour);
  const demandee = Number(params.semaine);
  const n = Number.isInteger(demandee) && demandee >= 1 && demandee <= bloc.nb_semaines ? demandee : enCours;
  const semaine = await chargerSemaine(sb, bloc, n, jour);
  const prochaine = semaine.etat === "en_cours" ? semaine.seances.find((s) => s.etat === "commencee" || s.etat === "a_faire") : undefined;

  const note =
    semaine.etat === "en_cours"
      ? "Semaine en cours : ouvre ta séance du jour pour saisir tes séries."
      : semaine.etat === "passee"
        ? `Semaine terminée : ${semaine.faites} séance${semaine.faites > 1 ? "s" : ""} sur ${semaine.seances.length}. Elle se relit, elle ne se modifie plus.`
        : `Elle s'ouvre le ${jourCourt(semaine.debut)}. Les cibles peuvent encore bouger d'ici là.`;

  const navBase = "flex size-11 shrink-0 items-center justify-center rounded-[10px] border bg-surface";

  return (
    <>
      <EnTeteAthlete titre={`Salut ${prenom}`} sousTitre={[bloc.nom, bloc.type].filter(Boolean).join(" · ")} droite={<BoutonDeconnexion />} />

      <section className="flex flex-col gap-3.5 px-4 pt-4 pb-8">
        {params.retour === "envoye" && (
          <p role="status" className="rounded-xl border border-vert-bord bg-vert-pale px-4 py-3 text-sm font-medium text-vert-fonce">
            Retour envoyé. Merci !
          </p>
        )}

        <div className="rounded-[14px] border border-bord bg-surface px-4 pt-3.5 pb-4">
          <div className="mb-3 flex items-center gap-2.5">
            {n > 1 ? (
              <Link href={`/athlete?semaine=${n - 1}`} aria-label="Semaine précédente" className={`${navBase} border-bord-champ text-encre`}>
                {fleche("g")}
              </Link>
            ) : (
              <span aria-hidden="true" className={`${navBase} border-[#EFEEE9] text-[#D1D0CA]`}>{fleche("g")}</span>
            )}
            <div className="min-w-0 flex-1 text-center">
              <h1 className="font-titre text-lg font-bold">Semaine {n}</h1>
              <p className="mt-px text-xs text-gris tabular-nums">{plageDates(semaine.debut, semaine.fin)}</p>
            </div>
            {n < bloc.nb_semaines ? (
              <Link href={`/athlete?semaine=${n + 1}`} aria-label="Semaine suivante" className={`${navBase} border-bord-champ text-encre`}>
                {fleche("d")}
              </Link>
            ) : (
              <span aria-hidden="true" className={`${navBase} border-[#EFEEE9] text-[#D1D0CA]`}>{fleche("d")}</span>
            )}
          </div>

          <nav aria-label="Semaines du bloc" className="mb-3.5 flex gap-1.5">
            {Array.from({ length: bloc.nb_semaines }, (_, i) => i + 1).map((w) => (
              <Link
                key={w}
                href={`/athlete?semaine=${w}`}
                aria-current={w === n ? "page" : undefined}
                className={`flex min-h-11 flex-1 items-center justify-center rounded-lg border text-[13px] tabular-nums ${
                  w === n ? "border-vert bg-vert font-semibold text-white" : "border-bord-champ bg-surface font-medium text-encre-2"
                } ${w === enCours && w !== n ? "ring-2 ring-vert/30" : ""}`}
              >
                S{w}
              </Link>
            ))}
          </nav>

          <div className="flex items-center gap-2.5">
            <div className="h-[7px] flex-1 rounded bg-[#E8E7E2]">
              <div className="h-full rounded bg-vert" style={{ width: `${semaine.seances.length ? (100 * semaine.faites) / semaine.seances.length : 0}%` }} />
            </div>
            <span className="text-[13px] font-semibold tabular-nums">
              {semaine.faites} / {semaine.seances.length}
            </span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-gris">{note}</p>
        </div>

        <div>
          <h2 className="mb-2 text-[11px] font-semibold tracking-[0.05em] text-gris uppercase">Tes séances</h2>
          <ul className="overflow-hidden rounded-xl border border-bord bg-surface">
            {semaine.seances.map((s, i) => {
              const badge = s.id === prochaine?.id && s.etat === "a_faire" ? { libelle: "À faire", classe: "bg-vert text-white" } : BADGES[s.etat];
              const meta =
                s.etat === "faite" && s.date_realisee
                  ? `${jourCourt(s.date_realisee)}${s.rpe_seance ? ` · RPE ${nombreFr(s.rpe_seance)}` : ""}`
                  : `${s.nb_exercices} exercice${s.nb_exercices > 1 ? "s" : ""}`;
              const actif = s.etat === "a_faire" || s.etat === "commencee";
              return (
                <li key={s.id} className={i < semaine.seances.length - 1 ? "border-b border-[#EFEEE9]" : ""}>
                  <Link href={`/athlete/seance/${s.id}`} className="flex min-h-14 items-center gap-3 px-[15px] py-[13px]">
                    <div className="min-w-0 flex-1">
                      <p className={`text-[15px] font-semibold ${actif ? "text-encre" : "text-gris-clair"}`}>{s.nom}</p>
                      <p className="mt-0.5 text-xs text-gris tabular-nums">{meta}</p>
                    </div>
                    <span className={`rounded-full px-[9px] py-1 text-[11px] font-semibold whitespace-nowrap ${badge.classe}`}>{badge.libelle}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>

        {bloc.objectif && (
          <div className="rounded-xl border border-bord bg-surface px-[15px] py-3.5">
            <p className="text-[13px] font-semibold">Objectif du bloc</p>
            <p className="mt-1.5 text-[13px] leading-normal text-[#2F3338]">{bloc.objectif}</p>
          </div>
        )}

        {competition && <CarteCompetition date={competition.date} categorie={competition.categorie} jour={jour} />}
      </section>
    </>
  );
}

function CarteCompetition({ date, categorie, jour }: { date: string; categorie: string | null; jour: string }) {
  const d = new Date(`${date}T00:00:00Z`);
  const jours = joursEntre(jour, date);
  const delai = jours === 0 ? "aujourd'hui" : jours < 14 ? `dans ${jours} jour${jours > 1 ? "s" : ""}` : `dans ${Math.round(jours / 7)} semaines`;
  return (
    <div className="flex items-center gap-3 rounded-xl border border-bord bg-surface px-[15px] py-3.5">
      <div className="flex size-[42px] shrink-0 flex-col items-center justify-center rounded-[10px] bg-[#FDF3E7] text-[#8A4209]">
        <span className="text-[15px] leading-none font-bold tabular-nums">{d.getUTCDate()}</span>
        <span className="text-[9.5px] font-semibold uppercase">{new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "UTC" }).format(d).replace(".", "")}</span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">Prochaine compétition</p>
        <p className="mt-0.5 text-xs text-gris tabular-nums">
          {delai}
          {categorie ? ` · catégorie ${categorie}` : ""}
        </p>
      </div>
    </div>
  );
}

export default function Page({ searchParams }: PageProps<"/athlete">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col">
      <Suspense fallback={<div className="flex-1" aria-busy="true" />}>
        <TaSemaine searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
