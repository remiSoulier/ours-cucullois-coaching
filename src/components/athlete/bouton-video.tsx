"use client";

import { useRef, useState, useTransition } from "react";
import type { SerieRealisee } from "@/lib/athlete/donnees";
import { confirmerVideo, lienVideo, preparerEnvoiVideo, supprimerVideo } from "@/app/video-actions";

function IconeCamera() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
      <rect x="1" y="3.5" width="9.5" height="9" rx="2" />
      <path d="M10.5 6.8L15 4.5v7l-4.5-2.3z" />
    </svg>
  );
}

/**
 * Vidéo au bout de la ligne : facultative, une au plus par série, supprimable à tout moment.
 * L'envoi va directement du téléphone au stockage par une URL signée, sans passer par le serveur.
 */
export function BoutonVideo({ serie, libelle, modifiable, onChange }: { serie: SerieRealisee; libelle: string; modifiable: boolean; onChange: (s: SerieRealisee) => void }) {
  const fichier = useRef<HTMLInputElement>(null);
  const [menu, setMenu] = useState(false);
  const [etat, setEtat] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [, demarrer] = useTransition();
  const aVideo = Boolean(serie.video_url);

  function envoyer(f: File) {
    setErreur(null);
    setEtat("Envoi de la vidéo…");
    demarrer(async () => {
      const prep = await preparerEnvoiVideo(serie.id, f.type || "video/mp4");
      if (!prep.ok) return terminer(prep.message);
      const put = await fetch(prep.valeur.url, { method: "PUT", body: f, headers: { "Content-Type": f.type || "video/mp4" } }).catch(() => null);
      if (!put?.ok) return terminer("L'envoi a échoué. Vérifie ta connexion et réessaie.");
      const conf = await confirmerVideo(serie.id, prep.valeur.cle);
      if (!conf.ok) return terminer(conf.message);
      onChange(conf.valeur);
      terminer(null);
    });
  }

  function terminer(message: string | null) {
    setEtat(null);
    setErreur(message);
    if (message) setMenu(true);
    else setMenu(false);
  }

  function voir() {
    // Fenêtre ouverte tout de suite (sinon bloquée par le navigateur), remplie une fois l'URL signée.
    const fenetre = window.open("", "_blank");
    demarrer(async () => {
      const r = await lienVideo(serie.id);
      if (!r.ok) {
        fenetre?.close();
        return terminer(r.message);
      }
      if (fenetre) fenetre.location.href = r.valeur;
      else window.location.href = r.valeur;
      setMenu(false);
    });
  }

  function supprimer() {
    setEtat("Suppression…");
    demarrer(async () => {
      const r = await supprimerVideo(serie.id);
      if (!r.ok) return terminer(r.message);
      onChange(r.valeur);
      terminer(null);
    });
  }

  return (
    <>
      <input
        ref={fichier}
        type="file"
        accept="video/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) envoyer(f);
        }}
      />
      <button
        type="button"
        disabled={(!aVideo && !modifiable) || etat !== null}
        aria-label={aVideo ? `Vidéo jointe : ${libelle}` : `Joindre une vidéo : ${libelle}`}
        onClick={() => (aVideo ? setMenu(true) : fichier.current?.click())}
        className={`flex size-11 items-center justify-center rounded-lg border disabled:opacity-40 ${aVideo ? "border-vert-bord bg-vert-pale text-vert" : "border-bord bg-surface text-[#A9ACAF]"} ${etat ? "animate-pulse" : ""}`}
      >
        <IconeCamera />
      </button>

      {(menu || etat) && (
        <div className="fixed inset-0 z-30 flex items-end bg-encre/40" onClick={() => !etat && setMenu(false)}>
          <div role="dialog" aria-label={libelle} className="mx-auto w-full max-w-md rounded-t-2xl bg-surface px-4 pt-4 pb-[max(20px,env(safe-area-inset-bottom))]" onClick={(e) => e.stopPropagation()}>
            <p className="mb-3 text-sm font-semibold">{libelle}</p>
            {etat ? (
              <p role="status" className="py-3 text-sm text-gris">
                {etat}
              </p>
            ) : (
              <div className="flex flex-col gap-2">
                {erreur && (
                  <p role="alert" className="mb-1 text-sm text-alerte">
                    {erreur}
                  </p>
                )}
                {aVideo && (
                  <button type="button" onClick={voir} className="min-h-12 rounded-[10px] border border-vert bg-vert text-sm font-semibold text-white">
                    Voir la vidéo
                  </button>
                )}
                {modifiable && (
                  <button type="button" onClick={() => fichier.current?.click()} className="min-h-12 rounded-[10px] border border-bord bg-fond text-sm font-semibold text-encre-2">
                    {aVideo ? "Remplacer la vidéo" : "Joindre une vidéo"}
                  </button>
                )}
                {aVideo && (
                  <button type="button" onClick={supprimer} className="min-h-12 rounded-[10px] border border-bord bg-surface text-sm font-semibold text-alerte">
                    Supprimer la vidéo
                  </button>
                )}
                <button type="button" onClick={() => setMenu(false)} className="min-h-12 text-sm font-medium text-gris">
                  Annuler
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
