import type { Metadata } from 'next';
import { connection } from 'next/server';
import { Suspense } from 'react';
import { type LegalSection, LegalPage } from '@/components/site/legal-page';
import { loadBetaStatus } from '@/lib/api/server';

export const metadata: Metadata = { title: 'Mentions légales' };

// Les informations de l'éditeur et de l'hébergeur sont à compléter avant l'ouverture
// (MISE_EN_PRODUCTION.md, « À fournir »).
async function LegalNotice() {
  await connection();
  const { contactEmail } = await loadBetaStatus();
  const sections: LegalSection[] = [
    {
      id: 'editeur',
      title: 'Éditeur',
      content: (
        <>
          <p>Dohoun — raison sociale, adresse, RCCM et IFU : à compléter avant l’ouverture.</p>
          <p>Directeur de la publication : à compléter.</p>
          {contactEmail && (
            <p>
              Contact : <a href={`mailto:${contactEmail}`}>{contactEmail}</a>
            </p>
          )}
        </>
      ),
    },
    {
      id: 'hebergement',
      title: 'Hébergement',
      content: <p>Serveur et stockage des fichiers en France : hébergeur à compléter.</p>,
    },
    {
      id: 'donnees',
      title: 'Données personnelles',
      content: (
        <p>
          Voir la <a href="/confidentialite">politique de confidentialité</a>.
        </p>
      ),
    },
  ];
  return (
    <LegalPage title="Mentions légales" version="Version du 4 décembre 2026" sections={sections} />
  );
}

export default function LegalNoticePage() {
  return (
    <Suspense>
      <LegalNotice />
    </Suspense>
  );
}
