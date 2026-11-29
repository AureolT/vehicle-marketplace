import type { Metadata } from 'next';
import { VehiclesOverview } from './vehicles-overview';

export const metadata: Metadata = { title: 'Mes véhicules' };

export default function VehiclesPage() {
  return <VehiclesOverview />;
}
