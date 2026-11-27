'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { PhoneField } from '@/components/auth/auth-fields';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { useToast } from '@/components/ui/toast';
import { api, call } from '@/lib/api/client';
import { type FormErrors, toFormErrors } from '@/lib/api/errors';
import { useCurrentUser } from '@/lib/current-user';
import { cx } from '@/lib/cx';
import { AgencyFields } from './agency-fields';

const choices = [
  { value: 'oui', label: 'Oui, je la gère moi-même', hint: 'Vous serez titulaire et gérant.' },
  {
    value: 'non',
    label: 'Non, j’invite un gérant',
    hint: 'Vous restez titulaire et gardez la gestion tant qu’il n’a pas accepté.',
  },
] as const;

export function CreateAgencyForm({ onCancel }: { onCancel: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const { user, setAgencies } = useCurrentUser();
  const [selfManaged, setSelfManaged] = useState(true);
  const [errors, setErrors] = useState<FormErrors>({ fields: {} });
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email') ?? '').trim();
    setBusy(true);
    const result = await call(
      api.POST('/api/v1/agencies', {
        body: {
          name: String(form.get('name') ?? ''),
          city: String(form.get('city') ?? ''),
          phone: String(form.get('agencyPhone') ?? ''),
          ...(email ? { email } : {}),
          selfManaged,
          ...(selfManaged ? {} : { managerPhone: String(form.get('phone') ?? '') }),
        },
      }),
    );
    if (result.ok) {
      const created = result.data;
      setAgencies((current) => [...current, created]);
      toast(
        selfManaged
          ? `Agence « ${result.data.name} » créée. Vous en êtes titulaire et gérant.`
          : `Agence « ${result.data.name} » créée. Vous en êtes titulaire ; votre gérant a reçu une invitation par SMS.`,
      );
      router.push(`/compte/agences/${result.data.id}`);
      return;
    }
    setBusy(false);
    const { form: general, fields } = toFormErrors(result.error, [
      'name',
      'city',
      'phone',
      'email',
      'managerPhone',
    ]);
    const { phone: agencyPhone, managerPhone, ...rest } = fields;
    setErrors({
      form: general,
      fields: {
        ...rest,
        ...(agencyPhone ? { agencyPhone } : {}),
        ...(managerPhone ? { phone: managerPhone } : {}),
      },
    });
  }

  if (!user.phoneVerified) {
    return (
      <Card title="Informations de l’agence">
        <p className="text-body text-secondary">
          Pour créer une agence, votre numéro doit être vérifié.{' '}
          <Link href="/compte" className="font-medium text-brand underline underline-offset-4">
            Vérifier mon numéro
          </Link>
        </p>
      </Card>
    );
  }

  return (
    <Card
      title="Informations de l’agence"
      description="Vous en serez le titulaire. L’agence restera « en attente de vérification » jusqu’au contrôle de ses documents."
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        {errors.form && <FormAlert>{errors.form}</FormAlert>}
        <AgencyFields errors={errors.fields} />

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-small font-medium text-primary">
            Gérerez-vous vous-même l’agence ?
          </legend>
          {choices.map((choice) => {
            const checked = selfManaged === (choice.value === 'oui');
            return (
              <label
                key={choice.value}
                className={cx(
                  'flex cursor-pointer gap-3 rounded-md border p-3',
                  checked ? 'border-strong bg-brand-subtle' : 'border-default',
                )}
              >
                <input
                  type="radio"
                  name="selfManaged"
                  value={choice.value}
                  checked={checked}
                  onChange={() => setSelfManaged(choice.value === 'oui')}
                  className="mt-1"
                />
                <span className="flex flex-col">
                  <span className="text-body font-medium">{choice.label}</span>
                  <span className="text-small text-secondary">{choice.hint}</span>
                </span>
              </label>
            );
          })}
        </fieldset>

        {!selfManaged && (
          <PhoneField
            error={errors.fields.phone}
            hint="Mobile du gérant : il recevra une invitation par SMS, valable 7 jours."
          />
        )}

        <div className="flex flex-wrap gap-3">
          <Button type="submit" loading={busy}>
            Créer l’agence
          </Button>
          <Button variant="ghost" onClick={onCancel}>
            Annuler
          </Button>
        </div>
      </form>
    </Card>
  );
}
