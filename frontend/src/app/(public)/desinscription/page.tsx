import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Unsubscribe } from './unsubscribe';

export const metadata: Metadata = {
  title: 'Désinscription',
  robots: { index: false },
};

export default function UnsubscribePage() {
  return (
    <Suspense fallback={<p className="text-body text-secondary">Chargement…</p>}>
      <Unsubscribe />
    </Suspense>
  );
}
