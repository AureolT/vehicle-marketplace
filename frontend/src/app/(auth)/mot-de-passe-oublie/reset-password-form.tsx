'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { CodeField } from '@/components/auth/auth-fields';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { PasswordField } from '@/components/ui/password-field';
import { TextField } from '@/components/ui/text-field';
import { api, call } from '@/lib/api/client';
import { type FormErrors, toFormErrors } from '@/lib/api/errors';

const noErrors: FormErrors = { fields: {} };

export function ResetPasswordForm() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errors, setErrors] = useState<FormErrors>(noErrors);
  const [pending, setPending] = useState(false);
  const byEmail = identifier?.includes('@') ?? false;

  async function onIdentifierSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get('identifier') ?? '');
    setPending(true);
    const result = await call(
      api.POST('/api/v1/auth/password/request-code', { body: { identifier: value } }),
    );
    setPending(false);
    if (!result.ok) {
      setErrors(toFormErrors(result.error, ['identifier']));
      return;
    }
    setErrors(noErrors);
    setNotice(result.data.message);
    setIdentifier(value);
  }

  async function onResetSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!identifier) return;
    const form = new FormData(event.currentTarget);
    setPending(true);
    const result = await call(
      api.POST('/api/v1/auth/password/reset', {
        body: {
          identifier,
          code: String(form.get('code')),
          password: String(form.get('password')),
        },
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
          Recevez un code par e-mail, ou par SMS si vous indiquez votre numéro.
        </p>
      </div>

      {identifier === null ? (
        <form onSubmit={onIdentifierSubmit} className="flex flex-col gap-4" noValidate>
          {errors.form && <FormAlert>{errors.form}</FormAlert>}
          <TextField
            label="E-mail ou téléphone"
            name="identifier"
            autoComplete="username"
            autoCapitalize="none"
            placeholder="vous@exemple.com ou 01 97 00 00 00"
            required
            error={errors.fields.identifier}
          />
          <Button type="submit" fullWidth loading={pending}>
            Recevoir le code
          </Button>
        </form>
      ) : (
        <form onSubmit={onResetSubmit} className="flex flex-col gap-4" noValidate>
          {notice && <FormAlert tone="info">{notice}</FormAlert>}
          {errors.form && <FormAlert>{errors.form}</FormAlert>}
          <CodeField
            label={byEmail ? 'Code reçu par e-mail' : 'Code reçu par SMS'}
            error={errors.fields.code}
          />
          <PasswordField
            label="Nouveau mot de passe"
            name="password"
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
