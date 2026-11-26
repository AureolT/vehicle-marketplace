import type { Metadata } from 'next';
import { AgenciesOverview } from './agencies-overview';

export const metadata: Metadata = { title: 'Agences' };

export default function AgenciesPage() {
  return <AgenciesOverview />;
}
