import { cx } from '@/lib/cx';

export function Logo({ className }: { className?: string }) {
  return (
    <span
      role="img"
      aria-label="Dohoun"
      className={cx('inline-flex items-end font-bold tracking-tight text-brand', className)}
    >
      <span aria-hidden="true">dohoun</span>
      <span
        aria-hidden="true"
        className="mb-[0.2em] ml-[0.06em] size-[0.24em] rounded-full bg-accent"
      />
    </span>
  );
}
