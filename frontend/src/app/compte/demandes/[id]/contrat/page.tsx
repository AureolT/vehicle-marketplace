import type { Metadata } from 'next';
import { ContractPage } from '@/components/bookings/contract';

export const metadata: Metadata = { title: 'Contrat de location' };

export default function Page() {
  return <ContractPage audience="manager" />;
}
