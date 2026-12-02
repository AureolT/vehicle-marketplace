import type { Metadata } from 'next';
import { ReceivedList } from './received-list';

export const metadata: Metadata = { title: 'Demandes reçues' };

export default function ReceivedBookingsPage() {
  return <ReceivedList />;
}
