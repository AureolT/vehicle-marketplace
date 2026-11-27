'use client';

import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { EmailField } from '@/components/ui/email-field';
import { TextField } from '@/components/ui/text-field';
import { api, call } from '@/lib/api/client';
import { type FormErrors, toFormErrors } from '@/lib/api/errors';
import { useCurrentUser } from '@/lib/current-user';

const fields = ['firstName', 'lastName', 'email'] as const;

export function ProfileForm() {
  const { user, setUser } = useCurrentUser();
  const [errors, setErrors] = useState<FormErrors>({ fields: {} });
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setSaved(false);
    const result = await call(
      api.PATCH('/api/v1/users/me', {
        body: {
          firstName: String(form.get('firstName') ?? ''),
          lastName: String(form.get('lastName') ?? ''),
          email: String(form.get('email') ?? ''),
        },
      }),
    );
    setBusy(false);
    if (!result.ok) {
      setErrors(toFormErrors(result.error, fields));
      return;
    }
    setErrors({ fields: {} });
    setUser(result.data);
    setSaved(true);
  }

  return (
    <Card title="Informations personnelles">
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        {saved && <FormAlert tone="success">Profil enregistré.</FormAlert>}
        {errors.form && <FormAlert>{errors.form}</FormAlert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Prénom"
            name="firstName"
            autoComplete="given-name"
            defaultValue={user.firstName}
            required
            error={errors.fields.firstName}
          />
          <TextField
            label="Nom"
            name="lastName"
            autoComplete="family-name"
            defaultValue={user.lastName}
            required
            error={errors.fields.lastName}
          />
        </div>
        <EmailField
          label="E-mail"
          name="email"
          autoComplete="email"
          defaultValue={user.email}
          hint="Une nouvelle adresse devra être vérifiée."
          required
          error={errors.fields.email}
        />
        <TextField
          label="Téléphone"
          name="phone"
          value={user.phone}
          hint="Pour changer de numéro, contactez le support."
          readOnly
          disabled
        />
        <Button type="submit" loading={busy} className="w-fit">
          Enregistrer
        </Button>
      </form>
    </Card>
  );
}
