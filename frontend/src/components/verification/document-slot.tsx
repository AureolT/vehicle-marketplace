'use client';

import { type ChangeEvent, useEffect, useId, useState } from 'react';
import { buttonClasses } from '@/components/ui/button';
import { toFormErrors } from '@/lib/api/errors';
import { type FilePurpose, uploadFile } from '@/lib/api/upload';
import { cx } from '@/lib/cx';

const IMAGE_TYPES = 'image/jpeg,image/png,image/webp';

export interface DocumentSlotProps {
  label: string;
  hint?: string;
  purpose: FilePurpose;
  allowPdf?: boolean;
  selfie?: boolean;
  optional?: boolean;
  error?: string;
  onUploaded: (fileId: string | null) => void;
}

export function DocumentSlot({
  label,
  hint,
  purpose,
  allowPdf = false,
  selfie = false,
  optional = false,
  error,
  onUploaded,
}: DocumentSlotProps) {
  const inputId = useId();
  const [status, setStatus] = useState<'empty' | 'uploading' | 'done'>('empty');
  const [preview, setPreview] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | undefined>();

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setUploadError(undefined);
    setStatus('uploading');
    onUploaded(null);
    setFileName(file.name);
    setPreview(file.type.startsWith('image/') ? URL.createObjectURL(file) : null);
    const result = await uploadFile(file, purpose);
    if (result.ok) {
      setStatus('done');
      onUploaded(result.data.id);
    } else {
      setStatus('empty');
      setPreview(null);
      setFileName(null);
      setUploadError(
        toFormErrors(result.error, ['file']).fields.file ?? toFormErrors(result.error).form,
      );
    }
  }

  const message = uploadError ?? error;
  return (
    <div className="flex flex-col gap-2 rounded-md border border-default p-4">
      <div className="flex flex-col gap-0.5">
        <p id={`${inputId}-title`} className="text-small font-medium text-primary">
          {label}
          {optional ? (
            ' (facultatif)'
          ) : (
            <span aria-hidden="true" className="text-danger">
              {' '}
              *
            </span>
          )}
        </p>
        {hint && <p className="text-small text-secondary">{hint}</p>}
      </div>
      {preview && (
        // eslint-disable-next-line @next/next/no-img-element -- aperçu local (blob:) de la photo choisie
        <img
          src={preview}
          alt={`Aperçu : ${label}`}
          className="max-h-48 w-fit rounded-sm object-contain"
        />
      )}
      {!preview && fileName && <p className="text-small break-all">{fileName}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <input
          id={inputId}
          type="file"
          accept={allowPdf ? `${IMAGE_TYPES},application/pdf` : IMAGE_TYPES}
          capture={selfie ? 'user' : undefined}
          aria-labelledby={`${inputId}-title`}
          aria-invalid={message ? true : undefined}
          aria-describedby={message ? `${inputId}-error` : undefined}
          onChange={(event) => void choose(event)}
          disabled={status === 'uploading'}
          className="peer sr-only"
        />
        <label
          htmlFor={inputId}
          className={cx(
            buttonClasses({ variant: 'secondary', size: 'sm' }),
            'cursor-pointer peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus peer-disabled:cursor-not-allowed peer-disabled:opacity-60',
          )}
        >
          {status === 'empty'
            ? selfie
              ? 'Prendre un selfie'
              : allowPdf
                ? 'Choisir un fichier'
                : 'Choisir une photo'
            : 'Changer'}
        </label>
        <span role="status" className="text-small text-secondary">
          {status === 'uploading' && 'Envoi en cours…'}
          {status === 'done' && 'Fichier envoyé'}
        </span>
      </div>
      {message && (
        <p id={`${inputId}-error`} className="text-small text-danger">
          {message}
        </p>
      )}
    </div>
  );
}
