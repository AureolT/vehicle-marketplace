import type { Metadata } from 'next';
import { VehicleDetail } from './vehicle-detail';

export const metadata: Metadata = { title: 'Annonce' };

export default function VehiclePage() {
  return <VehicleDetail />;
}
