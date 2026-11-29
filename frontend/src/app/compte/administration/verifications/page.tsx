import type { Metadata } from 'next';
import { AdminOnly } from '../admin-only';
import { ReviewQueue } from './review-queue';

export const metadata: Metadata = { title: 'Vérifications' };

export default function VerificationsPage() {
  return (
    <AdminOnly>
      <ReviewQueue />
    </AdminOnly>
  );
}
