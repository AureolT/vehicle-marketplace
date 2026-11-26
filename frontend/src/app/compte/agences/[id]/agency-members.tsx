'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormAlert } from '@/components/ui/form-alert';
import { SelectField } from '@/components/ui/select-field';
import { useToast } from '@/components/ui/toast';
import { type Agency, type AgencyMember, api, call } from '@/lib/api/client';
import { toFormErrors } from '@/lib/api/errors';
import { useCurrentUser } from '@/lib/current-user';
import { agencyRoleLabels } from '@/lib/labels';

const roleOptions = Object.entries(agencyRoleLabels).map(([value, label]) => ({ value, label }));

export function AgencyMembers({
  agency,
  onMyRoleChanged,
}: {
  agency: Agency;
  onMyRoleChanged: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const { user } = useCurrentUser();
  const [members, setMembers] = useState<AgencyMember[] | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [busyId, setBusyId] = useState<string | null>(null);
  const isManager = agency.myRole === 'MANAGER' && agency.status !== 'SUSPENDED';
  const path = (userId: string) => ({ params: { path: { id: agency.id, userId } } });

  useEffect(() => {
    void call(
      api.GET('/api/v1/agencies/{id}/members', { params: { path: { id: agency.id } } }),
    ).then((result) => {
      if (result.ok) setMembers(result.data);
      else setError(toFormErrors(result.error).form);
    });
  }, [agency.id]);

  async function changeRole(member: AgencyMember, role: AgencyMember['role']) {
    setBusyId(member.userId);
    const result = await call(
      api.PATCH('/api/v1/agencies/{id}/members/{userId}', {
        ...path(member.userId),
        body: { role },
      }),
    );
    setBusyId(null);
    if (!result.ok) {
      setError(toFormErrors(result.error).form);
      return;
    }
    setError(undefined);
    setMembers((current) =>
      (current ?? []).map((item) => (item.userId === member.userId ? result.data : item)),
    );
    if (member.userId === user.id) onMyRoleChanged();
  }

  async function remove(member: AgencyMember) {
    const leaving = member.userId === user.id;
    const question = leaving
      ? `Quitter l’agence ${agency.name} ?`
      : `Retirer ${member.firstName} ${member.lastName} de l’agence ?`;
    if (!window.confirm(question)) return;
    setBusyId(member.userId);
    const result = await call(
      api.DELETE('/api/v1/agencies/{id}/members/{userId}', path(member.userId)),
    );
    setBusyId(null);
    if (!result.ok) {
      setError(toFormErrors(result.error).form);
      return;
    }
    if (leaving) {
      toast(`Vous avez quitté ${agency.name}.`, 'info');
      router.push('/compte/agences');
      return;
    }
    setError(undefined);
    toast(`${member.firstName} ${member.lastName} a été retiré de l’agence.`, 'info');
    setMembers((current) => (current ?? []).filter((item) => item.userId !== member.userId));
  }

  return (
    <Card title="Membres">
      {error && <FormAlert>{error}</FormAlert>}
      {members === null && !error && <p className="text-body text-secondary">Chargement…</p>}
      {members && (
        <ul className="flex flex-col">
          {members.map((member) => {
            const isMe = member.userId === user.id;
            const name = `${member.firstName} ${member.lastName}`;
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
                {isManager ? (
                  <SelectField
                    label={`Rôle de ${name}`}
                    hideLabel
                    options={roleOptions}
                    value={member.role}
                    disabled={busyId === member.userId}
                    onChange={(event) =>
                      void changeRole(member, event.target.value as AgencyMember['role'])
                    }
                  />
                ) : (
                  <span className="text-small text-secondary">{agencyRoleLabels[member.role]}</span>
                )}
                {(isMe || isManager) && (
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
