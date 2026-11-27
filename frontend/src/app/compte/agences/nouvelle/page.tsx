import type { Metadata } from 'next';
import { NewAgency } from './new-agency';

export const metadata: Metadata = { title: 'Créer une agence' };

export default function NewAgencyPage() {
  return <NewAgency />;
}
