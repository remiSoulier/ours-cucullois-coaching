"use client";

import { useActionState } from "react";
import { envoyerLien, type EtatEnvoi } from "./actions";

export function FormulaireConnexion({ lienInvalide }: { lienInvalide: boolean }) {
  const [etat, action, enCours] = useActionState<EtatEnvoi, FormData>(envoyerLien, { statut: "attente" });

  if (etat.statut === "envoye") {
    return (
      <div role="status" className="rounded-xl border border-vert-bord bg-vert-pale px-4 py-4 text-sm leading-relaxed text-vert-fonce">
        <p className="font-semibold">Regarde ta boîte mail.</p>
        <p className="mt-1">
          Si {etat.email} a un accès, un lien de connexion vient de partir. Il est valable 15 minutes.
        </p>
      </div>
    );
  }

  return (
    <form action={action} noValidate>
      {lienInvalide && etat.statut === "attente" && (
        <p role="alert" className="mb-4 rounded-xl border border-alerte/30 bg-surface px-4 py-3 text-sm text-alerte">
          Ce lien n&apos;est plus valable. Demande-en un nouveau.
        </p>
      )}
      <label htmlFor="email" className="mb-[7px] block text-xs font-semibold">
        Ton adresse e-mail
      </label>
      <input
        id="email"
        name="email"
        type="email"
        inputMode="email"
        autoComplete="email"
        required
        defaultValue={etat.email}
        placeholder="prenom@exemple.fr"
        aria-invalid={etat.statut === "erreur"}
        aria-describedby={etat.statut === "erreur" ? "erreur-email" : undefined}
        className="mb-3 w-full rounded-[10px] border border-bord-champ bg-surface px-[14px] py-[13px] text-[15px] text-encre outline-none focus:border-vert"
      />
      {etat.statut === "erreur" && (
        <p id="erreur-email" role="alert" className="-mt-1 mb-3 text-sm text-alerte">
          {etat.message}
        </p>
      )}
      <button
        type="submit"
        disabled={enCours}
        className="w-full rounded-[10px] border border-vert bg-vert py-[14px] text-[15px] font-semibold text-white disabled:opacity-60"
      >
        {enCours ? "Envoi…" : "Recevoir mon lien"}
      </button>
    </form>
  );
}
