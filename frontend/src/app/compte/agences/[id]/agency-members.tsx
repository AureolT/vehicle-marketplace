'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { useToast } from '@/components/ui/toast';
import { type Agency, type AgencyMember, api, call } from '@/lib/api/client';
import { toFormErrors } from '@/lib/api/errors';
import { useCurrentUser } from '@/lib/current-user';
import { agencyRoleLabels } from '@/lib/labels';

export function AgencyMembers({ agency }: { agency: Agency }) {
  const router = useRouter();
  const toast = useToast();
  const { user, setAgencies } = useCurrentUser();
  const [members, setMembers] = useState<AgencyMember[] | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [busyId, setBusyId] = useState<string | null>(null);
  const iAmOwner = agency.myRoles.includes('OWNER');
  const active = agency.status !== 'SUSPENDED';

  useEffect(() => {
    void call(
      api.GET('/api/v1/agencies/{id}/members', { params: { path: { id: agency.id } } }),
    ).then((result) => {
      if (result.ok) setMembers(result.data);
      else setError(toFormErrors(result.error).form);
    });
  }, [agency.id, agency.myRoles]);

  async function remove(member: AgencyMember) {
    const leaving = member.userId === user.id;
    const question = leaving
      ? `Quitter l’agence ${agency.name} ?`
      : `Retirer ${member.firstName} ${member.lastName} de l’agence ?`;
    if (!window.confirm(question)) return;
    setBusyId(member.userId);
    const result = await call(
      api.DELETE('/api/v1/agencies/{id}/members/{userId}', {
        params: { path: { id: agency.id, userId: member.userId } },
      }),
    );
    setBusyId(null);
    if (!result.ok) {
      setError(toFormErrors(result.error).form);
      return;
    }
    if (leaving) {
      setAgencies((current) => current.filter((item) => item.id !== agency.id));
      toast(`Vous avez quitté ${agency.name}.`, 'info');
      router.push('/compte/agences');
      return;
    }
    setError(undefined);
    toast(`${member.firstName} ${member.lastName} a été retiré de l’agence.`, 'info');
    setMembers((current) => (current ?? []).filter((item) => item.userId !== member.userId));
  }

  return (
    <Card
      title="Membres"
      description={
        iAmOwner
          ? 'Pour quitter l’agence, transférez d’abord la titularité à un gérant.'
          : undefined
      }
    >
      {error && <FormAlert>{error}</FormAlert>}
      {members === null && !error && <p className="text-body text-secondary">Chargement…</p>}
      {members && (
        <ul className="flex flex-col">
          {members.map((member) => {
            const isMe = member.userId === user.id;
            const isOwner = member.roles.includes('OWNER');
            const name = `${member.firstName} ${member.lastName}`;
            const canRemove = !isOwner && (isMe || (iAmOwner && active));
            return (
              <li
                key={member.userId}
                className="flex flex-wrap items-center gap-3 border-t border-default py-3 first:border-t-0"
              >
                <span className="flex min-w-40 flex-1 flex-col">
                  <span className="font-medium">
                    {name}
                    {isMe && <span className="text-secondary"> (vous)</span>}
                  </span>
                  <span className="text-small text-secondary">{member.phone}</span>
                </span>
                <span className="flex flex-wrap gap-1">
                  {member.roles.map((role) => (
                    <span
                      key={role}
                      className="rounded-sm bg-brand-subtle px-2 py-0.5 text-caption text-brand"
                    >
                      {agencyRoleLabels[role]}
                    </span>
                  ))}
                </span>
                {canRemove && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busyId === member.userId}
                    onClick={() => void remove(member)}
                    aria-label={isMe ? 'Quitter l’agence' : `Retirer ${name}`}
                  >
                    {isMe ? 'Quitter' : 'Retirer'}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
