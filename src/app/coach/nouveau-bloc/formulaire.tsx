"use client";

import { useActionState, useState } from "react";
import { actionCreerBloc, type Etat } from "../bloc/actions";
import { boutonVert, champ, etiquette } from "@/components/coach/champs";

/** Un modèle d'où partir : un template, ou un bloc existant à dupliquer. */
export type Source = { cle: string; groupe: "Templates" | "Dupliquer un bloc"; libelle: string; type: string | null; nb_semaines: number; nb_seances: number };

export function FormulaireNouveauBloc({
  athletes,
  athleteId,
  dateDebut,
  sources,
  source: sourceInitiale,
}: {
  athletes: { id: string; nom: string }[];
  athleteId: string | null;
  dateDebut: string;
  sources: Source[];
  source: string;
}) {
  const [etat, action, enCours] = useActionState<Etat, FormData>(actionCreerBloc, { message: null });
  const [cle, setCle] = useState(sourceInitiale);
  const source = sources.find((s) => s.cle === cle) ?? null;
  return (
    <form action={action} className="grid max-w-3xl grid-cols-12 gap-x-3 gap-y-4 rounded-xl border border-bord bg-surface px-[22px] pt-5 pb-[22px]">
      <div className="col-span-12">
        <label htmlFor="source" className={etiquette}>
          Partir de
        </label>
        <select id="source" name="source" value={cle} onChange={(ev) => setCle(ev.target.value)} className={champ}>
          <option value="">Un bloc vide</option>
          {(["Templates", "Dupliquer un bloc"] as const).map((g) => {
            const liste = sources.filter((s) => s.groupe === g);
            return liste.length ? (
              <optgroup key={g} label={g}>
                {liste.map((s) => (
                  <option key={s.cle} value={s.cle}>
                    {s.libelle} · {s.nb_semaines}×{s.nb_seances}
                  </option>
                ))}
              </optgroup>
            ) : null;
          })}
        </select>
        {source && (
          <p className="mt-1.5 text-[12.5px] leading-snug text-gris">
            Séances, formats, consignes, RPE, back-off et incréments sont repris. Les cibles en kg et en kg/hal. sont vidées : tu les redonnes pour cet athlète. Type et objectif repris du modèle si tu les laisses vides.
          </p>
        )}
      </div>
      <div className="col-span-12 md:col-span-6">
        <label htmlFor="athlete" className={etiquette}>
          Athlète
        </label>
        <select id="athlete" name="athlete" defaultValue={athleteId ?? ""} required className={champ}>
          <option value="" disabled>
            Choisir…
          </option>
          {athletes.map((a) => (
            <option key={a.id} value={a.id}>
              {a.nom}
            </option>
          ))}
        </select>
      </div>
      <div className="col-span-12 md:col-span-6">
        <label htmlFor="date_debut" className={etiquette}>
          Début (semaine 1)
        </label>
        <input id="date_debut" name="date_debut" type="date" defaultValue={dateDebut} required className={champ} />
      </div>
      <div className="col-span-12 md:col-span-6">
        <label htmlFor="nom" className={etiquette}>
          Nom du bloc
        </label>
        <input id="nom" name="nom" required placeholder="Bloc 2" className={champ} />
      </div>
      <div className="col-span-12 md:col-span-6">
        <label htmlFor="type" className={etiquette}>
          Type
        </label>
        <input id="type" name="type" placeholder={source?.type ? `${source.type} (repris du modèle)` : "Construction, Intensification, Peaking…"} className={champ} />
      </div>
      {source ? (
        <p className="col-span-12 self-end pb-2.5 text-sm text-encre-2 md:col-span-6">
          {source.nb_semaines} semaine{source.nb_semaines > 1 ? "s" : ""} × {source.nb_seances} séance{source.nb_seances > 1 ? "s" : ""}, comme le modèle.
        </p>
      ) : (
        <>
      <div className="col-span-6 md:col-span-3">
        <label htmlFor="nb_semaines" className={etiquette}>
          Semaines
        </label>
        <input id="nb_semaines" name="nb_semaines" type="number" min={1} max={52} defaultValue={4} required className={`${champ} tabular-nums`} />
        </div>
        <div className="col-span-6 md:col-span-3">
        <label htmlFor="nb_seances" className={etiquette}>
          Séances par semaine
        </label>
        <input id="nb_seances" name="nb_seances" type="number" min={1} max={14} defaultValue={4} required className={`${champ} tabular-nums`} />
        </div>
        </>
      )}
      <div className="col-span-12">
        <label htmlFor="objectif" className={etiquette}>
          Objectif (lu par l&apos;athlète)
        </label>
        <textarea id="objectif" name="objectif" rows={2} placeholder={source ? "Repris du modèle si vide" : undefined} className={`${champ} resize-none`} />
      </div>
      <div className="col-span-12 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={enCours} className={boutonVert}>
          {enCours ? "Création…" : source ? "Créer le brouillon depuis ce modèle" : "Créer le brouillon"}
        </button>
        <span className="text-[13px] text-gris">Le bloc reste invisible pour l&apos;athlète tant qu&apos;il n&apos;est pas publié.</span>
        {etat.message && (
          <p role="alert" className="w-full text-sm text-alerte">
            {etat.message}
          </p>
        )}
      </div>
    </form>
  );
}
