'use client';

import { type FormEvent, useState } from 'react';
import { CodeField } from '@/components/auth/auth-fields';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmailField } from '@/components/ui/email-field';
import { FormAlert } from '@/components/ui/form-alert';
import { useToast } from '@/components/ui/toast';
import { VerifiedBadge } from '@/components/ui/verified-badge';
import { api, call } from '@/lib/api/client';
import { type FormErrors, toFormErrors } from '@/lib/api/errors';
import { useCurrentUser } from '@/lib/current-user';

export function EmailChange() {
  const toast = useToast();
  const { user, setUser } = useCurrentUser();
  const [editing, setEditing] = useState(false);
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [errors, setErrors] = useState<FormErrors>({ fields: {} });
  const [busy, setBusy] = useState(false);

  function reset() {
    setEditing(false);
    setPendingEmail(null);
    setErrors({ fields: {} });
  }

  async function requestCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get('email') ?? '')
      .trim()
      .toLowerCase();
    setBusy(true);
    const result = await call(api.POST('/api/v1/users/me/email/request-code', { body: { email } }));
    setBusy(false);
    if (!result.ok) {
      setErrors(toFormErrors(result.error, ['email']));
      return;
    }
    setErrors({ fields: {} });
    setPendingEmail(email);
  }

  async function confirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pendingEmail) return;
    const code = String(new FormData(event.currentTarget).get('code') ?? '');
    setBusy(true);
    const result = await call(
      api.POST('/api/v1/users/me/email', { body: { email: pendingEmail, code } }),
    );
    setBusy(false);
    if (!result.ok) {
      setErrors(toFormErrors(result.error, ['code']));
      return;
    }
    setUser(result.data);
    toast('Adresse e-mail changée.');
    reset();
  }

  return (
    <Card
      title="Adresse e-mail"
      description="Votre adresse actuelle reste active tant que la nouvelle n’est pas confirmée."
    >
      {errors.form && <FormAlert>{errors.form}</FormAlert>}
      {!editing && (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-body break-all">{user.email}</span>
          <VerifiedBadge verified={user.emailVerified} />
          <button
            type="button"
            className="text-small font-medium text-brand underline underline-offset-4"
            onClick={() => setEditing(true)}
          >
            Changer d’adresse
          </button>
        </div>
      )}
      {editing && !pendingEmail && (
        <form onSubmit={requestCode} className="flex flex-col gap-4" noValidate>
          <EmailField
            label="Nouvelle adresse e-mail"
            name="email"
            required
            error={errors.fields.email}
          />
          <div className="flex flex-wrap gap-3">
            <Button type="submit" loading={busy}>
              Recevoir un code
            </Button>
            <Button variant="ghost" onClick={reset}>
              Annuler
            </Button>
          </div>
        </form>
      )}
      {pendingEmail && (
        <form onSubmit={confirm} className="flex flex-col gap-4" noValidate>
          <FormAlert tone="info">Code envoyé à {pendingEmail}.</FormAlert>
          <CodeField label="Code reçu par e-mail" error={errors.fields.code} />
          <div className="flex flex-wrap gap-3">
            <Button type="submit" loading={busy}>
              Confirmer la nouvelle adresse
            </Button>
            <Button variant="ghost" onClick={reset}>
              Annuler
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}
