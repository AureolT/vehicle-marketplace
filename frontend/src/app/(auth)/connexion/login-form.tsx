'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { TextField } from '@/components/ui/text-field';
import { api, call } from '@/lib/api/client';
import { type FormErrors, safeRedirect, toFormErrors } from '@/lib/api/errors';

const callbackErrors: Record<string, string> = {
  google: 'La connexion avec Google n’a pas abouti. Réessayez.',
  'compte-suspendu': 'Ce compte est suspendu. Contactez le support.',
};

export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [errors, setErrors] = useState<FormErrors>({ fields: {} });
  const [pending, setPending] = useState(false);
  const callbackError = callbackErrors[params.get('erreur') ?? ''];
  const passwordReset = params.get('reinitialise') === '1';

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    const result = await call(
      api.POST('/api/v1/auth/login', {
        body: { phone: String(form.get('phone')), password: String(form.get('password')) },
      }),
    );
    if (result.ok) {
      router.push(safeRedirect(params.get('suite')));
      return;
    }
    setPending(false);
    setErrors(toFormErrors(result.error, ['phone', 'password']));
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">Connexion</h1>
        <p className="text-body text-secondary">Heureux de vous revoir sur Dohoun.</p>
      </div>

      {callbackError && <FormAlert>{callbackError}</FormAlert>}
      {passwordReset && (
        <FormAlert tone="success">Mot de passe modifié. Vous pouvez vous connecter.</FormAlert>
      )}

      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        {errors.form && <FormAlert>{errors.form}</FormAlert>}
        <TextField
          label="Numéro de téléphone"
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="01 97 00 00 00"
          required
          error={errors.fields.phone}
        />
        <TextField
          label="Mot de passe"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          error={errors.fields.password}
        />
        <Link
          href="/mot-de-passe-oublie"
          className="w-fit text-small font-medium text-brand underline underline-offset-4"
        >
          Mot de passe oublié ?
        </Link>
        <Button type="submit" fullWidth loading={pending}>
          Se connecter
        </Button>
      </form>

      <div className="flex items-center gap-3 text-small text-secondary">
        <span className="h-px flex-1 bg-subtle" />
        ou
        <span className="h-px flex-1 bg-subtle" />
      </div>

      <a
        href="/api/v1/auth/google"
        className="inline-flex h-12 items-center justify-center gap-2 rounded-md border border-strong bg-surface px-5 font-medium text-primary hover:bg-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        Continuer avec Google
      </a>

      <p className="text-center text-small text-secondary">
        Pas encore de compte ?{' '}
        <Link href="/inscription" className="font-medium text-brand underline underline-offset-4">
          Créer un compte
        </Link>
      </p>
    </div>
  );
}
