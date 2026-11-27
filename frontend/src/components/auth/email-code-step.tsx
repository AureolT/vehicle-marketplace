'use client';

import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { api, call, type UserProfile } from '@/lib/api/client';
import { type FormErrors, toFormErrors } from '@/lib/api/errors';
import { CodeField } from './auth-fields';

export function EmailCodeStep({
  identifier,
  notice,
  onVerified,
  onBack,
  backLabel,
}: {
  identifier: string;
  notice: string;
  onVerified: (user: UserProfile) => void;
  onBack: () => void;
  backLabel: string;
}) {
  const [errors, setErrors] = useState<FormErrors>({ fields: {} });
  const [info, setInfo] = useState(notice);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get('code') ?? '');
    setBusy(true);
    const result = await call(
      api.POST('/api/v1/auth/email/verify', { body: { identifier, code } }),
    );
    if (result.ok) {
      onVerified(result.data);
      return;
    }
    setBusy(false);
    setErrors(toFormErrors(result.error, ['code']));
  }

  async function resend() {
    const result = await call(
      api.POST('/api/v1/auth/email/request-code', { body: { identifier } }),
    );
    if (result.ok) {
      setErrors({ fields: {} });
      setInfo('Un nouveau code vient de vous être envoyé, s’il reste une adresse à confirmer.');
    } else {
      setErrors(toFormErrors(result.error));
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
      <FormAlert tone="info">{info}</FormAlert>
      {errors.form && <FormAlert>{errors.form}</FormAlert>}
      <CodeField label="Code reçu par e-mail" error={errors.fields.code} />
      <p className="text-small text-secondary">
        Pensez à regarder dans les courriers indésirables. Le code est valable 10 minutes.
      </p>
      <Button type="submit" fullWidth loading={busy}>
        Confirmer mon adresse
      </Button>
      <div className="flex flex-wrap justify-between gap-2 text-small">
        <button
          type="button"
          className="font-medium text-brand underline underline-offset-4"
          onClick={() => void resend()}
        >
          Renvoyer le code
        </button>
        <button
          type="button"
          className="font-medium text-brand underline underline-offset-4"
          onClick={onBack}
        >
          {backLabel}
        </button>
      </div>
    </form>
  );
}
