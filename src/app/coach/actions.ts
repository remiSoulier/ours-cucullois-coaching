"use server";

import { refresh } from "next/cache";
import { clientServeur } from "@/lib/supabase/serveur";
import { exigerRole } from "@/lib/role";
import { marquerLu } from "@/lib/coach/donnees";

export async function actionMarquerLu(retourId: string): Promise<{ ok: boolean; message?: string }> {
  await exigerRole("coach");
  try {
    await marquerLu(await clientServeur(), retourId);
  } catch (e) {
    console.error(e);
    return { ok: false, message: "Le retour n'a pas pu être marqué comme lu." };
  }
  refresh();
  return { ok: true };
}
