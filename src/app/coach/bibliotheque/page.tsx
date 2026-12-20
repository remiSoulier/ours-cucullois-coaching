import { Suspense } from "react";
import Link from "next/link";
import { exigerRole } from "@/lib/role";
import { clientServeur } from "@/lib/supabase/serveur";
import { EnTeteCoach } from "@/components/coach/en-tete";
import { chargerBibliotheque, estMouvement, MOUVEMENTS, NOM_MOUVEMENT } from "@/lib/coach/bibliotheque";
import { FormulaireVariante } from "./formulaire";

async function Bibliotheque({ searchParams }: { searchParams: PageProps<"/coach/bibliotheque">["searchParams"] }) {
  const session = await exigerRole("coach");
  const sp = await searchParams;
  const filtre = estMouvement(sp.mouvement) ? sp.mouvement : null;
  const sb = await clientServeur();
  const [{ data: coach }, variantes] = await Promise.all([sb.from("coach").select("nom").eq("user_id", session.userId).single(), chargerBibliotheque(sb, filtre)]);
  const enEdition = typeof sp.modifier === "string" ? (variantes.find((v) => v.id === sp.modifier) ?? null) : null;
  const lien = (params: { mouvement?: string | null; modifier?: string }) => {
    const q = new URLSearchParams();
    if (params.mouvement) q.set("mouvement", params.mouvement);
    if (params.modifier) q.set("modifier", params.modifier);
    const s = q.toString();
    return `/coach/bibliotheque${s ? `?${s}` : ""}`;
  };
  const puce = (actif: boolean) => `rounded-full border px-3.5 py-1.5 text-[13px] font-medium ${actif ? "border-encre bg-encre text-white" : "border-bord-champ bg-surface text-encre hover:bg-fond"}`;

  return (
    <>
      <EnTeteCoach nom={coach?.nom ?? null} actif="bibliotheque" />
      <div className="mx-auto w-full max-w-[1440px] px-8 pt-[22px] pb-11">
        <h1 className="mb-1.5 font-titre text-[27px] font-bold tracking-tight">Bibliothèque d&apos;exercices</h1>
        <p className="mb-[18px] text-sm text-gris">Les variantes déjà utilisées et leur consigne par défaut. Rien n&apos;est proposé automatiquement dans un bloc.</p>

        <nav aria-label="Mouvement" className="mb-4 flex flex-wrap gap-2">
          <Link href={lien({})} aria-current={!filtre ? "page" : undefined} className={puce(!filtre)}>
            Tous
          </Link>
          {MOUVEMENTS.map((m) => (
            <Link key={m} href={lien({ mouvement: m })} aria-current={filtre === m ? "page" : undefined} className={puce(filtre === m)}>
              {NOM_MOUVEMENT[m]}
            </Link>
          ))}
        </nav>

        <div className="grid items-start gap-5 lg:grid-cols-[1fr_340px]">
          <div className="overflow-hidden rounded-xl border border-bord bg-surface">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-bord bg-fond text-[11px] font-semibold tracking-[0.05em] text-gris uppercase">
                <tr>
                  <th scope="col" className="px-4 py-2.5 font-semibold">Variante</th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">Mouvement</th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">Consigne par défaut</th>
                  <th scope="col" className="px-4 py-2.5 text-right font-semibold">Usage</th>
                  <th scope="col" className="w-0 px-4 py-2.5"><span className="sr-only">Action</span></th>
                </tr>
              </thead>
              <tbody>
                {variantes.map((v) => (
                  <tr key={v.id} className={`border-b border-bord last:border-0 ${enEdition?.id === v.id ? "bg-vert-pale" : ""}`}>
                    <td className="px-4 py-3 font-semibold text-encre">{v.nom}</td>
                    <td className="px-4 py-3">
                      <span className="rounded-full bg-fond px-2.5 py-1 text-[12px] font-medium text-encre-2">{NOM_MOUVEMENT[v.mouvement]}</span>
                    </td>
                    <td className="px-4 py-3 text-encre-2">{v.consigne ?? <span className="text-gris-clair">—</span>}</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap text-gris tabular-nums">
                      {v.nbBlocs === 0 ? "aucun bloc" : `${v.nbBlocs} bloc${v.nbBlocs > 1 ? "s" : ""}`}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link href={lien({ mouvement: filtre, modifier: v.id })} className="text-[13px] font-medium text-vert hover:text-vert-fonce" aria-label={`Modifier ${v.nom}`}>
                        Modifier
                      </Link>
                    </td>
                  </tr>
                ))}
                {variantes.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-gris">
                      Aucune variante pour ce mouvement.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <aside className="lg:sticky lg:top-5">
            <FormulaireVariante key={enEdition?.id ?? "nouvelle"} variante={enEdition} filtre={filtre} retour={lien({ mouvement: filtre })} />
          </aside>
        </div>
      </div>
    </>
  );
}

export default function Page({ searchParams }: PageProps<"/coach/bibliotheque">) {
  return (
    <main className="flex flex-1 flex-col">
      <Suspense fallback={<div className="flex-1" aria-busy="true" />}>
        <Bibliotheque searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
