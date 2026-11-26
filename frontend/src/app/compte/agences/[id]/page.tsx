import type { Metadata } from 'next';
import { AgencyDetail } from './agency-detail';

export const metadata: Metadata = { title: 'Agence' };

export default function AgencyPage() {
  return <AgencyDetail />;
}
