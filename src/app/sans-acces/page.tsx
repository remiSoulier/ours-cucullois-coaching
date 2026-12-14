import { Suspense } from "react";
import { redirect } from "next/navigation";
import { accueilDuRole, sessionCourante } from "@/lib/role";
import { BoutonDeconnexion } from "@/components/deconnexion";

// Compte connecté mais rattaché ni à une fiche athlète ni au coach.
async function SansAcces() {
  const session = await sessionCourante();
  if (!session) redirect("/connexion");
  if (session.role) redirect(accueilDuRole(session.role));

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 px-7">
      <h1 className="font-titre text-2xl font-bold">Compte sans accès</h1>
      <p className="text-sm leading-relaxed text-gris">
        {session.email} n&apos;est rattaché à aucune fiche athlète. Demande à Rémi d&apos;ouvrir ton accès.
      </p>
      <BoutonDeconnexion className="self-start" />
    </main>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<main className="flex-1" aria-busy="true" />}>
      <SansAcces />
    </Suspense>
  );
}
