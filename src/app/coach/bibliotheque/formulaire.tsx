"use client";

import { useActionState } from "react";
import Link from "next/link";
import { actionAjouterVariante, actionModifierVariante, actionSupprimerVariante, type EtatVariante } from "./actions";
import { boutonBlanc, boutonVert, champ, etiquette } from "@/components/coach/champs";
import { MOUVEMENTS, NOM_MOUVEMENT, type Variante } from "@/lib/coach/bibliotheque";

function Message({ etat }: { etat: EtatVariante }) {
  if (!etat.message) return null;
  return (
    <p role={etat.ok ? "status" : "alert"} className={`text-[13px] ${etat.ok ? "text-vert" : "text-alerte"}`}>
      {etat.message}
    </p>
  );
}

/** Nouvelle variante, ou modification de celle passée en `variante`. */
export function FormulaireVariante({ variante, filtre, retour }: { variante: Variante | null; filtre: string | null; retour: string }) {
  const [etat, action, enCours] = useActionState<EtatVariante, FormData>(variante ? actionModifierVariante : actionAjouterVariante, { message: null });
  const [etatSuppr, supprimer, suppression] = useActionState<EtatVariante, FormData>(actionSupprimerVariante, { message: null });
  // Après une erreur, la saisie revient ; après un ajout réussi, le formulaire repart vide.
  const v = etat.saisie ?? (variante ? { nom: variante.nom, mouvement: variante.mouvement, consigne: variante.consigne ?? "" } : null);
  const cle = `${variante?.id ?? "nouvelle"}-${etat.message ?? ""}`;

  return (
    <div className="rounded-xl border border-bord bg-surface px-5 pt-[18px] pb-5">
      <h2 className="font-titre text-[17px] font-bold tracking-tight">{variante ? "Modifier la variante" : "Nouvelle variante"}</h2>
      <p className="mt-1 mb-4 text-[13px] leading-snug text-gris">
        {variante
          ? variante.nbBlocs > 0
            ? `Posée dans ${variante.nbBlocs} bloc${variante.nbBlocs > 1 ? "s" : ""}. Le nom change partout ; les séances déjà écrites gardent leur consigne actuelle.`
            : "Posée dans aucun bloc."
          : "Elle devient disponible pour tous les blocs, de tous les athlètes."}
      </p>
      <form key={cle} action={action} className="flex flex-col gap-3.5">
        {variante && <input type="hidden" name="id" value={variante.id} />}
        {filtre && <input type="hidden" name="filtre" value={filtre} />}
        <div>
          <label htmlFor="nom" className={etiquette}>
            Nom
          </label>
          <input id="nom" name="nom" required maxLength={80} defaultValue={v?.nom ?? ""} placeholder="Squat Pin" className={champ} />
        </div>
        <div>
          <label htmlFor="mouvement" className={etiquette}>
            Mouvement parent
          </label>
          <select id="mouvement" name="mouvement" required defaultValue={v?.mouvement ?? filtre ?? ""} className={champ}>
            <option value="" disabled>
              Choisir…
            </option>
            {MOUVEMENTS.map((m) => (
              <option key={m} value={m}>
                {NOM_MOUVEMENT[m]}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="consigne" className={etiquette}>
            Consigne par défaut
          </label>
          <textarea id="consigne" name="consigne" rows={3} defaultValue={v?.consigne ?? ""} placeholder="Facultatif" className={`${champ} resize-y`} />
          <p className="mt-1.5 text-[12px] leading-snug text-gris">Elle se recopie dans la colonne consigne à chaque fois que l&apos;exercice est posé dans une séance.</p>
        </div>
        <Message etat={etat} />
        <div className="flex flex-wrap items-center gap-2">
          <button type="submit" disabled={enCours} className={boutonVert}>
            {enCours ? "Enregistrement…" : variante ? "Enregistrer" : "Ajouter à la bibliothèque"}
          </button>
          {variante && (
            <Link href={retour} className={boutonBlanc}>
              Annuler
            </Link>
          )}
        </div>
      </form>
      {variante && variante.nbBlocs === 0 && (
        <form
          action={supprimer}
          onSubmit={(e) => {
            if (!confirm(`Retirer « ${variante.nom} » de la bibliothèque ?`)) e.preventDefault();
          }}
          className="mt-4 border-t border-bord pt-4"
        >
          <input type="hidden" name="id" value={variante.id} />
          {filtre && <input type="hidden" name="filtre" value={filtre} />}
          <button type="submit" disabled={suppression} className="text-[13px] font-medium text-alerte hover:underline disabled:opacity-60">
            Retirer de la bibliothèque
          </button>
          <div className="mt-2">
            <Message etat={etatSuppr} />
          </div>
        </form>
      )}
    </div>
  );
}
