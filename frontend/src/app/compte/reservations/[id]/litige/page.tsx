import type { Metadata } from 'next';
import { DisputeCenter } from '@/components/disputes/dispute-center';

export const metadata: Metadata = { title: 'Litige' };

export default function RenterDisputePage() {
  return <DisputeCenter audience="renter" />;
}
