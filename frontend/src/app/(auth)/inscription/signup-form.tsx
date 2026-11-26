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

export function SignupForm() {
  const router = useRouter();
  const [phone, setPhone] = useState<string | null>(null);
  const [errors, setErrors] = useState<FormErrors>(noErrors);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function requestCode(number: string) {
    setPending(true);
    const result = await call(
      api.POST('/api/v1/auth/signup/request-code', { body: { phone: number } }),
    );
    setPending(false);
    if (!result.ok) {
      setErrors(toFormErrors(result.error, ['phone']));
      return false;
    }
    setErrors(noErrors);
    setNotice(result.data.message);
    return true;
  }

  async function onPhoneSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const number = String(new FormData(event.currentTarget).get('phone'));
    if (await requestCode(number)) setPhone(number);
  }

  async function onDetailsSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!phone) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email') ?? '').trim();
    setPending(true);
    const result = await call(
      api.POST('/api/v1/auth/signup', {
        body: {
          phone,
          code: String(form.get('code')),
          firstName: String(form.get('firstName')),
          lastName: String(form.get('lastName')),
          password: String(form.get('password')),
          ...(email ? { email } : {}),
        },
      }),
    );
    if (result.ok) {
      router.push('/compte');
      return;
    }
    setPending(false);
    setErrors(toFormErrors(result.error, ['code', 'firstName', 'lastName', 'email', 'password']));
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">Créer un compte</h1>
        <p className="text-body text-secondary">
          {phone
            ? 'Dernière étape : vos informations.'
            : 'Louez en toute confiance, partout au Bénin.'}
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
        <form onSubmit={onDetailsSubmit} className="flex flex-col gap-4" noValidate>
          {notice && <FormAlert tone="info">{notice}</FormAlert>}
          {errors.form && <FormAlert>{errors.form}</FormAlert>}
          <CodeField error={errors.fields.code} />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Prénom"
              name="firstName"
              autoComplete="given-name"
              required
              error={errors.fields.firstName}
            />
            <TextField
              label="Nom"
              name="lastName"
              autoComplete="family-name"
              required
              error={errors.fields.lastName}
            />
          </div>
          <TextField
            label="E-mail (facultatif)"
            name="email"
            type="email"
            autoComplete="email"
            error={errors.fields.email}
          />
          <TextField
            label="Mot de passe"
            name="password"
            type="password"
            autoComplete="new-password"
            hint="8 caractères minimum."
            required
            error={errors.fields.password}
          />
          <Button type="submit" fullWidth loading={pending}>
            Créer mon compte
          </Button>
          <div className="flex flex-wrap justify-between gap-2 text-small">
            <button
              type="button"
              className="font-medium text-brand underline underline-offset-4"
              onClick={() => void requestCode(phone)}
            >
              Renvoyer le code
            </button>
            <button
              type="button"
              className="font-medium text-brand underline underline-offset-4"
              onClick={() => {
                setPhone(null);
                setErrors(noErrors);
                setNotice(null);
              }}
            >
              Modifier le numéro
            </button>
          </div>
        </form>
      )}

      <p className="text-center text-small text-secondary">
        Déjà inscrit ?{' '}
        <Link href="/connexion" className="font-medium text-brand underline underline-offset-4">
          Se connecter
        </Link>
      </p>
    </div>
  );
}
