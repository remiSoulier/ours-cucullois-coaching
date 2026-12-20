"use client";

import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { actionEnregistrerTemplate, actionModifierCadre, actionPublier, actionSupprimerBrouillon, type Etat } from "../actions";
import { boutonBlanc, boutonVert, champ, etiquette } from "@/components/coach/champs";

export function ActionsBloc({
  blocId,
  nomBloc,
  athleteId,
  etat,
  prenom,
  vides,
  total,
}: {
  blocId: string;
  nomBloc: string;
  athleteId: string;
  etat: string;
  prenom: string;
  vides: number;
  total: number;
}) {
  const [enCours, demarrer] = useTransition();
  const [msg, setMsg] = useState<Etat>({ message: null });

  function publier() {
    const avertissement = vides
      ? `${vides} séance${vides > 1 ? "s" : ""} sur ${total} ${vides > 1 ? "sont" : "est"} encore vide${vides > 1 ? "s" : ""}. ${prenom} les verra sans exercice. Publier quand même ?`
      : `Publier le bloc à ${prenom} ? Il le verra tout de suite dans l'app.`;
    if (!window.confirm(avertissement)) return;
    demarrer(async () => setMsg(await actionPublier(blocId)));
  }

  function enTemplate() {
    const nom = window.prompt("Nom du template (les cibles en kg n'y sont pas gardées) :", nomBloc);
    if (nom === null) return;
    demarrer(async () => setMsg(await actionEnregistrerTemplate(blocId, nom)));
  }

  function supprimer() {
    if (!window.confirm("Supprimer ce brouillon et toutes ses séances ? C'est définitif.")) return;
    demarrer(async () => setMsg(await actionSupprimerBrouillon(blocId, athleteId)));
  }

  return (
    <div className="flex flex-col items-end gap-1.5">
      <div className="flex flex-wrap gap-2">
        <Link href={`/coach/athlete/${athleteId}?bloc=${blocId}`} className={boutonBlanc}>
          Voir la grille
        </Link>
        <Link href={`/coach/nouveau-bloc?source=bloc:${blocId}`} className={boutonBlanc}>
          Dupliquer
        </Link>
        <button type="button" onClick={enTemplate} disabled={enCours || total === vides} className={boutonBlanc}>
          Enregistrer comme template
        </button>
        {etat === "brouillon" && (
          <>
            <button type="button" onClick={supprimer} disabled={enCours} className={`${boutonBlanc} text-alerte`}>
              Supprimer le brouillon
            </button>
            <button type="button" onClick={publier} disabled={enCours} className={boutonVert}>
              {enCours ? "…" : `Publier à ${prenom}`}
            </button>
          </>
        )}
      </div>
      <p className={`text-xs ${msg.ok ? "text-vert-fonce" : msg.message ? "text-alerte" : "text-gris"}`} role={msg.message ? "status" : undefined}>
        {msg.message ?? (vides ? `${total - vides} séance${total - vides > 1 ? "s" : ""} écrite${total - vides > 1 ? "s" : ""} sur ${total}` : `Les ${total} séances sont écrites`)}
      </p>
    </div>
  );
}

type Bloc = { id: string; nom: string; type: string | null; objectif: string | null; date_debut: string };

export function FormulaireCadre({ bloc }: { bloc: Bloc }) {
  const [etat, action, enCours] = useActionState<Etat, FormData>(actionModifierCadre, { message: null });
  return (
    <details className="mb-5 rounded-xl border border-bord bg-surface">
      <summary className="cursor-pointer px-[22px] py-3 text-sm font-semibold select-none">Cadre du bloc : nom, type, objectif, date de début</summary>
      <form action={action} className="grid grid-cols-12 gap-x-3 gap-y-3 border-t border-[#EFEEE9] px-[22px] pt-4 pb-5">
        <input type="hidden" name="bloc" value={bloc.id} />
        <div className="col-span-12 md:col-span-4">
          <label htmlFor="cadre-nom" className={etiquette}>
            Nom
          </label>
          <input id="cadre-nom" name="nom" defaultValue={bloc.nom} required className={champ} />
        </div>
        <div className="col-span-12 md:col-span-4">
          <label htmlFor="cadre-type" className={etiquette}>
            Type
          </label>
          <input id="cadre-type" name="type" defaultValue={bloc.type ?? ""} className={champ} />
        </div>
        <div className="col-span-12 md:col-span-4">
          <label htmlFor="cadre-date" className={etiquette}>
            Début
          </label>
          <input id="cadre-date" name="date_debut" type="date" defaultValue={bloc.date_debut} required className={champ} />
        </div>
        <div className="col-span-12">
          <label htmlFor="cadre-objectif" className={etiquette}>
            Objectif
          </label>
          <textarea id="cadre-objectif" name="objectif" rows={2} defaultValue={bloc.objectif ?? ""} className={`${champ} resize-none`} />
        </div>
        <div className="col-span-12 flex items-center gap-3">
          <button type="submit" disabled={enCours} className={boutonBlanc}>
            {enCours ? "…" : "Enregistrer le cadre"}
          </button>
          <span className="text-xs text-gris">Le nombre de semaines et de séances est fixé à la création.</span>
          {etat.message && <span className={`text-xs ${etat.ok ? "text-vert-fonce" : "text-alerte"}`}>{etat.message}</span>}
        </div>
      </form>
    </details>
  );
}
