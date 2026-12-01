import type { Metadata } from 'next';
import { BookingDetail } from './booking-detail';

export const metadata: Metadata = { title: 'Ma réservation' };

export default function BookingDetailPage() {
  return <BookingDetail />;
}
