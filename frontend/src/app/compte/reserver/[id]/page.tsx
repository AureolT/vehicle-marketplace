import type { Metadata } from 'next';
import { BookingRequest } from './booking-request';

export const metadata: Metadata = { title: 'Demande de réservation' };

export default function BookingRequestPage() {
  return <BookingRequest />;
}
