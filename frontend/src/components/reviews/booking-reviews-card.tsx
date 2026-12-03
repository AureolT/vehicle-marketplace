'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { buttonClasses } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { api, call } from '@/lib/api/client';
import { formatDeadline } from '@/lib/bookings';
import { type BookingReviews, type ReviewAudience, reviewPath } from '@/lib/reviews';
import { ReportReview } from './report-review';
import { ReviewItem } from './review-item';

// Avis d'une location terminée, sur la page de la réservation : inviter à écrire, rappeler que l'avis
// attend celui de l'autre partie, puis montrer les deux une fois publiés.
export function BookingReviewsCard({
  bookingId,
  audience,
  bookingStatus,
}: {
  bookingId: string;
  audience: ReviewAudience;
  bookingStatus: string;
}) {
  const completed = bookingStatus === 'COMPLETED';
  const [state, setState] = useState<BookingReviews | null>(null);

  useEffect(() => {
    if (!completed) return;
    void call(
      api.GET('/api/v1/bookings/{id}/reviews', { params: { path: { id: bookingId } } }),
    ).then((result) => {
      if (result.ok) setState(result.data);
    });
  }, [bookingId, completed]);

  if (!completed || !state) return null;
  const { mine, theirs, subject, writable, writeBy } = state;

  return (
    <Card
      title="Avis"
      description={
        writable && writeBy
          ? `Notez ${subject} avant le ${formatDeadline(writeBy)}. Votre avis sera publié en même temps que celui de ${subject}, ou à la fin du délai.`
          : undefined
      }
    >
      {writable && (
        <Link
          href={reviewPath(audience, bookingId)}
          className={buttonClasses({ className: 'w-fit' })}
        >
          Laisser un avis
        </Link>
      )}
      {mine && !mine.publishedAt && (
        <p className="text-small text-secondary">
          Votre avis est envoyé. Il sera publié en même temps que celui de {subject}
          {writeBy ? `, ou le ${formatDeadline(writeBy)} au plus tard` : ''}.
        </p>
      )}
      {!mine && !writable && (
        <p className="text-small text-secondary">Le délai pour écrire un avis est passé.</p>
      )}
      {mine?.publishedAt && (
        <div className="flex flex-col gap-2">
          <h3 className="text-small font-semibold">Votre avis</h3>
          <ReviewItem review={mine} details />
        </div>
      )}
      {theirs && (
        <div className="flex flex-col gap-2">
          <h3 className="text-small font-semibold">Avis de {subject}</h3>
          <ReviewItem review={theirs} details>
            <ReportReview review={theirs} />
          </ReviewItem>
        </div>
      )}
    </Card>
  );
}
