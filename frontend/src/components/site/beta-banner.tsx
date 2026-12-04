import { connection } from 'next/server';
import { loadBetaStatus } from '@/lib/api/server';

// Bandeau de la bêta fermée (CU-BETA-01), sur toutes les pages tant que l'inscription est sur invitation.
export async function BetaBanner() {
  await connection();
  const { inviteOnly, contactEmail } = await loadBetaStatus();
  if (!inviteOnly) return null;
  return <BetaNotice contactEmail={contactEmail} />;
}

export function BetaNotice({ contactEmail }: { contactEmail: string | null }) {
  return (
    <aside
      aria-label="Bêta"
      className="bg-brand-subtle px-5 py-2 text-center text-small text-brand"
    >
      <strong className="font-semibold">Bêta privée</strong> · Dohoun est en test à Cotonou, sur
      invitation.
      {contactEmail && (
        <>
          {' '}
          Une question ou un problème ?{' '}
          <a href={`mailto:${contactEmail}`} className="font-medium underline underline-offset-4">
            {contactEmail}
          </a>
        </>
      )}
    </aside>
  );
}
