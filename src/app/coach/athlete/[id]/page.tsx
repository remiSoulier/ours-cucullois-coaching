import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { exigerRole } from "@/lib/role";
import { clientServeur } from "@/lib/supabase/serveur";
import { aujourdhuiParis, horodatage, jourCourt, plageDates } from "@/lib/dates";
import { nombreFr } from "@/lib/cible";
import { ligneRealisee, resumeGroupeCourt, seriesDe } from "@/lib/athlete/affichage";
import { chargerGrille, type Grille } from "@/lib/coach/donnees";
import { EnTeteCoach } from "@/components/coach/en-tete";
import { BoutonLu } from "@/components/coach/bouton-lu";
import { LienVideo } from "@/components/coach/lien-video";

const COLONNES = (n: number) => ({ gridTemplateColumns: `208px repeat(${n}, minmax(180px, 1fr))` });

async function GrilleAthlete({ params, searchParams }: PageProps<"/coach/athlete/[id]">) {
  const session = await exigerRole("coach");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const sb = await clientServeur();
  const jour = aujourdhuiParis();
  const blocId = typeof sp.bloc === "string" ? sp.bloc : null;
  const numero = Number(sp.seance) || null;
  const [{ data: coach }, g] = await Promise.all([sb.from("coach").select("nom").eq("user_id", session.userId).single(), chargerGrille(sb, id, jour, blocId, numero)]);
  if (!g) notFound();

  return (
    <>
      <EnTeteCoach nom={coach?.nom ?? null} />
      <div className="mx-auto w-full max-w-[1440px] px-8 pt-[22px] pb-11">
        <p className="mb-2.5 text-[13px] text-gris">
          <Link href="/coach" className="text-vert hover:text-vert-fonce">
            Athlètes
          </Link>
          &nbsp;/&nbsp; {g.athlete.nom}
        </p>

        {!g.bloc ? (
          <>
            <h1 className="mb-3 font-titre text-[27px] font-bold tracking-tight">{g.athlete.nom}</h1>
            <p className="rounded-xl border border-dashed border-[#D1D0CA] bg-surface px-4 py-4 text-sm text-gris">
              Aucun bloc pour l&apos;instant.{" "}
              <Link href={`/coach/nouveau-bloc?athlete=${g.athlete.id}`} className="font-semibold text-vert hover:text-vert-fonce">
                Créer un bloc
              </Link>
            </p>
          </>
        ) : (
          <ContenuGrille g={g as Grille & { bloc: NonNullable<Grille["bloc"]> }} jour={jour} />
        )}
      </div>
    </>
  );
}

function ContenuGrille({ g, jour }: { g: Grille & { bloc: NonNullable<Grille["bloc"]> }; jour: string }) {
  const { bloc } = g;
  const base = `/coach/athlete/${g.athlete.id}?bloc=${bloc.id}`;
  // Un brouillon n'est pas encore chez l'athlète : on n'y montre que la prescription.
  const brouillon = bloc.etat === "brouillon";
  const enCours = brouillon ? -1 : g.semaines.findIndex((s) => s.etat === "en_cours");

  return (
    <>
      <div className="mb-[18px] flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="mb-[5px] font-titre text-[27px] font-bold tracking-tight">{[bloc.nom, bloc.type].filter(Boolean).join(" · ")}</h1>
          <p className="text-sm text-gris tabular-nums">
            {bloc.nb_semaines} semaine{bloc.nb_semaines > 1 ? "s" : ""} · {bloc.nb_seances} séance{bloc.nb_seances > 1 ? "s" : ""} par semaine · du{" "}
            {plageDates(bloc.date_debut, g.semaines.at(-1)?.fin ?? bloc.date_debut)} · {bloc.etat === "publie" ? "publié" : "brouillon, invisible pour l'athlète"}
          </p>
          {bloc.objectif && <p className="mt-1.5 max-w-3xl text-[13px] text-encre-2">{bloc.objectif}</p>}
        </div>
        <div className="flex flex-col items-end gap-2">
        <div className="flex flex-wrap gap-2">
          <Link href={`/coach/nouveau-bloc?athlete=${g.athlete.id}`} className="rounded-lg border border-bord-champ bg-surface px-3.5 py-[9px] text-[13px] font-medium text-encre hover:bg-fond">
            Nouveau bloc
          </Link>
          <Link href={`/coach/nouveau-bloc?source=bloc:${bloc.id}`} className="rounded-lg border border-bord-champ bg-surface px-3.5 py-[9px] text-[13px] font-medium text-encre hover:bg-fond">
            Dupliquer
          </Link>
          <Link
            href={`/coach/bloc/${bloc.id}?semaine=${Math.max(enCours + 1, 1)}&seance=${g.numero}`}
            className="rounded-lg border border-encre bg-encre px-3.5 py-[9px] text-[13px] font-semibold text-white"
          >
            {bloc.etat === "brouillon" ? "Continuer le brouillon" : "Modifier"}
          </Link>
        </div>
        {g.blocs.length > 1 && (
          <nav aria-label="Blocs de l'athlète" className="flex flex-wrap gap-1.5">
            {g.blocs.map((b) => (
              <Link
                key={b.id}
                href={`/coach/athlete/${g.athlete.id}?bloc=${b.id}`}
                aria-current={b.id === bloc.id ? "page" : undefined}
                className={`rounded-lg border px-3 py-1.5 text-[13px] ${b.id === bloc.id ? "border-encre bg-encre font-semibold text-white" : "border-bord-champ bg-surface text-encre-2"}`}
              >
                {b.nom}
                {b.etat === "brouillon" ? " (brouillon)" : ""}
              </Link>
            ))}
          </nav>
        )}
        </div>
      </div>

      <div className="mb-3.5 flex flex-wrap items-center gap-1">
        {Array.from({ length: bloc.nb_seances }, (_, i) => i + 1).map((n) => (
          <Link
            key={n}
            href={`${base}&seance=${n}`}
            aria-current={n === g.numero ? "page" : undefined}
            className={`rounded-full border px-3.5 py-[7px] text-[13px] ${n === g.numero ? "border-encre bg-encre font-semibold text-white" : "border-bord-champ text-encre-2"}`}
          >
            Séance {n}
          </Link>
        ))}
        <span className="flex-1" />
        <span className="flex items-center gap-3.5 text-xs text-gris">
          <span className="flex items-center gap-[5px]">
            <span className="size-[9px] rounded-[2px] bg-vert" />
            prescrit
          </span>
          <span className="flex items-center gap-[5px]">
            <span className="size-[9px] rounded-[2px] bg-[#A9ACAF]" />
            réalisé
          </span>
        </span>
      </div>

      <div className="overflow-x-auto rounded-xl border border-bord bg-surface">
        <div style={{ minWidth: 208 + 180 * bloc.nb_semaines }}>
          <div className="grid border-b border-bord bg-[#FAFAF8]" style={COLONNES(bloc.nb_semaines)}>
            <div className="px-4 py-[11px] text-xs font-semibold tracking-[0.05em] text-gris uppercase">Exercice</div>
            {g.semaines.map((s, i) => (
              <div key={s.semaine} className="border-l border-[#EFEEE9] px-3.5 py-[11px]">
                <p className={`text-[13px] font-semibold ${i === enCours ? "text-vert-fonce" : ""}`}>Semaine {s.semaine}</p>
                <p className={`text-xs tabular-nums ${i === enCours ? "text-vert-fonce" : "text-gris"}`}>
                  {plageDates(s.debut, s.fin)}
                  {i === enCours ? " · en cours" : ""}
                </p>
              </div>
            ))}
          </div>

          {g.lignes.length === 0 && <p className="px-4 py-6 text-sm text-gris">Cette séance n&apos;a encore aucun exercice.</p>}

          {g.lignes.map((l) => (
            <div key={l.cle} className="grid border-b border-[#EFEEE9]" style={COLONNES(bloc.nb_semaines)}>
              <div className="px-4 py-3.5">
                <p className="font-titre text-[15px] font-bold">{l.nom}</p>
                <p className="mt-[3px] text-xs text-gris tabular-nums">{l.reference.map(seriesDe).join(", puis ")}</p>
                {l.consigne && <p className="mt-[7px] text-xs leading-[1.4] text-gris">{l.consigne}</p>}
              </div>
              {l.cellules.map((c, i) => {
                const s = g.semaines[i];
                return (
                  <div key={i} className={`border-l border-[#EFEEE9] px-3.5 py-3 ${i === enCours ? "bg-[#F7FBF8]" : ""}`}>
                    {!c ? (
                      <p className="text-xs text-[#B9BCBF]">—</p>
                    ) : (
                      c.groupes.map((gr) => (
                        <div key={gr.id} className="mb-2 last:mb-0">
                          <span
                            className={`inline-block rounded-md px-2 py-[3px] text-xs font-semibold tabular-nums ${gr.cible_type === "libre" ? "bg-[#F1F0EC] text-[#3B4046]" : "bg-vert-pale text-vert-fonce"}`}
                          >
                            {resumeGroupeCourt(gr)}
                          </span>
                          {(brouillon || s.etat === "a_venir") ? null : (
                            <ul className="mt-1.5 text-[12.5px] leading-[1.75] text-gris tabular-nums">
                              {Array.from({ length: gr.nb_series }, (_, k) => {
                                const serie = gr.series.find((x) => x.index_serie === k + 1);
                                return (
                                  <li key={k} title={serie?.note ?? undefined}>
                                    {serie ? (
                                      <>
                                        {ligneRealisee(serie)}
                                        {serie.note && <span className="ml-1 text-encre-2">✎</span>}
                                        {serie.video_url && <LienVideo serieId={serie.id} libelle={`${l.nom}, semaine ${s.semaine}, série ${k + 1}`} />}
                                      </>
                                    ) : (
                                      <span className="text-[#B9BCBF]">{s.etat === "passee" || s.seance?.retour ? "non faite" : "à faire"}</span>
                                    )}
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </div>
                      ))
                    )}
                    {c && (brouillon || s.etat === "a_venir") && <p className="mt-1 text-[12.5px] text-[#B9BCBF]">À venir</p>}
                  </div>
                );
              })}
            </div>
          ))}

          <div className="grid bg-[#FAFAF8]" style={COLONNES(bloc.nb_semaines)}>
            <div className="px-4 py-3.5">
              <p className="text-xs font-semibold tracking-[0.05em] text-gris uppercase">Retour de séance</p>
            </div>
            {g.semaines.map((s, i) => {
              const r = s.seance?.retour;
              return (
                <div key={s.semaine} className={`border-l border-[#EFEEE9] px-3.5 py-3 text-[12.5px] ${i === enCours ? "bg-[#F1F8F3]" : ""}`}>
                  {r ? (
                    <>
                      <p className="font-semibold tabular-nums">
                        {[s.seance?.date_realisee ? jourCourt(s.seance.date_realisee) : null, r.rpe_seance !== null ? `RPE ${nombreFr(r.rpe_seance)}` : null, r.sommeil !== null ? `sommeil ${r.sommeil}/5` : null]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                      {r.douleur && <p className="mt-1 font-medium text-[#8A4209]">Gêne : {r.douleur}</p>}
                      {r.commentaire && <p className="mt-1 leading-snug text-[#2F3338]">{r.commentaire}</p>}
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        {r.lu_le ? <span className="text-xs text-gris">Lu · envoyé {horodatage(r.cree_le, jour)}</span> : <BoutonLu retourId={r.id} />}
                      </div>
                    </>
                  ) : (
                    <p className="text-[#B9BCBF]">
                      {s.seance?.date_realisee ? `Commencée ${jourCourt(s.seance.date_realisee)}, pas de retour` : s.etat === "passee" ? "Pas de retour" : !brouillon && s.etat === "en_cours" ? "En attente" : "—"}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </>
  );
}

export default function Page(props: PageProps<"/coach/athlete/[id]">) {
  return (
    <main className="flex flex-1 flex-col">
      <Suspense fallback={<div className="flex-1" aria-busy="true" />}>
        <GrilleAthlete {...props} />
      </Suspense>
    </main>
  );
}
