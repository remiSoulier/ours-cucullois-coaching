"use server";

import { refresh } from "next/cache";
import { clientServeur } from "@/lib/supabase/serveur";
import { exigerRole } from "@/lib/role";
import { SaisieInvalide } from "@/lib/coach/bloc";
import { supprimerTemplate } from "@/lib/coach/modeles";

export async function actionSupprimerTemplate(templateId: string): Promise<{ message: string | null }> {
  await exigerRole("coach");
  try {
    await supprimerTemplate(await clientServeur(), templateId);
  } catch (e) {
    if (e instanceof SaisieInvalide) return { message: e.message };
    console.error(e);
    return { message: "La suppression a échoué. Réessaie." };
  }
  refresh();
  return { message: null };
}
