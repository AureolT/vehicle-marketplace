'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { FormAlert } from '@/components/ui/form-alert';
import { type Agency, api, call } from '@/lib/api/client';
import { agencyRoleLabels, agencyStatusLabels } from '@/lib/labels';
import { AgencyInfo } from './agency-info';
import { AgencyInvitations } from './agency-invitations';
import { AgencyMembers } from './agency-members';

export function AgencyDetail() {
  const { id } = useParams<{ id: string }>();
  const [agency, setAgency] = useState<Agency | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'not-found' | 'failed'>('loading');

  const [reloads, setReloads] = useState(0);

  useEffect(() => {
    void call(api.GET('/api/v1/agencies/{id}', { params: { path: { id } } })).then((result) => {
      if (result.ok) {
        setAgency(result.data);
        setState('ready');
        return;
      }
      const status = (result.error as { statusCode?: number } | undefined)?.statusCode;
      setState(status === 404 || status === 400 ? 'not-found' : 'failed');
    });
  }, [id, reloads]);

  if (state === 'loading') return <p className="text-body text-secondary">Chargement…</p>;
  if (state === 'failed' || !agency) {
    return (
      <div className="flex flex-col gap-4">
        <FormAlert>
          {state === 'not-found'
            ? 'Cette agence n’existe pas ou vous n’en faites pas partie.'
            : 'Impossible de charger l’agence. Réessayez plus tard.'}
        </FormAlert>
        <BackLink />
      </div>
    );
  }

  const isManager = agency.myRole === 'MANAGER';
  return (
    <div className="flex flex-col gap-6">
      <BackLink />
      <div className="flex flex-col gap-1">
        <h1 className="text-h1">{agency.name}</h1>
        <p className="text-body text-secondary">
          {agencyStatusLabels[agency.status]} · Vous êtes{' '}
          {agencyRoleLabels[agency.myRole].toLowerCase()}
        </p>
      </div>
      {agency.status === 'SUSPENDED' && (
        <FormAlert>Cette agence est suspendue : elle ne peut plus être modifiée.</FormAlert>
      )}
      <AgencyInfo agency={agency} canEdit={isManager} onSaved={setAgency} />
      <AgencyMembers agency={agency} onMyRoleChanged={() => setReloads((count) => count + 1)} />
      {isManager && <AgencyInvitations agencyId={agency.id} />}
    </div>
  );
}

function BackLink() {
  return (
    <Link
      href="/compte/agences"
      className="w-fit text-small font-medium text-brand underline underline-offset-4"
    >
      ← Toutes mes agences
    </Link>
  );
}
