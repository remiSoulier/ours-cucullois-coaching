"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import type { Edition } from "@/lib/coach/bloc";
import { cibleEnSemaine, lireIncrements, lireLigne, type GroupeSaisi, type Pas } from "@/lib/coach/format";
import { resumeGroupe, resumeGroupeCourt } from "@/lib/athlete/affichage";
import { actionEnregistrerSeance, type Etat } from "../actions";
import { boutonBlanc, boutonVert, champ, etiquette } from "@/components/coach/champs";

type Ligne = { cle: number; exerciceId: string; format: string; cibles: string; consigne: string; increments: string };

/** Une ligne lue en entier : ses groupes, leurs incréments, et les cibles de chaque semaine. */
type LigneLue = { ok: true; groupes: GroupeSaisi[]; pas: Pas[]; parSemaine: GroupeSaisi[][] } | { ok: false; message: string };

function lire(l: Ligne, nbSemaines: number, avecIncrements: boolean): LigneLue | null {
  if (!l.format.trim()) return null;
  const lu = lireLigne(l.format, l.cibles);
  if (!lu.ok) return lu;
  const inc = lireIncrements(avecIncrements ? l.increments : "", lu.valeur, nbSemaines);
  if (!inc.ok) return inc;
  const parSemaine: GroupeSaisi[][] = [];
  for (let w = 1; w <= nbSemaines; w++) {
    const semaine: GroupeSaisi[] = [];
    for (const [j, g] of lu.valeur.entries()) {
      const c = cibleEnSemaine(g, inc.valeur[j], w);
      if (!c.ok) return c;
      semaine.push({ ...g, cible_valeur: c.valeur });
    }
    parSemaine.push(semaine);
  }
  return { ok: true, groupes: lu.valeur, pas: inc.valeur, parSemaine };
}

const FAMILLES: [string, string][] = [
  ["squat", "Squat"],
  ["bench", "Bench"],
  ["deadlift", "Deadlift"],
  ["accessoire", "Accessoires"],
];

let compteur = 0;
const nouvelleLigne = (): Ligne => ({ cle: ++compteur, exerciceId: "", format: "", cibles: "", consigne: "", increments: "" });

export function EditeurSeance({ edition: e, prenom }: { edition: Edition; prenom: string }) {
  const router = useRouter();
  const initiales = useMemo(() => (e.ouverte?.lignes ?? []).map((l) => ({ cle: ++compteur, exerciceId: l.exerciceId, format: l.format, cibles: l.cibles, consigne: l.consigne ?? "", increments: l.increments ?? "" })), [e.ouverte]);
  const [nom, setNom] = useState(e.ouverte?.nom ?? "");
  const [lignes, setLignes] = useState<Ligne[]>(initiales.length ? initiales : [nouvelleLigne()]);
  const [etat, setEtat] = useState<Etat>({ message: null });
  const [modifie, setModifie] = useState(false);
  const [enCours, demarrer] = useTransition();
  const verrouillee = Boolean(e.ouverte?.commencee);
  const exos = new Map(e.exercices.map((x) => [x.id, x]));
  const base = `/coach/bloc/${e.bloc.id}`;
  // Les incréments se donnent en semaine 1 et génèrent la même séance des semaines suivantes.
  const avecIncrements = e.semaine === 1 && e.bloc.nb_semaines > 1;
  const suivantes = e.seances.filter((s) => s.numero === e.numero && s.semaine > 1);
  const lues = lignes.map((l) => lire(l, e.bloc.nb_semaines, avecIncrements));
  // L'aperçu montre la génération dès qu'une ligne a un incrément ; sinon, ce qui est enregistré.
  const generation = avecIncrements && lues.some((l) => l?.ok && l.pas.some(Boolean));

  function changer(cle: number, champs: Partial<Ligne>) {
    setLignes((ls) => ls.map((l) => (l.cle === cle ? { ...l, ...champs } : l)));
    setModifie(true);
    setEtat({ message: null });
  }

  function deplacer(i: number, sens: -1 | 1) {
    setLignes((ls) => {
      const copie = [...ls];
      [copie[i], copie[i + sens]] = [copie[i + sens], copie[i]];
      return copie;
    });
    setModifie(true);
  }

  function aller(href: string, ev: React.MouseEvent) {
    if (modifie && !window.confirm("Cette séance a des changements non enregistrés. Les abandonner ?")) {
      ev.preventDefault();
      return;
    }
    router.push(href);
    ev.preventDefault();
  }

  function enregistrer(generer = false) {
    if (!e.ouverte) return;
    if (generer) {
      const ecrites = suivantes.filter((s) => s.nbExercices > 0 && !s.commencee).map((s) => s.semaine);
      const commencees = suivantes.filter((s) => s.commencee).map((s) => s.semaine);
      const avis = [
        ecrites.length ? `Séance ${e.numero} déjà écrite en semaine ${ecrites.join(", ")} : elle sera remplacée.` : "",
        commencees.length ? `Semaine ${commencees.join(", ")} : ${prenom} y a déjà saisi, elle restera telle quelle.` : "",
      ].filter(Boolean);
      if (avis.length && !window.confirm(`${avis.join("\n")}\nGénérer quand même ?`)) return;
    }
    const utiles = lignes.filter((l) => l.exerciceId || l.format.trim() || l.cibles.trim());
    demarrer(async () => {
      const r = await actionEnregistrerSeance(
        e.ouverte!.id,
        nom,
        utiles.map(({ exerciceId, format, cibles, consigne, increments }) => ({ exerciceId, format, cibles, consigne, increments: avecIncrements ? increments : "" })),
        generer,
      );
      setEtat(r);
      if (r.ok) setModifie(false);
    });
  }

  const parSemaine = (w: number) => e.seances.filter((s) => s.semaine === w);

  return (
    <>
      {/* Semaines, puis séances de la semaine */}
      <nav aria-label="Semaines" className="mb-2.5 flex flex-wrap gap-1.5">
        {Array.from({ length: e.bloc.nb_semaines }, (_, i) => i + 1).map((w) => {
          const ecrites = parSemaine(w).filter((s) => s.nbExercices > 0).length;
          const actif = w === e.semaine;
          return (
            <Link
              key={w}
              href={`${base}?semaine=${w}&seance=${e.numero}`}
              onClick={(ev) => aller(`${base}?semaine=${w}&seance=${e.numero}`, ev)}
              aria-current={actif ? "page" : undefined}
              className={`flex items-center gap-2 rounded-full border py-[7px] pr-3.5 pl-2 text-[13px] ${actif ? "border-encre bg-encre font-semibold text-white" : "border-bord bg-surface text-encre-2"}`}
            >
              <span
                className={`flex size-5 items-center justify-center rounded-full text-[11px] font-semibold ${ecrites === e.bloc.nb_seances ? (actif ? "bg-vert text-white" : "bg-vert-pale text-vert-fonce") : actif ? "bg-white/15" : "bg-[#EAE9E4] text-gris"}`}
              >
                {ecrites === e.bloc.nb_seances ? "✓" : w}
              </span>
              Semaine {w}
              <span className={`text-xs tabular-nums ${actif ? "text-white/70" : "text-gris"}`}>
                {ecrites}/{e.bloc.nb_seances}
              </span>
            </Link>
          );
        })}
      </nav>
      <nav aria-label="Séances de la semaine" className="mb-[22px] flex flex-wrap gap-1">
        {parSemaine(e.semaine).map((s) => {
          const actif = s.numero === e.numero;
          return (
            <Link
              key={s.id}
              href={`${base}?semaine=${e.semaine}&seance=${s.numero}`}
              onClick={(ev) => aller(`${base}?semaine=${e.semaine}&seance=${s.numero}`, ev)}
              aria-current={actif ? "page" : undefined}
              className={`rounded-full border px-3.5 py-[7px] text-[13px] ${actif ? "border-vert bg-vert font-semibold text-white" : s.nbExercices ? "border-vert-bord bg-vert-pale text-vert-fonce" : "border-dashed border-[#D1D0CA] text-gris"}`}
            >
              {s.nom ?? `Séance ${s.numero}`}
              {s.commencee ? " · commencée" : s.nbExercices ? "" : " · vide"}
            </Link>
          );
        })}
      </nav>

      <div className="flex flex-wrap items-start gap-6">
        <section className="min-w-0 flex-[999_1_600px] rounded-xl border border-bord bg-surface px-[22px] pt-5 pb-[22px]">
          <div className="mb-1 flex flex-wrap items-baseline justify-between gap-3">
            <h2 className="font-titre text-lg font-bold">
              Semaine {e.semaine} · séance {e.numero}
            </h2>
            <span className="text-[13px] text-gris">
              Séance {e.numero} sur {e.bloc.nb_seances}
            </span>
          </div>
          <p className="mb-[18px] text-[13px] text-gris">
            Une ligne par exercice. Format : séries x répétitions, « puis » entre deux groupes (1x3 puis 2x4). Cible : @7, 120 kg, 70 %, -10 %, 20 kg/hal, ou vide pour une charge libre.
            {avecIncrements
              ? ` La cible est celle de la semaine 1. Incrément : +1 RPE, +5 kg, +2,5 %, ou un pas par semaine pour un palier (+1 / +1 / 0) ; vide pour reprendre la même cible.`
              : e.semaine > 1 && " Les incréments se donnent en semaine 1 ; ici, cette semaine seule."}
          </p>

          {verrouillee && (
            <p className="mb-4 rounded-[10px] border border-[#F0D7B5] bg-[#FDF3E7] px-4 py-3 text-[13px] text-[#8A4209]">
              {prenom} a déjà saisi des séries dans cette séance : sa prescription ne change plus.
            </p>
          )}

          <fieldset disabled={verrouillee || enCours} className="contents">
            <div className="mb-4 max-w-sm">
              <label htmlFor="nom-seance" className={etiquette}>
                Nom de la séance (facultatif)
              </label>
              <input
                id="nom-seance"
                value={nom}
                placeholder={`Séance ${e.numero}`}
                onChange={(ev) => {
                  setNom(ev.target.value);
                  setModifie(true);
                }}
                className={champ}
              />
            </div>

            <div className="grid grid-cols-12 items-start gap-x-3 gap-y-2">
              <span className={`${etiquette} col-span-4 mb-0`}>Exercice</span>
              <span className={`${etiquette} ${avecIncrements ? "col-span-2" : "col-span-3"} mb-0`}>Format</span>
              <span className={`${etiquette} ${avecIncrements ? "col-span-2" : "col-span-3"} mb-0`}>{avecIncrements ? "Cible S1" : "Cible"}</span>
              {avecIncrements && <span className={`${etiquette} col-span-2 mb-0`}>Incrément</span>}
              <span className="col-span-2" />

              {lignes.map((l, i) => {
                const lu = lues[i];
                const lib = exos.get(l.exerciceId);
                return (
                  <div key={l.cle} className="col-span-12 grid grid-cols-12 items-center gap-x-3 gap-y-1.5 border-t border-[#EFEEE9] pt-2.5 first-of-type:border-t-0">
                    <select aria-label={`Exercice de la ligne ${i + 1}`} value={l.exerciceId} onChange={(ev) => changer(l.cle, { exerciceId: ev.target.value })} className={`${champ} col-span-4`}>
                      <option value="">Choisir dans la bibliothèque…</option>
                      {FAMILLES.map(([famille, libelle]) => (
                        <optgroup key={famille} label={libelle}>
                          {e.exercices
                            .filter((x) => x.mouvement_parent === famille)
                            .map((x) => (
                              <option key={x.id} value={x.id}>
                                {x.nom}
                              </option>
                            ))}
                        </optgroup>
                      ))}
                    </select>
                    <input
                      aria-label={`Format de la ligne ${i + 1}`}
                      value={l.format}
                      placeholder="3x5"
                      onChange={(ev) => changer(l.cle, { format: ev.target.value })}
                      className={`${champ} ${avecIncrements ? "col-span-2" : "col-span-3"} tabular-nums ${lu && !lu.ok ? "border-alerte" : ""}`}
                    />
                    <input
                      aria-label={`Cible de la ligne ${i + 1}`}
                      value={l.cibles}
                      placeholder="libre"
                      onChange={(ev) => changer(l.cle, { cibles: ev.target.value })}
                      className={`${champ} ${avecIncrements ? "col-span-2" : "col-span-3"} tabular-nums ${lu && !lu.ok ? "border-alerte" : l.cibles ? "border-vert font-semibold text-vert-fonce" : ""}`}
                    />
                    {avecIncrements && (
                      <input
                        aria-label={`Incrément de la ligne ${i + 1}`}
                        value={l.increments}
                        placeholder="aucun"
                        onChange={(ev) => changer(l.cle, { increments: ev.target.value })}
                        className={`${champ} col-span-2 tabular-nums ${lu && !lu.ok ? "border-alerte" : ""}`}
                      />
                    )}
                    <div className="col-span-2 flex justify-end gap-1">
                      <button type="button" aria-label={`Monter la ligne ${i + 1}`} disabled={i === 0} onClick={() => deplacer(i, -1)} className="size-9 rounded-lg border border-bord text-encre-2 disabled:opacity-30">
                        ↑
                      </button>
                      <button type="button" aria-label={`Descendre la ligne ${i + 1}`} disabled={i === lignes.length - 1} onClick={() => deplacer(i, 1)} className="size-9 rounded-lg border border-bord text-encre-2 disabled:opacity-30">
                        ↓
                      </button>
                      <button
                        type="button"
                        aria-label={`Retirer la ligne ${i + 1}`}
                        onClick={() => {
                          setLignes((ls) => (ls.length > 1 ? ls.filter((x) => x.cle !== l.cle) : [nouvelleLigne()]));
                          setModifie(true);
                        }}
                        className="size-9 rounded-lg border border-bord text-gris hover:text-alerte"
                      >
                        ×
                      </button>
                    </div>
                    <input
                      aria-label={`Consigne de la ligne ${i + 1}`}
                      value={l.consigne}
                      placeholder={lib?.consigne_defaut ? `Consigne de la bibliothèque : ${lib.consigne_defaut}` : "Consigne pour cette séance (facultatif)"}
                      onChange={(ev) => changer(l.cle, { consigne: ev.target.value })}
                      className={`${champ} col-span-10 py-[7px] text-[13px]`}
                    />
                    <p className={`col-span-12 pl-0.5 text-xs ${lu && !lu.ok ? "text-alerte" : "text-gris"}`}>
                      {lu
                        ? lu.ok
                          ? lu.groupes.map(resumeGroupe).join(" puis ") +
                            (lu.pas.some(Boolean) ? ` — semaines 2 à ${e.bloc.nb_semaines} : ${lu.parSemaine.slice(1).map((gs) => gs.map(resumeGroupeCourt).join(" puis ")).join(" → ")}` : "")
                          : lu.message
                        : " "}
                    </p>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                setLignes((ls) => [...ls, nouvelleLigne()]);
                setModifie(true);
              }}
              className="mt-4 w-full rounded-lg border border-dashed border-[#C9C8C2] px-3.5 py-2.5 text-[13px] font-medium text-encre-2"
            >
              + Ajouter un exercice depuis la bibliothèque
            </button>
          </fieldset>

          {!verrouillee && (
            <div className="mt-5 flex flex-wrap items-center gap-3">
              {avecIncrements ? (
                <>
                  <button type="button" onClick={() => enregistrer(true)} disabled={enCours || !e.ouverte} className={boutonVert}>
                    {enCours ? "Enregistrement…" : `Enregistrer et générer les semaines 2 à ${e.bloc.nb_semaines}`}
                  </button>
                  <button type="button" onClick={() => enregistrer()} disabled={enCours || !e.ouverte} className={boutonBlanc}>
                    Enregistrer la semaine 1 seule
                  </button>
                </>
              ) : (
                <button type="button" onClick={() => enregistrer()} disabled={enCours || !e.ouverte} className={boutonVert}>
                  {enCours ? "Enregistrement…" : "Enregistrer la séance"}
                </button>
              )}
              {etat.message ? (
                <span role={etat.ok ? "status" : "alert"} className={`text-sm ${etat.ok ? "text-vert-fonce" : "text-alerte"}`}>
                  {etat.message}
                </span>
              ) : (
                modifie && <span className="text-sm text-gris">Changements non enregistrés.</span>
              )}
            </div>
          )}
        </section>

        <aside className="min-w-0 flex-[1_1_320px] rounded-xl border border-bord bg-surface px-[22px] pt-5 pb-[22px]">
          <h2 className="mb-1 font-titre text-base font-bold">Séance {e.numero}, semaine par semaine</h2>
          <p className="mb-4 text-[13px] text-gris">
            {generation ? `Ce que ${prenom} verra après « Enregistrer et générer », d'après la saisie en cours.` : `Ce que ${prenom} verra, tel qu'enregistré.`}
          </p>
          {e.memeSeance.map((s) => {
            const commencee = suivantes.find((x) => x.semaine === s.semaine)?.commencee;
            // Semaine 1 avec incréments : aperçu de la génération depuis la saisie en cours.
            const apercu = generation && !(s.semaine > 1 && commencee);
            const exercices = apercu
              ? lignes.flatMap((l, i) => {
                  const lu = lues[i];
                  return lu?.ok && l.exerciceId ? [{ nom: exos.get(l.exerciceId)?.nom ?? "", groupes: lu.parSemaine[s.semaine - 1] }] : [];
                })
              : s.exercices;
            return (
              <div key={s.semaine} className={`border-t border-[#EFEEE9] py-[11px] ${s.semaine === e.semaine ? "-mx-2 rounded-lg bg-[#F7FBF8] px-2" : ""}`}>
                <p className={`mb-1 text-[13px] ${s.semaine === e.semaine ? "font-semibold text-vert-fonce" : "text-gris"}`}>
                  Semaine {s.semaine}
                  {generation && s.semaine > 1 && (commencee ? ` · commencée par ${prenom}, laissée telle quelle` : s.exercices.length ? " · sera remplacée" : "")}
                </p>
                {exercices.length ? (
                  <ul className="flex flex-col gap-0.5">
                    {exercices.map((x, i) => (
                      <li key={i} className="flex items-baseline justify-between gap-3 text-[13px]">
                        <span className="min-w-0 shrink-0 basis-2/5 truncate">{x.nom}</span>
                        <span className="text-right font-semibold tabular-nums">{x.groupes.map(resumeGroupeCourt).join(" puis ")}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-[13px] text-[#B9BCBF]">Pas encore écrite</p>
                )}
              </div>
            );
          })}
          <p className="mt-3 text-xs leading-normal text-gris">Chaque semaine reste modifiable une par une après génération. Une séance reste modifiable tant que {prenom} n&apos;y a rien saisi.</p>
        </aside>
      </div>
    </>
  );
}
