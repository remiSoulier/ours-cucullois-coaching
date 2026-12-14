import { Suspense } from "react";
import { notFound } from "next/navigation";
import { exigerRole } from "@/lib/role";
import { clientServeur } from "@/lib/supabase/serveur";
import { aujourdhuiParis } from "@/lib/dates";
import { chargerSeance } from "@/lib/athlete/donnees";
import { FormulaireRetour } from "./formulaire";

async function Retour({ params }: { params: PageProps<"/athlete/seance/[id]/retour">["params"] }) {
  await exigerRole("athlete");
  const { id } = await params;
  const seance = await chargerSeance(await clientServeur(), id, aujourdhuiParis());
  if (!seance) notFound();
  return <FormulaireRetour seance={seance} />;
}

export default function Page({ params }: PageProps<"/athlete/seance/[id]/retour">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col">
      <Suspense fallback={<div className="flex-1" aria-busy="true" />}>
        <Retour params={params} />
      </Suspense>
    </main>
  );
}
