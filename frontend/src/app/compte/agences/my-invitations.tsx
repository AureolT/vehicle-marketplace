'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { useToast } from '@/components/ui/toast';
import { type Agency, type AgencyInvitation, api, call } from '@/lib/api/client';
import { toFormErrors } from '@/lib/api/errors';
import { useCurrentUser } from '@/lib/current-user';
import { agencyRoleLabels, formatDate } from '@/lib/labels';

export function MyInvitations({
  onAccepted,
  hideWhenEmpty = false,
}: {
  onAccepted: (agency: Agency) => void;
  hideWhenEmpty?: boolean;
}) {
  const { user } = useCurrentUser();
  const toast = useToast();
  const [invitations, setInvitations] = useState<AgencyInvitation[]>([]);
  const [error, setError] = useState<string | undefined>();
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    if (!user.phoneVerified) return;
    void call(api.GET('/api/v1/agency-invitations')).then((result) => {
      if (result.ok) setInvitations(result.data);
    });
  }, [user.phoneVerified]);

  async function respond(invitation: AgencyInvitation, accept: boolean) {
    setBusyId(invitation.id);
    const params = { params: { path: { id: invitation.id } } };
    const result = accept
      ? await call(api.POST('/api/v1/agency-invitations/{id}/accept', params))
      : await call(api.POST('/api/v1/agency-invitations/{id}/decline', params));
    setBusyId(null);
    if (!result.ok) {
      setError(toFormErrors(result.error).form);
      return;
    }
    setError(undefined);
    setInvitations((current) => current.filter((item) => item.id !== invitation.id));
    if (accept) {
      toast(`Vous avez rejoint ${invitation.agency.name}.`);
      onAccepted(result.data as Agency);
    } else {
      toast('Invitation refusée.', 'info');
    }
  }

  if (!user.phoneVerified) {
    if (hideWhenEmpty) return null;
    return (
      <Card title="Invitations">
        <p className="text-body text-secondary">
          Les invitations d’agence sont envoyées à votre numéro de mobile.{' '}
          <Link
            href="/compte/profil#telephone"
            className="font-medium text-brand underline underline-offset-4"
          >
            {user.phone ? 'Vérifiez-le' : 'Ajoutez-le'}
          </Link>{' '}
          pour les voir.
        </p>
      </Card>
    );
  }
  if (invitations.length === 0 && !error) return null;

  return (
    <Card title="Invitations reçues">
      {error && <FormAlert>{error}</FormAlert>}
      <ul className="flex flex-col">
        {invitations.map((invitation) => (
          <li
            key={invitation.id}
            className="flex flex-col gap-3 border-t border-default py-3 first:border-t-0"
          >
            <p className="text-body">
              <span className="font-medium">
                {invitation.invitedBy.firstName} {invitation.invitedBy.lastName}
              </span>{' '}
              vous invite à rejoindre <span className="font-medium">{invitation.agency.name}</span>{' '}
              comme {agencyRoleLabels[invitation.role].toLowerCase()}.
              <span className="block text-small text-secondary">
                Valable jusqu’au {formatDate(invitation.expiresAt)}
              </span>
            </p>
            <div className="flex flex-wrap gap-3">
              <Button
                size="sm"
                loading={busyId === invitation.id}
                onClick={() => void respond(invitation, true)}
              >
                Accepter
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={busyId === invitation.id}
                onClick={() => void respond(invitation, false)}
              >
                Refuser
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}
