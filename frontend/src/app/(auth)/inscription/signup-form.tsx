'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { GoogleLink } from '@/components/auth/auth-fields';
import { InvitationFields, type InvitationMode } from '@/components/auth/invitation-fields';
import { EmailCodeStep } from '@/components/auth/email-code-step';
import { Button } from '@/components/ui/button';
import { EmailField } from '@/components/ui/email-field';
import { FormAlert } from '@/components/ui/form-alert';
import { PasswordField } from '@/components/ui/password-field';
import { TextField } from '@/components/ui/text-field';
import { useToast } from '@/components/ui/toast';
import { api, call } from '@/lib/api/client';
import { type FormErrors, safeRedirect, toFormErrors } from '@/lib/api/errors';
import type { BetaStatus } from '@/lib/api/server';

const fields = ['firstName', 'lastName', 'email', 'password'] as const;
type Values = Record<(typeof fields)[number], string>;
const INVITATION_ERRORS = new Set(['INVITATION_REQUIRED', 'INVITATION_INVALID']);

export function SignupForm({ beta }: { beta?: BetaStatus }) {
  const router = useRouter();
  const toast = useToast();
  const params = useSearchParams();
  const returnTo = params.get('suite') ? safeRedirect(params.get('suite')) : null;
  // Bêta fermée (CU-BETA-01) : un code, ou le numéro invité par une agence. Le champ s'affiche aussi
  // si l'API le demande alors que l'état de la bêta n'a pas pu être lu.
  const [inviteOnly, setInviteOnly] = useState(beta?.inviteOnly ?? false);
  const [mode, setMode] = useState<InvitationMode>('code');
  const [invitationCode, setInvitationCode] = useState(params.get('invitation') ?? '');
  const [invitationPhone, setInvitationPhone] = useState('');
  const [errors, setErrors] = useState<FormErrors>({ fields: {} });
  const [pending, setPending] = useState(false);
  const [values, setValues] = useState<Values | null>(null);
  const [sent, setSent] = useState<{ email: string; message: string } | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const body = Object.fromEntries(
      fields.map((name) => [name, String(form.get(name) ?? '')]),
    ) as Values;
    setValues(body);
    setPending(true);
    const invitation = !inviteOnly
      ? {}
      : mode === 'code'
        ? { invitationCode: invitationCode.trim() || undefined }
        : { invitationPhone: invitationPhone || undefined };
    const result = await call(
      api.POST('/api/v1/auth/signup', { body: { ...body, ...invitation } }),
    );
    setPending(false);
    if (!result.ok) {
      const failure = result.error as { code?: string; message?: string } | undefined;
      if (failure?.code && INVITATION_ERRORS.has(failure.code)) {
        setInviteOnly(true);
        setErrors({ fields: { invitation: String(failure.message) } });
        return;
      }
      setErrors(toFormErrors(result.error, [...fields, 'invitationCode', 'invitationPhone']));
      return;
    }
    setErrors({ fields: {} });
    setSent({ email: body.email.trim().toLowerCase(), message: result.data.message });
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">{sent ? 'Confirmez votre adresse' : 'Créer un compte'}</h1>
        <p className="text-body text-secondary">
          {sent
            ? 'Dernière étape : saisissez le code reçu par e-mail.'
            : 'Louez en toute confiance, partout au Bénin.'}
        </p>
      </div>

      {sent ? (
        <EmailCodeStep
          identifier={sent.email}
          notice={sent.message}
          backLabel="Modifier mes informations"
          onBack={() => setSent(null)}
          onVerified={(user) => {
            toast(`Bienvenue sur Dohoun, ${user.firstName} ! Votre compte est créé.`);
            router.push(returnTo ?? '/compte/bienvenue');
          }}
        />
      ) : (
        <>
          <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
            {errors.form && <FormAlert>{errors.form}</FormAlert>}
            {inviteOnly && (
              <InvitationFields
                mode={mode}
                onModeChange={setMode}
                code={invitationCode}
                onCodeChange={setInvitationCode}
                onPhoneChange={setInvitationPhone}
                contactEmail={beta?.contactEmail ?? null}
                error={
                  errors.fields.invitation ??
                  errors.fields.invitationCode ??
                  errors.fields.invitationPhone
                }
              />
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label="Prénom"
                name="firstName"
                autoComplete="given-name"
                defaultValue={values?.firstName}
                required
                error={errors.fields.firstName}
              />
              <TextField
                label="Nom"
                name="lastName"
                autoComplete="family-name"
                defaultValue={values?.lastName}
                required
                error={errors.fields.lastName}
              />
            </div>
            <EmailField
              label="E-mail"
              name="email"
              placeholder="vous@exemple.com"
              hint="Un code de confirmation vous sera envoyé."
              defaultValue={values?.email}
              required
              error={errors.fields.email}
            />
            <PasswordField
              label="Mot de passe"
              name="password"
              autoComplete="new-password"
              hint="8 caractères minimum."
              required
              error={errors.fields.password}
            />
            <p className="text-small text-secondary">
              En créant un compte, vous acceptez les{' '}
              <Link
                href="/conditions"
                className="font-medium text-brand underline underline-offset-4"
              >
                conditions d’utilisation
              </Link>{' '}
              et la{' '}
              <Link
                href="/confidentialite"
                className="font-medium text-brand underline underline-offset-4"
              >
                politique de confidentialité
              </Link>
              .
            </p>
            <Button type="submit" fullWidth loading={pending}>
              Créer mon compte
            </Button>
          </form>
          <GoogleLink
            returnTo={returnTo}
            invitation={
              !inviteOnly
                ? undefined
                : mode === 'code'
                  ? { code: invitationCode }
                  : { phone: invitationPhone }
            }
          />
        </>
      )}

      <p className="text-center text-small text-secondary">
        Déjà inscrit ?{' '}
        <Link
          href={returnTo ? `/connexion?suite=${encodeURIComponent(returnTo)}` : '/connexion'}
          className="font-medium text-brand underline underline-offset-4"
        >
          Se connecter
        </Link>
      </p>
    </div>
  );
}
