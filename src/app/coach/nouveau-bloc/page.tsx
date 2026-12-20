import { Suspense } from "react";
import Link from "next/link";
import { exigerRole } from "@/lib/role";
import { clientServeur } from "@/lib/supabase/serveur";
import { aujourdhuiParis, prochainLundi } from "@/lib/dates";
import { EnTeteCoach } from "@/components/coach/en-tete";
import { FormulaireNouveauBloc, type Source } from "./formulaire";
import { listerTemplates } from "@/lib/coach/modeles";
import { premier } from "@/lib/athlete/donnees";

async function NouveauBloc({ searchParams }: { searchParams: PageProps<"/coach/nouveau-bloc">["searchParams"] }) {
  const session = await exigerRole("coach");
  const sp = await searchParams;
  const sb = await clientServeur();
  const [{ data: coach }, { data: athletes }, templates, { data: blocs }] = await Promise.all([
    sb.from("coach").select("nom").eq("user_id", session.userId).single(),
    sb.from("athlete").select("id, nom").order("nom"),
    listerTemplates(sb),
    sb.from("bloc").select("id, nom, type, nb_semaines, nb_seances, date_debut, athlete:athlete_id (nom)").order("date_debut", { ascending: false }),
  ]);
  const sources: Source[] = [
    ...templates.map((t) => ({ cle: `template:${t.id}`, groupe: "Templates" as const, libelle: t.nom, type: t.type, nb_semaines: t.nb_semaines, nb_seances: t.nb_seances })),
    ...(blocs ?? []).map((b) => ({
      cle: `bloc:${b.id}`,
      groupe: "Dupliquer un bloc" as const,
      libelle: `${(premier(b.athlete) as { nom: string } | null)?.nom ?? "?"} — ${b.nom}`,
      type: b.type,
      nb_semaines: b.nb_semaines,
      nb_seances: b.nb_seances,
    })),
  ];
  const source = typeof sp.source === "string" && sources.some((x) => x.cle === sp.source) ? sp.source : "";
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
        <p className="mb-[18px] text-sm text-gris">
          D&apos;abord le cadre, vide ou repris d&apos;un template ou d&apos;un autre bloc. Ensuite, chaque séance de la semaine 1 avec ses incréments ; les semaines suivantes se génèrent et restent modifiables.
        </p>
        <FormulaireNouveauBloc athletes={athletes ?? []} athleteId={choisi?.id ?? null} dateDebut={prochainLundi(aujourdhuiParis())} sources={sources} source={source} />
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
