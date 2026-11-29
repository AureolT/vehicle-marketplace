import type { Metadata } from 'next';
import { AdminOnly } from '../../admin-only';
import { ReviewDetail } from './review-detail';

export const metadata: Metadata = { title: 'Examen d’un dossier' };

export default function VerificationReviewPage() {
  return (
    <AdminOnly>
      <ReviewDetail />
    </AdminOnly>
  );
}
