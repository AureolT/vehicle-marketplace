import { useId } from 'react';
import { Icon } from '@/components/ui/icon';
import { cx } from '@/lib/cx';
import { formatAverage, type RatingSummary } from '@/lib/reviews';

export function Stars({
  value,
  label,
  size = 'md',
}: {
  value: number;
  label: string;
  size?: 'sm' | 'md';
}) {
  return (
    <span role="img" aria-label={`${label} : ${value} sur 5`} className="inline-flex gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <Icon
          key={n}
          name="star"
          className={cx(
            size === 'sm' ? 'size-4' : 'size-5',
            n <= Math.round(value) ? 'fill-accent stroke-accent' : 'text-disabled',
          )}
        />
      ))}
    </span>
  );
}

// Note moyenne : « ★ 4,8 · 23 avis », ou « Nouveau » tant qu'il y a moins de 3 avis.
export function RatingBadge({ rating }: { rating: RatingSummary }) {
  if (rating.average === null) {
    return (
      <span className="inline-flex items-center gap-1 text-small text-secondary">
        <Icon name="star" className="size-4 text-disabled" />
        Nouveau{rating.count > 0 ? ` · ${rating.count} avis` : ''}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-small">
      <Icon name="star" className="size-4 fill-accent stroke-accent" />
      <span className="font-medium">{formatAverage(rating.average)}</span>
      <span className="text-secondary">· {rating.count} avis</span>
    </span>
  );
}

// Saisie d'une note de 1 à 5 : boutons radio, utilisables au clavier.
export function StarInput({
  label,
  value,
  onChange,
  error,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  error?: string;
}) {
  const name = useId();
  const errorId = useId();
  return (
    <fieldset
      className="flex flex-wrap items-center justify-between gap-2"
      aria-describedby={error ? errorId : undefined}
    >
      <legend className="float-left text-small font-medium">{label}</legend>
      <span className="flex">
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} className="cursor-pointer p-1">
            <input
              type="radio"
              name={name}
              value={n}
              checked={value === n}
              onChange={() => onChange(n)}
              className="peer sr-only"
            />
            <span className="sr-only">
              {n} étoile{n > 1 ? 's' : ''}
            </span>
            <Icon
              name="star"
              className={cx(
                'size-7 rounded-sm peer-focus-visible:outline-2 peer-focus-visible:outline-focus',
                n <= value ? 'fill-accent stroke-accent' : 'text-disabled',
              )}
            />
          </label>
        ))}
      </span>
      {error && (
        <p id={errorId} className="w-full text-small text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}
