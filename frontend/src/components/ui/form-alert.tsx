import type { ReactNode } from 'react';
import { cx } from '@/lib/cx';

const tones = {
  danger: 'bg-danger-subtle text-danger',
  success: 'bg-success-subtle text-success',
  info: 'bg-info-subtle text-info',
} as const;

export function FormAlert({
  tone = 'danger',
  children,
}: {
  tone?: keyof typeof tones;
  children: ReactNode;
}) {
  return (
    <p
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cx('rounded-md px-4 py-3 text-small font-medium', tones[tone])}
    >
      {children}
    </p>
  );
}
