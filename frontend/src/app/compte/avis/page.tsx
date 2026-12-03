import type { Metadata } from 'next';
import { Suspense } from 'react';
import { MyReviews } from './my-reviews';

export const metadata: Metadata = { title: 'Mes avis' };

export default function MyReviewsPage() {
  return (
    <Suspense>
      <MyReviews />
    </Suspense>
  );
}
