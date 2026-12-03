import type { Metadata } from 'next';
import { CityManager } from './city-manager';

export const metadata: Metadata = { title: 'Villes' };

export default function AdminCitiesPage() {
  return <CityManager />;
}
