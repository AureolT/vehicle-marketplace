import type { Metadata } from 'next';
import { DisputeCenter } from '@/components/disputes/dispute-center';

export const metadata: Metadata = { title: 'Litige' };

export default function ManagerDisputePage() {
  return <DisputeCenter audience="manager" />;
}
