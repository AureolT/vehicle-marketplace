import type { Metadata } from 'next';
import { VehicleModeration } from './vehicle-moderation';

export const metadata: Metadata = { title: 'Annonces' };

export default function AdminListingsPage() {
  return <VehicleModeration />;
}
