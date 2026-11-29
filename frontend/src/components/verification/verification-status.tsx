import { cx } from '@/lib/cx';
import { personVerificationLabels } from '@/lib/labels';
import type { PersonStatus } from '@/lib/verification';

const tones: Record<PersonStatus['status'], string> = {
  NONE: 'bg-subtle text-secondary',
  PENDING: 'bg-info-subtle text-info',
  VERIFIED: 'bg-success-subtle text-success',
  REJECTED: 'bg-danger-subtle text-danger',
  EXPIRED: 'bg-danger-subtle text-danger',
};

export function VerificationStatusBadge({ status }: { status: PersonStatus['status'] }) {
  return (
    <span className={cx('rounded-sm px-2 py-0.5 text-caption', tones[status])}>
      {personVerificationLabels[status]}
    </span>
  );
}
