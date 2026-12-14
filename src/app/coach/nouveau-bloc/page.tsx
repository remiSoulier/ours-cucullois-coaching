import { Suspense } from "react";
import Link from "next/link";
import { exigerRole } from "@/lib/role";
import { clientServeur } from "@/lib/supabase/serveur";
import { aujourdhuiParis, prochainLundi } from "@/lib/dates";
import { EnTeteCoach } from "@/components/coach/en-tete";
import { FormulaireNouveauBloc } from "./formulaire";

async function NouveauBloc({ searchParams }: { searchParams: PageProps<"/coach/nouveau-bloc">["searchParams"] }) {
  const session = await exigerRole("coach");
  const sp = await searchParams;
  const sb = await clientServeur();
  const [{ data: coach }, { data: athletes }] = await Promise.all([
    sb.from("coach").select("nom").eq("user_id", session.userId).single(),
    sb.from("athlete").select("id, nom").order("nom"),
  ]);
  const athleteId = typeof sp.athlete === "string" ? sp.athlete : null;
  const choisi = athletes?.find((a) => a.id === athleteId);

  return (
    <>
      <EnTeteCoach nom={coach?.nom ?? null} />
      <div className="mx-auto w-full max-w-[1440px] px-8 pt-[22px] pb-11">
        <p className="mb-2.5 text-[13px] text-gris">
          <Link href="/coach" className="text-vert hover:text-vert-fonce">
            Athlètes
          </Link>
          {choisi && (
            <>
              &nbsp;/&nbsp;
              <Link href={`/coach/athlete/${choisi.id}`} className="text-vert hover:text-vert-fonce">
                {choisi.nom}
              </Link>
            </>
          )}
          &nbsp;/&nbsp; Nouveau bloc
        </p>
        <h1 className="mb-1.5 font-titre text-[27px] font-bold tracking-tight">Nouveau bloc{choisi ? ` — ${choisi.nom}` : ""}</h1>
        <p className="mb-[18px] text-sm text-gris">D&apos;abord le cadre. Ensuite, chaque séance de chaque semaine s&apos;écrit à la main.</p>
        <FormulaireNouveauBloc athletes={athletes ?? []} athleteId={choisi?.id ?? null} dateDebut={prochainLundi(aujourdhuiParis())} />
      </div>
    </>
  );
}

export default function Page({ searchParams }: PageProps<"/coach/nouveau-bloc">) {
  return (
    <main className="flex flex-1 flex-col">
      <Suspense fallback={<div className="flex-1" aria-busy="true" />}>
        <NouveauBloc searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
