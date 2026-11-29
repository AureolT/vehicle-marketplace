import type { Metadata } from 'next';
import { NewVehicle } from './new-vehicle';

export const metadata: Metadata = { title: 'Ajouter un véhicule' };

export default function NewVehiclePage() {
  return <NewVehicle />;
}
