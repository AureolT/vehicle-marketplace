'use client';

import { type FormEvent, useEffect, useState } from 'react';
import { PhoneField } from '@/components/auth/auth-fields';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { SelectField } from '@/components/ui/select-field';
import { useToast } from '@/components/ui/toast';
import { type AgencyInvitation, api, call } from '@/lib/api/client';
import { type FormErrors, toFormErrors } from '@/lib/api/errors';
import { agencyRoleLabels, formatDate } from '@/lib/labels';

const roleOptions = [
  { value: 'STAFF', label: `${agencyRoleLabels.STAFF} : véhicules et réservations` },
  { value: 'MANAGER', label: `${agencyRoleLabels.MANAGER} : tous les droits` },
];

export function AgencyInvitations({ agencyId }: { agencyId: string }) {
  const toast = useToast();
  const [invitations, setInvitations] = useState<AgencyInvitation[]>([]);
  const [errors, setErrors] = useState<FormErrors>({ fields: {} });
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const agencyPath = { params: { path: { id: agencyId } } };

  useEffect(() => {
    void call(
      api.GET('/api/v1/agencies/{id}/invitations', { params: { path: { id: agencyId } } }),
    ).then((result) => {
      if (result.ok) setInvitations(result.data);
    });
  }, [agencyId]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy(true);
    setNotice(null);
    const result = await call(
      api.POST('/api/v1/agencies/{id}/invitations', {
        ...agencyPath,
        body: {
          phone: String(form.get('phone') ?? ''),
          role: String(form.get('role')) as AgencyInvitation['role'],
        },
      }),
    );
    setBusy(false);
    if (!result.ok) {
      setErrors(toFormErrors(result.error, ['phone', 'role']));
      return;
    }
    setErrors({ fields: {} });
    formElement.reset();
    setInvitations((current) => [result.data, ...current]);
    setNotice(`Invitation envoyée par SMS au ${result.data.phone}.`);
  }

  async function cancel(invitation: AgencyInvitation) {
    if (!window.confirm(`Annuler l’invitation envoyée au ${invitation.phone} ?`)) return;
    const result = await call(
      api.DELETE('/api/v1/agencies/{id}/invitations/{invitationId}', {
        params: { path: { id: agencyId, invitationId: invitation.id } },
      }),
    );
    if (!result.ok) {
      setErrors({ fields: {}, form: toFormErrors(result.error).form });
      return;
    }
    toast('Invitation annulée.', 'info');
    setInvitations((current) => current.filter((item) => item.id !== invitation.id));
  }

  return (
    <Card
      title="Invitations"
      description="La personne reçoit un SMS et accepte depuis son compte Dohoun, avec ce numéro vérifié. Invitation valable 7 jours."
    >
      <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
        {notice && <FormAlert tone="success">{notice}</FormAlert>}
        {errors.form && <FormAlert>{errors.form}</FormAlert>}
        <div className="grid gap-4 sm:grid-cols-2">
          <PhoneField error={errors.fields.phone} />
          <SelectField label="Rôle" name="role" options={roleOptions} error={errors.fields.role} />
        </div>
        <Button type="submit" loading={busy} className="w-fit">
          Inviter
        </Button>
      </form>

      {invitations.length > 0 && (
        <ul className="flex flex-col">
          {invitations.map((invitation) => (
            <li
              key={invitation.id}
              className="flex flex-wrap items-center gap-3 border-t border-default py-3 first:border-t-0"
            >
              <span className="flex min-w-40 flex-1 flex-col">
                <span className="font-medium">{invitation.phone}</span>
                <span className="text-small text-secondary">
                  {agencyRoleLabels[invitation.role]} · jusqu’au {formatDate(invitation.expiresAt)}
                </span>
              </span>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void cancel(invitation)}
                aria-label={`Annuler l’invitation au ${invitation.phone}`}
              >
                Annuler
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
