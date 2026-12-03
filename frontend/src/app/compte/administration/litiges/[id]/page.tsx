import type { Metadata } from 'next';
import { DisputeDossierView } from './dispute-dossier';

export const metadata: Metadata = { title: 'Litige' };

export default function AdminDisputePage() {
  return <DisputeDossierView />;
}
