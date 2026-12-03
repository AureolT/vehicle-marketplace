import type { Metadata } from 'next';
import { LeaveReview } from '@/components/reviews/leave-review';

export const metadata: Metadata = { title: 'Noter le locataire' };

export default function ManagerReviewPage() {
  return <LeaveReview audience="manager" />;
}
