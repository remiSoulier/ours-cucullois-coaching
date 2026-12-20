"use client";

import { useState, useTransition } from "react";
import { actionSupprimerTemplate } from "./actions";

export function BoutonSupprimerTemplate({ id, nom }: { id: string; nom: string }) {
  const [enCours, demarrer] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        disabled={enCours}
        onClick={() => {
          if (!window.confirm(`Supprimer le template « ${nom} » ? Les blocs déjà créés depuis ne changent pas.`)) return;
          demarrer(async () => setErreur((await actionSupprimerTemplate(id)).message));
        }}
        className="text-[13px] font-medium text-alerte hover:underline disabled:opacity-60"
      >
        Supprimer
      </button>
      {erreur && (
        <span role="alert" className="ml-2 text-[13px] text-alerte">
          {erreur}
        </span>
      )}
    </>
  );
}
