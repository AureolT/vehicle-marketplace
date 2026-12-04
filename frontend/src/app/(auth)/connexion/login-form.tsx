'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { GoogleLink } from '@/components/auth/auth-fields';
import { EmailCodeStep } from '@/components/auth/email-code-step';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { PasswordField } from '@/components/ui/password-field';
import { TextField } from '@/components/ui/text-field';
import { useToast } from '@/components/ui/toast';
import { api, call } from '@/lib/api/client';
import { type FormErrors, safeRedirect, toFormErrors } from '@/lib/api/errors';

const callbackErrors: Record<string, string> = {
  google: 'La connexion avec Google n’a pas abouti. Réessayez.',
  'compte-suspendu': 'Ce compte est suspendu. Contactez le support.',
  'email-existant':
    'Un compte Dohoun existe déjà avec cette adresse. Connectez-vous avec votre mot de passe.',
  'email-non-confirme':
    'Confirmez d’abord l’adresse e-mail de votre compte : connectez-vous avec votre e-mail et votre mot de passe, un code vous sera envoyé.',
  'email-non-verifie':
    'Google n’a pas confirmé votre adresse e-mail. Inscrivez-vous avec le formulaire.',
  'invitation-requise':
    'Pendant la bêta, un code d’invitation est nécessaire pour créer un compte : saisissez-le sur la page « Créer un compte » avant de continuer avec Google.',
  'invitation-invalide':
    'Code d’invitation invalide ou expiré. Vérifiez-le sur la page « Créer un compte », ou demandez-en un nouveau.',
  'trop-de-tentatives':
    'Trop de codes d’invitation refusés depuis cette connexion. Réessayez dans une heure.',
};

export function LoginForm() {
  const router = useRouter();
  const toast = useToast();
  const params = useSearchParams();
  const [errors, setErrors] = useState<FormErrors>({ fields: {} });
  const [pending, setPending] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState<{ identifier: string; message: string } | null>(
    null,
  );
  const callbackError = callbackErrors[params.get('erreur') ?? ''];
  const passwordReset = params.get('reinitialise') === '1';

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const identifier = String(form.get('identifier'));
    setPending(true);
    const result = await call(
      api.POST('/api/v1/auth/login', {
        body: {
          identifier,
          password: String(form.get('password')),
        },
      }),
    );
    if (result.ok) {
      toast(`Bon retour, ${result.data.firstName} !`);
      router.push(safeRedirect(params.get('suite')));
      return;
    }
    setPending(false);
    const error = result.error as { code?: string; message?: string } | undefined;
    if (error?.code === 'EMAIL_NOT_VERIFIED') {
      setErrors({ fields: {} });
      setUnconfirmed({ identifier, message: String(error.message) });
      return;
    }
    setErrors(toFormErrors(result.error, ['identifier', 'password']));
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

      {unconfirmed ? (
        <EmailCodeStep
          identifier={unconfirmed.identifier}
          notice={unconfirmed.message}
          backLabel="Revenir à la connexion"
          onBack={() => setUnconfirmed(null)}
          onVerified={(user) => {
            toast(`Adresse confirmée. Bon retour, ${user.firstName} !`);
            router.push(safeRedirect(params.get('suite')));
          }}
        />
      ) : (
        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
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
          <PasswordField
            label="Mot de passe"
            name="password"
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
      )}

      <GoogleLink returnTo={params.get('suite') ? safeRedirect(params.get('suite')) : null} />

      <p className="text-center text-small text-secondary">
        Pas encore de compte ?{' '}
        <Link
          href={
            params.get('suite')
              ? `/inscription?suite=${encodeURIComponent(safeRedirect(params.get('suite')))}`
              : '/inscription'
          }
          className="font-medium text-brand underline underline-offset-4"
        >
          Créer un compte
        </Link>
      </p>
    </div>
  );
}
