import type { ReactNode } from 'react';
import { cx } from '@/lib/cx';
import { formatFcfa } from '@/lib/vehicles';
import { Icon } from './icons';

const tones = {
  neutral: 'bg-subtle text-secondary',
  brand: 'bg-brand-subtle text-brand',
  accent: 'bg-accent-subtle text-primary',
  success: 'bg-success-subtle text-success',
  info: 'bg-info-subtle text-info',
  danger: 'bg-danger-subtle text-danger',
} as const;

export type Tone = keyof typeof tones;

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={cx(
        'inline-flex w-fit items-center gap-1 rounded-sm px-2 py-0.5 text-caption',
        tones[tone],
      )}
    >
      {children}
    </span>
  );
}

export function Rating({ value, count }: { value: number; count?: number }) {
  return (
    <span className="inline-flex items-center gap-1 text-small">
      <Icon name="star" className="size-4 fill-accent stroke-accent" />
      <span className="font-medium">{value.toFixed(1).replace('.', ',')}</span>
      {count !== undefined && <span className="text-secondary">({count} avis)</span>}
    </span>
  );
}

export function Stars({ value, label }: { value: number; label: string }) {
  return (
    <span role="img" aria-label={`${label} : ${value} sur 5`} className="inline-flex gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <Icon
          key={n}
          name="star"
          className={cx('size-5', n <= value ? 'fill-accent stroke-accent' : 'text-disabled')}
        />
      ))}
    </span>
  );
}

const photoTones = ['bg-brand-subtle', 'bg-accent-subtle', 'bg-subtle', 'bg-info-subtle'];

export function PhotoPlaceholder({
  label,
  tone = 0,
  className,
}: {
  label: string;
  tone?: number;
  className?: string;
}) {
  return (
    <div
      role="img"
      aria-label={label}
      className={cx(
        'flex aspect-[4/3] items-center justify-center rounded-md text-secondary',
        photoTones[tone % photoTones.length],
        className,
      )}
    >
      <Icon name="car" className="size-12 opacity-60" />
    </div>
  );
}

export function Avatar({ name, size = 'md' }: { name: string; size?: 'sm' | 'md' | 'lg' }) {
  const initials = name
    .split(' ')
    .map((part) => part[0])
    .slice(0, 2)
    .join('');
  return (
    <span
      aria-hidden="true"
      className={cx(
        'flex shrink-0 items-center justify-center rounded-full bg-brand font-medium text-on-brand',
        size === 'sm' && 'size-8 text-caption',
        size === 'md' && 'size-10 text-small',
        size === 'lg' && 'size-16 text-h3',
      )}
    >
      {initials}
    </span>
  );
}

export function Panel({
  title,
  action,
  children,
  className,
}: {
  title?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cx(
        'flex flex-col gap-4 rounded-lg border border-default bg-surface p-5',
        className,
      )}
    >
      {(title || action) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="text-h3">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function PriceLines({
  lines,
  total,
  totalLabel = 'Total à payer',
}: {
  lines: {
    label: string;
    amount: number;
    hint?: string;
    tone?: 'success' | 'danger' | 'neutral';
  }[];
  total: number;
  totalLabel?: string;
}) {
  return (
    <dl className="flex flex-col gap-2 text-small">
      {lines.map(({ label, amount, hint, tone = 'success' }) => (
        <div key={label} className="flex justify-between gap-4">
          <dt className="text-secondary">
            {label}
            {hint && <span className="block text-caption">{hint}</span>}
          </dt>
          <dd
            className={cx(
              'whitespace-nowrap',
              amount < 0 && tone === 'success' && 'text-success',
              amount < 0 && tone === 'danger' && 'text-danger',
            )}
          >
            {amount < 0 ? `− ${formatFcfa(-amount)}` : formatFcfa(amount)}
          </dd>
        </div>
      ))}
      <div className="mt-1 flex justify-between gap-4 border-t border-default pt-3 text-body font-semibold">
        <dt>{totalLabel}</dt>
        <dd className="whitespace-nowrap">{formatFcfa(total)}</dd>
      </div>
    </dl>
  );
}

export function Facts({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 text-small sm:grid-cols-2">
      {items.map(({ label, value }) => (
        <div key={label} className="flex flex-col">
          <dt className="text-secondary">{label}</dt>
          <dd className="font-medium">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export type StepState = 'done' | 'current' | 'todo';

export function Timeline({
  steps,
}: {
  steps: { title: string; detail?: string; state: StepState }[];
}) {
  return (
    <ol className="flex flex-col">
      {steps.map(({ title, detail, state }, index) => (
        <li key={title} className="flex gap-3">
          <span className="flex flex-col items-center">
            <span
              className={cx(
                'flex size-6 items-center justify-center rounded-full border-2',
                state === 'done' && 'border-brand bg-brand text-on-brand',
                state === 'current' && 'border-accent bg-accent-subtle',
                state === 'todo' && 'border-default bg-surface',
              )}
            >
              {state === 'done' && <Icon name="check" className="size-3.5" />}
            </span>
            {index < steps.length - 1 && (
              <span className={cx('w-0.5 flex-1', state === 'done' ? 'bg-brand' : 'bg-subtle')} />
            )}
          </span>
          <span className="flex flex-col pb-5">
            <span
              className={cx(
                'text-small font-medium',
                state === 'todo' && 'text-secondary',
                state === 'current' && 'text-primary',
              )}
            >
              {title}
              {state === 'current' && <span className="sr-only"> (étape en cours)</span>}
            </span>
            {detail && <span className="text-caption text-secondary">{detail}</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function Stepper({ steps, current }: { steps: string[]; current: number }) {
  return (
    <ol aria-label="Étapes" className="flex gap-2">
      {steps.map((step, index) => (
        <li key={step} className="flex flex-1 flex-col gap-1.5">
          <span className={cx('h-1 rounded-full', index <= current ? 'bg-brand' : 'bg-subtle')} />
          <span
            aria-current={index === current ? 'step' : undefined}
            className={cx(
              'text-caption',
              index === current ? 'text-brand' : 'text-secondary',
              index !== current && 'max-sm:sr-only',
            )}
          >
            {index + 1}. {step}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-default bg-surface p-4">
      <span className="text-small text-secondary">{label}</span>
      <span className="text-h2">{value}</span>
      {hint && <span className="text-caption text-secondary">{hint}</span>}
    </div>
  );
}

export function TrustNote({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-md bg-brand-subtle px-4 py-3 text-small text-brand">
      <Icon name="shield" className="mt-0.5 size-4" />
      <span>{children}</span>
    </p>
  );
}

export function Choice({
  name,
  value,
  title,
  detail,
  defaultChecked,
  type = 'radio',
}: {
  name: string;
  value: string;
  title: string;
  detail?: string;
  defaultChecked?: boolean;
  type?: 'radio' | 'checkbox';
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-md border border-strong bg-surface p-4 has-[:checked]:border-brand has-[:checked]:bg-brand-subtle">
      <input
        type={type}
        name={name}
        value={value}
        defaultChecked={defaultChecked}
        className="mt-0.5 size-4 accent-[var(--color-bg-brand)]"
      />
      <span className="flex flex-col">
        <span className="text-body font-medium">{title}</span>
        {detail && <span className="text-small text-secondary">{detail}</span>}
      </span>
    </label>
  );
}
