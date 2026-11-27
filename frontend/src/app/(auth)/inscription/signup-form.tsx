'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { GoogleLink, PhoneField } from '@/components/auth/auth-fields';
import { Button } from '@/components/ui/button';
import { FormAlert } from '@/components/ui/form-alert';
import { PasswordField } from '@/components/ui/password-field';
import { EmailField } from '@/components/ui/email-field';
import { TextField } from '@/components/ui/text-field';
import { useToast } from '@/components/ui/toast';
import { api, call } from '@/lib/api/client';
import { type FormErrors, toFormErrors } from '@/lib/api/errors';

const fields = ['firstName', 'lastName', 'email', 'phone', 'password'] as const;

export function SignupForm() {
  const router = useRouter();
  const toast = useToast();
  const [errors, setErrors] = useState<FormErrors>({ fields: {} });
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const value = (name: (typeof fields)[number]) => String(form.get(name) ?? '');
    setPending(true);
    const result = await call(
      api.POST('/api/v1/auth/signup', {
        body: {
          firstName: value('firstName'),
          lastName: value('lastName'),
          email: value('email'),
          phone: value('phone'),
          password: value('password'),
        },
      }),
    );
    if (result.ok) {
      toast(`Bienvenue sur Dohoun, ${result.data.firstName} ! Votre compte est créé.`);
      router.push('/compte');
      return;
    }
    setPending(false);
    setErrors(toFormErrors(result.error, fields));
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">Créer un compte</h1>
        <p className="text-body text-secondary">Louez en toute confiance, partout au Bénin.</p>
      </div>

      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        {errors.form && <FormAlert>{errors.form}</FormAlert>}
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
        <EmailField
          label="E-mail"
          name="email"
          autoComplete="email"
          placeholder="vous@exemple.com"
          required
          error={errors.fields.email}
        />
        <PhoneField error={errors.fields.phone} />
        <PasswordField
          label="Mot de passe"
          name="password"
          autoComplete="new-password"
          hint="8 caractères minimum."
          required
          error={errors.fields.password}
        />
        <Button type="submit" fullWidth loading={pending}>
          Créer mon compte
        </Button>
      </form>

      <GoogleLink />

      <p className="text-center text-small text-secondary">
        Déjà inscrit ?{' '}
        <Link href="/connexion" className="font-medium text-brand underline underline-offset-4">
          Se connecter
        </Link>
      </p>
    </div>
  );
}
