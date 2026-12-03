'use client';

import { type ChangeEvent, useId } from 'react';
import { buttonClasses } from '@/components/ui/button';
import { Icon } from '@/components/ui/icon';
import { cx } from '@/lib/cx';

// Ouvre l'appareil photo du téléphone (caméra arrière) ; sur ordinateur, le choix d'un fichier.
export function CaptureButton({
  label,
  ariaLabel,
  onFile,
  disabled = false,
  allowPdf = false,
  variant = 'secondary',
}: {
  label: string;
  ariaLabel?: string;
  onFile: (file: File) => void;
  disabled?: boolean;
  allowPdf?: boolean;
  variant?: 'primary' | 'secondary' | 'ghost';
}) {
  const inputId = useId();
  function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) onFile(file);
  }
  return (
    <span className="inline-flex">
      <input
        id={inputId}
        type="file"
        accept={allowPdf ? 'image/*,application/pdf' : 'image/*'}
        capture={allowPdf ? undefined : 'environment'}
        aria-label={ariaLabel ?? label}
        onChange={choose}
        disabled={disabled}
        className="peer sr-only"
      />
      <label
        htmlFor={inputId}
        className={cx(
          buttonClasses({ variant, size: 'sm' }),
          'cursor-pointer peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus peer-disabled:cursor-not-allowed peer-disabled:opacity-60',
        )}
      >
        {label}
      </label>
    </span>
  );
}

// Case vide d'une vue obligatoire : toute la case ouvre l'appareil photo.
export function CaptureTile({
  label,
  hint,
  onFile,
  disabled = false,
  busy = false,
}: {
  label: string;
  hint?: string;
  onFile: (file: File) => void;
  disabled?: boolean;
  busy?: boolean;
}) {
  const inputId = useId();
  function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) onFile(file);
  }
  return (
    <span className="flex">
      <input
        id={inputId}
        type="file"
        accept="image/*"
        capture="environment"
        aria-label={`Prendre la photo : ${label}`}
        onChange={choose}
        disabled={disabled}
        className="peer sr-only"
      />
      <label
        htmlFor={inputId}
        className="flex aspect-[4/3] w-full cursor-pointer flex-col items-center justify-center gap-1 rounded-md border-2 border-dashed border-strong px-2 text-center text-caption text-secondary peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus peer-disabled:cursor-not-allowed peer-disabled:opacity-60 hover:bg-subtle"
      >
        <Icon name="camera" />
        {busy ? 'Envoi…' : 'Prendre'}
        {hint && <span className="text-caption">{hint}</span>}
      </label>
    </span>
  );
}
