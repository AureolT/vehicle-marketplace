import type { Metadata } from 'next';
import { ReviewModeration } from './review-moderation';

export const metadata: Metadata = { title: 'Avis signalés' };

export default function AdminReviewsPage() {
  return <ReviewModeration />;
}
