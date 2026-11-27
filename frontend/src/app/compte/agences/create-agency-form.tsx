'use client';

import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { useToast } from '@/components/ui/toast';
import { api, call } from '@/lib/api/client';
import { type FormErrors, toFormErrors } from '@/lib/api/errors';
import { AgencyFields } from './agency-fields';

export function CreateAgencyForm({ onCancel }: { onCancel: () => void }) {
  const router = useRouter();
  const toast = useToast();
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
          phone: String(form.get('phone') ?? ''),
          ...(email ? { email } : {}),
        },
      }),
    );
    if (result.ok) {
      toast(`Agence « ${result.data.name} » créée. Vous en êtes le gérant.`);
      router.push(`/compte/agences/${result.data.id}`);
      return;
    }
    setBusy(false);
    setErrors(toFormErrors(result.error, ['name', 'city', 'phone', 'email']));
  }

  return (
    <Card
      title="Créer une agence"
      description="Vous en serez le gérant. L’agence restera « en attente de vérification » jusqu’au contrôle de ses documents."
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        {errors.form && <FormAlert>{errors.form}</FormAlert>}
        <AgencyFields errors={errors.fields} />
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
