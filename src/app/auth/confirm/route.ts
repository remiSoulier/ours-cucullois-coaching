import type { NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { clientServeur } from "@/lib/supabase/serveur";
import { redirigerVers } from "@/lib/redirection";

// Arrivée du lien magique : on vérifie le jeton à usage unique et on ouvre la session.
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;

  if (tokenHash && type) {
    const supabase = await clientServeur();
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (!error) return redirigerVers("/");
  }
  return redirigerVers("/connexion?erreur=lien");
}
