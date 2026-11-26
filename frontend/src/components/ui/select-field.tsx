import { type SelectHTMLAttributes, useId } from 'react';
import { cx } from '@/lib/cx';

export interface SelectFieldProps extends SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  options: { value: string; label: string }[];
  hideLabel?: boolean;
  error?: string;
}

export function SelectField({
  label,
  options,
  hideLabel = false,
  error,
  id,
  className,
  ...props
}: SelectFieldProps) {
  const generatedId = useId();
  const selectId = id ?? generatedId;
  const errorId = `${selectId}-error`;
  return (
    <div className={cx('flex flex-col gap-1.5', className)}>
      <label
        htmlFor={selectId}
        className={cx('text-small font-medium text-primary', hideLabel && 'sr-only')}
      >
        {label}
      </label>
      <select
        id={selectId}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        className={cx(
          'h-12 rounded-md border bg-surface px-3 text-body text-primary',
          'focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-focus',
          'disabled:cursor-not-allowed disabled:bg-disabled disabled:text-disabled',
          error ? 'border-danger' : 'border-strong',
        )}
        {...props}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {error && (
        <p id={errorId} className="text-small text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
