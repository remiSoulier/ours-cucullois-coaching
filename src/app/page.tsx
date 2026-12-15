import { Suspense } from "react";
import { redirect } from "next/navigation";
import { accueilDuRole, sessionCourante } from "@/lib/role";

// Aiguillage : chaque compte arrive sur l'interface de son rôle.
async function Aiguillage(): Promise<React.ReactNode> {
  const session = await sessionCourante();
  if (!session) redirect("/connexion");
  redirect(accueilDuRole(session.role));
}

export default function Page() {
  return (
    <Suspense fallback={<main className="flex-1" aria-busy="true" />}>
      <Aiguillage />
    </Suspense>
  );
}
