'use client';

import { type FormEvent, useEffect, useState } from 'react';
import { CodeField } from '@/components/auth/auth-fields';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { SelectField } from '@/components/ui/select-field';
import { useToast } from '@/components/ui/toast';
import { type Agency, type AgencyMember, api, call } from '@/lib/api/client';
import { type FormErrors, toFormErrors } from '@/lib/api/errors';
import { useCurrentUser } from '@/lib/current-user';

export function OwnershipTransfer({
  agency,
  onTransferred,
}: {
  agency: Agency;
  onTransferred: () => void;
}) {
  const toast = useToast();
  const { user } = useCurrentUser();
  const [managers, setManagers] = useState<AgencyMember[]>([]);
  const [newOwnerId, setNewOwnerId] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({ fields: {} });
  const [busy, setBusy] = useState(false);
  const path = { params: { path: { id: agency.id } } };

  useEffect(() => {
    void call(
      api.GET('/api/v1/agencies/{id}/members', { params: { path: { id: agency.id } } }),
    ).then((result) => {
      if (!result.ok) return;
      const eligible = result.data.filter(
        (member) => member.userId !== user.id && member.roles.includes('MANAGER'),
      );
      setManagers(eligible);
      setNewOwnerId(eligible[0]?.userId ?? '');
    });
  }, [agency.id, user.id]);

  async function requestCode() {
    setBusy(true);
    const result = await call(api.POST('/api/v1/agencies/{id}/ownership/request-code', path));
    setBusy(false);
    if (!result.ok) {
      setErrors(toFormErrors(result.error));
      return;
    }
    setErrors({ fields: {} });
    setCodeSent(true);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const code = String(new FormData(event.currentTarget).get('code') ?? '');
    setBusy(true);
    const result = await call(
      api.POST('/api/v1/agencies/{id}/ownership', { ...path, body: { newOwnerId, code } }),
    );
    setBusy(false);
    if (!result.ok) {
      setErrors(toFormErrors(result.error, ['code', 'newOwnerId']));
      return;
    }
    const heir = managers.find((member) => member.userId === newOwnerId);
    toast(`Titularité transférée à ${heir?.firstName ?? 'votre gérant'}. Vous restez gérant.`);
    onTransferred();
  }

  return (
    <Card
      title="Transférer la titularité"
      description="Le titulaire gère les versements, les documents et les gérants. Vous resterez gérant de l’agence."
    >
      {errors.form && <FormAlert>{errors.form}</FormAlert>}
      {managers.length === 0 ? (
        <p className="text-body text-secondary">
          Invitez d’abord un gérant : seul un gérant de l’agence peut devenir titulaire.
        </p>
      ) : (
        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
          <SelectField
            label="Nouveau titulaire"
            name="newOwnerId"
            value={newOwnerId}
            onChange={(event) => setNewOwnerId(event.target.value)}
            options={managers.map((member) => ({
              value: member.userId,
              label: `${member.firstName} ${member.lastName}`,
            }))}
            disabled={codeSent}
            error={errors.fields.newOwnerId}
          />
          {codeSent ? (
            <>
              <CodeField error={errors.fields.code} />
              <Button type="submit" loading={busy} className="w-fit">
                Confirmer le transfert
              </Button>
            </>
          ) : (
            <Button
              className="w-fit"
              variant="secondary"
              loading={busy}
              onClick={() => void requestCode()}
            >
              Recevoir un code par SMS
            </Button>
          )}
        </form>
      )}
    </Card>
  );
}
