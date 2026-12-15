import { Suspense } from "react";
import Link from "next/link";
import { exigerRole } from "@/lib/role";
import { clientServeur } from "@/lib/supabase/serveur";
import { aujourdhuiParis, horodatage, jourCourt } from "@/lib/dates";
import { nombreFr } from "@/lib/cible";
import { chargerTableau, type Badge } from "@/lib/coach/donnees";
import { EnTeteCoach } from "@/components/coach/en-tete";
import { BoutonLu } from "@/components/coach/bouton-lu";

const TONS: Record<Badge["ton"], string> = {
  alerte: "bg-[#FDF3E7] text-[#8A4209]",
  noir: "bg-encre text-white",
  vert: "bg-vert-pale text-vert-fonce",
  neutre: "bg-fond text-gris",
};

const titreDuJour = (jour: string) => {
  const t = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${jour}T00:00:00Z`));
  return t.charAt(0).toUpperCase() + t.slice(1);
};

const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;

const lienSeance = (athleteId: string, blocId: string, numero: number) => `/coach/athlete/${athleteId}?bloc=${blocId}&seance=${numero}`;

async function TableauDeBord() {
  const session = await exigerRole("coach");
  const sb = await clientServeur();
  const jour = aujourdhuiParis();
  const [{ data: coach }, t] = await Promise.all([sb.from("coach").select("nom").eq("user_id", session.userId).single(), chargerTableau(sb, jour)]);
  const genes = t.retours.filter((r) => r.douleur);

  return (
    <>
      <EnTeteCoach nom={coach?.nom ?? null} />
      <div className="mx-auto w-full max-w-[1440px] px-8 pt-[26px] pb-11">
        <div className="mb-[18px] flex flex-wrap items-end justify-between gap-4">
          <div>
          <h1 className="mb-1 font-titre text-[27px] font-bold tracking-tight">{titreDuJour(jour)}</h1>
          <p className="text-sm text-gris">
            {pluriel(t.athletes.length, "athlète")} · {pluriel(t.blocsEnCours, "bloc")} en cours · {t.retours.length} retour{t.retours.length > 1 ? "s" : ""} non lu{t.retours.length > 1 ? "s" : ""}
          </p>
          </div>
          <Link href="/coach/nouveau-bloc" className="rounded-lg bg-vert px-[17px] py-2.5 text-sm font-semibold text-white hover:bg-vert-fonce">
            Nouveau bloc
          </Link>
        </div>

        <div className="mb-[22px] flex flex-col gap-3">
        {genes.map((r) => (
          <div key={r.id} role="alert" className="flex items-start gap-3 rounded-[10px] border border-[#F0D7B5] bg-[#FDF3E7] px-4 py-[13px]">
            <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="#A8530E" strokeWidth="1.6" className="mt-px shrink-0" aria-hidden="true">
              <circle cx="9" cy="9" r="7.2" />
              <path d="M9 5.4v4.2" />
              <circle cx="9" cy="12.4" r="0.9" fill="#A8530E" stroke="none" />
            </svg>
            <div className="flex-1">
              <p className="text-sm font-semibold text-[#8A4209]">
                {r.athlete.nom.split(" ")[0]} a signalé une gêne : {r.douleur}
              </p>
              <p className="mt-0.5 text-[13px] text-[#875633]">
                {r.bloc.nom}, semaine {r.seance.semaine}, {r.seance.nom ?? `séance ${r.seance.numero}`}
                {r.commentaire ? ` — ${r.commentaire}` : ""}
              </p>
            </div>
            <Link href={lienSeance(r.athlete.id, r.bloc.id, r.seance.numero)} className="text-[13px] font-semibold whitespace-nowrap text-vert hover:text-vert-fonce">
              Voir la séance
            </Link>
          </div>
        ))}
        </div>

        <div className="flex flex-wrap items-start gap-6">
          <section className="min-w-0 flex-[999_1_560px]">
            <h2 className="mb-3 text-[13px] font-semibold tracking-[0.06em] text-gris uppercase">Athlètes</h2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {t.athletes.map((a) => (
                <Link key={a.id} href={`/coach/athlete/${a.id}`} className="block rounded-xl border border-bord bg-surface p-4 text-encre hover:border-bord-champ">
                  <div className="mb-3.5 flex items-start justify-between gap-2.5">
                    <div className="min-w-0">
                      <p className="font-titre text-base font-bold">{a.nom}</p>
                      <p className="mt-0.5 truncate text-[13px] text-gris">
                        {a.bloc ? [a.bloc.nom, a.bloc.type].filter(Boolean).join(" · ") : a.brouillons ? pluriel(a.brouillons, "brouillon") : "Aucun bloc"}
                      </p>
                    </div>
                    <span className={`rounded-full px-[9px] py-1 text-[11px] font-semibold whitespace-nowrap ${TONS[a.badge.ton]}`}>{a.badge.libelle}</span>
                  </div>
                  {a.bloc && (
                    <div className="mb-3 flex items-center gap-2.5">
                      <span className="text-xs whitespace-nowrap text-gris tabular-nums">
                        {a.bloc.commence ? `Semaine ${a.bloc.semaine} / ${a.bloc.nb_semaines}` : "Commence bientôt"}
                      </span>
                      <div className="h-[5px] flex-1 rounded-[3px] bg-[#E8E7E2]">
                        <div className="h-full rounded-[3px] bg-vert" style={{ width: `${Math.round(a.bloc.progression * 100)}%` }} />
                      </div>
                    </div>
                  )}
                  <div className="flex justify-between gap-3 border-t border-[#EFEEE9] pt-[11px] text-xs text-gris tabular-nums">
                    <span>{a.bloc?.derniere ? `Dernière séance ${jourCourt(a.bloc.derniere.date)}` : a.bloc ? "Aucune séance faite" : "Rien à suivre"}</span>
                    <span>{!a.acces ? "Accès à ouvrir" : a.bloc?.derniere?.rpe ? `RPE ${nombreFr(a.bloc.derniere.rpe)}` : ""}</span>
                  </div>
                </Link>
              ))}
            </div>
          </section>

          <aside className="min-w-0 flex-[1_1_320px]">
            <h2 className="mb-3 text-[13px] font-semibold tracking-[0.06em] text-gris uppercase">Retours à lire</h2>
            {t.retours.length === 0 ? (
              <p className="rounded-xl border border-bord bg-surface px-4 py-3.5 text-[13px] text-gris">Tout est lu.</p>
            ) : (
              <ul className="overflow-hidden rounded-xl border border-bord bg-surface">
                {t.retours.map((r, i) => (
                  <li key={r.id} className={`px-4 py-3.5 ${i < t.retours.length - 1 ? "border-b border-[#EFEEE9]" : ""}`}>
                    <div className="flex items-baseline justify-between gap-2.5">
                      <span className="text-sm font-semibold">{r.athlete.nom}</span>
                      <span className="text-xs text-gris tabular-nums">{horodatage(r.cree_le, jour)}</span>
                    </div>
                    <p className="mt-[3px] mb-[7px] text-xs text-gris tabular-nums">
                      {[
                        `Semaine ${r.seance.semaine}, ${r.seance.nom ?? `séance ${r.seance.numero}`}`,
                        r.rpe_seance !== null ? `RPE de séance ${nombreFr(r.rpe_seance)}` : null,
                        r.sommeil !== null ? `sommeil ${r.sommeil}/5` : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                    {r.douleur && <p className="mb-1.5 text-[13px] font-medium text-[#8A4209]">Gêne : {r.douleur}</p>}
                    {r.commentaire && <p className="text-[13px] leading-[1.45] text-[#2F3338]">{r.commentaire}</p>}
                    {r.videos > 0 && <p className="mt-2 text-xs text-gris">{r.videos > 1 ? `${r.videos} vidéos jointes` : "Vidéo de série jointe"}</p>}
                    <div className="mt-2.5 flex flex-wrap items-center gap-3">
                      <Link href={lienSeance(r.athlete.id, r.bloc.id, r.seance.numero)} className="text-[13px] font-semibold text-vert hover:text-vert-fonce">
                        Voir la séance
                      </Link>
                      <BoutonLu retourId={r.id} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        </div>
      </div>
    </>
  );
}

export default function Page() {
  return (
    <main className="flex flex-1 flex-col">
      <Suspense fallback={<div className="flex-1" aria-busy="true" />}>
        <TableauDeBord />
      </Suspense>
    </main>
  );
}
