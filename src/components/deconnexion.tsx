export function BoutonDeconnexion({ className = "" }: { className?: string }) {
  return (
    <form action="/deconnexion" method="post">
      <button
        type="submit"
        className={`min-h-11 rounded-lg border border-bord bg-surface px-3 text-sm font-medium text-encre-2 hover:bg-fond ${className}`}
      >
        Se déconnecter
      </button>
    </form>
  );
}
