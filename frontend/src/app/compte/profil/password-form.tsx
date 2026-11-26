'use client';

import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { PasswordField } from '@/components/ui/password-field';
import { api, call } from '@/lib/api/client';
import { type FormErrors, toFormErrors } from '@/lib/api/errors';
import { useCurrentUser } from '@/lib/current-user';

export function PasswordForm() {
  const { user, setUser } = useCurrentUser();
  const [errors, setErrors] = useState<FormErrors>({ fields: {} });
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy(true);
    setSaved(false);
    const result = await call(
      api.POST('/api/v1/users/me/password', {
        body: {
          newPassword: String(form.get('newPassword') ?? ''),
          ...(user.hasPassword
            ? { currentPassword: String(form.get('currentPassword') ?? '') }
            : {}),
        },
      }),
    );
    setBusy(false);
    if (!result.ok) {
      setErrors(toFormErrors(result.error, ['currentPassword', 'newPassword']));
      return;
    }
    setErrors({ fields: {} });
    formElement.reset();
    setUser({ ...user, hasPassword: true });
    setSaved(true);
  }

  return (
    <Card
      title={user.hasPassword ? 'Mot de passe' : 'Définir un mot de passe'}
      description={
        user.hasPassword
          ? 'Vos autres appareils seront déconnectés.'
          : 'Votre compte utilise Google. Un mot de passe vous permet aussi de vous connecter avec votre e-mail ou votre numéro.'
      }
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        {saved && <FormAlert tone="success">Mot de passe enregistré.</FormAlert>}
        {errors.form && <FormAlert>{errors.form}</FormAlert>}
        {user.hasPassword && (
          <PasswordField
            label="Mot de passe actuel"
            name="currentPassword"
            autoComplete="current-password"
            required
            error={errors.fields.currentPassword}
          />
        )}
        <PasswordField
          label="Nouveau mot de passe"
          name="newPassword"
          autoComplete="new-password"
          hint="8 caractères minimum."
          required
          error={errors.fields.newPassword}
        />
        <Button type="submit" loading={busy} className="w-fit">
          {user.hasPassword ? 'Changer le mot de passe' : 'Définir le mot de passe'}
        </Button>
      </form>
    </Card>
  );
}
