import { Suspense } from "react";
import { notFound } from "next/navigation";
import { exigerRole } from "@/lib/role";
import { clientServeur } from "@/lib/supabase/serveur";
import { aujourdhuiParis } from "@/lib/dates";
import { chargerSeance } from "@/lib/athlete/donnees";
import { SaisieSeance } from "./saisie";

async function Seance({ params }: { params: PageProps<"/athlete/seance/[id]">["params"] }) {
  await exigerRole("athlete");
  const { id } = await params;
  const seance = await chargerSeance(await clientServeur(), id, aujourdhuiParis());
  if (!seance) notFound();
  return <SaisieSeance seance={seance} />;
}

export default function Page({ params }: PageProps<"/athlete/seance/[id]">) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col">
      <Suspense fallback={<div className="flex-1" aria-busy="true" />}>
        <Seance params={params} />
      </Suspense>
    </main>
  );
}
