import type { Metadata } from 'next';
import { CancelBooking } from './cancel-booking';

export const metadata: Metadata = { title: 'Annuler ma réservation' };

export default function CancelBookingPage() {
  return <CancelBooking />;
}
