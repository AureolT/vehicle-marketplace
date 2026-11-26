'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useEffect, useState } from 'react';
import { CodeField, PhoneField } from '@/components/auth/auth-fields';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { TextField } from '@/components/ui/text-field';
import { api, call } from '@/lib/api/client';
import { type FormErrors, toFormErrors } from '@/lib/api/errors';

type Pending = { firstName: string | null; lastName: string | null; email: string | null };
const noErrors: FormErrors = { fields: {} };

export function GoogleCompleteForm() {
  const router = useRouter();
  const [pending, setPending] = useState<Pending | null | 'expired'>(null);
  const [phone, setPhone] = useState<string | null>(null);
  const [errors, setErrors] = useState<FormErrors>(noErrors);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void call(api.GET('/api/v1/auth/google/pending')).then((result) =>
      setPending(result.ok ? result.data : 'expired'),
    );
  }, []);

  async function onPhoneSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const number = String(new FormData(event.currentTarget).get('phone'));
    setBusy(true);
    const result = await call(
      api.POST('/api/v1/auth/google/request-code', { body: { phone: number } }),
    );
    setBusy(false);
    if (!result.ok) {
      setErrors(toFormErrors(result.error, ['phone']));
      return;
    }
    setErrors(noErrors);
    setPhone(number);
  }

  async function onCodeSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!phone) return;
    const form = new FormData(event.currentTarget);
    const firstName = String(form.get('firstName') ?? '').trim();
    const lastName = String(form.get('lastName') ?? '').trim();
    setBusy(true);
    const result = await call(
      api.POST('/api/v1/auth/google/complete', {
        body: {
          phone,
          code: String(form.get('code')),
          ...(firstName ? { firstName } : {}),
          ...(lastName ? { lastName } : {}),
        },
      }),
    );
    if (result.ok) {
      router.push('/compte');
      return;
    }
    setBusy(false);
    setErrors(toFormErrors(result.error, ['code', 'firstName', 'lastName']));
  }

  if (pending === null) {
    return <p className="text-body text-secondary">Chargement…</p>;
  }
  if (pending === 'expired') {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-h1">Connexion Google expirée</h1>
        <p className="text-body text-secondary">Recommencez la connexion avec Google.</p>
        <Link href="/connexion" className="font-medium text-brand underline underline-offset-4">
          Retour à la connexion
        </Link>
      </div>
    );
  }

  const needsName = !pending.firstName || !pending.lastName;
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">Vérifiez votre téléphone</h1>
        <p className="text-body text-secondary">
          {pending.firstName ? `Bonjour ${pending.firstName}. ` : ''}
          Pour la sécurité de tous, chaque compte Dohoun est lié à un numéro vérifié.
        </p>
      </div>

      {phone === null ? (
        <form onSubmit={onPhoneSubmit} className="flex flex-col gap-4" noValidate>
          {errors.form && <FormAlert>{errors.form}</FormAlert>}
          <PhoneField error={errors.fields.phone} />
          <Button type="submit" fullWidth loading={busy}>
            Recevoir le code
          </Button>
        </form>
      ) : (
        <form onSubmit={onCodeSubmit} className="flex flex-col gap-4" noValidate>
          {errors.form && <FormAlert>{errors.form}</FormAlert>}
          <CodeField error={errors.fields.code} />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Prénom"
              name="firstName"
              autoComplete="given-name"
              defaultValue={pending.firstName ?? ''}
              required={needsName}
              error={errors.fields.firstName}
            />
            <TextField
              label="Nom"
              name="lastName"
              autoComplete="family-name"
              defaultValue={pending.lastName ?? ''}
              required={needsName}
              error={errors.fields.lastName}
            />
          </div>
          <Button type="submit" fullWidth loading={busy}>
            Terminer
          </Button>
        </form>
      )}
    </div>
  );
}
