'use client';

import { type ChangeEvent, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { checkDisputeFiles, DISPUTE_FILE_TYPES, DISPUTE_MAX_FILES } from '@/lib/disputes';

// Pièces jointes d'un litige : jusqu'à 5 photos ou PDF, retirables avant l'envoi.
export function AttachmentPicker({
  files,
  onChange,
  error,
}: {
  files: File[];
  onChange: (files: File[]) => void;
  error?: string;
}) {
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const message = refused ?? error;

  function add(event: ChangeEvent<HTMLInputElement>) {
    const added = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (added.length === 0) return;
    const problem = checkDisputeFiles(files, added);
    setRefused(problem);
    if (!problem) onChange([...files, ...added]);
  }

  return (
    <div className="flex flex-col gap-2">
      <input
        ref={input}
        id={inputId}
        type="file"
        multiple
        accept={DISPUTE_FILE_TYPES.join(',')}
        onChange={add}
        className="sr-only"
        aria-label="Ajouter des photos ou un PDF"
      />
      {files.length > 0 && (
        <ul className="flex flex-col gap-1" aria-label="Pièces jointes">
          {files.map((file, index) => (
            <li
              key={`${file.name}-${index}`}
              className="flex items-center justify-between gap-2 text-small"
            >
              <span className="truncate">{file.name}</span>
              <button
                type="button"
                onClick={() => {
                  setRefused(null);
                  onChange(files.filter((_, i) => i !== index));
                }}
                className="shrink-0 font-medium text-brand underline underline-offset-4"
                aria-label={`Retirer ${file.name}`}
              >
                Retirer
              </button>
            </li>
          ))}
        </ul>
      )}
      {files.length < DISPUTE_MAX_FILES && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="w-fit"
          onClick={() => input.current?.click()}
        >
          Ajouter des photos ou un PDF
        </Button>
      )}
      <p className="text-caption text-secondary">
        Facultatif : {DISPUTE_MAX_FILES} pièces jointes au plus, 8 Mo chacune.
      </p>
      {message && <p className="text-small text-danger">{message}</p>}
    </div>
  );
}
