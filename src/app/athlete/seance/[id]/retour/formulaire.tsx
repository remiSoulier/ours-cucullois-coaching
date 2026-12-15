"use client";

import { useState, useTransition } from "react";
import { nombreFr } from "@/lib/cible";
import type { Seance, SerieRealisee } from "@/lib/athlete/donnees";
import { EnTeteAthlete } from "@/components/athlete/en-tete";
import { BoutonVideo } from "@/components/athlete/bouton-video";
import { actionEnvoyerRetour } from "../../../actions";

const INDICES: Record<number, string> = {
  5: "Facile, il restait beaucoup de marge.",
  6: "Confortable du début à la fin.",
  7: "Soutenu, mais les séries sont passées.",
  8: "Dur sur les dernières séries.",
  9: "Très dur, presque rien en réserve.",
  10: "Au maximum, rien en réserve.",
};

const choix = (actif: boolean) =>
  `min-h-11 flex-1 rounded-[9px] border text-sm tabular-nums ${actif ? "border-encre bg-encre font-semibold text-white" : "border-bord-champ bg-surface font-medium text-encre-2"}`;

export function FormulaireRetour({ seance }: { seance: Seance }) {
  const r = seance.retour;
  const [rpe, setRpe] = useState<number | null>(r?.rpe_seance ?? null);
  const [sommeil, setSommeil] = useState<number | null>(r?.sommeil ?? null);
  const [gene, setGene] = useState(Boolean(r?.douleur));
  const [douleur, setDouleur] = useState(r?.douleur ?? "");
  const [commentaire, setCommentaire] = useState(r?.commentaire ?? "");
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, demarrer] = useTransition();
  const lectureSeule = !seance.modifiable;

  const groupes = seance.exercices.flatMap((e) => e.groupes.map((g) => ({ e, g })));
  const series = groupes.flatMap(({ g }) => g.series.map((s) => ({ g, s })));
  const exercicesFaits = seance.exercices.filter((e) => e.groupes.some((g) => g.series.length)).length;
  // Tonnage : reps × charge, la charge par haltère comptée deux fois.
  const tonnage = series.reduce((t, { g, s }) => t + (s.reps ?? 0) * (s.charge ?? 0) * (g.cible_type === "par_haltere" ? 2 : 1), 0);
  const [videos, setVideos] = useState(() =>
    seance.exercices.flatMap((e) => e.groupes.flatMap((g) => g.series.filter((s) => s.video_url).map((s) => ({ nom: e.nom, s })))),
  );

  function envoyer() {
    setErreur(null);
    demarrer(async () => {
      const res = await actionEnvoyerRetour({
        seanceId: seance.id,
        semaine: seance.semaine,
        rpeSeance: rpe,
        sommeil,
        douleur: gene ? douleur : null,
        commentaire,
      });
      if (res && !res.ok) setErreur(res.message);
    });
  }

  return (
    <>
      <EnTeteAthlete titre="Retour de séance" sousTitre={`${seance.nom} · semaine ${seance.semaine}`} retour={`/athlete/seance/${seance.id}`} libelleRetour="Revenir à la séance" />

      <div className="flex flex-1 flex-col gap-3.5 px-4 pt-3.5 pb-28">
        <div className="flex items-center gap-[11px] rounded-xl border border-vert-bord bg-vert-pale px-3.5 py-[13px]">
          <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="#0E5730" strokeWidth="1.8" className="shrink-0" aria-hidden="true">
            <circle cx="10" cy="10" r="8" />
            <path d="M6.4 10.2l2.4 2.4 4.8-4.8" />
          </svg>
          <div>
            <p className="text-sm font-semibold text-vert-fonce">
              {exercicesFaits} exercice{exercicesFaits > 1 ? "s" : ""} sur {seance.exercices.length}
            </p>
            <p className="text-xs text-[#2F5C43] tabular-nums">
              {series.length} série{series.length > 1 ? "s" : ""}
              {tonnage > 0 ? ` · ${nombreFr(tonnage)} kg soulevés` : ""}
            </p>
          </div>
        </div>

        {lectureSeule && (
          <p className="rounded-xl border border-dashed border-[#D1D0CA] bg-surface px-4 py-3 text-[13px] text-gris">
            {seance.etat === "passee" ? "Semaine terminée : ce retour se relit, il ne se modifie plus." : "La saisie s'ouvrira avec la semaine."}
          </p>
        )}

        <fieldset disabled={lectureSeule} className="contents">
          <div>
            <p className="mb-[7px] text-xs font-semibold">Difficulté de la séance</p>
            <div role="group" aria-label="Difficulté de la séance" className="flex gap-[5px]">
              {[5, 6, 7, 8, 9, 10].map((v) => (
                <button key={v} type="button" aria-pressed={rpe === v} onClick={() => setRpe(v)} className={choix(rpe === v)}>
                  {v}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] text-gris">{rpe ? INDICES[rpe] : "Choisis la difficulté ressentie sur l'ensemble de la séance."}</p>
          </div>

          <div>
            <p className="mb-[7px] text-xs font-semibold">Sommeil et forme</p>
            <div role="group" aria-label="Sommeil et forme, de 1 à 5" className="flex gap-[5px]">
              {[1, 2, 3, 4, 5].map((v) => (
                <button key={v} type="button" aria-pressed={sommeil === v} onClick={() => setSommeil(v)} className={choix(sommeil === v)}>
                  {v}
                </button>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] text-gris">1 : mal dormi, à plat. 5 : reposé, en pleine forme.</p>
          </div>

          <div className="rounded-xl border border-bord bg-surface px-3.5 py-3">
            <div className="flex items-center gap-2.5">
              <input type="checkbox" id="gene" checked={gene} onChange={(e) => setGene(e.target.checked)} className="size-[18px] shrink-0 accent-alerte" />
              <label htmlFor="gene" className="flex-1 text-sm font-medium">
                Signaler une douleur ou une gêne
              </label>
            </div>
            {gene ? (
              <input
                aria-label="Où, et à quel point"
                value={douleur}
                onChange={(e) => setDouleur(e.target.value)}
                placeholder="Où, et à quel point : genou droit, 3/5"
                className="mt-2.5 w-full rounded-lg border border-bord-champ bg-surface px-3 py-2.5 text-base outline-none focus:border-alerte"
              />
            ) : (
              <p className="mt-[7px] pl-7 text-xs leading-snug text-gris">Rémi la verra en premier dans ses retours.</p>
            )}
          </div>

          <div>
            <label htmlFor="commentaire" className="mb-[7px] block text-xs font-semibold">
              Commentaire
            </label>
            <textarea
              id="commentaire"
              rows={3}
              value={commentaire}
              onChange={(e) => setCommentaire(e.target.value)}
              className="w-full resize-none rounded-[10px] border border-bord-champ bg-surface px-3 py-[11px] text-base leading-snug outline-none focus:border-vert"
            />
          </div>
        </fieldset>

        <div>
          <div className="mb-2 flex items-baseline justify-between gap-2.5">
            <span className="text-[11px] font-semibold tracking-[0.05em] text-gris uppercase">Vidéos</span>
            <span className="text-[11px] text-gris-clair">facultatif, une par série</span>
          </div>
          {videos.length ? (
            <ul className="overflow-hidden rounded-xl border border-bord bg-surface">
              {videos.map(({ nom, s }, i) => (
                <LigneVideo
                  key={s.id}
                  nom={nom}
                  serie={s}
                  modifiable={seance.modifiable}
                  bordure={i < videos.length - 1}
                  onChange={(maj) => setVideos(maj.video_url ? videos.map((v) => (v.s.id === maj.id ? { ...v, s: maj } : v)) : videos.filter((v) => v.s.id !== maj.id))}
                />
              ))}
            </ul>
          ) : (
            <p className="rounded-xl border border-bord bg-surface px-3.5 py-3 text-[13px] text-gris">
              Aucune vidéo. Tu peux en joindre une depuis la séance, avec la caméra au bout de chaque ligne.
            </p>
          )}
        </div>

        {erreur && (
          <p role="alert" className="text-sm text-alerte">
            {erreur}
          </p>
        )}
      </div>

      {!lectureSeule && (
        <div className="fixed inset-x-0 bottom-0 z-10 mx-auto max-w-md border-t border-bord bg-surface px-4 pt-3 pb-[max(16px,env(safe-area-inset-bottom))]">
          <button type="button" onClick={envoyer} disabled={enCours} className="min-h-12 w-full rounded-[10px] border border-vert bg-vert text-[15px] font-semibold text-white disabled:opacity-60">
            {enCours ? "Envoi…" : r ? "Mettre à jour mon retour" : "Envoyer à Rémi"}
          </button>
        </div>
      )}
    </>
  );
}

function LigneVideo({ nom, serie, modifiable, bordure, onChange }: { nom: string; serie: SerieRealisee; modifiable: boolean; bordure: boolean; onChange: (s: SerieRealisee) => void }) {
  return (
    <li className={`flex items-center gap-[11px] px-[13px] py-[11px] ${bordure ? "border-b border-[#EFEEE9]" : ""}`}>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">
          {nom} — série {serie.index_serie}
        </p>
        <p className="text-xs text-gris tabular-nums">
          {serie.reps ?? "—"} × {serie.charge !== null ? nombreFr(serie.charge) : "—"}
          {serie.rpe !== null ? ` @${nombreFr(serie.rpe)}` : ""}
        </p>
      </div>
      <BoutonVideo serie={serie} libelle={`${nom} — série ${serie.index_serie}`} modifiable={modifiable} onChange={onChange} />
    </li>
  );
}
