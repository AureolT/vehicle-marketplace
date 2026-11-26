'use client';

import { type FormEvent, useState } from 'react';
import { CodeField } from '@/components/auth/auth-fields';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { api, call, type UserProfile } from '@/lib/api/client';
import { type FormErrors, toFormErrors } from '@/lib/api/errors';

const noErrors: FormErrors = { fields: {} };

export function PhoneVerification({
  phone,
  onVerified,
}: {
  phone: string;
  onVerified: (user: UserProfile) => void;
}) {
  const [codeSent, setCodeSent] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errors, setErrors] = useState<FormErrors>(noErrors);
  const [busy, setBusy] = useState(false);

  async function requestCode() {
    setBusy(true);
    const result = await call(api.POST('/api/v1/users/me/phone/request-code'));
    setBusy(false);
    if (!result.ok) {
      setErrors(toFormErrors(result.error));
      return;
    }
    setErrors(noErrors);
    setNotice(`Code envoyé au ${phone}.`);
    setCodeSent(true);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    const result = await call(
      api.POST('/api/v1/users/me/phone/verify', {
        body: { code: String(new FormData(event.currentTarget).get('code')) },
      }),
    );
    setBusy(false);
    if (result.ok) {
      onVerified(result.data);
      return;
    }
    setErrors(toFormErrors(result.error, ['code']));
  }

  return (
    <section
      aria-labelledby="phone-verification-title"
      className="flex flex-col gap-4 rounded-lg border border-default bg-surface p-5"
    >
      <div className="flex flex-col gap-1">
        <h2 id="phone-verification-title" className="text-h3">
          Vérifiez votre numéro
        </h2>
        <p className="text-small text-secondary">
          Un numéro vérifié sera demandé pour réserver ou proposer un véhicule.
        </p>
      </div>
      {notice && <FormAlert tone="info">{notice}</FormAlert>}
      {errors.form && <FormAlert>{errors.form}</FormAlert>}
      {codeSent ? (
        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
          <CodeField error={errors.fields.code} />
          <div className="flex flex-wrap items-center gap-4">
            <Button type="submit" loading={busy}>
              Vérifier
            </Button>
            <button
              type="button"
              className="text-small font-medium text-brand underline underline-offset-4"
              onClick={() => void requestCode()}
            >
              Renvoyer le code
            </button>
          </div>
        </form>
      ) : (
        <Button className="w-fit" onClick={() => void requestCode()} loading={busy}>
          Recevoir un code par SMS
        </Button>
      )}
    </section>
  );
}
