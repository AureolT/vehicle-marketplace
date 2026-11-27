'use client';

import { type FormEvent, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { type Agency, api, call } from '@/lib/api/client';
import { type FormErrors, toFormErrors } from '@/lib/api/errors';
import { AgencyFields } from '../agency-fields';

export function AgencyInfo({
  agency,
  canEdit,
  onSaved,
}: {
  agency: Agency;
  canEdit: boolean;
  onSaved: (agency: Agency) => void;
}) {
  const [errors, setErrors] = useState<FormErrors>({ fields: {} });
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const editable = canEdit && agency.status !== 'SUSPENDED';

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email') ?? '').trim();
    setBusy(true);
    setSaved(false);
    const result = await call(
      api.PATCH('/api/v1/agencies/{id}', {
        params: { path: { id: agency.id } },
        body: {
          name: String(form.get('name') ?? ''),
          city: String(form.get('city') ?? ''),
          phone: String(form.get('agencyPhone') ?? ''),
          email: email || null,
        },
      }),
    );
    setBusy(false);
    if (!result.ok) {
      const { form: general, fields } = toFormErrors(result.error, [
        'name',
        'city',
        'phone',
        'email',
      ]);
      const { phone, ...rest } = fields;
      setErrors({ form: general, fields: { ...rest, ...(phone ? { agencyPhone: phone } : {}) } });
      return;
    }
    setErrors({ fields: {} });
    onSaved(result.data);
    setSaved(true);
  }

  return (
    <Card
      title="Informations"
      description={editable ? undefined : 'Agence suspendue : informations en lecture seule.'}
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        {saved && <FormAlert tone="success">Agence enregistrée.</FormAlert>}
        {errors.form && <FormAlert>{errors.form}</FormAlert>}
        <AgencyFields agency={agency} errors={errors.fields} readOnly={!editable} />
        {editable && (
          <Button type="submit" loading={busy} className="w-fit">
            Enregistrer
          </Button>
        )}
      </form>
    </Card>
  );
}
