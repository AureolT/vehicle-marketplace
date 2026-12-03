'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { ReportReview } from '@/components/reviews/report-review';
import { ReviewItem } from '@/components/reviews/review-item';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { api, call } from '@/lib/api/client';
import { cx } from '@/lib/cx';
import type { AccountReview } from '@/lib/reviews';

type Direction = 'received' | 'written';

// Page de la réservation d'un avis : celle du locataire pour un avis écrit par lui ou sur lui, sinon
// celle de la demande reçue.
const bookingHref = (review: AccountReview, direction: Direction) => {
  const asRenter = direction === 'received' ? review.side === 'OWNER' : review.side === 'RENTER';
  return asRenter
    ? `/compte/reservations/${review.bookingId}`
    : `/compte/demandes/${review.bookingId}`;
};

// Avis du compte (CU-AVI-02, étape 6) : reçus comme locataire ou comme loueur, et écrits.
export function MyReviews() {
  const params = useSearchParams();
  const direction: Direction = params.get('onglet') === 'ecrits' ? 'written' : 'received';
  const tabs: { key: Direction; label: string; href: string }[] = [
    { key: 'received', label: 'Reçus', href: '/compte/avis' },
    { key: 'written', label: 'Écrits', href: '/compte/avis?onglet=ecrits' },
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">Mes avis</h1>
        <p className="text-small text-secondary">
          Les avis sont publiés quand les deux parties ont écrit, ou 14 jours après la fin de la
          location.
        </p>
      </div>
      <nav aria-label="Avis" className="flex gap-2">
        {tabs.map((tab) => (
          <Link
            key={tab.key}
            href={tab.href}
            aria-current={tab.key === direction ? 'page' : undefined}
            className={cx(
              'rounded-md px-3 py-1.5 text-small font-medium',
              tab.key === direction ? 'bg-brand text-on-brand' : 'bg-subtle text-secondary',
            )}
          >
            {tab.label}
          </Link>
        ))}
      </nav>
      <ReviewResults key={direction} direction={direction} />
    </div>
  );
}

// Monté de nouveau à chaque onglet (clé) : la liste repart de zéro.
function ReviewResults({ direction }: { direction: Direction }) {
  const [reviews, setReviews] = useState<AccountReview[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [failed, setFailed] = useState(false);

  const fetchPage = useCallback(
    (number: number) =>
      call(api.GET('/api/v1/reviews/mine', { params: { query: { direction, page: number } } })),
    [direction],
  );

  function show(result: Awaited<ReturnType<typeof fetchPage>>, number: number) {
    if (!result.ok) return setFailed(true);
    setTotal(result.data.total);
    setPage(number);
    setReviews((current) =>
      number === 1 ? result.data.data : [...(current ?? []), ...result.data.data],
    );
  }

  useEffect(() => {
    void fetchPage(1).then((result) => show(result, 1));
    // show ne fait que ranger le résultat ; le composant est remonté à chaque onglet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchPage]);

  return (
    <>
      {failed && <FormAlert>Vos avis n’ont pas pu être chargés.</FormAlert>}
      {!failed && !reviews && <p className="text-body text-secondary">Chargement…</p>}
      {reviews && reviews.length === 0 && (
        <p className="text-small text-secondary">
          {direction === 'received'
            ? 'Aucun avis reçu pour le moment.'
            : 'Vous n’avez pas encore écrit d’avis. Vous serez invité à le faire à la fin de chaque location.'}
        </p>
      )}
      {reviews && reviews.length > 0 && (
        <ul className="flex flex-col gap-4">
          {reviews.map((review) => (
            <li key={review.id} className="flex flex-col gap-2">
              <p className="text-small">
                <Link
                  href={bookingHref(review, direction)}
                  className="font-medium text-brand underline underline-offset-4"
                >
                  {review.vehicle}
                </Link>{' '}
                <span className="text-secondary">
                  · {direction === 'received' ? `par ${review.author}` : `sur ${review.subject}`}
                  {review.publishedAt || review.hidden ? '' : ' · en attente de publication'}
                </span>
              </p>
              <ReviewItem review={review} details>
                {review.hidden && (
                  <p className="rounded-md bg-subtle px-3 py-2 text-small">
                    <span className="font-medium">Masqué par la modération</span>
                    <span className="text-secondary">
                      {' '}
                      : cet avis n’apparaît plus et ne compte plus dans les notes. Vous seul le
                      voyez encore.
                    </span>
                  </p>
                )}
                {direction === 'received' && <ReportReview review={review} />}
              </ReviewItem>
            </li>
          ))}
        </ul>
      )}
      {reviews && reviews.length < total && (
        <Button
          type="button"
          variant="secondary"
          className="w-fit"
          onClick={async () => show(await fetchPage(page + 1), page + 1)}
        >
          Voir plus d’avis
        </Button>
      )}
    </>
  );
}
