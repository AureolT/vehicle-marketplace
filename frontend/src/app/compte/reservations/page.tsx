import type { Metadata } from 'next';
import { BookingsList } from './bookings-list';

export const metadata: Metadata = { title: 'Mes réservations' };

export default function BookingsPage() {
  return <BookingsList />;
}
