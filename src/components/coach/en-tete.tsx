import Image from "next/image";
import Link from "next/link";
import { BoutonDeconnexion } from "@/components/deconnexion";

function initiales(nom: string): string {
  return nom
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((m) => m[0]!.toUpperCase())
    .join("");
}

/** En-tête grand écran du coach. Le lot 1 n'a qu'une rubrique : les athlètes. */
export function EnTeteCoach({ nom }: { nom: string | null }) {
  return (
    <header className="flex h-16 items-center gap-5 border-b border-bord bg-surface px-8">
      <Link href="/coach" className="flex items-center gap-2.5 text-encre">
        <Image src="/logo.png" alt="" width={36} height={36} />
        <div>
          <p className="font-titre text-[15px] font-bold tracking-tight">L&apos;Ours Cucullois</p>
          <p className="text-[10px] font-medium tracking-[0.08em] text-gris uppercase">Force athlétique</p>
        </div>
      </Link>
      <nav className="flex flex-1 gap-0.5">
        <Link href="/coach" className="rounded-[7px] bg-fond px-3 py-[7px] text-sm font-medium text-encre">
          Athlètes
        </Link>
      </nav>
      {nom && (
        <div className="flex items-center gap-2.5">
          <span className="text-[13px] text-gris">{nom}</span>
          <span aria-hidden="true" className="flex size-[30px] items-center justify-center rounded-full bg-encre text-[11px] font-semibold text-white">
            {initiales(nom)}
          </span>
        </div>
      )}
      <BoutonDeconnexion />
    </header>
  );
}
