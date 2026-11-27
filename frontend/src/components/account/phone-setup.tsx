'use client';

import { type FormEvent, useState } from 'react';
import { CodeField, PhoneField } from '@/components/auth/auth-fields';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { useToast } from '@/components/ui/toast';
import { api, call, type UserProfile } from '@/lib/api/client';
import { type FormErrors, toFormErrors } from '@/lib/api/errors';
import { useCurrentUser } from '@/lib/current-user';

type Step = 'number' | 'code';

export function PhoneSetup({
  changing = false,
  onDone,
}: {
  changing?: boolean;
  onDone?: (user: UserProfile) => void;
}) {
  const toast = useToast();
  const { user, setUser } = useCurrentUser();
  const [step, setStep] = useState<Step>(user.phone && !changing ? 'code' : 'number');
  const [codeSent, setCodeSent] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [errors, setErrors] = useState<FormErrors>({ fields: {} });
  const [busy, setBusy] = useState(false);

  async function submitNumber(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const phone = String(new FormData(event.currentTarget).get('phone') ?? '');
    setBusy(true);
    const result = await call(api.POST('/api/v1/users/me/phone', { body: { phone } }));
    setBusy(false);
    if (!result.ok) {
      setErrors(toFormErrors(result.error, ['phone']));
      return;
    }
    setErrors({ fields: {} });
    setUser({ ...user, phone, phoneVerified: false });
    setNotice(result.data.message);
    setCodeSent(true);
    setStep('code');
  }

  async function resend() {
    setBusy(true);
    const result = await call(api.POST('/api/v1/users/me/phone/request-code'));
    setBusy(false);
    if (!result.ok) {
      setErrors(toFormErrors(result.error));
      return;
    }
    setErrors({ fields: {} });
    setNotice(`Code envoyé au ${user.phone}.`);
    setCodeSent(true);
  }

  async function submitCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get('code') ?? '');
    setBusy(true);
    const result = await call(api.POST('/api/v1/users/me/phone/verify', { body: { code } }));
    setBusy(false);
    if (!result.ok) {
      setErrors(toFormErrors(result.error, ['code']));
      return;
    }
    setUser(result.data);
    toast('Numéro vérifié.');
    onDone?.(result.data);
  }

  return (
    <div className="flex flex-col gap-4">
      {notice && <FormAlert tone="info">{notice}</FormAlert>}
      {errors.form && <FormAlert>{errors.form}</FormAlert>}

      {step === 'number' && (
        <form onSubmit={submitNumber} className="flex flex-col gap-4" noValidate>
          <PhoneField
            label="Numéro de mobile"
            error={errors.fields.phone}
            hint="Un code de vérification vous sera envoyé par SMS."
          />
          <Button type="submit" className="w-fit" loading={busy}>
            Recevoir un code par SMS
          </Button>
        </form>
      )}

      {step === 'code' && !codeSent && (
        <div className="flex flex-wrap items-center gap-4">
          <p className="text-body">{user.phone}</p>
          <Button className="w-fit" loading={busy} onClick={() => void resend()}>
            Recevoir un code par SMS
          </Button>
          <button
            type="button"
            className="text-small font-medium text-brand underline underline-offset-4"
            onClick={() => setStep('number')}
          >
            Changer de numéro
          </button>
        </div>
      )}

      {step === 'code' && codeSent && (
        <form onSubmit={submitCode} className="flex flex-col gap-4" noValidate>
          <CodeField error={errors.fields.code} />
          <div className="flex flex-wrap items-center gap-4">
            <Button type="submit" loading={busy}>
              Vérifier
            </Button>
            <button
              type="button"
              className="text-small font-medium text-brand underline underline-offset-4"
              onClick={() => void resend()}
            >
              Renvoyer le code
            </button>
            <button
              type="button"
              className="text-small font-medium text-brand underline underline-offset-4"
              onClick={() => {
                setCodeSent(false);
                setStep('number');
              }}
            >
              Changer de numéro
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
