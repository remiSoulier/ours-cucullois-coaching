import { Suspense } from "react";
import Link from "next/link";
import { exigerRole } from "@/lib/role";
import { clientServeur } from "@/lib/supabase/serveur";
import { EnTeteCoach } from "@/components/coach/en-tete";
import { listerTemplates } from "@/lib/coach/modeles";
import { BoutonSupprimerTemplate } from "./supprimer";

const dateCourte = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" });

async function Templates() {
  const session = await exigerRole("coach");
  const sb = await clientServeur();
  const [{ data: coach }, templates] = await Promise.all([sb.from("coach").select("nom").eq("user_id", session.userId).single(), listerTemplates(sb)]);

  return (
    <>
      <EnTeteCoach nom={coach?.nom ?? null} actif="templates" />
      <div className="mx-auto w-full max-w-[1440px] px-8 pt-[22px] pb-11">
        <h1 className="mb-1.5 font-titre text-[27px] font-bold tracking-tight">Templates de bloc</h1>
        <p className="mb-[18px] max-w-3xl text-sm text-gris">
          Des blocs types, sans athlète ni charges : séances, formats, consignes, RPE et incréments. Pour en créer un, ouvre un bloc et choisis « Enregistrer comme template ».
        </p>
        {templates.length ? (
          <div className="max-w-5xl overflow-hidden rounded-xl border border-bord bg-surface">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-bord bg-fond text-[11px] font-semibold tracking-[0.05em] text-gris uppercase">
                <tr>
                  <th scope="col" className="px-4 py-2.5 font-semibold">Template</th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">Type</th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">Taille</th>
                  <th scope="col" className="px-4 py-2.5 font-semibold">Créé le</th>
                  <th scope="col" className="px-4 py-2.5"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {templates.map((t) => (
                  <tr key={t.id} className="border-b border-bord last:border-0">
                    <td className="px-4 py-3 font-semibold text-encre">{t.nom}</td>
                    <td className="px-4 py-3 text-encre-2">{t.type ?? <span className="text-gris-clair">—</span>}</td>
                    <td className="px-4 py-3 text-encre-2 tabular-nums">
                      {t.nb_semaines} sem. × {t.nb_seances} séances · {t.ecrites} écrite{t.ecrites > 1 ? "s" : ""}
                    </td>
                    <td className="px-4 py-3 text-gris">{dateCourte(t.cree_le)}</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <Link href={`/coach/nouveau-bloc?source=template:${t.id}`} className="mr-4 text-[13px] font-medium text-vert hover:text-vert-fonce">
                        Créer un bloc
                      </Link>
                      <BoutonSupprimerTemplate id={t.id} nom={t.nom} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="max-w-3xl rounded-xl border border-dashed border-[#C9C8C2] px-5 py-8 text-center text-sm text-gris">Aucun template pour l&apos;instant.</p>
        )}
      </div>
    </>
  );
}

export default function Page() {
  return (
    <main className="flex flex-1 flex-col">
      <Suspense fallback={<div className="flex-1" aria-busy="true" />}>
        <Templates />
      </Suspense>
    </main>
  );
}
