import type { Metadata } from 'next';
import { ReceivedDetail } from './received-detail';

export const metadata: Metadata = { title: 'Demande reçue' };

export default function ReceivedBookingPage() {
  return <ReceivedDetail />;
}
