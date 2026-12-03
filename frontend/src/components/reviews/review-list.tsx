'use client';

import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { api, call } from '@/lib/api/client';
import {
  CRITERIA,
  criteriaLabels,
  formatAverage,
  type RatingSummary,
  type Review,
  type ReviewPage,
  type ReviewSource,
} from '@/lib/reviews';
import { ReportReview } from './report-review';
import { ReviewItem } from './review-item';
import { RatingBadge } from './stars';

function loadPage(source: ReviewSource, page: number) {
  const query = { page };
  const path = { id: source.id };
  switch (source.kind) {
    case 'listing':
      return call(api.GET('/api/v1/listings/{id}/reviews', { params: { path, query } }));
    case 'owner':
      return call(api.GET('/api/v1/profiles/owners/{id}/reviews', { params: { path, query } }));
    case 'agency':
      return call(api.GET('/api/v1/profiles/agencies/{id}/reviews', { params: { path, query } }));
    case 'renter':
      return call(api.GET('/api/v1/bookings/{id}/renter-reviews', { params: { path, query } }));
  }
}

function Averages({ rating, side }: { rating: RatingSummary; side: Review['side'] }) {
  const values = {
    vehicleRating: rating.vehicleAverage,
    punctualityRating: rating.punctualityAverage,
    communicationRating: rating.communicationAverage,
  };
  if (rating.average === null) return null;
  return (
    <dl className="grid gap-2 text-small sm:grid-cols-3">
      {CRITERIA.map((key) => (
        <div key={key} className="flex justify-between gap-2 rounded-md bg-subtle px-3 py-2">
          <dt className="text-secondary">{criteriaLabels[side][key]}</dt>
          <dd className="font-medium">{values[key] === null ? '—' : formatAverage(values[key])}</dd>
        </div>
      ))}
    </dl>
  );
}

// Avis publiés d'une annonce, d'un loueur ou d'un locataire : note moyenne, moyennes par critère dès
// 3 avis, puis les avis, 10 par 10. Chacun peut être signalé.
export function ReviewList({
  source,
  emptyText = 'Pas encore d’avis.',
}: {
  source: ReviewSource;
  emptyText?: string;
}) {
  const [page, setPage] = useState<ReviewPage | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const side: Review['side'] = source.kind === 'renter' ? 'OWNER' : 'RENTER';

  const fetchPage = useCallback(
    (number: number) => loadPage(source, number),
    // La source est décrite par deux chaînes : la recharger quand elles changent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [source.kind, source.id],
  );

  function show(result: Awaited<ReturnType<typeof fetchPage>>, number: number) {
    if (!result.ok) return setFailed(true);
    setPage(result.data);
    setReviews((current) => (number === 1 ? result.data.data : [...current, ...result.data.data]));
  }

  useEffect(() => {
    void fetchPage(1).then((result) => show(result, 1));
    // show ne fait que ranger le résultat.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchPage]);

  async function more(number: number) {
    setBusy(true);
    show(await fetchPage(number), number);
    setBusy(false);
  }

  if (failed) return <FormAlert>Les avis n’ont pas pu être chargés.</FormAlert>;
  if (!page) return <p className="text-small text-secondary">Chargement des avis…</p>;
  if (page.total === 0) return <p className="text-small text-secondary">{emptyText}</p>;

  return (
    <div className="flex flex-col gap-4">
      <RatingBadge rating={page.rating} />
      <Averages rating={page.rating} side={side} />
      <ul className="grid gap-4 sm:grid-cols-2">
        {reviews.map((review) => (
          <li key={review.id}>
            <ReviewItem review={review}>
              <ReportReview review={review} />
            </ReviewItem>
          </li>
        ))}
      </ul>
      {reviews.length < page.total && (
        <Button
          type="button"
          variant="secondary"
          className="w-fit"
          disabled={busy}
          onClick={() => void more(page.page + 1)}
        >
          {busy ? 'Chargement…' : 'Voir plus d’avis'}
        </Button>
      )}
    </div>
  );
}
