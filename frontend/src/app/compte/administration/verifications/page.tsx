import type { Metadata } from 'next';
import { ReviewQueue } from './review-queue';

export const metadata: Metadata = { title: 'Vérifications' };

export default function VerificationsPage() {
  return <ReviewQueue />;
}
