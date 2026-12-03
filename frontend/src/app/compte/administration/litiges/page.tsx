import type { Metadata } from 'next';
import { DisputeQueue } from './dispute-queue';

export const metadata: Metadata = { title: 'Litiges' };

export default function AdminDisputesPage() {
  return <DisputeQueue />;
}
