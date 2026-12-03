import type { Metadata } from 'next';
import { PayBooking } from './pay-booking';

export const metadata: Metadata = { title: 'Paiement' };

export default function PayBookingPage() {
  return <PayBooking />;
}
