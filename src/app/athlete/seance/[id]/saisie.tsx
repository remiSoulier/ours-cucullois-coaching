"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { libelleCible, nombreFr } from "@/lib/cible";
import { jourCourt } from "@/lib/dates";
import { resumeExercice, resumeGroupe, resumeSemainePrecedente, seriesDe } from "@/lib/athlete/affichage";
import type { Groupe, Seance, SerieRealisee } from "@/lib/athlete/donnees";
import { EnTeteAthlete } from "@/components/athlete/en-tete";
import { BoutonVideo } from "@/components/athlete/bouton-video";
import { actionEnregistrerSerie } from "../../actions";

const cle = (groupeId: string, index: number) => `${groupeId}:${index}`;
const RPE = [6, 7, 8, 9, 10];
const GRILLE = "grid grid-cols-[22px_1fr_1fr_1fr_44px] items-center gap-2";

type Brouillon = { reps: string; charge: string; rpe: number | null; note: string; noteOuverte: boolean };

function lignesDe(groupes: Groupe[]) {
  // index : rang dans le groupe (ce qui est enregistré) ; numero : rang affiché, continu sur l'exercice.
  let numero = 0;
  return groupes.flatMap((g) => Array.from({ length: g.nb_series }, (_, i) => ({ groupe: g, index: i + 1, numero: ++numero, cle: cle(g.id, i + 1) })));
}

export function SaisieSeance({ seance }: { seance: Seance }) {
  const [series, setSeries] = useState<Record<string, SerieRealisee>>(() =>
    Object.fromEntries(seance.exercices.flatMap((e) => e.groupes.flatMap((g) => g.series.map((s) => [cle(g.id, s.index_serie), s])))),
  );
  const premierIncomplet = seance.exercices.findIndex((e) => lignesDe(e.groupes).some((l) => !series[l.cle]));
  const [exIndex, setExIndex] = useState(seance.modifiable && premierIncomplet >= 0 ? premierIncomplet : 0);
  const exercice = seance.exercices[exIndex];
  const lignes = useMemo(() => (exercice ? lignesDe(exercice.groupes) : []), [exercice]);

  const [active, setActive] = useState<string | null>(() => (seance.modifiable ? (lignes.find((l) => !series[l.cle])?.cle ?? null) : null));
  const [brouillon, setBrouillon] = useState<Brouillon>(() => brouillonPour(lignes.find((l) => l.cle === active), series));
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();

  if (!exercice) {
    return (
      <>
        <EnTeteAthlete titre={seance.nom} retour={`/athlete?semaine=${seance.semaine}`} libelleRetour="Revenir à la semaine" />
        <p className="px-4 py-8 text-sm text-gris">Cette séance ne contient encore aucun exercice.</p>
      </>
    );
  }

  function ouvrir(cleLigne: string | null, dans = lignes, etat = series) {
    setActive(cleLigne);
    setErreur(null);
    setBrouillon(brouillonPour(dans.find((l) => l.cle === cleLigne), etat));
  }

  function allerA(i: number) {
    const suivantes = lignesDe(seance.exercices[i].groupes);
    setExIndex(i);
    ouvrir(seance.modifiable ? (suivantes.find((l) => !series[l.cle])?.cle ?? null) : null, suivantes);
    window.scrollTo({ top: 0 });
  }

  function valider() {
    const ligne = lignes.find((l) => l.cle === active);
    if (!ligne) return;
    demarrer(async () => {
      const r = await actionEnregistrerSerie({
        groupeId: ligne.groupe.id,
        indexSerie: ligne.index,
        reps: brouillon.reps,
        charge: brouillon.charge,
        rpe: brouillon.rpe,
        note: brouillon.note,
      });
      if (!r.ok) {
        setErreur(r.message);
        return;
      }
      const etat = { ...series, [ligne.cle]: r.valeur };
      setSeries(etat);
      // La ligne suivante s'ouvre d'elle-même.
      const suivante = lignes.find((l) => !etat[l.cle]);
      ouvrir(suivante?.cle ?? null, lignes, etat);
    });
  }

  const dernier = exIndex === seance.exercices.length - 1;
  const consigne = exercice.consigne;
  const precedente = resumeSemainePrecedente(exercice.semainePrecedente);
  const unSeulGroupe = exercice.groupes.length === 1;
  const g0 = exercice.groupes[0];

  return (
    <>
      <EnTeteAthlete
        titre={seance.nom}
        sousTitre={`${seance.bloc.nom} · semaine ${seance.semaine}${seance.date_realisee ? ` · ${jourCourt(seance.date_realisee)}` : ""}`}
        retour={`/athlete?semaine=${seance.semaine}`}
        libelleRetour="Revenir à la semaine"
        droite={
          <span className="shrink-0 rounded-full bg-vert-pale px-2.5 py-[5px] text-xs font-semibold text-vert-fonce tabular-nums">
            {exIndex + 1} / {seance.exercices.length}
          </span>
        }
      />

      <div className="flex-1 px-4 pt-4 pb-28">
        {!seance.modifiable && (
          <p className="mb-3 rounded-xl border border-dashed border-[#D1D0CA] bg-surface px-4 py-3 text-[13px] leading-relaxed text-gris">
            {seance.etat === "passee"
              ? "Semaine terminée : cette séance se relit, elle ne se modifie plus."
              : "Semaine à venir : tu peux regarder ce qui est prévu, la saisie s'ouvrira avec la semaine. Les cibles peuvent encore bouger."}
          </p>
        )}

        <article className="rounded-[14px] border border-bord bg-surface p-4">
          <h1 className="font-titre text-[22px] font-bold tracking-tight">{exercice.nom}</h1>
          {unSeulGroupe && (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <span className="rounded-[7px] bg-vert-pale px-2.5 py-[5px] text-xs font-semibold text-vert-fonce tabular-nums">{seriesDe(g0)}</span>
              {libelleCible(g0.cible_type, g0.cible_valeur) && (
                <span className="rounded-[7px] bg-vert-pale px-2.5 py-[5px] text-xs font-semibold text-vert-fonce tabular-nums">Cible {libelleCible(g0.cible_type, g0.cible_valeur)}</span>
              )}
            </div>
          )}
          {consigne && <p className="mt-3 text-[13px] leading-snug text-encre-2">{consigne}</p>}

          <div className="mt-4 border-t border-[#EFEEE9] pt-3.5">
            <div className={`${GRILLE} mb-2 text-[11px] font-semibold tracking-[0.05em] text-gris uppercase`}>
              <span />
              <span>Reps</span>
              <span>Charge</span>
              <span>RPE</span>
              <span />
            </div>

            {exercice.groupes.map((g) => (
              <div key={g.id} className="mb-1">
                {!unSeulGroupe && <p className="mt-2 mb-1.5 text-xs font-semibold text-vert-fonce tabular-nums">{resumeGroupe(g)}</p>}
                {lignes
                  .filter((l) => l.groupe.id === g.id)
                  .map((l) => {
                    const faite = series[l.cle];
                    const estActive = active === l.cle;
                    return (
                      <div key={l.cle} className="mb-2">
                        <div className={GRILLE}>
                          <span className={`text-[13px] tabular-nums ${estActive ? "font-semibold text-encre" : "text-gris-clair"}`}>{l.numero}</span>
                          {estActive ? (
                            <>
                              <input
                                aria-label={`Répétitions de la série ${l.numero}`}
                                inputMode="numeric"
                                value={brouillon.reps}
                                onChange={(e) => setBrouillon({ ...brouillon, reps: e.target.value })}
                                className="w-full rounded-lg border-[1.5px] border-vert bg-surface py-[9px] text-center text-base font-semibold tabular-nums outline-none"
                              />
                              <input
                                aria-label={`Charge de la série ${l.numero} en kilos`}
                                inputMode="decimal"
                                placeholder="kg"
                                value={brouillon.charge}
                                onChange={(e) => setBrouillon({ ...brouillon, charge: e.target.value })}
                                className="w-full rounded-lg border-[1.5px] border-vert bg-surface py-[9px] text-center text-base font-semibold tabular-nums outline-none placeholder:font-normal placeholder:text-gris-clair"
                              />
                              <div
                                aria-hidden="true"
                                className={`rounded-lg border-[1.5px] py-[9px] text-center text-[15px] tabular-nums ${brouillon.rpe !== null ? "border-vert font-semibold" : "border-dashed border-bord-champ text-gris-clair"}`}
                              >
                                {brouillon.rpe !== null ? nombreFr(brouillon.rpe) : "—"}
                              </div>
                            </>
                          ) : (
                            <button
                              type="button"
                              disabled={!seance.modifiable}
                              onClick={() => ouvrir(l.cle)}
                              aria-label={faite ? `Modifier la série ${l.numero}` : `Saisir la série ${l.numero}`}
                              className="col-span-3 grid grid-cols-3 gap-2 text-left disabled:cursor-default"
                            >
                              {[faite?.reps, faite?.charge, faite?.rpe].map((v, i) => (
                                <span key={i} className={`rounded-lg py-[9px] text-center text-[15px] font-semibold tabular-nums ${faite ? "bg-fond text-gris" : "border border-dashed border-bord text-gris-clair"}`}>
                                  {v === null || v === undefined ? "—" : nombreFr(v)}
                                </span>
                              ))}
                            </button>
                          )}
                          {faite ? (
                            <BoutonVideo serie={faite} libelle={`${exercice.nom} — série ${l.numero}`} modifiable={seance.modifiable} onChange={(s) => setSeries({ ...series, [l.cle]: s })} />
                          ) : (
                            <span aria-hidden="true" className="flex size-11 items-center justify-center rounded-lg border border-[#EFEEE9] text-[#D1D0CA]">
                              <IconeCamera />
                            </span>
                          )}
                        </div>

                        {faite?.note && !estActive && <p className="mt-1 ml-[30px] text-xs text-gris italic">« {faite.note} »</p>}

                        {estActive && (
                          <div className="mt-3 ml-[30px]">
                            <p className="mb-[7px] text-[11px] font-semibold tracking-[0.05em] text-gris uppercase">RPE de la série {l.numero}</p>
                            <div className="flex gap-1.5">
                              {RPE.map((v) => {
                                const choisi = brouillon.rpe !== null && Math.floor(brouillon.rpe) === v;
                                return (
                                  <button
                                    key={v}
                                    type="button"
                                    aria-pressed={choisi}
                                    onClick={() => setBrouillon({ ...brouillon, rpe: v })}
                                    className={`min-h-11 flex-1 rounded-[9px] border text-sm tabular-nums ${choisi ? "border-encre bg-encre font-semibold text-white" : "border-bord-champ bg-surface font-medium text-encre-2"}`}
                                  >
                                    {v}
                                  </button>
                                );
                              })}
                              <button
                                type="button"
                                aria-label="Ajouter un demi-point de RPE"
                                aria-pressed={brouillon.rpe !== null && brouillon.rpe % 1 !== 0}
                                disabled={brouillon.rpe === null || brouillon.rpe >= 10}
                                onClick={() => brouillon.rpe !== null && setBrouillon({ ...brouillon, rpe: brouillon.rpe % 1 ? Math.floor(brouillon.rpe) : brouillon.rpe + 0.5 })}
                                className={`min-h-11 w-11 rounded-[9px] border text-sm disabled:opacity-40 ${brouillon.rpe !== null && brouillon.rpe % 1 ? "border-encre bg-encre font-semibold text-white" : "border-bord-champ bg-surface text-encre-2"}`}
                              >
                                ½
                              </button>
                            </div>

                            {brouillon.noteOuverte ? (
                              <textarea
                                aria-label={`Note sur la série ${l.numero}`}
                                rows={2}
                                value={brouillon.note}
                                onChange={(e) => setBrouillon({ ...brouillon, note: e.target.value })}
                                placeholder="Ce qui mérite d'être regardé"
                                className="mt-3 w-full resize-none rounded-lg border border-bord-champ bg-surface px-3 py-2.5 text-base outline-none focus:border-vert"
                              />
                            ) : (
                              <button type="button" onClick={() => setBrouillon({ ...brouillon, noteOuverte: true })} className="mt-3 min-h-11 w-full rounded-lg border border-dashed border-[#C9C8C2] text-[13px] font-medium text-encre-2">
                                + Noter quelque chose sur cette série
                              </button>
                            )}

                            {erreur && (
                              <p role="alert" className="mt-2 text-sm text-alerte">
                                {erreur}
                              </p>
                            )}
                            <button
                              type="button"
                              onClick={valider}
                              disabled={enCours}
                              className="mt-3 min-h-12 w-full rounded-[10px] border border-vert bg-vert text-[15px] font-semibold text-white disabled:opacity-60"
                            >
                              {enCours ? "Enregistrement…" : `Valider la série ${l.numero}`}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
            ))}

            {precedente && (
              <p className="mt-3 flex items-start gap-[7px] text-xs leading-snug text-gris tabular-nums">
                <IconeHorloge />
                <span>Semaine dernière : {precedente}</span>
              </p>
            )}
            {seance.modifiable && <p className="mt-2.5 text-[11.5px] leading-snug text-gris-clair">La caméra au bout de la ligne joint une vidéo à une série précise. C&apos;est facultatif.</p>}
          </div>
        </article>

        {exIndex < seance.exercices.length - 1 && (
          <section className="mt-3.5">
            <h2 className="mb-2 text-[11px] font-semibold tracking-[0.05em] text-gris uppercase">À suivre</h2>
            <ul className="overflow-hidden rounded-xl border border-bord bg-surface">
              {seance.exercices.slice(exIndex + 1).map((e, i, reste) => (
                <li key={`${e.exerciceId}-${i}`} className={i < reste.length - 1 ? "border-b border-[#EFEEE9]" : ""}>
                  <button type="button" onClick={() => allerA(exIndex + 1 + i)} className="flex min-h-11 w-full items-center justify-between gap-2.5 px-3.5 py-[11px] text-left">
                    <span className="text-sm font-medium">{e.nom}</span>
                    <span className="text-xs text-gris tabular-nums">{resumeExercice(e)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      <nav className="fixed inset-x-0 bottom-0 z-10 mx-auto flex max-w-md gap-2.5 border-t border-bord bg-surface px-4 pt-3 pb-[max(16px,env(safe-area-inset-bottom))]">
        <button
          type="button"
          aria-label="Exercice précédent"
          disabled={exIndex === 0}
          onClick={() => allerA(exIndex - 1)}
          className="flex size-12 shrink-0 items-center justify-center rounded-[10px] border border-bord bg-fond text-encre-2 disabled:opacity-40"
        >
          <svg width="17" height="17" viewBox="0 0 17 17" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
            <path d="M10.5 3.5L5.5 8.5l5 5" />
          </svg>
        </button>
        {!dernier && (seance.modifiable || seance.retour) && (
          <Link href={`/athlete/seance/${seance.id}/retour`} className="flex min-h-12 flex-1 items-center justify-center rounded-[10px] border border-bord bg-fond text-sm font-semibold text-encre-2">
            {seance.modifiable ? "Terminer" : "Voir le retour"}
          </Link>
        )}
        {dernier ? (
          seance.modifiable || seance.retour ? (
            <Link href={`/athlete/seance/${seance.id}/retour`} className="flex min-h-12 flex-[2] items-center justify-center rounded-[10px] border border-vert bg-vert text-sm font-semibold text-white">
              {seance.modifiable ? "Terminer la séance" : "Voir le retour"}
            </Link>
          ) : (
            <span className="flex-[2]" />
          )
        ) : (
          <button type="button" onClick={() => allerA(exIndex + 1)} className="min-h-12 flex-[2] rounded-[10px] border border-vert bg-vert text-sm font-semibold text-white">
            Exercice suivant
          </button>
        )}
      </nav>
    </>
  );
}

function brouillonPour(ligne: { groupe: Groupe; index: number; cle: string } | undefined, series: Record<string, SerieRealisee>): Brouillon {
  if (!ligne) return { reps: "", charge: "", rpe: null, note: "", noteOuverte: false };
  const faite = series[ligne.cle];
  if (faite) {
    return { reps: faite.reps?.toString() ?? "", charge: faite.charge !== null ? nombreFr(faite.charge) : "", rpe: faite.rpe, note: faite.note ?? "", noteOuverte: Boolean(faite.note) };
  }
  // Seules les reps prescrites sont pré-remplies. La charge reste vide : l'app ne propose jamais de charge.
  return { reps: String(ligne.groupe.reps), charge: "", rpe: null, note: "", noteOuverte: false };
}

export function IconeCamera() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <rect x="1" y="3.5" width="9.5" height="9" rx="2" />
      <path d="M10.5 6.8L15 4.5v7l-4.5-2.3z" />
    </svg>
  );
}

function IconeHorloge() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="#8A8F94" strokeWidth="1.4" className="mt-px shrink-0" aria-hidden="true">
      <circle cx="7" cy="7" r="5.8" />
      <path d="M7 3.8V7l2.2 1.6" />
    </svg>
  );
}
