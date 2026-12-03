import type { ReactNode } from 'react';
import { CRITERIA, criteriaLabels, periodLabel, type Review } from '@/lib/reviews';
import { Stars } from './stars';

// Un avis montré : auteur (prénom et initiale ou agence), mois de la location, notes et commentaire.
export function ReviewItem({
  review,
  details = false,
  children,
}: {
  review: Review;
  details?: boolean;
  children?: ReactNode;
}) {
  const labels = criteriaLabels[review.side];
  return (
    <article className="flex flex-col gap-2 rounded-lg border border-default bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Stars value={review.rating} label="Note générale" />
        <p className="text-caption text-secondary">
          {review.author} · {periodLabel(review.period)}
        </p>
      </div>
      {details && (
        <dl className="grid gap-1 text-small sm:grid-cols-3">
          {CRITERIA.map((key) => (
            <div key={key} className="flex flex-col">
              <dt className="text-caption text-secondary">{labels[key]}</dt>
              <dd>
                <Stars value={review[key]} label={labels[key]} size="sm" />
              </dd>
            </div>
          ))}
        </dl>
      )}
      {review.comment && <p className="text-small whitespace-pre-line">{review.comment}</p>}
      {children}
    </article>
  );
}
