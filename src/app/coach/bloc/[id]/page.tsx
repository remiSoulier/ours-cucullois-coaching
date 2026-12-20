import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { exigerRole } from "@/lib/role";
import { clientServeur } from "@/lib/supabase/serveur";
import { plageDates, ajouterJours } from "@/lib/dates";
import { chargerEdition } from "@/lib/coach/bloc";
import { EnTeteCoach } from "@/components/coach/en-tete";
import { EditeurSeance } from "./editeur";
import { ActionsBloc, FormulaireCadre } from "./cadre";

async function Edition({ params, searchParams }: PageProps<"/coach/bloc/[id]">) {
  const session = await exigerRole("coach");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const sb = await clientServeur();
  const [{ data: coach }, e] = await Promise.all([
    sb.from("coach").select("nom").eq("user_id", session.userId).single(),
    chargerEdition(sb, id, Number(sp.semaine) || 1, Number(sp.seance) || 1),
  ]);
  if (!e) notFound();
  const { bloc } = e;
  const prenom = bloc.athlete.nom.split(" ")[0];
  const vides = e.seances.filter((s) => s.nbExercices === 0).length;

  return (
    <>
      <EnTeteCoach nom={coach?.nom ?? null} />
      <div className="mx-auto w-full max-w-[1440px] px-8 pt-[22px] pb-11">
        <p className="mb-2.5 text-[13px] text-gris">
          <Link href="/coach" className="text-vert hover:text-vert-fonce">
            Athlètes
          </Link>
          &nbsp;/&nbsp;
          <Link href={`/coach/athlete/${bloc.athlete.id}?bloc=${bloc.id}`} className="text-vert hover:text-vert-fonce">
            {bloc.athlete.nom}
          </Link>
          &nbsp;/&nbsp; {bloc.etat === "brouillon" ? "Nouveau bloc" : "Modifier"}
        </p>

        <div className="mb-[18px] flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="mb-[5px] font-titre text-[27px] font-bold tracking-tight">
              {bloc.etat === "brouillon" ? "Nouveau bloc" : bloc.nom} — {bloc.athlete.nom}
            </h1>
            <p className="text-sm text-gris tabular-nums">
              {[bloc.etat === "brouillon" ? bloc.nom : null, bloc.type, `${bloc.nb_semaines} semaines`, `${bloc.nb_seances} séances par semaine`, plageDates(bloc.date_debut, ajouterJours(bloc.date_debut, 7 * bloc.nb_semaines - 1))]
                .filter(Boolean)
                .join(" · ")}
              {" · "}
              {bloc.etat === "publie" ? <span className="font-medium text-vert-fonce">publié</span> : "brouillon, invisible pour l'athlète"}
            </p>
          </div>
          <ActionsBloc blocId={bloc.id} nomBloc={bloc.nom} athleteId={bloc.athlete.id} etat={bloc.etat} prenom={prenom} vides={vides} total={e.seances.length} />
        </div>

        {Number(sp.kg) > 0 && (
          <p role="status" className="mb-4 rounded-[10px] border border-[#F0D7B5] bg-[#FDF3E7] px-4 py-3 text-[13px] text-[#8A4209]">
            Bloc repris d&apos;un modèle : {Number(sp.kg)} cible{Number(sp.kg) > 1 ? "s" : ""} en kg {Number(sp.kg) > 1 ? "ont été vidées" : "a été vidée"}. Redonne-les en semaine 1 pour {prenom}, puis
            régénère les semaines suivantes.
          </p>
        )}

        <FormulaireCadre bloc={bloc} />

        <EditeurSeance key={e.ouverte?.id ?? `${e.semaine}-${e.numero}`} edition={e} prenom={prenom} />
      </div>
    </>
  );
}

export default function Page(props: PageProps<"/coach/bloc/[id]">) {
  return (
    <main className="flex flex-1 flex-col">
      <Suspense fallback={<div className="flex-1" aria-busy="true" />}>
        <Edition {...props} />
      </Suspense>
    </main>
  );
}
