import type { Metadata } from 'next';
import { LeaveReview } from '@/components/reviews/leave-review';

export const metadata: Metadata = { title: 'Laisser un avis' };

export default function RenterReviewPage() {
  return <LeaveReview audience="renter" />;
}
