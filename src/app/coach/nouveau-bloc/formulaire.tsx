"use client";

import { useActionState } from "react";
import { actionCreerBloc, type Etat } from "../bloc/actions";
import { boutonVert, champ, etiquette } from "@/components/coach/champs";

export function FormulaireNouveauBloc({ athletes, athleteId, dateDebut }: { athletes: { id: string; nom: string }[]; athleteId: string | null; dateDebut: string }) {
  const [etat, action, enCours] = useActionState<Etat, FormData>(actionCreerBloc, { message: null });
  return (
    <form action={action} className="grid max-w-3xl grid-cols-12 gap-x-3 gap-y-4 rounded-xl border border-bord bg-surface px-[22px] pt-5 pb-[22px]">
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
        <input id="type" name="type" placeholder="Construction, Intensification, Peaking…" className={champ} />
      </div>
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
      <div className="col-span-12">
        <label htmlFor="objectif" className={etiquette}>
          Objectif (lu par l&apos;athlète)
        </label>
        <textarea id="objectif" name="objectif" rows={2} className={`${champ} resize-none`} />
      </div>
      <div className="col-span-12 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={enCours} className={boutonVert}>
          {enCours ? "Création…" : "Créer le brouillon"}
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
