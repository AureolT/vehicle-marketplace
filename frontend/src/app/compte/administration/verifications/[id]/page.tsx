import type { Metadata } from 'next';
import { ReviewDetail } from './review-detail';

export const metadata: Metadata = { title: 'Examen d’un dossier' };

export default function VerificationReviewPage() {
  return <ReviewDetail />;
}
