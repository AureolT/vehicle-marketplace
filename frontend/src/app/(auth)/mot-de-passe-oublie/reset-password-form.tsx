'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { CodeField, PhoneField } from '@/components/auth/auth-fields';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { TextField } from '@/components/ui/text-field';
import { api, call } from '@/lib/api/client';
import { type FormErrors, toFormErrors } from '@/lib/api/errors';

const noErrors: FormErrors = { fields: {} };

export function ResetPasswordForm() {
  const router = useRouter();
  const [phone, setPhone] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errors, setErrors] = useState<FormErrors>(noErrors);
  const [pending, setPending] = useState(false);

  async function onPhoneSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const number = String(new FormData(event.currentTarget).get('phone'));
    setPending(true);
    const result = await call(
      api.POST('/api/v1/auth/password/request-code', { body: { phone: number } }),
    );
    setPending(false);
    if (!result.ok) {
      setErrors(toFormErrors(result.error, ['phone']));
      return;
    }
    setErrors(noErrors);
    setNotice(result.data.message);
    setPhone(number);
  }

  async function onResetSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!phone) return;
    const form = new FormData(event.currentTarget);
    setPending(true);
    const result = await call(
      api.POST('/api/v1/auth/password/reset', {
        body: { phone, code: String(form.get('code')), password: String(form.get('password')) },
      }),
    );
    if (result.ok) {
      router.push('/connexion?reinitialise=1');
      return;
    }
    setPending(false);
    setErrors(toFormErrors(result.error, ['code', 'password']));
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">Mot de passe oublié</h1>
        <p className="text-body text-secondary">
          Recevez un code par SMS pour choisir un nouveau mot de passe.
        </p>
      </div>

      {phone === null ? (
        <form onSubmit={onPhoneSubmit} className="flex flex-col gap-4" noValidate>
          {errors.form && <FormAlert>{errors.form}</FormAlert>}
          <PhoneField error={errors.fields.phone} />
          <Button type="submit" fullWidth loading={pending}>
            Recevoir le code
          </Button>
        </form>
      ) : (
        <form onSubmit={onResetSubmit} className="flex flex-col gap-4" noValidate>
          {notice && <FormAlert tone="info">{notice}</FormAlert>}
          {errors.form && <FormAlert>{errors.form}</FormAlert>}
          <CodeField error={errors.fields.code} />
          <TextField
            label="Nouveau mot de passe"
            name="password"
            type="password"
            autoComplete="new-password"
            hint="8 caractères minimum. Vos autres appareils seront déconnectés."
            required
            error={errors.fields.password}
          />
          <Button type="submit" fullWidth loading={pending}>
            Enregistrer
          </Button>
        </form>
      )}

      <p className="text-center text-small">
        <Link href="/connexion" className="font-medium text-brand underline underline-offset-4">
          Retour à la connexion
        </Link>
      </p>
    </div>
  );
}
