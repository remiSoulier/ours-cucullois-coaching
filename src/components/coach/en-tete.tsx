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

const RUBRIQUES = [
  { cle: "athletes", libelle: "Athlètes", href: "/coach" },
  { cle: "bibliotheque", libelle: "Bibliothèque", href: "/coach/bibliotheque" },
  { cle: "templates", libelle: "Templates", href: "/coach/templates" },
] as const;

/** En-tête grand écran du coach. */
export function EnTeteCoach({ nom, actif = "athletes" }: { nom: string | null; actif?: (typeof RUBRIQUES)[number]["cle"] }) {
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
        {RUBRIQUES.map((r) => (
          <Link
            key={r.cle}
            href={r.href}
            aria-current={r.cle === actif ? "page" : undefined}
            className={`rounded-[7px] px-3 py-[7px] text-sm font-medium ${r.cle === actif ? "bg-fond text-encre" : "text-gris hover:text-encre"}`}
          >
            {r.libelle}
          </Link>
        ))}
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
