import { redirigerVers } from "@/lib/redirection";
import { clientServeur } from "@/lib/supabase/serveur";

export async function POST() {
  const supabase = await clientServeur();
  await supabase.auth.signOut();
  return redirigerVers("/connexion");
}
