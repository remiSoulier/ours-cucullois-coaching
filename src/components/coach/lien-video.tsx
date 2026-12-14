"use client";

import { useTransition } from "react";
import { lienVideo } from "@/app/video-actions";

/** Ouvre la vidéo d'une série par une URL signée de 15 minutes. Le coach regarde, il ne supprime pas. */
export function LienVideo({ serieId, libelle }: { serieId: string; libelle: string }) {
  const [enCours, demarrer] = useTransition();
  return (
    <button
      type="button"
      aria-label={`Voir la vidéo : ${libelle}`}
      title="Voir la vidéo"
      disabled={enCours}
      onClick={() => {
        const fenetre = window.open("", "_blank");
        demarrer(async () => {
          const r = await lienVideo(serieId);
          if (r.ok && fenetre) fenetre.location.href = r.valeur;
          else {
            fenetre?.close();
            if (!r.ok) alert(r.message);
          }
        });
      }}
      className={`ml-1.5 inline-flex size-6 items-center justify-center rounded-md align-middle text-vert hover:bg-vert-pale ${enCours ? "animate-pulse" : ""}`}
    >
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
        <rect x="1" y="3.5" width="9.5" height="9" rx="2" />
        <path d="M10.5 6.8L15 4.5v7l-4.5-2.3z" />
      </svg>
    </button>
  );
}
