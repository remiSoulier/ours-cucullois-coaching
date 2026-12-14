import { Suspense } from "react";
import Image from "next/image";
import { FormulaireConnexion } from "./formulaire";

async function Formulaire({ searchParams }: { searchParams: PageProps<"/connexion">["searchParams"] }) {
  const { erreur } = await searchParams;
  return <FormulaireConnexion lienInvalide={erreur === "lien"} />;
}

export default function Connexion({ searchParams }: PageProps<"/connexion">) {
  return (
    <main className="mx-auto flex w-full max-w-[390px] flex-1 flex-col">
      <div className="flex flex-1 flex-col justify-center px-7">
        <Image src="/logo-512.png" alt="" width={96} height={96} priority className="mx-auto mb-[22px]" />
        <h1 className="mb-1.5 text-center font-titre text-2xl font-bold tracking-tight">L&apos;Ours Cucullois</h1>
        <p className="mb-[30px] text-center text-sm leading-normal text-gris">
          Tes blocs, tes séances et tes retours, suivis avec Rémi.
        </p>
        <Suspense fallback={<FormulaireConnexion lienInvalide={false} />}>
          <Formulaire searchParams={searchParams} />
        </Suspense>
        <p className="mt-4 text-center text-[12.5px] leading-normal text-gris">
          Pas de mot de passe à retenir. Tu reçois un lien valable 15 minutes, et tu restes connecté sur ton téléphone.
        </p>
      </div>
      <div className="px-7 pb-7">
        <div className="flex items-start gap-2.5 rounded-xl border border-bord bg-surface px-[15px] py-[13px]">
          <svg width="17" height="17" viewBox="0 0 17 17" fill="none" stroke="#5F646A" strokeWidth="1.5" className="mt-px shrink-0" aria-hidden="true">
            <circle cx="8.5" cy="8.5" r="6.8" />
            <path d="M8.5 5.2v3.4l2.3 1.6" />
          </svg>
          <p className="text-[12.5px] leading-normal text-gris">
            Tu n&apos;as pas reçu de lien ? Vérifie l&apos;adresse, puis demande à Rémi si ton accès est bien ouvert.
          </p>
        </div>
      </div>
    </main>
  );
}
