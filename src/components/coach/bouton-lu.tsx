"use client";

import { useState, useTransition } from "react";
import { actionMarquerLu } from "@/app/coach/actions";

export function BoutonLu({ retourId, className = "" }: { retourId: string; className?: string }) {
  const [enCours, demarrer] = useTransition();
  const [erreur, setErreur] = useState<string | null>(null);
  return (
    <>
      <button
        type="button"
        disabled={enCours}
        onClick={() =>
          demarrer(async () => {
            const r = await actionMarquerLu(retourId);
            setErreur(r.ok ? null : (r.message ?? null));
          })
        }
        className={`rounded-lg border border-bord-champ bg-surface px-3 py-1.5 text-[13px] font-medium text-encre-2 hover:bg-fond disabled:opacity-60 ${className}`}
      >
        {enCours ? "…" : "Marquer comme lu"}
      </button>
      {erreur && (
        <span role="alert" className="text-xs text-alerte">
          {erreur}
        </span>
      )}
    </>
  );
}
