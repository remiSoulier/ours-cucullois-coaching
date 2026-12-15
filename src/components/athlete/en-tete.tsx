import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";

export function IconeRetour() {
  return (
    <svg width="17" height="17" viewBox="0 0 17 17" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <path d="M10.5 3.5L5.5 8.5l5 5" />
    </svg>
  );
}

/** En-tête des écrans athlète : retour ou logo, titre, sous-titre, et un élément à droite. */
export function EnTeteAthlete({ titre, sousTitre, retour, libelleRetour, droite }: { titre: string; sousTitre?: string; retour?: string; libelleRetour?: string; droite?: ReactNode }) {
  return (
    <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-bord bg-surface px-4 py-3">
      {retour ? (
        <Link href={retour} aria-label={libelleRetour ?? "Retour"} className="flex size-11 shrink-0 items-center justify-center rounded-[9px] border border-bord text-encre">
          <IconeRetour />
        </Link>
      ) : (
        <Image src="/logo.png" alt="" width={36} height={36} className="shrink-0" />
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate font-titre text-base font-bold">{titre}</p>
        {sousTitre && <p className="truncate text-xs text-gris tabular-nums">{sousTitre}</p>}
      </div>
      {droite}
    </header>
  );
}
