import { cx } from '@/lib/cx';

const tones = {
  neutral: 'bg-subtle text-secondary',
  success: 'bg-success-subtle text-success',
  danger: 'bg-danger-subtle text-danger',
  accent: 'bg-accent-subtle text-primary',
} as const;

export function StatusBadge({ tone, children }: { tone: keyof typeof tones; children: string }) {
  return (
    <span
      className={cx(
        'inline-flex w-fit items-center rounded-sm px-2 py-0.5 text-caption font-medium',
        tones[tone],
      )}
    >
      {children}
    </span>
  );
}
